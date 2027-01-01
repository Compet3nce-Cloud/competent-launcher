// Making a theme, cape, shield, wallpaper or a picture of the look, as in the client: an image, a video file or a YouTube address,
// then which part of it, how long and with or without its sound, always with what it will look like beside it.
import { h, icon, btn, field, segments, toggle, dialog, fill, call, toast, oops, src } from './ui.js'
import * as store from './store.js'
import * as theme from './theme.js'
import * as look from './look.js'
import { Doll, skinUrl } from './skin3d.js'
import { item as wornItem } from './figure.js'

/** Width : height of what a kind is on. */
export const RATIO = { capes: 10 / 16, shields: 10 / 20, wallpapers: 30 / 56, themes: 16 / 9 }
export const ONE = { capes: 'cape', shields: 'shield', skins: 'skin', themes: 'theme', wallpapers: 'wallpaper' }
/** Parts of the look: how they are called in the client, and their shape. */
export const PART = { button: ['button', 5], card: ['card', 2], field: ['field', 10], hover: ['hover', 2], panel: ['window', 1.85], selected: ['selected', 10], sidebar: ['side', .58] }
const MODES = [['image', 'Image', 'image'], ['video', 'Video file', 'film'], ['youtube', 'YouTube URL', 'link']]
const PICTURE = /\.(png|jpe?g|bmp|webp|gif)$/i, MOST = 600
const clock = s => { const n = Math.round(s * 10); return `${Math.floor(n / 600)}:${String(Math.floor(n / 10) % 60).padStart(2, '0')}.${n % 10}` }
const seconds = t => { let n = 0; for (const p of t.trim().replace(',', '.').split(':')) { if (!/^\d{1,6}(\.\d*)?$/.test(p)) return -1; n = n * 60 + parseFloat(p) } return n }
const middle = r => { const w = Math.min(1, r), hh = Math.min(1, 1 / r); return { x: (1 - w) / 2, y: (1 - hh) / 2, width: w, height: hh } }
const bare = f => String(f).split(/[\\/]/).pop()
const FIT = { x: 0, y: 0, width: 1, height: 1, fit: true }

/** A file that is dropped on the window goes to the editor that is open. */
let taking = null
export const take = files => taking ? (taking(files[0]), true) : false

/** ffmpeg and yt-dlp, when they are not on the computer yet: says what is missing, or null. */
async function missing(youtube) {
	const t = await call('tools')
	return (youtube ? t.youtube : t.video) ? null : { what: [t.missing, youtube && t.missingYoutube].filter(Boolean).join(' and '), can: t.canDownload }
}

