// Every kind of button answers the mouse and the keyboard: it comes closer under the mouse, sinks when it is pressed and springs back,
// its symbol with it, and the buttons beside it make room. In a row or list one light goes from button to button. This is the
// ground (setting own.react); the effects picked for “Under the mouse” and “When clicked” (motion.js, motion.css) come on top of it.
import * as motion from './motion.js'

const el = document.documentElement
const WHAT = 'button, summary, [role=button], .inst, .proj, .hero, .lead .pic'
/** Rows and lists in which the light goes from one to the next; their buttons keep their size, so that they never touch. */
const ROWS = '#nav, .seg, .gearlist, .menu > div, #spotify .s-keys'
/** far: how far things go, soft: how long they swing. */
const LEVEL = { subtle: { far: .5, soft: 1.25, room: 0, light: 0 }, normal: { far: 1, soft: 1, room: 2, light: .2 }, lively: { far: 1.8, soft: .68, room: 3.5, light: .32 } }
const level = () => motion.still() ? null : LEVEL[el.dataset.xreact || 'normal']
const strength = () => parseFloat(el.style.getPropertyValue('--s')) || 1
const off = b => b.disabled || b.getAttribute('aria-disabled') === 'true'
const clickable = t => { const b = t?.closest?.(WHAT); return b && !off(b) ? b : null }
/** What is picked under “Under the mouse” already moves buttons and cards. */
const picked = b => b.classList.contains('mv') && el.dataset.hover && el.dataset.hover !== 'none'

// ---------- springs: they go on from where they are, whatever comes in between ----------

const things = new Map() // element: {s, x, y: [where, how fast, where to], stiff, damp}
let frame, last
function spring(e, to, stiff, damp) {
	let t = things.get(e)
	if (!t) {
		if (!('s' in to && to.s !== 1 || to.x || to.y)) return
		things.set(e, t = { s: [1, 0, 1], x: [0, 0, 0], y: [0, 0, 0] })
		e.classList.add('rx')
	}
	for (const k in to) t[k][2] = to[k]
	t.stiff = stiff; t.damp = damp
	if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) }
}
function done(e) { things.delete(e); e.classList.remove('rx'); e.style.scale = e.style.translate = '' }
function tick(now) {
	const gone = motion.still()
	// the same at any number of frames, and no jump after a pause
	let dt = Math.min(.05, Math.max(0, now - last) / 1000) / motion.time(), moving = false
	last = now
	const n = Math.max(1, Math.ceil(dt / .004)); dt /= n
	for (const [e, t] of things) {
		if (gone || !e.isConnected) { done(e); continue }
		let rest = true
		for (const k of ['s', 'x', 'y']) {
			const v = t[k], fine = k === 's' ? .0004 : .03
			for (let i = 0; i < n; i++) { v[1] += ((v[2] - v[0]) * t.stiff - v[1] * t.damp) * dt; v[0] += v[1] * dt }
			if (Math.abs(v[2] - v[0]) < fine && Math.abs(v[1]) < fine * 20) { v[0] = v[2]; v[1] = 0 } else rest = false
		}
		if (rest && t.s[0] === 1 && !t.x[0] && !t.y[0]) { done(e); continue }
		if (!rest || !t.rest) { e.style.scale = t.s[0].toFixed(4); e.style.translate = t.x[0] || t.y[0] ? `${t.x[0].toFixed(2)}px ${t.y[0].toFixed(2)}px` : '' }
		t.rest = rest
		if (!rest) moving = true
	}
	frame = moving ? requestAnimationFrame(tick) : 0
}

// ---------- what each one does ----------

const over = new Set()
let down, focused
/** How much room there is around it before something cuts it off. */
function room(b) {
	const r = b.getBoundingClientRect()
	let least = 9
	for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) {
		if (getComputedStyle(p).overflow === 'visible') continue
		const q = p.getBoundingClientRect()
		least = Math.min(least, r.left - q.left, q.right - r.right, r.top - q.top, q.bottom - r.bottom)
	}
	return Math.max(0, least)
}
/** Its symbol; where a button fills the whole width and can't grow, its picture. */
const symbol = b => b.querySelector(':scope > svg') || (b._room < 1 ? b.querySelector(':scope > :is(.art, .pic, .head, img)') : null)
function beside(b) {
	const r = b.getBoundingClientRect(), l = []
	for (const n of [b.previousElementSibling, b.nextElementSibling]) {
		if (!n || n.matches('.cover, .planet') || !n.matches(WHAT) || picked(n)) continue
		const q = n.getBoundingClientRect(), side = Math.min(r.bottom, q.bottom) > Math.max(r.top, q.top), under = Math.min(r.right, q.right) > Math.max(r.left, q.left)
		if (side !== under) l.push([n, side ? { x: Math.sign(q.left - r.left), y: 0 } : { x: 0, y: Math.sign(q.top - r.top) }])
	}
	return l
}
/** Where b has to go now. how: 'over', 'down' or 'up' (let go). */
function pose(b, how) {
	const L = level()
	if (!L) return
	const s = strength() * L.far, big = Math.max(b.offsetWidth, b.offsetHeight, 1), here = over.has(b) || focused === b, pressed = down?.b === b
	const [stiff, damp] = how === 'down' ? [1700, 62] : how === 'up' ? [560, 21 * L.soft] : [430, 31 * L.soft]
	const row = b.closest(ROWS)
	if (here && b._room === undefined) { b._room = row || b.matches('.cover') ? 0 : room(b); b._beside = row || !L.room ? [] : beside(b); b._symbol = symbol(b) }
	if (!picked(b)) {
		const more = here && b._room ? Math.min(.09, 5 * s / big, 2 * b._room / big) : 0
		const less = pressed && !['push', 'bounce'].includes(el.dataset.press) ? Math.min(.12, 5.5 * s / big) + more : 0
		spring(b, { s: 1 + more - less }, stiff, damp)
	}
	const i = b._symbol || symbol(b)
	if (i) { const k = Math.min(.12, 6 / Math.max(i.clientWidth, 1)) * Math.min(1.8, s); spring(i, { s: pressed ? 1 - .8 * k : here ? 1 + k : 1 }, stiff, damp) }
	// those beside it make room, and come back while it is down
	for (const [n, d] of b._beside || []) if (!over.has(n) || n === b) { const k = here ? L.room * Math.min(1.5, strength()) * (pressed ? -.4 : 1) : 0; spring(n, { x: d.x * k, y: d.y * k }, stiff, damp) }
	if (!here) b._room = b._beside = b._symbol = undefined
}

