// The figure in the wardrobe: a skin, a cape and a shield on a small WebGL model. It only draws when something moves.
import { src } from './ui.js'
import { player, drop } from './film.js'

const VS = `attribute vec3 p; attribute vec2 t; attribute vec3 n; uniform mat4 m; uniform mat4 v; varying vec2 uv; varying float l;
void main() { gl_Position = v * m * vec4(p, 1.); uv = t; vec3 w = mat3(m) * n; l = .62 + .38 * max(0., dot(normalize(w), normalize(vec3(.35, .8, .75)))); }`
const FS = `precision mediump float; uniform sampler2D s; uniform float cut; varying vec2 uv; varying float l;
void main() { vec4 c = texture2D(s, uv); if (c.a < cut) discard; gl_FragColor = vec4(c.rgb * l * c.a, c.a); }`

// ---------- small matrices, by column ----------
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o }
const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1])
const turnX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]) }
const turnY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]) }
const turnZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }
const view = (fov, ratio, near, far) => { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / ratio, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]) }

/** A box around (x, y, z) with a picture for each side: [u0, v0, u1, v1] for front, back, right (of the person), left, top, bottom. */
function box(x, y, z, w, hh, d, uv) {
	const X = [x - w / 2, x + w / 2], Y = [y - hh / 2, y + hh / 2], Z = [z - d / 2, z + d / 2], o = []
	const quad = (a, b, c, e, [u0, v0, u1, v1], n) => { for (const [p, u, v] of [[a, u0, v0], [c, u0, v1], [e, u1, v1], [a, u0, v0], [e, u1, v1], [b, u1, v0]]) o.push(...p, u, v, ...n) }
	quad([X[0], Y[1], Z[1]], [X[1], Y[1], Z[1]], [X[0], Y[0], Z[1]], [X[1], Y[0], Z[1]], uv.front, [0, 0, 1])
	quad([X[1], Y[1], Z[0]], [X[0], Y[1], Z[0]], [X[1], Y[0], Z[0]], [X[0], Y[0], Z[0]], uv.back, [0, 0, -1])
	quad([X[0], Y[1], Z[0]], [X[0], Y[1], Z[1]], [X[0], Y[0], Z[0]], [X[0], Y[0], Z[1]], uv.right, [-1, 0, 0])
	quad([X[1], Y[1], Z[1]], [X[1], Y[1], Z[0]], [X[1], Y[0], Z[1]], [X[1], Y[0], Z[0]], uv.left, [1, 0, 0])
	quad([X[0], Y[1], Z[0]], [X[1], Y[1], Z[0]], [X[0], Y[1], Z[1]], [X[1], Y[1], Z[1]], uv.top, [0, 1, 0])
	// seen from below, so its corners go the other way round
	const [u0, v0, u1, v1] = uv.bottom
	quad([X[1], Y[0], Z[0]], [X[0], Y[0], Z[0]], [X[1], Y[0], Z[1]], [X[0], Y[0], Z[1]], [u1, v0, u0, v1], [0, -1, 0])
	return o
}
/** Where the sides of a box of a skin are in its picture. */
function unfold(u, v, w, hh, d) {
	// a little inside, so that no neighbouring pixel shows at the edges
	const q = .04, r = (a, b, c, e) => [(a + q) / 64, (b + q) / 64, (c - q) / 64, (e - q) / 64]
	return { right: r(u, v + d, u + d, v + d + hh), front: r(u + d, v + d, u + d + w, v + d + hh), left: r(u + d + w, v + d, u + 2 * d + w, v + d + hh), back: r(u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + hh), top: r(u + d, v, u + d + w, v + d), bottom: r(u + d + w, v, u + d + 2 * w, v + d) }
}

const load = url => new Promise((yes, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => yes(i); i.onerror = () => no(new Error('The picture can\'t be read')); i.src = url })

/** Any skin as 64 x 64, as the game reads it: old ones have no left arm and leg of their own, and the body itself is never see-through. */
function skin64(i) {
	const c = document.createElement('canvas')
	c.width = c.height = 64
	const g = c.getContext('2d', { willReadFrequently: true })
	g.drawImage(i, 0, 0)
	if (i.naturalHeight === 32) {
		for (const [x, y, dx, w, hh] of [[4, 16, 16, 4, 4], [8, 16, 16, 4, 4], [0, 20, 24, 4, 12], [4, 20, 16, 4, 12], [8, 20, 8, 4, 12], [12, 20, 16, 4, 12], [44, 16, -8, 4, 4], [48, 16, -8, 4, 4], [40, 20, 0, 4, 12], [44, 20, -8, 4, 12], [48, 20, -16, 4, 12], [52, 20, -8, 4, 12]]) {
			g.save()
			g.translate(x + dx + w, y + 32)
			g.scale(-1, 1)
			g.drawImage(i, x, y, w, hh, 0, 0, w, hh)
			g.restore()
		}
		// an old skin whose second layer is one solid block has none
		const o = g.getImageData(32, 0, 32, 32).data
		let holes = false
		for (let k = 3; k < o.length; k += 4) if (o[k] < 128) { holes = true; break }
		if (!holes) g.clearRect(32, 0, 32, 32)
	}
	for (const [x, y, w, hh] of [[0, 0, 32, 16], [0, 16, 64, 16], [16, 48, 32, 16]]) {
		const d = g.getImageData(x, y, w, hh)
		for (let k = 3; k < d.data.length; k += 4) d.data[k] = 255
		g.putImageData(d, x, y)
	}
	return c
}
/** The body of a skin part is its first box, the second layer the one after it. */
const BOX = 36

