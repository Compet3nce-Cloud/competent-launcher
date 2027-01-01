// The colour picker: one colour, a fade, or a moving fade, as in the client.
import { h, btn, segments, slider, field, fill, menu, closeMenu } from './ui.js'
import { color, write, paint } from './look.js'

const toHsv = hex => { const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), m = Math.max(r, g, b), d = m - Math.min(r, g, b); let x = 0; if (d) x = m === r ? ((g - b) / d) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(x * 60 + 360) % 360, m ? d / m : 0, m] }
const toHex = (hh, s, v) => [5, 3, 1].map(n => { const k = (n + hh / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0') }).join('').toUpperCase()

/** A swatch that opens the picker. f gets the text of the colour; single: no fades. */
export function swatch(value, f, o = {}) {
	const e = h('button.swatch.mv', { type: 'button', 'aria-label': o.label || 'Colour' })
	const show = () => e.style.background = paint(color(value))
	show()
	e.addEventListener('click', () => picker(e, value, v => { value = v ?? o.standard; show(); f(v) }, o))
	e.set = v => { value = v; show() }
	return e
}

function picker(at, value, f, o) {
	const c = color(value)
	let i = 0, [hh, s, v] = toHsv(c.colors[0])
	const sv = h('div.sv', h('i.dot')), hue = h('div.hue', h('i.dot')), stops = h('div.stops'), speed = h('div')
	const hex = field({ value: '', max: 7, live: t => { const x = t.replace('#', '').trim(); if (/^[0-9a-f]{6}$/i.test(x)) { c.colors[i] = x.toUpperCase();[hh, s, v] = toHsv(x); show(); tell() } } })
	const tell = () => f(write(c))
	const show = typed => {
		sv.style.setProperty('--h', hh)
		Object.assign(sv.firstChild.style, { left: s * 100 + '%', top: (1 - v) * 100 + '%' })
		Object.assign(hue.firstChild.style, { left: hh / 3.6 + '%', top: '50%' })
		if (document.activeElement !== hex.input) hex.input.value = '#' + c.colors[i]
		fill(stops, c.mode === 'solid' ? null : [c.colors.map((x, n) => h('button.swatch', { type: 'button', class: n === i ? 'on' : '', style: { background: '#' + x }, 'aria-label': 'Colour ' + (n + 1), onclick: () => { i = n;[hh, s, v] = toHsv(c.colors[i]); show() } })), c.colors.length < 5 && btn({ icon: 'plus', kind: 'small bare', hint: 'One more colour' }, () => { c.colors.push(c.colors.at(-1)); i = c.colors.length - 1; show(); tell() }), c.colors.length > 2 && btn({ icon: 'minus', kind: 'small bare', hint: 'Without this colour' }, () => { c.colors.splice(i, 1); i = Math.max(0, i - 1);[hh, s, v] = toHsv(c.colors[i]); show(); tell() })])
		fill(speed, c.mode === 'animated' ? slider({ min: 10, max: 300, value: c.speed, unit: '%', label: 'Speed', done: x => { c.speed = x; tell() } }) : null)
	}
	const drag = (e, g) => e.addEventListener('pointerdown', ev => { e.setPointerCapture(ev.pointerId); const m = ev => { const r = e.getBoundingClientRect(); g(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); c.colors[i] = toHex(hh, s, v); show(); tell() }; m(ev); e.onpointermove = m; e.onpointerup = e.onpointercancel = () => { e.onpointermove = null } })
	drag(sv, (x, y) => { s = x; v = 1 - y })
	drag(hue, x => { hh = Math.min(359.9, x * 360) })
	const box = h('div.cp', !o.single && segments([['animated', 'Animated'], ['fade', 'Fade'], ['solid', 'Solid']], c.mode, m => { c.mode = m; if (m !== 'solid' && c.colors.length < 2) c.colors.push(c.colors[0] === 'FFFFFF' ? '4F8CFF' : 'FFFFFF'); if (m === 'solid') i = 0; show(); tell() }, { wide: true }), sv, hue, stops, speed, h('div.bar', { style: { margin: 0, 'flex-wrap': 'nowrap' } }, h('div.grow', hex), window.EyeDropper && btn({ icon: 'pencil', hint: 'From the screen' }, async () => { try { const r = await new EyeDropper().open(); c.colors[i] = r.sRGBHex.slice(1, 7).toUpperCase();[hh, s, v] = toHsv(c.colors[i]); show(); tell() } catch { /* changed their mind */ } }), o.standard && btn({ icon: 'undo', hint: 'The original' }, () => { closeMenu(); f(null) })))
	show()
	const m = menu(at, [])
	m.replaceChildren(box)
	const r = at.getBoundingClientRect(), b = m.getBoundingClientRect()
	m.style.maxHeight = 'none'
	m.style.left = Math.max(6, Math.min(r.right - b.width, innerWidth - b.width - 6)) + 'px'
	m.style.top = Math.max(6, r.bottom + b.height + 8 > innerHeight ? Math.max(6, Math.min(r.top - b.height - 4, innerHeight - b.height - 6)) : r.bottom + 4) + 'px'
}
