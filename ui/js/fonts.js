// The font editor, as in the client: the fonts that come along, or any font of this computer, each shown in itself.
import { h, icon, btn, segments, field, fill, call, dialog, empty, wait } from './ui.js'
import * as look from './look.js'

const SAMPLE = 'The quick brown fox 0123456789'
/** They have no letters. */
const SYMBOLS = /^(marlett|symbol|webdings|wingdings|bookshelf symbol|holomdl2|segoe mdl2|segoe fluent icons|ms reference specialty|ms outlook)/i
let sample = SAMPLE, device

/** edit({title, value, set}) : what is clicked shows at once; Cancel brings the old one back. */
export async function edit(o) {
	let now = o.value, page = now.startsWith('device:'), word = ''
	const list = h('div.fontlist', { role: 'listbox', tabindex: -1 }), view = h('div.fontview', { 'aria-hidden': true })
	const fonts = () => page ? device?.map(n => ['device:' + n, n]) : look.FONTS.map(f => f.slice(0, 2))
	// of hundreds of fonts only those are loaded that are looked at
	const io = new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting) { io.unobserve(x.target); x.target.lastChild.style.fontFamily = look.family(x.target.dataset.font) } }, { root: list, rootMargin: '120px' })
	const show = () => { view.textContent = sample || SAMPLE; view.style.fontFamily = look.family(now) }
	const pick = id => { now = id; o.set(id); for (const b of list.children) { const on = b.dataset.font === id; b.classList.toggle('on', on); b.setAttribute?.('aria-selected', String(on)) } show() }
	const draw = () => {
		io.disconnect()
		const all = fonts()
		if (!all) return fill(list, wait())
		const l = all.filter(f => f[1].toLowerCase().includes(word))
		if (!l.length) return fill(list, empty('type', all.length ? 'No results' : 'No fonts were found on this computer'))
		fill(list, l.map(([id, name]) => {
			const bad = page && SYMBOLS.test(name)
			const b = h('button.font', { type: 'button', role: 'option', data: { font: id }, class: id === now ? 'on' : '', 'aria-selected': String(id === now), disabled: bad, onclick: () => pick(id), ondblclick: () => close() }, h('span.ell', name), h('span.eg', bad ? 'Symbols only' : 'Aa Bb 123'))
			if (!bad) io.observe(b)
			return b
		}))
		list.querySelector('.on')?.scrollIntoView({ block: 'center' })
	}
	const load = async () => { if (!device) { draw(); device = await call('fonts').catch(() => []) } draw() }
	const find = field({ icon: 'search', placeholder: 'Search fonts', live: v => { word = v.toLowerCase().trim(); draw() } })
	const text = field({ value: sample, max: 80, label: 'Try it', live: v => { sample = v; show() } })
	const close = dialog({
		title: o.title || 'Font', icon: 'type', stay: true, onclose: () => io.disconnect(),
		body: h('div.fonts', segments([[false, 'Presets'], [true, 'This device']], page, v => { page = v; page ? load() : draw() }, { wide: true }), find, list, view, text),
		buttons: [{ text: 'Cancel', do: () => { if (now !== o.value) o.set(o.value) } }, { text: 'Done', kind: 'accent' }],
	})
	list.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = [...list.querySelectorAll('.font:not(:disabled)')], n = l[Math.max(0, Math.min(l.length - 1, l.indexOf(document.activeElement) + d))]; n?.focus(); n?.click() })
	show()
	page ? load() : draw()
	return close
}

/** The button that shows the font and opens the editor. */
export function button(value, f, title) {
	const b = btn({ text: look.fontName(value), icon: 'type', kind: 'font' }, () => edit({ title, value, set: v => { value = v; show(); f(v) } })), t = b.querySelector('span')
	const show = () => { t.textContent = look.fontName(value); t.style.fontFamily = look.family(value) }
	show()
	return b
}
