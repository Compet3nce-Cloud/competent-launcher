// Small building blocks: elements, icons, switches, sliders, menus, dialogs.
import * as sound from './sound.js'
import * as motion from './motion.js'
import './react.js'

const T = window.__TAURI__
export const call = (cmd, args) => T.core.invoke(cmd, args)
export const listen = (event, f) => T.event.listen(event, e => f(e.payload))
/** The address of a file on the computer for <img>, <video> and <audio>; the time makes a changed file load again. */
export const src = (path, time) => path ? T.core.convertFileSrc(path) + (time ? '?' + time : '') : ''

// ---------- elements ----------

/** h('div.card.big', {onclick, title...}, children...). Text is always text, never HTML. */
export function h(what, props, ...kids) {
	if (props === null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = {} }
	const [tag, ...cls] = what.split('.')
	const e = document.createElement(tag || 'div')
	if (cls.length) e.className = cls.join(' ')
	for (const [k, v] of Object.entries(props)) {
		if (v === undefined || v === null || v === false) continue
		if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
		else if (k === 'class') e.className += ' ' + v
		else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x)
		else if (k === 'hint') e.dataset.hint = v
		else if (k === 'data') Object.assign(e.dataset, v)
		else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v
		else if (k === 'value') e.value = v
		else e.setAttribute(k, v === true ? '' : v)
	}
	add(e, kids)
	return e
}
function add(e, kids) { for (const k of kids) { if (k === null || k === undefined || k === false || k === '') continue; Array.isArray(k) ? add(e, k) : e.append(k) } }
export function fill(e, ...kids) { e.replaceChildren(); add(e, kids); return e }

const P = {
	back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', check: 'M4 12.5l5 5L20 6.5', x: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
	search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5L21 21', dots: 'M4.5 12h1M11.5 12h1M18.5 12h1', box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
	compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15.5 8.5l-2 5-5 2 2-5z', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.5 9h.01', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4',
	gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8', shirt: 'M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0',
	palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.6-2.2-.5-1.6.4-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10M7.5 12h.01M9.5 8h.01M14 7.5h.01', folder: 'M3 6h6l2 2.5h10V19H3z', trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
	pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14', refresh: 'M19 8a8 8 0 1 0 1 6M20 4v5h-5',
	info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5M12 8h.01', warn: 'M12 4L2.5 20h19zM12 10v4M12 17h.01', sound: 'M4 9.5v5h4l5 4v-13l-5 4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11', mute: 'M4 9.5v5h4l5 4v-13l-5 4zM17 9.5l5 5M22 9.5l-5 5',
	world: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', server: 'M4 4h16v6H4zM4 14h16v6H4zM7.5 7h.01M7.5 17h.01', file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
	shield: 'M12 3l7 2.5V12c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V5.5z', cape: 'M7 3h10l3 17c-3 1.5-5 1.5-8 0-3 1.5-5 1.5-8 0zM7 3l5 3 5-3', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 21c0-4 3-6.5 7.5-6.5s7.5 2.5 7.5 6.5', phone: 'M7 3h10v18H7zM11 18h2',
	puzzle: 'M4 9h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4h-4.5a2 2 0 1 0-4 0H4z', layers: 'M12 4l9 4.5-9 4.5-9-4.5zM3 13l9 4.5 9-4.5', sparkle: 'M12 3l2 6.5L20.5 12 14 14l-2 7-2-7-6.5-2L10 9.5z', data: 'M5 6c0-4 14-4 14 0v12c0 4-14 4-14 0zM5 6c0 4 14 4 14 0M5 12c0 4 14 4 14 0',
	music: 'M9 18V5l11-2v12.5M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 15.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2', link: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', camera: 'M4 7h4l1.5-2.5h5L16 7h4v12H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', crop: 'M7 3v14h14M3 7h14v14', wand: 'M4 20L15 9M17 4v4M15 6h4M20 11v3M18.5 12.5h3M9 4v2M8 5h2', max: 'M5 5h14v14H5z', chat: 'M4 5h16v11H9l-5 4z', keys: 'M3 6h18v12H3zM7 10h.01M12 10h.01M17 10h.01M7 14h10', swatch: 'M4 4h7v16H7.5a3.5 3.5 0 0 1-3.5-3.5zM11 9l4-4 5 5-9 9M14 20h6v-6M7.5 16.5h.01', window: 'M3 5h18v14H3zM3 9h18', type: 'M5 6V4h14v2M12 4v16M9 20h6', button: 'M3 8h18v8H3zM8 12h8', cursor: 'M5 3l14 8-6 1.8L10 19z', undo: 'M8 5L3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3',
}
const FULL = { play: 'M7 4.5v15l13-7.5z', stop: 'M6 6h12v12H6z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z', prev: 'M6 5h2.6v14H6zM19 5v14l-9.5-7z', next: 'M15.4 5H18v14h-2.6zM5 5v14l9.500-7z', star: 'M12 2.8l2.9 6 6.5.900-4.7 4.6 1.1 6.5L12 17.7l-5.8 3.1 1.1-6.5L2.6 9.7l6.5-.9z' }
/** Symbols that are only a stroke: there is nothing to fill in. */
const LINES = new Set(['back', 'forward', 'up', 'down', 'check', 'x', 'plus', 'minus', 'dots', 'sliders', 'type', 'undo', 'refresh', 'link', 'crop', 'wand', 'download', 'upload'])
const NS = 'http://www.w3.org/2000/svg'
export function icon(name) {
	const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path')
	s.setAttribute('viewBox', '0 0 24 24')
	s.setAttribute('class', FULL[name] ? 'i full' : LINES.has(name) ? 'i stroke' : 'i')
	s.setAttribute('aria-hidden', 'true')
	p.setAttribute('d', FULL[name] || P[name] || P.info)
	s.append(p)
	return s
}