/** edit({kind, item, file, done(id)}), or for a part of the look: edit({look: 'button', name: what is there, file, done(name or null when it stays, whole)}) */
export async function edit(o) {
	const { kind, item } = o, part = o.look && PART[o.look], one = part ? 'picture' : ONE[kind]
	const side = !!part || kind !== 'themes', silent = !!part || kind === 'wallpapers', saved = item || o.name || null
	const ratio = () => part ? part[1] : kind === 'themes' ? innerWidth / innerHeight : RATIO[kind]
	const sources = {}
	let mode = o.file ? PICTURE.test(o.file) ? 'image' : 'video' : item?.video ? item.type === 'youtube' ? 'youtube' : 'video' : 'image'
	let view = 'edit', media = null, over = false, job = null, need = null, was = null, named = '', opened = 0
	const S = () => sources[mode]

	// ---------- work that takes a while ----------

	const say = h('span.grow.said')
	const tell = (t, bad) => { say.className = 'grow said ' + (bad ? 'bad' : 'dim'); say.textContent = t || ''; say.title = t || '' }
	/** Runs work of the other side and shows how far it is; only one at a time. */
	async function run(text, start) {
		if (job) return null
		job = { id: 0 }
		tell(text + '…')
		buttons()
		try {
			const id = await start()
			if (over) { call('task_stop', { id }); return null }
			job = { id }
			const r = await store.job(id, j => { if (over) return; const k = j.progress ?? null; tell(`${j.status || text}${k === null ? '…' : ' ' + Math.round(k * 100) + '%'}`); say.style.setProperty('--done', (k ?? 0) * 100 + '%') })
			tell('')
			return over ? null : r
		} catch (e) { const t = String(e?.message || e); if (!over) tell(t === 'Stopped' ? '' : t, true); return null } finally { job = null; say.style.removeProperty('--done'); if (!over) buttons() }
	}

	// ---------- opening ----------

	const give = (m, s, name) => {
		s.name = String(name || '').trim().slice(0, 32)
		sources[m] = s
		if (!named && (!nameBox.input.value.trim() || nameBox.input.value === opened)) nameBox.input.value = opened = s.name
		if (m === mode) show()
	}
	const useVideo = (m, v, name) => give(m, { video: v, play: v.path, start: 0, end: Math.min(v.seconds, MOST), sound: v.sound && !silent, offset: 0, piece: false, crop: null, fresh: true }, name)
	const openPicture = f => { mode = 'image'; give('image', { image: f, crop: null, fresh: true }, bare(f).replace(/\.\w{2,4}$/, '')); draw() }
	const openVideo = async f => {
		mode = 'video'
		await draw()
		if (need) { later = f; return }
		const v = await run('Opening the video', () => call('video_open', { path: f }))
		if (v) { useVideo('video', v, bare(f).replace(/\.\w{2,4}$/, '')); draw() }
	}
	let later = null
	const choose = async () => { const pic = mode === 'image', [f] = await call('pick', { kind: pic ? 'picture' : 'video', title: pic ? 'Choose a picture' : 'Choose a video' }); if (f && !over) pic ? openPicture(f) : openVideo(f) }
	const load = async () => {
		const url = urlBox.input.value.trim()
		if (!url) return tell('Paste the address of a YouTube video first', true)
		const v = await run('Looking up the video', () => call('video_youtube', { url }))
		if (v) { useVideo('youtube', v, v.title || ''); draw() }
	}
	const getTools = async () => { const y = mode === 'youtube'; await run('Downloading', () => call('tools_get', { youtube: y })); await draw(); if (!need && later) { const f = later; later = null; openVideo(f) } }

	// ---------- the picture or video itself ----------

	const box = h('div.box', h('i'), h('i'), h('i'), h('i')), stage = h('div.stage')
	/** The part that is used: what was cut out, or as much as fits, from the middle. */
	const cut = s => { if (s.crop?.fit) return FIT; if (s.piece && side) return { x: 0, y: 0, width: 1, height: 1 }; return s.crop || (s.w ? middle(ratio() * s.hh / s.w) : FIT) }
	function show() {
		media?.pause?.()
		const s = S()
		media = null
		if (!s) return fill(stage)
		if (s.image) {
			const m = media = h('img', { src: src(s.image, 1), draggable: 'false', alt: '' })
			m.crossOrigin = 'anonymous'
			m.onload = () => { if (m !== media) return; s.w = m.naturalWidth; s.hh = m.naturalHeight; place(); paint() }
			m.onerror = () => { if (m === media) { fill(stage, h('div.empty', icon('warn'), h('p', 'This picture can’t be shown.'))) } }
		} else {
			const m = media = h('video', { playsinline: true })
			m.crossOrigin = 'anonymous'
			m.muted = !s.sound
			m.volume = .6
			m.onloadedmetadata = () => { s.w = s.video.width || m.videoWidth; s.hh = s.video.height || m.videoHeight; m.currentTime = s.start; place() }
			m.onseeked = m.onloadeddata = () => paint()
			m.onplay = m.onpause = () => { playB.replaceChildren(playB.firstChild, icon(m.paused ? 'play' : 'pause')); tick() }
			m.onerror = async () => {
				if (m !== media) return
				if (s.play !== s.video.path) return fill(stage, h('div.empty', icon('warn'), h('p', 'This video can’t be shown, but it can be used.')))
				const f = await run('Preparing the preview', () => call('video_playable', { video: s.video }))
				if (f) { s.play = f; if (s === S()) show() }
			}
			m.src = src(s.play)
			times()
		}
		stage.replaceChildren(media, box)
		place()
	}
	/** Shows the whole of it with a frame while cropping, otherwise only the part that is used. */
	function place() {
		const s = S()
		if (!s || !media) return
		const c = cut(s), crop = view === 'crop'
		media.style.objectViewBox = crop || c.fit ? '' : `inset(${c.y * 100}% ${(1 - c.x - c.width) * 100}% ${(1 - c.y - c.height) * 100}% ${c.x * 100}%)`
		// as large as there is room, also when it is a small picture
		const full = view === 'preview' && !side, W = s.w * (crop || c.fit ? 1 : c.width), H = s.hh * (crop || c.fit ? 1 : c.height), most = crop ? innerHeight * .58 : Math.min(innerHeight * .38, parseFloat(getComputedStyle(stage).fontSize) * 22)
		const wide = full || !s.w ? 0 : Math.min(stage.clientWidth, most * W / H)
		media.style.width = wide ? wide + 'px' : ''
		media.style.height = wide ? wide * H / W + 'px' : ''
		stage.classList.toggle('black', !!c.fit && !part)
		box.hidden = !crop || !!c.fit || !s.w
		if (box.hidden) return
		const m = media.getBoundingClientRect(), r = stage.getBoundingClientRect()
		Object.assign(box.style, { left: m.left - r.left + c.x * m.width + 'px', top: m.top - r.top + c.y * m.height + 'px', width: c.width * m.width + 'px', height: c.height * m.height + 'px' })
	}
	const ro = new ResizeObserver(() => { place(); paint() })
	ro.observe(stage)
	box.addEventListener('pointerdown', e => {
		if (e.button) return
		e.preventDefault()
		box.setPointerCapture(e.pointerId)
		const s = S(), m = media.getBoundingClientRect(), c = { ...cut(s) }, n = [...box.children].indexOf(e.target), x0 = e.clientX, y0 = e.clientY, k = ratio() * s.hh / s.w // width of the part for a height of 1
		box.onpointermove = e => {
			const dx = (e.clientX - x0) / m.width, dy = (e.clientY - y0) / m.height
			if (n < 0) s.crop = { ...c, x: Math.min(1 - c.width, Math.max(0, c.x + dx)), y: Math.min(1 - c.height, Math.max(0, c.y + dy)) }
			else {
				const right = n % 2, low = n > 1, ax = right ? c.x : c.x + c.width, ay = low ? c.y : c.y + c.height // the corner that stays
				let w = Math.max(c.width + (right ? dx : -dx), (c.height + (low ? dy : -dy)) * k, .1 * Math.min(1, k))
				w = Math.min(w, right ? 1 - ax : ax, (low ? 1 - ay : ay) * k)
				s.crop = { width: w, height: w / k, x: right ? ax : ax - w, y: low ? ay : ay - w / k }
			}
			place()
			paint()
			fits()
		}
		box.onpointerup = box.onpointercancel = () => { box.onpointermove = null }
	})

	// ---------- where it will be ----------

	const worn = h('div.worn2')
	let doll = null, canvases = []
	function wear() {
		if (!side) return
		canvases = []
		if (kind === 'capes' || kind === 'shields') {
			const c = h('canvas', { style: { touchAction: 'none' } })
			worn.append(c, h('small.faint', 'Drag to turn'))
			setTimeout(async () => {
				if (over) return
				doll = new Doll(c, { still: !look.value('animations') })
				if (kind === 'capes') doll.yaw = Math.PI + .5
				const s = wornItem('skins'), me = s ? null : await Promise.race([store.account(), new Promise(r => setTimeout(r, 1500))]).catch(() => null)
				if (!over) await doll.skin(s || !me?.skin ? skinUrl(s) : src(me.skin), !!(s || me)?.slim).catch(() => {})
				paint()
			})
			return
		}
		const canvas = cls => { const c = h('canvas.' + cls); canvases.push(c); return c }
		if (kind === 'wallpapers') return worn.append(h('div.phone', canvas('pic2'), h('div.dark'), h('b', new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })), h('div.apps', Array.from({ length: 12 }, () => h('i')))))
		const big = o.look === 'panel' || o.look === 'sidebar', fade = look.value(`style.${o.look}.pictureOpacity`) / 100, dark = 1 - look.value(`style.${o.look}.shade`) / 100
		for (let n = 0; n < (big ? 1 : 3); n++) worn.append(h('div.partview.of-' + o.look, { style: { 'aspect-ratio': String(part[1]) } }, (() => { const c = canvas('pic2'); c.style.opacity = fade; c.style.filter = `brightness(${dark})`; return c })(), o.look === 'sidebar' ? ['Instances', 'Cosmetics', 'Settings'].map(t => h('span', t)) : h('span', big ? 'Title' : 'Example')))
	}
	/** Draws the part that is used there. */
	function paint() {
		const s = S()
		if (over || !media || !s?.w || media.tagName === 'VIDEO' && media.readyState < 2) return
		const c = cut(s), W = media.videoWidth || media.naturalWidth, H = media.videoHeight || media.naturalHeight
		doll?.from(kind === 'capes' ? 'cape' : 'shield', media, c, RATIO[kind])
		for (const e of canvases) {
			const w = Math.round(e.clientWidth * devicePixelRatio), hh = Math.round(e.clientHeight * devicePixelRatio)
			if (!w || !hh) continue
			if (e.width !== w || e.height !== hh) { e.width = w; e.height = hh }
			const g = e.getContext('2d')
			g.clearRect(0, 0, w, hh)
			if (c.fit) { const k = Math.min(w / W, hh / H); g.drawImage(media, (w - W * k) / 2, (hh - H * k) / 2, W * k, H * k) } else g.drawImage(media, c.x * W, c.y * H, c.width * W, c.height * H, 0, 0, w, hh)
		}
	}

	// ---------- which part of the time ----------

	const bar = h('div.trim', h('div.part'), h('div.h'), h('div.h'), h('div.at')), [range, a, b, at] = bar.children
	const playB = btn({ icon: 'play', hint: 'Play or stop (Space)', kind: 'small' }, () => toggleplay()), pos = h('span.pos')
	const time = (which, label) => field({ value: '0:00.0', max: 10, label, done: t => { const n = seconds(t); if (n >= 0) { trim(which, n); end(which) } times() } })
	const startBox = time(0, 'Start'), endBox = time(1, 'End'), about = h('span.dim')
	const toggleplay = () => { if (media?.play && !job) media.paused ? media.play().catch(() => {}) : media.pause() }
	function trim(which, t) {
		const s = S(), T = s.video.seconds, least = Math.min(1, T), lim = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
		t = Math.round(t * 10) / 10
		if (which === 0) { s.start = lim(t, 0, T - least); s.end = lim(s.end, s.start + least, Math.min(T, s.start + MOST)) } else { s.end = lim(t, least, T); s.start = lim(s.start, Math.max(0, s.end - MOST), s.end - least) }
		s.moved = true
	}
	/** The picture at the end that is being moved. */
	const end = which => { const s = S(); if (media?.pause) media.currentTime = which === 0 ? s.start : Math.max(s.start, s.end - .05) }
	/** About as large as the client says, too. */
	function size(s) {
		const v = s.video, t = s.end - s.start, fps = Math.min(60, Math.max(1, Math.round(v.fps)))
		if (!side) { const k = Math.min(1, 2560 / v.width, 1440 / v.height); return t * Math.min(fps, Math.min(v.width, v.height) > 1080 || t > 60 ? 30 : 60) * v.width * v.height * k * k * .045 }
		const c = cut(s), w = v.width * c.width, hh = v.height * c.height
		const [W, H] = part ? (() => { const m = { panel: [2560, 1440], sidebar: [960, 1440] }[o.look] || [800, 400], k = Math.min(1, m[0] / w, m[1] / hh); return [w * k, hh * k] })() : kind === 'wallpapers' ? [Math.min(600, w), Math.min(600, w) / ratio()] : (() => { const r = RATIO[kind], k = Math.min(67, Math.max(12, w / 10)); return [k * 10, k * 10 / r] })()
		return t * fps * W * H * (.06 + 40 / H)
	}
	function times() {
		const s = S()
		if (!s?.video) return
		const T = s.video.seconds, x = t => t / T * 100 + '%'
		if (document.activeElement !== startBox.input) startBox.input.value = clock(s.start)
		if (document.activeElement !== endBox.input) endBox.input.value = clock(s.end)
		range.style.left = x(s.start); range.style.width = x(s.end - s.start); a.style.left = x(s.start); b.style.left = x(s.end)
		about.textContent = `${clock(s.end - s.start)} long, about ${Math.max(1, Math.round(size(s) / 1048576))} MB`
		now()
	}
	const now = () => { const s = S(); if (!s?.video || !media) return; at.style.left = media.currentTime / s.video.seconds * 100 + '%'; pos.textContent = `${clock(media.currentTime || 0)} / ${clock(s.video.seconds)}` }
	bar.addEventListener('pointerdown', e => {
		const s = S()
		if (e.button || job || !s?.video || !media?.play) return
		bar.setPointerCapture(e.pointerId)
		const r = bar.getBoundingClientRect(), T = s.video.seconds, t = e => Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * T, X = v => r.left + v / T * r.width
		const da = Math.abs(e.clientX - X(s.start)), db = Math.abs(e.clientX - X(s.end)), which = Math.min(da, db) <= 10 ? e.clientX <= X(s.start) || da < db ? 0 : 1 : -1, go = !media.paused
		media.pause()
		const mv = e => { if (which < 0) media.currentTime = t(e); else { trim(which, t(e)); end(which) } times() }
		mv(e)
		bar.onpointermove = mv
		bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; if (!go) return; if (which === 1) media.currentTime = Math.max(s.start, s.end - 3); media.play().catch(() => {}) }
	})
	let frame, last = 0
	const tick = t => {
		cancelAnimationFrame(frame)
		const s = S()
		if (over || !media?.play) return
		now()
		if (media.paused) return paint()
		if (media.currentTime >= s.end || media.currentTime < s.start - .3 || media.ended) { media.currentTime = s.start; media.play().catch(() => {}) }
		if (!t || t - last > 30) { last = t || 0; paint() }
		frame = requestAnimationFrame(tick)
	}

	// ---------- the window ----------

	const nameBox = field({ value: item?.name || '', placeholder: one[0].toUpperCase() + one.slice(1) + ' name', max: 32, label: 'Name', live: () => { named = nameBox.input.value !== opened && nameBox.input.value } })
	const urlBox = field({ icon: 'link', value: item?.url || '', placeholder: 'https://www.youtube.com/watch?v=…', max: 300, label: 'YouTube address', enter: load })
	const tabs = segments(MODES, mode, m => { mode = m; tell(''); draw() }, { wide: true })
	const top = h('div.pick2'), options = h('div.opts'), track = h('div.track2', playB, h('div.grow', bar), pos), foot = h('footer')
	const body = h('div.me', { class: side ? 'two' : '' }, h('div.mside', tabs, top, options, track, stage), side && worn)
	const fitB = [btn({ text: 'Fill' }, () => crop(null)), btn({ text: 'Fit' }, () => crop({ ...FIT }))]
	const crop = c => { S().crop = c; S().cropped = true; place(); paint(); fits(); times() }
	const fits = () => { const c = S()?.crop; fitB[0].classList.toggle('accent', !c); fitB[1].classList.toggle('accent', !!c?.fit); if (view === 'crop' && !job) tell(c?.fit ? part ? 'All of it' : 'All of it, with black bars' : 'Drag the frame or its corners') }

	/** What can be pressed now. */
	function buttons() {
		const s = S(), ok = !!s && !job && !need, fixed = side && s?.piece
		const save = btn({ text: 'Save', kind: 'accent', off: !ok }, keep)
		if (view === 'crop') fill(foot, say, fitB, btn({ text: 'Done', kind: 'accent' }, () => turn('preview')))
		else if (view === 'preview') fill(foot, say, !silent && s?.video?.sound && h('label.sound', 'Sound', sound()), btn({ text: 'Back' }, () => turn('edit')), btn({ text: 'Crop', icon: 'crop', off: !ok || fixed, hint: fixed ? 'Choose the video again to cut it in another way' : null }, () => turn('crop')), save)
		else fill(foot, say, btn({ text: 'Cancel' }, () => close()), btn({ text: 'Crop', icon: 'crop', off: !ok || fixed, hint: fixed ? 'Choose the video again to cut it in another way' : null }, () => turn('crop')), btn({ text: 'Preview', icon: 'play', off: !ok }, () => turn('preview')), save)
		for (const x of body.querySelectorAll('.seg button, .pick2 .btn, .pick2 input, .opts input')) x.disabled = !!job
		fits()
	}
	const sound = () => toggle(S().sound, v => { S().sound = v; S().heard = true; if (media?.play) media.muted = !v }, { label: 'Sound' })
	/** Edit, Preview and Crop are the same things in another order. */
	function turn(v) {
		const from = view, s = S()
		view = v
		close.box.dataset.view = v
		veil().classList.toggle('full', v !== 'edit' && !side)
		tell('')
		if (media?.play && s?.video) { if (v === 'edit') media.pause(); else if (from === 'edit') { if (media.currentTime < s.start || media.currentTime >= s.end) media.currentTime = s.start; media.play().catch(() => {}) } }
		layout()
		buttons()
		place()
		requestAnimationFrame(() => { place(); paint(); doll?.draw() })
	}
	const veil = () => close.box.parentElement
	function layout() {
		const s = S(), edit = view === 'edit'
		tabs.hidden = top.hidden = options.hidden = !edit
		track.hidden = !s?.video || view === 'crop' || !!need
		stage.hidden = !s || !!need || view === 'preview' && side
	}
	async function draw() {
		const m = mode, s = S()
		need = m === 'image' ? null : await missing(m === 'youtube')
		if (over || m !== mode) return
		tabs.set(mode)
		if (need) {
			fill(top, h('div.empty.slim', icon('download'), h('p', m === 'youtube' ? 'YouTube videos need extra programs, once:' : 'Videos need an extra program, once:'), h('p.dim', need.what), need.can ? btn({ text: 'Download', icon: 'download', kind: 'accent' }, getTools) : h('p.dim', 'Install them on your computer, then open this again.')))
			fill(options)
		} else {
			fill(top, m === 'youtube' ? h('div.bar', h('div.grow', urlBox), btn({ text: 'Load', kind: 'accent' }, load)) : h('div.bar', btn({ text: m === 'image' ? 'Choose picture…' : 'Choose video…', icon: 'folder', kind: s ? '' : 'accent' }, choose), h('span.dim.ell.grow', s ? bare(s.image || s.video.path) : m === 'image' ? 'png, jpg, bmp, webp or gif' : 'mp4, mkv, webm, mov, …')))
			fill(options, s && !part && [h('label', 'Name'), nameBox], s?.video && !silent && [h('label', 'Sound'), s.video.sound ? h('div.bar', sound()) : h('span.dim', s.piece ? 'Was saved without sound' : 'This video has no sound')], s?.video && [h('label', 'Start'), h('div.bar.times', startBox, h('label', 'End'), endBox, about)])
		}
		if (s && (!media || !stage.contains(media))) show()
		else if (s && stage.dataset.of !== m) show()
		stage.dataset.of = m
		if (!s) { media?.pause?.(); media = null; fill(stage) }
		times()
		layout()
		buttons()
	}

	// ---------- saving ----------

	async function keep() {
		const s = S(), name = nameBox.input.value.trim()
		if (!part && !name) { tell(`Give the ${one} a name first`, true); if (view !== 'edit') turn('edit'); nameBox.input.focus(); return }
		const c = s.crop ? { x: s.crop.x, y: s.crop.y, width: s.crop.width, height: s.crop.height, fit: !!s.crop.fit } : null
		media?.pause?.()
		const recut = s.cropped || JSON.stringify(c) !== JSON.stringify(was)
		if (part) {
			if (saved && !s.fresh && !s.moved && !recut) { await o.done?.(null, !!c?.fit); return close() }
			const n = await run('Saving', () => call('look_save', { item: { part: part[0], ratio: part[1], image: s.image || null, video: s.video || null, start: s.start || 0, end: s.end || 0, crop: c, offset: s.offset || 0, piece: !!s.piece, old: o.name || null } }))
			if (n) { await o.done?.(n, !!c?.fit); close() }
			return
		}
		// the video is only made again when something about it is new
		const again = !item || s.fresh || s.moved || s.video && (s.sound && !item.audio && s.video.sound || recut && side && !s.piece)
		const id = await run('Saving', () => call('lib_save', { item: { kind, id: item?.id || null, name, sound: !!s.sound, crop: c, offset: s.offset || 0, piece: !!s.piece, start: s.start || 0, end: s.end || 0, image: again && s.image || null, video: again && s.video || null } }))
		if (id) { toast(`${name} is saved`); o.done?.(id); close() }
	}

	const keys = e => {
		if (over || e.target.closest?.('input, textarea') || veil()?.classList.contains('ghost') || document.querySelector('.menu:not(.ghost)')) return
		if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggleplay() }
		const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]
		if (d && media?.play && S()?.video && !e.altKey) { e.preventDefault(); media.currentTime = Math.max(0, Math.min(S().video.seconds, media.currentTime + d)); now() }
	}
	addEventListener('keydown', keys)
	theme.quiet(true)
	const close = dialog({
		title: part ? o.title : saved ? `Edit ${one}` : `Add ${one}`, icon: 'image', wide: true, stay: true, body,
		escape: () => view === 'crop' ? (turn('preview'), true) : view === 'preview' ? (turn('edit'), true) : false, enter: () => {},
		onclose: () => { over = true; taking = null; if (job?.id) call('task_stop', { id: job.id }); removeEventListener('keydown', keys); media?.pause?.(); ro.disconnect(); cancelAnimationFrame(frame); doll?.end(); theme.quiet(false) },
	})
	close.box.classList.add('media')
	close.box.dataset.view = 'edit'
	close.box.append(foot)
	stage.addEventListener('click', e => { if (view !== 'crop' && !box.contains(e.target)) toggleplay() })
	taking = f => { if (!job) { if (view !== 'edit') turn('edit'); PICTURE.test(f) && !(mode === 'video' && /\.gif$/i.test(f)) ? openPicture(f) : openVideo(f) } }
	wear()
	if (saved && !o.file) {
		await draw()
		if (item?.video && need) return
		const e = await run('Opening it', () => part ? call('look_edit', { name: o.name }) : call('lib_edit', { kind, id: item.id }))
		if (!e) return
		const c = e.info.crop
		was = c ? { x: c.x, y: c.y, width: c.width, height: c.height, fit: !!c.fit } : null
		if (e.video) {
			mode = e.video.url || e.info.type === 'youtube' ? 'youtube' : 'video'
			if (e.info.url) urlBox.input.value = e.info.url
			give(mode, { video: e.video, play: e.video.path, start: e.start, end: e.end, offset: e.offset, piece: e.piece, sound: !!e.info.sound && e.video.sound, crop: e.piece && side && !was?.fit ? null : was && { ...was } }, item?.name)
			if (e.piece && side && !was?.fit) was = null
		} else { mode = 'image'; give('image', { image: e.image, crop: was && { ...was } }, item?.name) }
		await draw()
		if (S()?.piece && mode === 'youtube') tell('Load = whole video')
	} else {
		await draw()
		if (o.file) PICTURE.test(o.file) ? openPicture(o.file) : openVideo(o.file)
	}
	return close
}
