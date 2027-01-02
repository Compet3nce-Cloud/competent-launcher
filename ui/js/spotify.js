// What plays in the Spotify app, over every page of the launcher. Windows itself tells it (src-tauri/src/spotify.rs): no sign-in, nothing
// goes onto the internet. Settings > General > Spotify overlay. Its settings are "spotify.…".
import { h, icon, call, fill, menu, oops } from './ui.js'
import * as store from './store.js'
import * as look from './look.js'
import { go } from './app.js'

const PLACES = { bottom_left: [0, 1], bottom_middle: [.5, 1], bottom_right: [1, 1], top_left: [0, 0], top_middle: [.5, 0], top_right: [1, 0] }
const STANDARD = { on: false, bar: true, closed: false, design: 'compact', opacity: 94, paused: true, place: 'bottom_left', size: 100, tint: true }
export const CHOICES = {
	design: [['card', 'Card'], ['compact', 'Compact'], ['mini', 'Mini']],
	place: [['bottom_left', 'Bottom left'], ['bottom_middle', 'Bottom middle'], ['bottom_right', 'Bottom right'], ['top_left', 'Top left'], ['top_middle', 'Top middle'], ['top_right', 'Top right']],
}
export const value = k => store.get('spotify.' + k, STANDARD[k])
export const change = c => store.set(Object.fromEntries(Object.entries(c).map(([k, v]) => ['spotify.' + k, v === STANDARD[k] ? null : v])))

// ---------- asking ----------

let now = null, heard = 0, timer, asking = false, song = '', cover = null, tries = 0
const visible = () => value('on') && !document.hidden
async function look_() {
	clearTimeout(timer)
	if (!visible()) return draw()
	if (!asking) {
		asking = true
		try {
			// a new song comes before its picture, so it is asked for a few times
			const n = await call('spotify_now', { cover: tries < 5 })
			const id = n?.title ? [n.title, n.artist, n.album].join('\n') : ''
			if (id !== song) { song = id; tries = 0; cover = null }
			else if (n && 'cover' in n) { tries++; if (n.cover) cover = { url: n.cover, colour: n.colour } }
			now = n
			heard = performance.now()
		} catch (e) { console.info('spotify: ' + e); now = null }
		asking = false
		draw()
	}
	clearTimeout(timer)
	if (visible()) timer = setTimeout(look_, now ? 1000 : 3000)
}
async function press(what, at) {
	if (what === 'toggle') { now.at = place_(); heard = performance.now(); now.playing = !now.playing; draw() }
	if (what === 'seek') { now.at = at; heard = performance.now(); draw() }
	try { await call('spotify_do', { what, at: at === undefined ? null : Math.round(at) }) } catch (e) { oops(e) }
	setTimeout(look_, 350)
}
const open = () => call('spotify_open').catch(oops)
/** Where the song is, in milliseconds. */
const place_ = () => !now ? 0 : Math.min(now.length || 0, now.at + (now.playing ? performance.now() - heard : 0))
const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

// ---------- the overlay ----------