// ---------- controls ----------

/** What a button is drawn on: a thing of its own, so that a cut shape can glow around its edge. */
export const face = () => h('i.face')

/** btn({icon, text, kind: 'accent danger bare small', hint, off}, onclick) */
export function btn(o, f) {
	const e = h('button.btn.mv', { type: 'button', class: (o.kind || '') + (o.text ? '' : ' square'), disabled: !!o.off, hint: o.hint, 'aria-label': o.text ? null : o.hint }, face(), o.icon && icon(o.icon), o.text && h('span', o.text))
	if (f) e.addEventListener('click', async ev => {
		ev.stopPropagation()
		const r = f(ev)
		// a button that is working can't be pressed again
		if (r instanceof Promise) { e.disabled = true; try { await r } catch (x) { oops(x) } finally { e.disabled = !!o.off } }
	})
	return e
}

export function toggle(on, f, o = {}) {
	const e = h('button.sw', { type: 'button', role: 'switch', class: on ? 'on' : '', disabled: !!o.off, 'aria-checked': String(!!on), 'aria-label': o.label }, h('i'))
	e.addEventListener('click', async ev => {
		ev.stopPropagation()
		const now = !e.classList.contains('on')
		const set = v => { motion.flip(e, () => { e.classList.toggle('on', v); e.setAttribute('aria-checked', String(v)) }) }
		set(now)
		sound.play(now ? 'on' : 'off')
		try { await f(now) } catch (x) { set(!now); oops(x) }
	})
	return e
}

/** A slider in real steps. The mouse wheel does nothing to it. live is called while it moves, done at the end. */
export function slider({ min, max, step = 1, value, unit = '', live, done, label }) {
	const i = h('i'), v = h('span.v'), t = h('div.track', { tabindex: 0, role: 'slider', 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max }, i)
	const e = h('div.slider', t, v)
	const show = () => { const k = (value - min) / (max - min); t.style.setProperty('--k', k); t.style.setProperty('--at', k * 100 + '%'); v.textContent = value + unit; t.setAttribute('aria-valuenow', value) }
	const to = x => { const n = Math.min(max, Math.max(min, Math.round((x - min) / step) * step + min)); const y = +n.toFixed(4); if (y === value) return; value = y; show(); sound.play('slider'); live?.(value) }
	const at = ev => { const r = t.getBoundingClientRect(), k = i.offsetWidth; to(min + (ev.clientX - r.left - k / 2) / (r.width - k) * (max - min)) }
	t.addEventListener('pointerdown', ev => { if (ev.button) return; t.setPointerCapture(ev.pointerId); at(ev); t.onpointermove = at })
	const end = () => { if (t.onpointermove) { t.onpointermove = null; done?.(value) } }
	t.addEventListener('pointerup', end)
	t.addEventListener('pointercancel', end)
	t.addEventListener('keydown', ev => {
		const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 }[ev.key]
		if (d) { ev.preventDefault(); to(value + d * step); done?.(value) }
	})
	show()
	e.set = x => { value = x; show() }
	return e
}