/** Height of a cape's or shield's picture in pixels: sharp on a 4K screen. */
const TALL = 1024

export class Doll {
	constructor(canvas, { still = false } = {}) {
		this.c = canvas
		this.yaw = .5
		this.pitch = .1
		this.still = still
		this.pics = {}
		this.films = {}
		this.slim = false
		if (!this.begin()) return
		// the graphics card may drop it, as when a game starts: then it is made again
		canvas.addEventListener('webglcontextlost', e => { if (!this.over) { e.preventDefault(); this.g = null } })
		canvas.addEventListener('webglcontextrestored', () => { if (!this.over && this.begin()) { for (const [n, [i, s]] of Object.entries(this.pics)) this.put(n, i, s); this.draw() } })
		let x, y
		canvas.addEventListener('pointerdown', e => { if (e.button) return; canvas.setPointerCapture(e.pointerId); x = e.clientX; y = e.clientY; this.goal = null; canvas.onpointermove = e => { this.yaw += (e.clientX - x) * .012; this.pitch = Math.max(-.7, Math.min(.8, this.pitch + (e.clientY - y) * .008)); x = e.clientX; y = e.clientY; this.draw() } })
		for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => canvas.onpointermove = null)
		new ResizeObserver(() => this.draw()).observe(canvas)
		this.t0 = performance.now()
		this.loop = setInterval(() => this.tick(), 33)
	}
	begin() {
		this.parts = null
		this.tex = {}
		const g = this.g = ['webgl2', 'webgl'].reduce((g, v) => g || this.c.getContext(v, { alpha: true, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true }), null)
		if (!g) return false
		const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x }
		const p = this.p = g.createProgram()
		g.attachShader(p, sh(g.VERTEX_SHADER, VS))
		g.attachShader(p, sh(g.FRAGMENT_SHADER, FS))
		g.linkProgram(p)
		g.useProgram(p)
		this.at = Object.fromEntries(['m', 'v', 's', 'cut'].map(n => [n, g.getUniformLocation(p, n)]))
		g.enable(g.DEPTH_TEST)
		g.enable(g.CULL_FACE)
		g.cullFace(g.BACK)
		this.shape(this.slim)
		return true
	}
	/** 30 times a second while it is seen, and not at all otherwise. */
	tick() {
		if (!this.c.isConnected) return this.end()
		if (document.hidden || !document.hasFocus() && !this.goal && this.drawn) return
		if (this.goal !== undefined && this.goal !== null) {
			const d = this.goal - this.yaw
			if (Math.abs(d) < .01) { this.yaw = this.goal; this.goal = null } else this.yaw += d * .2
			return this.draw()
		}
		if (!this.still || Object.keys(this.films).length) this.draw()
	}
	end() { this.over = true; for (const n of Object.keys(this.films)) this.cut(n); clearInterval(this.loop); this.g?.getExtension('WEBGL_lose_context')?.loseContext(); this.g = null }
	/** Turns to its front or back. */
	face(back) { const to = back ? Math.PI + .45 : .5, round = Math.PI * 2; this.goal = to + Math.round((this.yaw - to) / round) * round; if (this.still) { this.yaw = this.goal; this.goal = null; this.draw() } }

	shape(slim) {
		for (const p of Object.values(this.parts || {})) this.g.deleteBuffer(p[3])
		const a = slim ? 3 : 4, ax = 4 + a / 2
		const one = (w, hh, d, u, v, more, y = 0) => box(0, y, 0, w + more * 2, hh + more * 2, d + more * 2, unfold(u, v, w, hh, d))
		const both = (w, hh, d, u, v, u2, v2, y, more) => [...one(w, hh, d, u, v, 0, y), ...one(w, hh, d, u2, v2, more, y)]
		this.parts = {
			head: [move(0, 24, 0), both(8, 8, 8, 0, 0, 32, 0, 4, .5)], body: [move(0, 18, 0), both(8, 12, 4, 16, 16, 16, 32, 0, .25)],
			right: [move(-ax, 22, 0), both(a, 12, 4, 40, 16, 40, 32, -4, .25)], left: [move(ax, 22, 0), both(a, 12, 4, 32, 48, 48, 48, -4, .25)],
			legR: [move(-2, 12, 0), both(4, 12, 4, 0, 16, 0, 32, -6, .24)], legL: [move(2, 12, 0), both(4, 12, 4, 16, 48, 0, 48, -6, .23)],
		}
		const all = [0, 0, 1, 1], edge = [0, 0, .02, 1]
		this.parts.cape = [move(0, 24, -2.2), box(0, -8, -.5, 10, 16, 1, { front: [1, 0, 0, 1], back: all, right: edge, left: [.98, 0, 1, 1], top: [0, 0, 1, .02], bottom: [0, .98, 1, 1] }), 'cape']
		const rim = [.5, .5, .5, .5]
		const wood = { front: rim, back: rim, right: rim, left: rim, top: rim, bottom: rim }
		// in the hand: the picture on both sides inside the rim, and the grip behind it
		this.parts.rim = [move(ax, 13, 8.2), [...box(0, 0, 0, 12, 22, 1, wood), ...box(0, 0, -2.2, 2, 6, 3.4, wood)], 'rim']
		this.parts.shield = [move(ax, 13, 8.2), box(0, 0, 0, 10, 20, 1.08, { ...wood, front: all, back: all }), 'shield']
		const g = this.g
		for (const p of Object.values(this.parts)) { p[3] = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, p[3]); g.bufferData(g.ARRAY_BUFFER, new Float32Array(p[1]), g.STATIC_DRAW); p[4] = p[1].length / 8; p[1] = null }
	}
	put(name, image, smooth) {
		const g = this.g
		if (image) this.pics[name] = [image, smooth]; else delete this.pics[name]
		if (!g) return
		if (!image) { if (this.tex[name]) g.deleteTexture(this.tex[name]); delete this.tex[name]; return }
		const t = this.tex[name] ||= g.createTexture()
		g.bindTexture(g.TEXTURE_2D, t)
		g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
		g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, image)
		// large pictures on a small cape stay calm
		const mips = smooth && !!g.texStorage2D
		if (mips) g.generateMipmap(g.TEXTURE_2D)
		for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, mips ? g.LINEAR_MIPMAP_LINEAR : smooth ? g.LINEAR : g.NEAREST], [g.TEXTURE_MAG_FILTER, smooth ? g.LINEAR : g.NEAREST]]) g.texParameteri(g.TEXTURE_2D, k, v)
	}
	async skin(url, slim) {
		const w = this.wantS = {}
		const i = await load(url)
		if (w !== this.wantS || this.over) return
		if (slim !== this.slim) { this.slim = slim; if (this.g) this.shape(slim) }
		this.put('skin', skin64(i))
		this.draw()
	}
	/** A video instead of the picture of a part, which is there until the video runs. */
	film(name, url) {
		this.cut(name)
		const v = this.films[name] = player(url)
		v.addEventListener('error', () => { if (this.films[name] === v) this.cut(name) })
		v.play().catch(() => {})
	}
	cut(name) { const v = this.films[name]; if (v) { delete this.films[name]; drop(v) } }
	/** A cape or shield: its picture, cut to the shape of the part (w : h), or nothing. */
	async cover(name, url, crop, ratio, pixels) {
		const want = this['want' + name] = {}
		this.cut(name)
		if (!url) { this.put(name, null); return this.draw() }
		const i = await load(url)
		if (want !== this['want' + name] || this.over) return
		const c = document.createElement('canvas')
		c.height = TALL
		c.width = Math.round(TALL * ratio)
		const x = c.getContext('2d'), W = i.naturalWidth, H = i.naturalHeight
		x.imageSmoothingEnabled = !pixels
		x.fillStyle = '#000'
		x.fillRect(0, 0, c.width, TALL)
		if (crop && !crop.fit) x.drawImage(i, crop.x * W, crop.y * H, crop.width * W, crop.height * H, 0, 0, c.width, TALL)
		else { const k = (crop?.fit ? Math.min : Math.max)(c.width / W, TALL / H); x.drawImage(i, (c.width - W * k) / 2, (TALL - H * k) / 2, W * k, H * k) }
		this.put(name, c, !pixels)
		this.draw()
	}
	/** A cape or shield from a picture or video that is still being edited: as it is now. */
	from(name, m, crop, ratio) {
		if (this.over || !this.g) return
		const c = this.live ||= document.createElement('canvas'), W = m.videoWidth || m.naturalWidth, H = m.videoHeight || m.naturalHeight
		if (!W) return
		c.height = TALL
		c.width = Math.round(TALL * ratio)
		const x = c.getContext('2d')
		x.fillStyle = '#000'
		x.fillRect(0, 0, c.width, TALL)
		if (crop.fit) { const k = Math.min(c.width / W, TALL / H); x.drawImage(m, (c.width - W * k) / 2, (TALL - H * k) / 2, W * k, H * k) } else x.drawImage(m, crop.x * W, crop.y * H, crop.width * W, crop.height * H, 0, 0, c.width, TALL)
		this.put(name, c, true)
		this.draw()
	}
	draw() {
		const g = this.g
		if (!g || !this.parts) return
		const d = Math.max(2, devicePixelRatio || 1), W = Math.round(this.c.clientWidth * d), H = Math.round(this.c.clientHeight * d)
		if (!W || !H) return
		if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H }
		this.drawn = true
		g.viewport(0, 0, W, H)
		g.clearColor(0, 0, 0, 0)
		g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
		if (!this.tex.skin) return
		for (const [n, v] of Object.entries(this.films)) if (v.readyState > 1 && v.currentTime !== v.shown) { v.shown = v.currentTime; this.put(n, v, true) }
		const t = this.still ? 0 : (performance.now() - this.t0) / 1000
		const cam = mul(mul(view(.62, W / H, 10, 200), move(0, 0, -64 * Math.max(1, .62 / (W / H)))), mul(turnX(this.pitch), mul(turnY(this.yaw), move(0, -16.2, 0))))
		g.uniformMatrix4fv(this.at.v, false, cam)
		g.uniform1i(this.at.s, 0)
		const held = !!this.tex.shield, b = Math.sin(t * 1.7)
		const pose = { head: turnX(Math.sin(t * .9) * .035), right: mul(turnZ(-.05 - b * .02), turnX(b * .045)), left: held ? turnX(-.55 + b * .015) : mul(turnZ(.05 + b * .02), turnX(-b * .045)), cape: turnX(.11 + (b + 1) * .022) }
		const part = (n, from, count) => {
			const [m, , tex = 'skin', buf] = this.parts[n]
			if (tex === 'rim' ? !held : !this.tex[tex]) return
			if (tex === 'rim' && !this.tex.rim) { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = '#6E5A3C'; x.fillRect(0, 0, 1, 1); this.put('rim', c) }
			g.bindTexture(g.TEXTURE_2D, this.tex[tex])
			g.uniform1f(this.at.cut, from ? .1 : 0)
			g.uniformMatrix4fv(this.at.m, false, pose[n] ? mul(m, pose[n]) : m)
			g.bindBuffer(g.ARRAY_BUFFER, buf)
			for (const [a, size, at] of [['p', 3, 0], ['t', 2, 12], ['n', 3, 20]]) { const i = g.getAttribLocation(this.p, a); g.enableVertexAttribArray(i); g.vertexAttribPointer(i, size, g.FLOAT, false, 32, at) }
			g.drawArrays(g.TRIANGLES, from, count)
		}
		// everything solid first, then the second layer as in the game: it can be half see-through, and its inside shows through its gaps
		g.disable(g.BLEND)
		g.cullFace(g.BACK)
		for (const [n, p] of Object.entries(this.parts)) part(n, 0, p[2] ? p[4] : BOX)
		g.enable(g.BLEND)
		g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
		const far = n => { const m = mul(cam, this.parts[n][0]), y = { head: 4, body: 0 }[n] ?? -5; return m[7] * y + m[15] }
		for (const n of Object.keys(this.parts).filter(n => !this.parts[n][2]).sort((a, b) => far(b) - far(a))) for (const side of [g.FRONT, g.BACK]) { g.cullFace(side); part(n, BOX, BOX) }
	}
}

/** The front of a skin as a small picture, for lists. */
export async function front(url, slim) {
	const s = skin64(await load(url)), c = document.createElement('canvas')
	c.width = 16
	c.height = 32
	const g = c.getContext('2d'), a = slim ? 3 : 4
	const put = (u, v, w, hh, x, y) => g.drawImage(s, u, v, w, hh, x, y, w, hh)
	for (const o of [[[8, 8, 8, 8, 4, 0], [20, 20, 8, 12, 4, 8], [44, 20, a, 12, 4 - a, 8], [36, 52, a, 12, 12, 8], [4, 20, 4, 12, 4, 20], [20, 52, 4, 12, 8, 20]], [[40, 8, 8, 8, 4, 0], [20, 36, 8, 12, 4, 8], [44, 36, a, 12, 4 - a, 8], [52, 52, a, 12, 12, 8], [4, 36, 4, 12, 4, 20], [4, 52, 4, 12, 8, 20]]]) for (const p of o) put(...p)
	return c
}
export const skinUrl = s => s ? src(s.source, s.time) : 'img/skin.png'