// ---------- the light in rows ----------

function light(b) {
	const row = b.closest(ROWS)
	if (!row || b.parentNode !== row || !level()) return
	let g = row._light
	if (!g || g.parentNode !== row) { g = row._light = document.createElement('i'); g.className = 'hv'; row.prepend(g); row.classList.add('hovers') }
	const fresh = !g.classList.contains('on')
	clearTimeout(row._dark)
	if (fresh) g.style.transition = 'none'
	Object.assign(g.style, { left: b.offsetLeft + 'px', top: b.offsetTop + 'px', width: b.offsetWidth + 'px', height: b.offsetHeight + 'px', borderRadius: getComputedStyle(b).borderRadius })
	if (fresh) { void g.offsetWidth; g.style.transition = '' }
	g.classList.add('on')
}
/** It waits a moment, for the next button. */
function dark(b) {
	const row = b.closest(ROWS), g = row?._light
	if (!g) return
	clearTimeout(row._dark)
	row._dark = setTimeout(() => g.classList.remove('on'), 60)
}

// ---------- mouse and keyboard ----------

function enter(t) {
	const now = new Set()
	for (let b = t?.closest?.(WHAT); b; b = b.parentElement?.closest(WHAT)) if (!off(b)) now.add(b)
	const left = [...over].filter(b => !now.has(b)), came = [...now].filter(b => !over.has(b))
	for (const b of left) over.delete(b)
	for (const b of came) over.add(b)
	for (const b of left) { pose(b, 'over'); dark(b) }
	for (const b of came) { pose(b, 'over'); light(b) }
}
addEventListener('pointerover', e => { if (e.pointerType !== 'touch') enter(e.target) })
document.documentElement.addEventListener('pointerleave', () => enter(null))
addEventListener('blur', () => { enter(null); up() })

function press(b, x, y) {
	up(true)
	const L = level(), how = el.dataset.press
	down = { b, at: performance.now(), box: b.getBoundingClientRect() }
	if (!L) return b.classList.contains('mv') && motion.press(b, x, y)
	pose(b, 'down')
	if (how && how !== 'none') return motion.press(b, x, y)
	if (picked(b)) motion.press(b, x, y, 'push')
	if (L.light && !b.matches('.cover, .planet, .sw')) motion.press(b, x, y, 'ripple', L.light)
}
/** A short click is seen too: it stays down for a moment. */
function up(now) {
	const d = down
	if (!d || d.up) { if (now && d) { clearTimeout(d.up); end(d) } return }
	if (now) return end(d)
	d.up = setTimeout(end, Math.max(0, 75 * motion.time() - (performance.now() - d.at)), d)
}
function end(d) {
	if (down === d) down = null
	if (off(d.b)) over.delete(d.b)
	pose(d.b, 'up')
}
addEventListener('pointerdown', e => { const b = clickable(e.target); if (b && !e.button) press(b, e.clientX, e.clientY) })
addEventListener('pointerup', e => {
	const d = down
	up()
	// it was pressed at its edge, and shrank away from under the mouse: that is a click all the same
	if (!d || d.key || !d.b.isConnected || off(d.b) || d.b.contains(e.target)) return
	const r = d.box
	if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return
	const edge = c => { if (!c.isTrusted) return; c.stopImmediatePropagation(); c.preventDefault(); d.b.click() }
	addEventListener('click', edge, { capture: true, once: true })
	setTimeout(() => removeEventListener('click', edge, true))
}, true)
addEventListener('pointercancel', () => up(), true)

addEventListener('keydown', e => {
	if (e.repeat || !['Enter', ' '].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return
	const b = clickable(e.target)
	if (!b || b !== e.target) return
	const r = b.getBoundingClientRect()
	press(b, r.left + r.width / 2, r.top + r.height / 2)
	down.key = true
}, true)
addEventListener('keyup', e => { if (down?.key && ['Enter', ' '].includes(e.key)) up() }, true)
addEventListener('focusin', e => {
	const was = focused, b = e.target.matches(':focus-visible') ? clickable(e.target) : null
	focused = b === e.target ? b : null
	if (was && was !== focused) { pose(was, 'over'); if (!over.has(was)) dark(was) }
	if (focused) { pose(focused, 'over'); light(focused) }
})
addEventListener('focusout', () => { const was = focused; focused = null; if (was) { pose(was, 'over'); if (!over.has(was)) dark(was) } })