/** Marks the chosen one of a row of buttons, and glides to the next as in the client. box keeps its buttons; the marker is drawn under them. */
export function glide(box) {
	const g = h('i.gl')
	let first = true, was
	const place = () => {
		const on = box.querySelector(':scope > button.on')
		if (!on || !on.offsetParent) { g.style.opacity = 0; first = true; return }
		const at = [on.offsetLeft, on.offsetTop, on.offsetWidth, on.offsetHeight].join()
		if (at === was && !first) return
		// where it was before the window got another size is not a place to glide from
		g.style.transition = first || was === undefined ? 'none' : ''
		was = at
		Object.assign(g.style, { opacity: 1, left: on.offsetLeft + 'px', top: on.offsetTop + 'px', width: on.offsetWidth + 'px', height: on.offsetHeight + 'px' })
		if (first) { void g.offsetWidth; first = false }
		box.classList.add('glides')
	}
	const ro = new ResizeObserver(() => { first = true; place() })
	ro.observe(box)
	box.prepend(g)
	return place
}

/** One of a few: list = [[value, text, icon?, off?]] */
export function segments(list, value, f, o = {}) {
	const e = h('div.seg.p-field', { class: o.wide ? 'wide' : '', role: 'radiogroup', 'aria-label': o.label })
	const l = list.map(([v, text, ic, off]) => h('button', { type: 'button', role: 'radio', disabled: !!off, hint: typeof off === 'string' ? off : o.icons ? text : null, 'aria-label': o.icons ? text : null, onclick: () => { if (v === value) return; e.set(v); f(v) } }, ic && icon(ic), !o.icons && text))
	e.append(...l)
	const mark = glide(e)
	e.set = v => { value = v; l.forEach((b, i) => { const on = list[i][0] === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)) }); mark() }
	e.set(value)
	return e
}

/** One of many: ‹ value ›, as in the client. The arrows go to the next one, the value opens the list. list: [[value, text, small?, off?]] or a function that gives it (may be a promise). */
export function choose(list, value, f, o = {}) {
	const text = h('span'), open = h('button.v', { type: 'button', disabled: !!o.off, 'aria-label': o.label }, text)
	const steps = Array.isArray(list) && list.length > 1 && !o.plain
	const e = h('div.pick.p-field', { class: o.off ? 'off' : '' }, open)
	const show = l => { const x = Array.isArray(l) && l.find(x => x[0] === value); text.textContent = x ? x[1] : o.text || (value === '' || value === undefined ? o.empty || '' : String(value)) }
	const to = (v, l) => { value = v; show(l); f(v) }
	const step = d => { const l = list.filter(x => !x[3]), i = l.findIndex(x => x[0] === value); to(l[(i + d + l.length) % l.length][0], list) }
	if (steps) { const arrow = (ic, d, hint) => h('button.st', { type: 'button', tabindex: -1, disabled: !!o.off, 'aria-label': hint, onclick: ev => { ev.stopPropagation(); step(d) } }, icon(ic)); open.before(arrow('back', -1, 'The one before')); open.after(arrow('forward', 1, 'The next one')) } else e.classList.add('list')
	show(list)
	open.addEventListener('click', async ev => {
		ev.stopPropagation()
		const l = typeof list === 'function' ? await list() : list
		menu(e, l.map(([v, t, small, off]) => ({ text: t, small, on: v === value, off, do: () => to(v, l), peek: o.peek && (() => { if (e.isConnected) o.peek(v) }) })), { find: l.length > 12, end: o.peek && (() => o.peek()) })
	})
	open.addEventListener('keydown', ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d && steps) { ev.preventDefault(); step(d) } })
	e.set = (v, l) => { value = v; if (l) list = l; show(list) }
	return e
}