let box, parts
function make() {
	const key = (ic, name, what, cls = '') => h('button', { type: 'button', class: cls, hint: name, 'aria-label': name, onclick: () => press(what) }, icon(ic))
	const p = parts = { cover: h('button.s-art', { type: 'button', hint: 'Open Spotify', 'aria-label': 'Open Spotify', onclick: open }), title: h('span.ell'), artist: h('small.ell'), prev: key('prev', 'The song before', 'prev'), main: key('pause', 'Pause', 'toggle', 'main'), next: key('next', 'The next song', 'next'), at: h('span'), end: h('span'), track: h('div.s-track', h('i')) }
	p.line = h('div.s-line', p.at, p.track, p.end)
	p.track.addEventListener('click', e => { if (!now?.length || !now.seek) return; const r = p.track.getBoundingClientRect(); press('seek', (e.clientX - r.left) / r.width * now.length) })
	box = h('div', { id: 'spotify', role: 'group', 'aria-label': 'Spotify', oncontextmenu: e => { e.preventDefault(); menu(e, [
		{ text: 'Open Spotify', icon: 'link', do: open }, { text: 'Settings', icon: 'gear', do: () => go('settings', 'spotify') }, null,
		...CHOICES.design.map(([v, text]) => ({ text, on: value('design') === v, do: () => change({ design: v }) })), null,
		{ text: 'Turn off', icon: 'x', do: () => change({ on: false }) }]) } }, p.cover, h('div.s-text', p.title, p.artist), h('div.s-keys', p.prev, p.main, p.next), p.line)
	drag()
}
/** What is shown is only written when it is something else. */
const put = (e, k, v) => { if (e[k] !== v) e[k] = v }
function draw() {
	const shut = !now?.title, there = value('on') && (shut ? value('closed') : now.playing || value('paused'))
	if (!there) { if (box?.isConnected) { box.remove(); room() } return }
	if (!box) make()
	const p = parts, pic = shut ? '' : cover?.url || ''
	box.classList.toggle('shut', shut)
	box.dataset.design = value('design')
	if (p.cover.dataset.url !== pic) { p.cover.dataset.url = pic; fill(p.cover, pic ? h('img', { src: pic, alt: '' }) : icon('music')) }
	put(p.title, 'textContent', shut ? now ? 'Nothing plays' : 'Open Spotify' : now.title)
	put(p.artist, 'textContent', shut ? 'Spotify' : now.artist || '')
	p.title.title = shut ? '' : now.title
	p.artist.title = shut ? '' : [now.artist, now.album].filter(Boolean).join(', ')
	const sign = now?.playing ? 'pause' : 'play'
	if (p.main.dataset.sign !== sign) { p.main.dataset.sign = sign; fill(p.main, icon(sign)); p.main.dataset.hint = now?.playing ? 'Pause' : 'Play'; p.main.setAttribute('aria-label', p.main.dataset.hint) }
	p.prev.disabled = !now?.prev
	p.next.disabled = !now?.next
	p.line.hidden = !value('bar') || !now?.length
	if (now?.length) { const at = place_(); p.track.style.setProperty('--at', at / now.length); put(p.at, 'textContent', clock(at)); put(p.end, 'textContent', clock(now.length)) }
	const tint = value('tint') && !shut && cover?.colour
	if (tint) { box.dataset.tint = ''; box.style.setProperty('--tone', '#' + tint) } else { delete box.dataset.tint; box.style.removeProperty('--tone') }
	box.style.setProperty('--k', value('size') / 100)
	box.style.setProperty('--see', value('opacity') / 100)
	if (!box.isConnected) { box.classList.remove('glides2'); document.body.append(box) }
	stand()
}

// ---------- where it stands ----------

