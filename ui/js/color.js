// The colour editor, as in the client: presets for one colour, a still fade or a moving fade, which can be changed, added and deleted.
import { h, icon, btn, segments, slider, field, fill, menu, dialog, toast } from './ui.js'
import * as store from './store.js'
import * as look from './look.js'

const { color, write, paint, solid } = look

// ---------- colours ----------

const toHsv = hex => { const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), m = Math.max(r, g, b), d = m - Math.min(r, g, b); let x = 0; if (d) x = m === r ? ((g - b) / d) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(x * 60 + 360) % 360, m ? d / m : 0, m] }
const toHex = (hh, s, v) => [5, 3, 1].map(n => { const k = (n + hh / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0') }).join('').toUpperCase()
const parse = t => { let x = t.trim().replace(/^#/, ''); if (/^[0-9a-f]{3}$/i.test(x)) x = [...x].map(c => c + c).join(''); return /^[0-9a-f]{6}$/i.test(x) ? x.toUpperCase() : null }

// ---------- presets ----------

const MOST = 40
const STANDARD = {
	solid: ['4F8CFF', '9B6BFF', '2FCB9B', 'FF4F6B', 'FF9A3C', 'F2C230', 'FFFFFF', 'AAAAAA', 'FFFF55', 'FFAA00', '55FFFF', '55FF55', 'FF5555', 'FF77CC'].map(solid),
	fade: ['fade;100;4F8DFF,9B6BFF', 'fade;100;FF9A3C,FF4F6B'],
	animated: ['animated;100;FF4F6B,F2C230,2FCB9B,4F8DFF,9B6BFF'],
}
/** The launcher's own; until there are any, those that were made in the client. */
function presets(mode) {
	const own = store.get('presets', {})[mode]
	if (own) return own
	const c = store.info.client?.['presets.' + mode]
	return c ? c.split('|').filter(x => x.split(';').length === 3).map(x => write(color(x))).slice(0, MOST) : STANDARD[mode]
}
const keep = (mode, l) => store.set({ presets: { ...store.get('presets', {}), [mode]: l } })

// ---------- the editor ----------

const MODES = [['solid', 'Solid', 'One colour'], ['fade', 'Fade', 'Still fade'], ['animated', 'Animated', 'Moving fade']]

/** A box filled with a colour, moving when it does. */
export function paints(e, text, from = '') {
	const c = color(text)
	e.style.background = paint(c)
	e.style.animation = c.mode === 'animated' ? `flow-${from || 'x'} ${300 / c.speed}s linear infinite` : ''
	return e
}

/** What the colour looks like where it is used. */
function example(kind, text) {
	const c = color(text), flat = '#' + c.colors[0], on = c.colors.reduce((n, x) => n + look.light(x), 0) / c.colors.length > .42 ? '#14161C' : '#fff'
	if (kind === 'accent') return [paints(h('div.ex', { style: { color: on } }, 'Button'), text), h('div.exline', paints(h('i'), text))]
	if (kind === 'text') return [h('div.extext', { style: { color: flat } }, h('span', 'Sample text'), h('small', { style: { color: flat, opacity: .6 } }, 'Dim text'))]
	if (kind === 'switch') return [paints(h('div.exsw', h('i')), text), paints(h('div.exsw.on', h('i')), text)]
	if (kind === 'knob') return [h('div.exsw.a', paints(h('i'), text)), h('div.exsw.on.b', paints(h('i'), text))]
	if (kind === 'line') return [h('div.exline', { style: { flex: 1 } }, h('i', { style: { width: '100%', background: flat } }))]
	return [paints(h('div.ex.wide', { style: { color: 'var(--text)' } }, 'Example'), text)]
}

/** edit({title, value, kind, single: no fades, standard, done(text, or null for the original)}) */
export function edit(o) {
	let c = color(o.value), i = 0, [hh, s, v] = [0, 0, 0], editing = -1, creating = false, before = null, armed = 0
	if (o.single && c.mode !== 'solid') c = { mode: 'solid', speed: 100, colors: c.colors.slice(0, 1) }
	const load = x => { const n = toHsv(x); if (n[1] > 0 && n[2] > 0) hh = n[0]; [, s, v] = n }
	const pick = n => { i = Math.max(0, Math.min(c.colors.length - 1, n)); load(c.colors[i]) }
	const busy = () => editing >= 0 || creating
	const clean = () => { if (c.mode !== 'solid' && c.colors.length < 2) c.colors.push(c.colors[0] === 'FFFFFF' ? '4F8CFF' : 'FFFFFF') }

	const modes = o.single ? null : segments(MODES.map(m => m.slice(0, 2)), c.mode, m => { c.mode = m; clean(); pick(m === 'solid' ? 0 : i); draw() }, { label: 'Kind' })
	const what = h('span.dim'), state = h('span.dim'), stops = h('div.stops'), dots = h('div.presets'), view = h('div.view'), strip = h('div.cstrip'), speed = h('div')
	const sv = h('div.sv', { tabindex: 0, 'aria-label': 'Saturation and brightness' }, h('i.dot')), hue = h('div.hue', { tabindex: 0, 'aria-label': 'Hue' }, h('i.mark')), now = h('i.now')
	const hex = field({ value: '', max: 9, label: 'Hex', live: t => { const x = parse(t); hex.classList.toggle('wrong', !x); if (x) { c.colors[i] = x; load(x); show() } } })
	hex.input.addEventListener('blur', () => { hex.classList.remove('wrong'); show() })
	const values = h('div.pickers', h('div', sv, hue), h('div.right', h('label', 'Hex'), h('div.bar', h('div.grow', hex), now, window.EyeDropper && btn({ icon: 'pencil', hint: 'From the screen' }, async () => { try { const r = await new EyeDropper().open(), x = parse(r.sRGBHex); if (x) { c.colors[i] = x; load(x); show() } } catch { /* changed their mind */ } })), speed))

	/** Only what changes while a colour is moved about. */
	const show = () => {
		sv.style.setProperty('--h', hh)
		Object.assign(sv.firstChild.style, { left: s * 100 + '%', top: (1 - v) * 100 + '%' })
		hue.firstChild.style.left = hh / 3.6 + '%'
		now.style.background = '#' + c.colors[i]
		if (document.activeElement !== hex.input) hex.input.value = '#' + c.colors[i]
		if (stops.children[i]) stops.children[i].style.background = '#' + c.colors[i]
		const t = write(c)
		fill(view, example(o.kind, t))
		paints(strip, t)
	}
	const draw = () => {
		modes?.set(c.mode)
		for (const b of modes?.querySelectorAll('button') || []) b.disabled = editing >= 0
		what.textContent = MODES.find(m => m[0] === c.mode)[2]
		state.textContent = creating ? 'New preset' : editing >= 0 ? 'Editing preset ' + (editing + 1) : ''
		const l = presets(c.mode), me = write(c)
		fill(dots,
			l.map((p, n) => paints(h('button.dot', { type: 'button', class: (busy() ? n === editing : p === me || c.mode === 'solid' && color(p).colors[0] === c.colors[0]) ? 'on' : '', 'aria-label': 'Preset ' + (n + 1), onclick: () => { c = { ...color(p) }; pick(0); draw() }, ondblclick: () => { if (!busy()) done() }, oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); menu(e, [{ text: 'Edit', icon: 'pencil', do: () => start(n) }, { text: 'Delete', icon: 'trash', danger: true, do: () => remove(n) }]) } }), p)),
			h('button.dot.add', { type: 'button', hint: l.length >= MOST ? 'There is room for 40' : 'New preset', 'aria-label': 'New preset', disabled: busy() || l.length >= MOST, onclick: create }, icon('plus')),
			h('button.dot.add', { type: 'button', class: armed ? 'armed' : '', hint: 'The original presets', 'aria-label': 'The original presets', onclick: restore }, icon('undo')))
		values.hidden = stops.hidden = !busy()
		tip.hidden = busy()
		if (busy()) {
			fill(stops, c.mode === 'solid' ? [h('button.stop.on', { type: 'button', 'aria-label': 'Colour' }), h('span.dim', 'Colour')] : [
				c.colors.map((x, n) => h('button.stop', { type: 'button', class: n === i ? 'on' : '', style: { background: '#' + x }, 'aria-label': 'Colour ' + (n + 1), onclick: () => { pick(n); draw() } })),
				btn({ icon: 'plus', kind: 'small', hint: 'One more colour', off: c.colors.length >= 5 }, () => { const [a, b, d] = toHsv(c.colors.at(-1)); c.colors.push(toHex((a + 54) % 360, b < .2 ? .7 : b, Math.max(.6, d))); pick(c.colors.length - 1); draw() }),
				btn({ icon: 'minus', kind: 'small', hint: 'Without this colour', off: c.colors.length <= 2 }, () => { c.colors.splice(i, 1); pick(Math.min(i, c.colors.length - 1)); draw() }),
				h('span.dim', c.colors.length + '/5 colours')])
			fill(speed, c.mode === 'animated' && [h('label', 'Speed'), slider({ min: 10, max: 300, value: c.speed, unit: '%', label: 'Speed', live: x => { c.speed = x; show() } })])
		}
		left.textContent = armed ? 'Click again: reset the presets' : ''
		fill(foot, left, busy() ? null : o.standard && btn({ text: 'The original', icon: 'undo', kind: 'bare' }, () => { o.done(null); close() }), btn({ text: busy() ? 'Cancel edit' : 'Cancel' }, () => busy() ? end(false) : close()), btn({ text: busy() ? 'Save preset' : 'Done', kind: 'accent' }, () => busy() ? end(true) : done()))
		show()
	}
	const create = () => { before = { ...c, colors: [...c.colors] }; creating = true; c = { ...c, colors: [...c.colors] }; pick(0); draw(); hex.input.select() }
	const start = n => { if (!busy()) before = c; creating = false; editing = n; c = color(presets(c.mode)[n]); pick(0); draw() }
	const end = save => {
		if (save) {
			const l = [...presets(c.mode)], t = write(c)
			if (creating) l.push(t); else l[editing] = t
			keep(c.mode, l)
		} else c = before
		editing = -1
		creating = false
		pick(0)
		draw()
	}
	const remove = n => { const l = presets(c.mode).filter((x, k) => k !== n); if (editing === n) end(false); else if (editing > n) editing--; keep(c.mode, l); draw() }
	const restore = () => {
		if (!armed) { armed = setTimeout(() => { armed = 0; draw() }, 3000); return draw() }
		clearTimeout(armed)
		armed = 0
		if (busy()) end(false)
		keep(c.mode, STANDARD[c.mode])
		draw()
	}
	const done = () => { o.done(write(c)); close() }
	const drag = (e, g) => {
		e.addEventListener('pointerdown', ev => { if (ev.button) return; e.setPointerCapture(ev.pointerId); const m = ev => { const r = e.getBoundingClientRect(); g(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); set() }; m(ev); e.onpointermove = m; e.onpointerup = e.onpointercancel = () => { e.onpointermove = null } })
		e.addEventListener('keydown', ev => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key]; if (!d) return; ev.preventDefault(); if (e === hue) hh = Math.min(359.9, Math.max(0, hh + (d[0] + d[1]) * 2)); else { s = Math.min(1, Math.max(0, s + d[0] * .01)); v = Math.min(1, Math.max(0, v + d[1] * .01)) } set() })
	}
	const set = () => { c.colors[i] = toHex(hh, s, v); show() }
	drag(sv, (x, y) => { s = x; v = 1 - y })
	drag(hue, x => { hh = Math.min(359.9, x * 360) })

	const left = h('span.bad.grow'), foot = h('footer'), tip = h('p.faint', 'Right-click a colour to change or delete it. + makes a new one.')
	const close = dialog({ title: o.title || 'Colour', icon: 'palette', body: h('div.cp', h('div.bar', modes, what, h('span.grow'), state), stops, dots, tip, h('div.show', view, strip), values), stay: true, escape: () => busy() ? (end(false), true) : false, enter: () => busy() ? end(true) : done() })
	close.box.classList.add('colors')
	close.box.append(foot)
	pick(0)
	draw()
	foot.querySelector('.accent').focus()
	return close
}

/** A swatch that opens the editor. f gets the text of the colour, or null for the original. */
export function swatch(value, f, o = {}) {
	const e = h('button.swatch.mv', { type: 'button', 'aria-label': o.label || 'Colour' })
	const show = () => paints(e, value)
	show()
	e.addEventListener('click', ev => { ev.stopPropagation(); edit({ title: o.label, value, kind: o.kind, single: o.single, standard: o.standard, done: v => { value = v ?? o.standard; show(); f(v) } }) })
	e.set = v => { value = v; show() }
	return e
}