/** field({icon, value, placeholder, live, done}) */
export function field(o) {
	const i = h(o.lines ? 'textarea' : 'input', { type: o.lines ? null : o.type || 'text', placeholder: o.placeholder, maxlength: o.max || 200, spellcheck: 'false', rows: o.lines, 'aria-label': o.label || o.placeholder })
	i.value = o.value ?? ''
	const e = h('div.field.p-field', o.icon && icon(o.icon), i, o.end)
	let t
	if (o.live) i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => o.live(i.value), o.wait ?? 0) })
	if (o.done) i.addEventListener('change', () => o.done(i.value))
	if (o.enter) i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(t); o.enter(i.value) } })
	e.addEventListener('pointerdown', ev => { if (ev.target !== i && !ev.target.closest('button')) { ev.preventDefault(); i.focus() } })
	e.input = i
	return e
}

/** A setting: name, what it does, and its control at the right. */
export const row = (name, small, ...right) => h('div.row.p-card', h('div.t', h('span', name), small && h('small', small)), ...right)
addEventListener('click', e => {
	const r = e.target.closest?.('.row')
	if (!r || e.target.closest('button, input, textarea, a, .slider, .pick, .seg, .field')) return
	const all = [...r.querySelectorAll('.sw, .pick > .v, .swatch')]
	if (all.length === 1 && !all[0].disabled) all[0].click()
})
export const rows = (...l) => h('div.rows', ...l)
export const title = (text, ic, ...right) => h('h2', ic && icon(ic), text, ...right)
export const empty = (ic, text, ...more) => h('div.empty', icon(ic), h('p', text), ...more)
export const wait = text => h('div.empty', h('div.spin'), text && h('p', text))
export const picture = (path, time, ic = 'box', pix) => h('div.pic', { class: path ? 'drawn' : '' }, path ? h('img', { src: /^(https:|data:)/.test(path) ? path : src(path, time), loading: 'lazy', decoding: 'async', class: pix ? 'pix' : '', onerror: e => { e.target.parentNode?.classList.remove('drawn'); e.target.replaceWith(icon(ic)) } }) : icon(ic))

// ---------- above the page ----------

const layers = () => document.getElementById('layers')
let openMenu

export function closeMenu() { const m = openMenu; openMenu = null; if (m) { ghost(m); m.end?.() } }
/** Takes something away that is above the page: it fades for a moment, and nothing can be clicked on it any more. */
export function ghost(e) {
	if (!e.isConnected) return
	if (motion.still()) return e.remove()
	e.classList.add('ghost')
	e.inert = true
	setTimeout(() => e.remove(), 130 * motion.time())
}