const GAP = 14
/** Where it was dragged to, or one of the six places: both are parts of the room there is, 0 to 1. */
const spot = () => { const o = value('own'); return Array.isArray(o) && o.length === 2 && o.every(x => x >= 0 && x <= 1) ? { at: o, own: true } : { at: PLACES[value('place')] || PLACES.bottom_left } }
/** The part of the window it can be in: the page, without the navigation and the title. */
function area() {
	const m = document.getElementById('main').getBoundingClientRect(), bar = document.getElementById('bar'), b = bar.getBoundingClientRect(), w = document.getElementById('windowbuttons').getBoundingClientRect()
	const head = getComputedStyle(bar).position === 'fixed' || !bar.offsetParent ? 0 : b.bottom
	return { top: Math.max(m.top, head), l: m.left + GAP, t: Math.max(m.top, head, w.bottom) + GAP * .6, r: m.right - GAP, b: m.bottom - GAP }
}
let tight = new Map(), check
function stand() {
	if (!box?.isConnected || box.classList.contains('held')) return
	const a = area(), w = box.offsetWidth, hh = box.offsetHeight, { at: [fx, fy], own } = spot()
	let bottom = a.b
	// the speaker of a theme with music keeps its corner
	const knob = document.getElementById('speaker')
	if (knob && !own && fx > .8 && fy > .8) bottom = Math.min(bottom, knob.getBoundingClientRect().top - 6)
	// so does a navigation that floats over the page
	const nav = document.documentElement.dataset.frame === 'float' && document.getElementById('side').getBoundingClientRect()
	if (nav && !own && fy > .8 && a.l + (a.r - a.l - w) * fx < nav.right + 8 && a.l + (a.r - a.l - w) * fx + w > nav.left - 8) bottom = Math.min(bottom, nav.top - 8)
	const x = Math.round(a.l + Math.max(0, a.r - a.l - w) * fx), y = Math.round(a.t + Math.max(0, bottom - a.t - hh) * fy)
	put(box.style, 'left', x + 'px')
	put(box.style, 'top', y + 'px')
	const home = document.body.classList.contains('home'), id = [look.value('menuLayout'), look.value('own.nav'), innerWidth, innerHeight, w, hh, fx, fy].join()
	const edge = fy > .85 ? 'bottom' : fy < .15 ? 'top' : ''
	// a start page makes room only where something of it would be under the overlay; a place picked by hand counts as wanted
	room(!edge || home && (own || !tight.get(id)) ? '' : edge, edge === 'bottom' ? document.getElementById('main').getBoundingClientRect().bottom - y + 8 : y + hh + 8 - a.top)
	const t = look.value('own.toastPlace'), side = fx > .8 ? 'right' : fx < .2 ? 'left' : 'middle'
	if (t === `${edge}_${side}`) document.body.dataset.spottoast = ''; else delete document.body.dataset.spottoast
	if (home && !own && !tight.get(id)) { clearTimeout(check); check = setTimeout(() => { if (box.isConnected && document.body.classList.contains('home') && covers()) { tight.set(id, true); stand() } }, 60) }
	if (!box.classList.contains('glides2')) requestAnimationFrame(() => box.classList.add('glides2'))
}
/** Keeps a strip of the page free. */
function room(edge = '', size = 0) {
	const d = document.body.dataset
	if (edge) { d.spot = edge; document.body.style.setProperty('--spot', Math.round(size) + 'px') } else { delete d.spot; document.body.style.setProperty('--spot', box?.isConnected ? box.offsetHeight + 8 + 'px' : '0px'); if (!box?.isConnected) delete d.spottoast }
}
/** Whether something of the start page is under it. */
function covers() {
	const b = box.getBoundingClientRect()
	for (const e of document.querySelectorAll('.scene *')) {
		// what can be pressed, and every word
		if (!e.matches('button, [role=button], .field, .p-card, .biglogo') && ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue
		const r = e.getBoundingClientRect()
		if (r.width && r.height && r.left < b.right + 4 && r.right > b.left - 4 && r.top < b.bottom + 4 && r.bottom > b.top - 4 && !e.closest('.far, .mirror, .mctip') && getComputedStyle(e).visibility !== 'hidden') return true
	}
	return false
}
/** It is pulled by anything of it; near an edge or the middle it snaps there. */
function drag() {
	let from
	box.addEventListener('pointerdown', e => { if (!e.button && !e.target.closest('.s-track')) { const r = box.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId } } })
	addEventListener('pointermove', e => {
		if (!from || e.pointerId !== from.id) return
		if (!from.on) { if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return; from.on = true; box.classList.add('held'); box.setPointerCapture(from.id) }
		const a = area(), W = Math.max(1, a.r - a.l - box.offsetWidth), H = Math.max(1, a.b - a.t - box.offsetHeight)
		const snap = (v, size) => { for (const s of [0, .5, 1]) if (Math.abs(v - s) * size < 16) return s; return Math.min(1, Math.max(0, v)) }
		from.at = [snap((e.clientX - from.dx - a.l) / W, W), snap((e.clientY - from.dy - a.t) / H, H)]
		box.style.left = a.l + W * from.at[0] + 'px'
		box.style.top = a.t + H * from.at[1] + 'px'
	})
	const end = () => {
		if (!from) return
		const { on, at } = from
		from = null
		if (!on) return
		box.classList.remove('held')
		// what it was pulled by is not pressed
		addEventListener('click', stop, { capture: true, once: true })
		setTimeout(() => removeEventListener('click', stop, true))
		const named = Object.entries(PLACES).find(([, p]) => p[0] === at[0] && p[1] === at[1])
		change(named ? { place: named[0], own: null } : { own: at.map(x => +x.toFixed(4)) })
	}
	const stop = e => { e.stopPropagation(); e.preventDefault() }
	addEventListener('pointerup', end)
	addEventListener('pointercancel', end)
}

export function start() {
	store.on('settings', c => {
		if (!Object.keys(c).some(k => k.startsWith('spotify.'))) return
		if ('spotify.place' in c && !('spotify.own' in c) && store.get('spotify.own')) store.set({ 'spotify.own': null })
		if ('spotify.on' in c) look_(); else draw()
	})
	for (const w of ['page', 'look', 'instances', 'picked', 'jobs']) store.on(w, () => requestAnimationFrame(stand))
	addEventListener('resize', () => { box?.classList.remove('glides2'); stand() })
	document.addEventListener('visibilitychange', look_)
	look_()
}