/** items: {text, icon, small, on, off, danger, do, peek} or null for a line. at: an element, or a mouse event. peek(true) is called while a line is under the mouse or has the keyboard, and o.end() when none is or the menu closes. */
export function menu(at, items, o = {}) {
	closeMenu()
	const e = h('div.menu', { role: 'menu' })
	e.end = o.end
	const list = h('div', { onpointerleave: o.end })
	const shown = []
	const draw = word => {
		shown.length = 0
		fill(list, items.map(x => {
			if (!x) return word ? null : h('hr')
			if (word && !x.text.toLowerCase().includes(word)) return null
			const b = h('button', { type: 'button', role: 'menuitem', class: (x.on ? 'on ' : '') + (x.danger ? 'danger' : ''), disabled: !!x.off, hint: typeof x.off === 'string' ? x.off : null, onpointerenter: x.off ? null : x.peek, onfocus: x.off ? null : x.peek, onclick: async () => { closeMenu(); try { await x.do?.() } catch (err) { oops(err) } } }, x.icon && icon(x.icon), x.text, x.small && h('small', x.small))
			if (!x.off) shown.push(b)
			return b
		}))
	}
	draw('')
	if (o.find) e.append(field({ icon: 'search', placeholder: 'Search', live: w => draw(w.toLowerCase().trim()), enter: () => shown[0]?.click() }))
	e.append(list)
	e.addEventListener('keydown', ev => {
		if (ev.key === 'Escape') { ev.stopPropagation(); closeMenu(); if (at instanceof Element) at.focus() }
		const d = { ArrowDown: 1, ArrowUp: -1 }[ev.key]
		if (d && shown.length) { ev.preventDefault(); const i = shown.indexOf(document.activeElement); shown[(i + d + shown.length) % shown.length].focus() }
	})
	layers().append(e)
	openMenu = e
	const m = e.getBoundingClientRect(), r = at instanceof Element ? at.getBoundingClientRect() : { left: at.clientX, right: at.clientX, top: at.clientY, bottom: at.clientY }
	if (at instanceof Element) e.style.minWidth = Math.min(r.width, 420) + 'px'
	const w = Math.max(m.width, at instanceof Element ? Math.min(r.width, 420) : 0)
	e.style.left = Math.max(6, Math.min(o.right ? r.right - w : r.left, innerWidth - w - 6)) + 'px'
	e.style.top = (r.bottom + m.height + 8 > innerHeight && r.top - m.height - 4 > 0 ? r.top - m.height - 3 : Math.min(r.bottom + 3, Math.max(6, innerHeight - m.height - 6))) + 'px'
	;(o.find ? e.querySelector('input') : shown.find(b => b.classList.contains('on')) || shown[0])?.focus({ preventScroll: !!o.find })
	if (!o.find) e.querySelector('button.on')?.scrollIntoView({ block: 'center' })
	return e
}
addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target)) { closeMenu() } }, true)
addEventListener('blur', closeMenu)
addEventListener('resize', closeMenu)

/** dialog({title, icon, wide, body, buttons: [{text, kind, do}], onclose, escape() true keeps it open, enter(event) in a field}) -> close(). do may return false to keep it open. */
export function dialog(o) {
	const veil = h('div.veil')
	const before = document.activeElement
	const close = () => { if (!veil.isConnected || veil.classList.contains('ghost')) return; ghost(veil); removeEventListener('keydown', key); o.onclose?.(); before?.focus?.() }
	const top = () => [...layers().querySelectorAll('.veil:not(.ghost)')].pop() === veil
	const key = ev => {
		if (!top() || openMenu) return
		if (ev.key === 'Escape') { ev.preventDefault(); if (!o.escape?.()) close() }
		if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { if (o.enter) return o.enter(ev); const b = veil.querySelector('footer .btn.accent'); if (b && !b.disabled) b.click() }
		if (ev.key === 'Tab') {
			const l = [...veil.querySelectorAll('button, input, textarea, [tabindex="0"]')].filter(x => !x.disabled && x.offsetParent)
			if (!l.length) return
			const i = l.indexOf(document.activeElement)
			if (i < 0 || (ev.shiftKey ? i === 0 : i === l.length - 1)) { ev.preventDefault(); l[ev.shiftKey ? l.length - 1 : 0].focus() }
		}
	}
	const buttons = (o.buttons || []).map(b => btn(b, async () => { const r = await b.do?.(); if (r !== false) close() }))
	const box = h('div.dialog', { role: 'dialog', 'aria-modal': 'true', class: o.wide ? 'wide' : '' },
		h('header', o.icon && icon(o.icon), o.title, h('span.x', btn({ icon: 'x', kind: 'bare small', hint: 'Close' }, close))),
		h('div.in', o.body), buttons.length ? h('footer', o.left && h('div.grow', o.left), ...buttons) : null)
	veil.append(box)
	veil.addEventListener('pointerdown', ev => { if (ev.target === veil && ev.button < 3 && !o.stay) close() })
	layers().append(veil)
	addEventListener('keydown', key)
	;(box.querySelector('.in input, .in textarea') || box.querySelector('footer .btn.accent') || box.querySelector('button')).focus()
	close.buttons = buttons
	close.box = box
	return close
}

/** A question before something is done. Resolves true or false. */
export const ask = (title, text, yes, danger) => new Promise(done => {
	let r = false
	dialog({ title, icon: danger ? 'warn' : 'info', body: h('p.dim', text), buttons: [{ text: 'Cancel', kind: 'bare' }, { text: yes, kind: danger ? 'danger' : 'accent', do: () => { r = true } }], onclose: () => done(r) })
})
/** A line of text. Resolves null when it is closed. */
export const askText = (title, value, yes, o = {}) => new Promise(done => {
	let r = null
	const f = field({ value, placeholder: o.placeholder, max: o.max || 64 })
	dialog({ title, icon: o.icon || 'pencil', body: [o.text && h('label', o.text), f], buttons: [{ text: 'Cancel', kind: 'bare' }, { text: yes, kind: 'accent', do: () => { const v = f.input.value.trim(); if (!v && !o.empty) return false; r = v } }], onclose: () => done(r) })
	f.input.select()
})

export function toast(text, o = {}) {
	const t = document.getElementById('toasts')
	const e = h('div.toast', { class: o.bad ? 'bad' : '' }, icon(o.icon || (o.bad ? 'warn' : 'check')), h('span', text), o.button && btn({ text: o.button, kind: 'small' }, () => { e.remove(); return o.do?.() }), btn({ icon: 'x', kind: 'bare small', hint: 'Close' }, () => ghost(e)))
	t.append(e)
	sound.play('message')
	while (t.children.length > 4) t.firstChild.remove()
	setTimeout(() => ghost(e), (o.time || (o.bad ? 9000 : 4500)) * (parseFloat(document.documentElement.style.getPropertyValue('--o-toasttime')) || 1))
	return e
}
export const oops = e => { const s = String(e?.message || e); if (s && s !== 'Stopped') toast(s, { bad: true }) }

// ---------- what a control is for, after a moment ----------

let hint, hintWait
const noHint = () => { clearTimeout(hintWait); hint?.remove(); hint = null }
addEventListener('pointerover', e => {
	const t = e.target.closest?.('[data-hint]')
	noHint()
	// not what it says anyway
	if (!t || t.dataset.hint === t.innerText.trim()) return
	const when = document.documentElement.dataset.xhints
	if (when === 'never') return
	hintWait = setTimeout(() => {
		if (!t.isConnected) return
		hint = h('div.hint', t.dataset.hint)
		document.body.append(hint)
		const r = t.getBoundingClientRect(), m = hint.getBoundingClientRect()
		hint.style.left = Math.max(5, Math.min(r.left + r.width / 2 - m.width / 2, innerWidth - m.width - 5)) + 'px'
		hint.style.top = (r.bottom + m.height + 10 > innerHeight ? r.top - m.height - 6 : r.bottom + 6) + 'px'
	}, { once: 0, soon: 180, late: 1200 }[when] ?? 420)
})
addEventListener('pointerdown', noHint, true)
addEventListener('scroll', noHint, true)

// ---------- sounds and motion of everything that can be clicked ----------

addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && !b.classList.contains('sw')) sound.play('click') }, true)
addEventListener('pointerover', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && !b.contains(e.relatedTarget)) sound.play('hover') })
// (how they move: react.js)

// ---------- words ----------

export const size = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB' : Math.max(1, Math.round((n || 0) / 1e3)) + ' KB'
export const count = n => n >= 1e6 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + 'k' : String(n ?? 0)
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
export function time(ms) { const m = Math.round(ms / 60000); return m < 1 ? 'under a minute' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') }
export function ago(t) {
	if (!t) return 'never'
	const s = (Date.now() - t) / 1000
	if (s < 60) return 'just now'
	if (s < 3600) return many(Math.floor(s / 60), 'minute') + ' ago'
	if (s < 86400) return many(Math.floor(s / 3600), 'hour') + ' ago'
	if (s < 86400 * 7) return many(Math.floor(s / 86400), 'day') + ' ago'
	return date(t)
}
export const date = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const when = t => date(t) + ', ' + new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const LOADERS = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt', vanilla: 'Vanilla' }
export const loaderName = l => LOADERS[l] || 'Vanilla'
export const sortBy = (l, f) => l.sort((a, b) => String(f(a)).localeCompare(String(f(b)), 'en', { numeric: true, sensitivity: 'base' }))
