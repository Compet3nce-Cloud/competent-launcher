// Settings: one list at the left, as in the client, and a page for each thing. How the launcher looks, the game, the launcher itself.
import { h, icon, btn, field, toggle, slider, segments, choose, row, rows, title, empty, fill, call, menu, ask, askText, toast, size, when, ago, many, glide } from '../ui.js'
import * as store from '../store.js'
import * as look from '../look.js'
import * as sound from '../sound.js'
import { go, KEYS, keyOf, keyName } from '../app.js'
import { swatch } from '../color.js'
import { button as fontButton } from '../fonts.js'
import { edit } from '../editor.js'
import { install } from '../update.js'
import * as spotify from '../spotify.js'

/** Groups and pages, A to Z: [name, [[id, name, icon, what makes it, words to find it by]]] */
const ALL = [
	['Customization', [['buttons', 'Buttons', 'button', o => buttons(o), 'shape style hover selected letters size types navigation tabs play menu every'], ['cards', 'Cards and fields', 'swatch', o => cards(o), 'labels rows space'], ['layout', 'Layout', 'grid', o => layout(o), 'lobby bento mini stage navigation'], ['looks', 'Looks', 'sparkle', o => looks(o), 'themes presets ready random share code accent font scale zoom preview'], ['menus', 'Menus and messages', 'chat', o => menus(o), 'dialogs windows toasts hints tooltips'], ['motion', 'Motion and sounds', 'wand', o => motion(o), 'animation click hover press react'], ['switches', 'Switches and sliders', 'sliders', o => switches(o), 'scrollbar knob'], ['text', 'Text and symbols', 'type', o => text(o), 'headings letters size icons'], ['window', 'Window', 'window', o => window_(o), 'sidebar background taskbar full screen pattern edge']]],
	['Game', [['modrinth', 'Modrinth App', 'box', o => modrinth(o)], ['saved', 'Saved settings', 'save', o => saved(o), 'backup copies'], ['sharing', 'Sharing', 'link', o => sharing(o), 'new instances']]],
	['General', [['controls', 'Controls', 'keys', o => controls(o), 'keys keybinds shortcuts'], ['launcher', 'Launcher', 'gear', o => launcher(o), 'startup tray folder'], ['spotify', 'Spotify overlay', 'music', o => spotify_(o), 'music song player now playing'], ['updates', 'Updates', 'download', o => updates(o), 'version changelog']]],
]
const PAGES = new Map(ALL.flatMap(([group, l]) => l.map(([id, name, ic, make, words]) => [id, { id, name, ic, make, words, group }])))
/** Where things were in older versions. */
const OLD = { customization: 'looks', game: 'modrinth', general: 'controls', colors: 'buttons', instances: 'layout', parts: 'window', sounds: 'motion', kinds: 'buttons', symbols: 'text', pointer: 'looks' }

// ---------- the page ----------

const list = h('nav.gearlist', { 'aria-label': 'Settings' }), content = h('div.gearpage'), find = field({ icon: 'search', placeholder: 'Search settings', live: v => search(v) })
const side = h('div.gearside', find, list), root = h('div.gear', side, content)
for (const [group, l] of ALL) list.append(h('small', group), ...l.map(([id, name, ic]) => h('button', { type: 'button', data: { to: id }, hint: name, 'aria-label': name, onclick: () => { clear(); go('settings', id) } }, icon(ic), h('span', name))))
const mark = glide(list)
let ctx, here, redraw = () => {}
const clear = () => { find.input.value = ''; find.input.blur(); if (content.dataset.found) { delete content.dataset.found; redraw() } }

export async function page(c, what, at) {
	ctx = c
	if (what === 'customization' && PAGES.has(OLD[at] || at)) { what = OLD[at] || at; at = undefined }
	what ||= store.get('last.settings', 'looks')
	const p = here = PAGES.get(what) || PAGES.get(OLD[what]) || PAGES.get('looks')
	for (const b of list.querySelectorAll('button')) { const on = b.dataset.to === p.id; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false') }
	const actions = h('span.bar.flat')
	c.head(p.name, [], actions)
	let draws = 0
	redraw = async () => {
		const n = ++draws, e = await p.make({ draw: redraw, ctx: c, actions })
		if (n !== draws || !c.alive() || content.dataset.found) return
		if (p.group === 'Customization') fill(actions, resetPage(e))
		fill(content, e)
		if (p.group === 'Customization') split(p.id)
	}
	delete content.dataset.found
	c.on('look', x => { if (x.redraw) redraw(); else for (const r of content.querySelectorAll('.row')) r.fresh?.() })
	if (p.id === 'updates') c.on('update', redraw)
	if (p.id === 'saved') c.on('saved', redraw)
	await redraw()
	c.shown = () => { mark(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); if (at) requestAnimationFrame(() => show(at)) }
	return root
}
const tabs = new Map(Object.entries({ text: 'Text', window: 'Window' }))
/** One part of the page at a time: every heading becomes a tab. What is above the first heading stays. */
function split(id) {
	const parts = []
	content.tab = null
	for (const e of content.children) { if (e.tagName === 'H2') parts.push([e.textContent, []]); parts.at(-1)?.[1].push(e) }
	if (parts.length < 2) return
	const open = n => { tabs.set(id, n); for (const [name, l] of parts) for (const e of l) e.classList.toggle('away', name !== n || e.tagName === 'H2') }
	const now = parts.some(x => x[0] === tabs.get(id)) ? tabs.get(id) : parts[0][0]
	const bar = segments(parts.map(x => [x[0], x[0]]), now, n => { open(n); root.closest('#page')?.scrollTo({ top: 0 }) }, { label: 'Parts of this page' })
	bar.classList.add('geartabs')
	open(now)
	content.prepend(bar)
	/** to a part by its name, or to the one that something is in */
	content.tab = x => { const p = parts.find(([n, l]) => n === x || x instanceof Node && l.some(e => e.contains(x))); if (p) { bar.set(p[0]); open(p[0]) } }
}
/** Brings a setting into view and lights it up for a moment. */
function show(name) {
	const [section, n] = name.includes('|') ? name.split('|') : ['', name]
	if (name.startsWith('tab:')) return content.tab?.(name.slice(4))
	let under = ''
	const r = [...content.querySelectorAll('.row, h2')].filter(r => !r.closest('.minilook')).find(r => { if (r.tagName === 'H2') under = r.textContent; return (r.dataset.name || r.textContent) === n && (!section || section === under) })
	if (!r) return
	content.tab?.(r)
	for (const d of content.querySelectorAll('details')) if (d.contains(r)) d.open = true
	r.scrollIntoView({ block: 'center' })
	r.classList.add('here')
	setTimeout(() => r.classList.remove('here'), 1600)
}

// ---------- finding ----------

let known
/** Every setting there is: [{text, small, words, do}]. Made from the pages themselves, so that none is forgotten. */
export function index() {
	if (known) return known
	known = []
	for (const p of PAGES.values()) {
		const where = `${p.group} > ${p.name}`, add = (text, words, under) => known.push({ text, small: under && under !== p.name ? `${where} > ${under}` : where, words: words || '', icon: p.ic, page: p.id, do: () => go('settings', p.id, (under ? under + '|' : '') + text) })
		known.push({ text: p.name, small: p.group, words: p.words || '', icon: p.ic, page: p.id, do: () => go('settings', p.id) })
		if (p.id === 'saved') continue
		try { const e = h('div', p.make({ draw() {}, ctx: { on() {} }, actions: h('i') })); let under = ''; for (const r of e.querySelectorAll('.row[data-name], h2')) if (!r.closest('.minilook')) r.tagName === 'H2' ? under = r.textContent : add(r.dataset.name, r.querySelector('.t small')?.textContent, under) } catch (e) { console.warn(e) }
	}
	return known
}
function search(v) {
	const w = v.toLowerCase().trim().split(/\s+/).filter(Boolean)
	if (!w.length) return clear()
	content.dataset.found = '1'
	const l = index().map(x => { const t = `${x.text} ${x.small} ${x.words}`.toLowerCase(); return [w.every(y => t.includes(y)) ? x.text.toLowerCase().includes(w[0]) ? 0 : 1 : 9, x] }).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 40)
	fill(content, l.length ? h('div.rows', l.map(([, x]) => h('button.row.p-card.found', { type: 'button', onclick: () => { clear(); x.do() } }, icon(x.icon), h('div.t', h('span', x.text), h('small', x.small)), icon('forward')))) : empty('search', 'No setting is called that.'))
}

// ---------- rows ----------

/** A setting of the look, with an arrow back when something else than the standard is picked. keys: what it changes. */
function opt(name, small, keys, ...control) {
	keys = [keys].flat()
	const back = btn({ icon: 'undo', kind: 'bare small back', hint: 'The original' }, () => { look.change(Object.fromEntries(keys.map(k => [k, null]))); redraw() })
	const r = row(name, small, back, ...control)
	r.keys = keys
	r.fresh = () => { back.style.visibility = keys.some(look.changed) ? '' : 'hidden' }
	r.fresh()
	return named(r, name)
}
const named = (r, name) => { r.dataset.name = name; return r }
const plain = (name, ...x) => named(row(name, ...x), name)
/** Rows, A to Z. */
const az = (...l) => rows(...l.flat().filter(Boolean).sort((a, b) => a.dataset.name.localeCompare(b.dataset.name, 'en')))
/** A few short ones are all there to click; of more there is a list, and what the mouse rests on is shown at once. */
const pick = (k, name, small) => { const l = look.CHOICES[k][1], f = v => look.change({ [k]: v }); return opt(name, small, k, l.length < 4 && l.map(x => x[1]).join('').length < 33 ? segments(l, look.value(k), f, { label: name }) : choose(l, look.value(k), f, { label: name, peek: v => look.peek(v === undefined ? null : { [k]: v }) })) }
/** A setting that does nothing yet says what it needs. */
function needs(r, ok, why) {
	const fresh = r.fresh, t = r.querySelector('.t'), small = t.querySelector('small') || t.appendChild(h('small')), text = small.textContent
	r.fresh = () => { fresh(); const on = ok(); r.classList.toggle('off', !on); small.textContent = on ? text : why; small.hidden = !small.textContent }
	r.fresh()
	return r
}
/** The size of everything moves the slider itself, so it is used once the slider is let go, as in the client. */
const num = (k, name, small, [min, max, , unit] = look.NUMBERS[k]) => opt(name, small, k, slider({ min, max, value: look.value(k), unit, label: name, [k === 'menuScale' ? 'done' : 'live']: v => look.change({ [k]: v }) }))
const tint = (k, name, small, kind, single) => opt(name, small, k, swatch(look.value(k), v => { look.change({ [k]: v }) }, { label: name, kind, single, standard: look.original(k) }))
/** On or off, as a part of the look. */
const onoff = (k, name, small) => opt(name, small, k, toggle(look.value(k), v => look.change({ [k]: v }), { label: name }))
const one = (k, name, small) => tint(k, name, small, 'line', true)
const flag = (k, name, small, std = true) => plain(name, small, toggle(store.get(k, std), v => { store.set({ [k]: v }); return store.flush() }, { label: name }))
const opened = new Set()
/** What is not needed often. */
const more = (id, ...l) => h('details.more', { open: opened.has(id), ontoggle: e => e.target.open ? opened.add(id) : opened.delete(id) }, h('summary', icon('forward'), 'More options'), az(...l))

function resetPage(e) {
	const keys = [...new Set([e].flat(9).flatMap(x => x?.querySelectorAll ? [...x.querySelectorAll('.row')].flatMap(r => r.keys || []) : []))]
	return here.id === 'looks' ? btn({ icon: 'undo', text: 'Reset every page', kind: 'bare' }, () => reset(Object.keys(look.all()), 'Everything is as it was made')) : keys.length ? btn({ icon: 'undo', text: 'Reset this page', kind: 'bare' }, () => reset(keys, `${here.name}: as it was made`)) : null
}
/** Without asking first: one click brings it back. */
function reset(keys, text) {
	const old = { ...look.all() }, gone = keys.filter(k => k in old)
	if (!gone.length) return toast('Nothing was changed here')
	look.change(Object.fromEntries(gone.map(k => [k, null])))
	redraw()
	toast(text, { icon: 'undo', button: 'Undo', time: 9000, do: () => { look.change(Object.fromEntries(gone.map(k => [k, old[k]]))); redraw() } })
}

/** Stays in view, so that every change can be tried at once. */
const sample = (...own) => h('div.try.p-card', h('small', 'Try it'), h('div.bar.flat', own.length ? own : [btn({ text: 'Play', icon: 'play', kind: 'accent' }, () => {}), btn({ text: 'Button', icon: 'folder' }, () => {}), btn({ text: 'Delete', icon: 'trash', kind: 'danger' }, () => {}), toggle(true, () => {}, { label: 'Example' }), toggle(false, () => {}, { label: 'Example' })]))
/** Tiles to pick one, each showing itself. */
const tiles = (k, make, min = '9em', name = '') => { const g = h('div.grid', { style: { '--min': min } }, look.CHOICES[k][1].map(([v, n]) => h('button.tile.p-card.mv', { type: 'button', class: look.value(k) === v ? 'on' : '', onclick: e => { look.change({ [k]: v }); for (const x of g.children) x.classList.toggle('on', x === e.currentTarget) } }, make(v), h('span', n)))); return g }

// ---------- customization ----------

/** One part of the look: colour, picture or video, and the rest under "More options". */
function part(k, small, extra = []) {
	const key = x => `style.${k}.${x}`, [name] = look.PARTS[k], pics = look.PICS.includes(k)
	const sl = (x, n, small, min, max, unit) => num(key(x), n, small, [min, max, 0, unit])
	const own = look.value(key('outline')) === 'own', pic = pics && look.value(key('picture')), fit = look.value(key('fit'))
	const seg = (x, n, l, again) => opt(n, null, key(x), segments(l, look.value(key(x)), v => { look.change({ [key(x)]: v }); if (again) redraw() }, { label: n }))
	const change = file => edit({ look: k, name: file ? '' : pic, file, title: name + ': picture or video', done: (n, whole) => { const now = look.value(key('fit')); look.change({ ...n && { [key('picture')]: n }, ...whole ? { [key('fit')]: 'whole' } : now === 'whole' ? { [key('fit')]: null } : {} }); redraw() } })
	return [
		az(tint('style.' + k, 'Colour', small, k === 'knob' ? 'knob' : ['on', 'off'].includes(k) ? 'switch' : 'part'),
			pics && opt('Picture or video', pic ? null : 'An image, a video file or a YouTube video.', [key('picture')], pic && btn({ text: 'Remove', icon: 'x', kind: 'bare' }, () => { look.change({ [key('picture')]: null, [key('fit')]: null }); redraw() }), btn({ text: pic ? 'Change' : 'Choose', icon: 'image' }, () => change())),
			...pic ? [sl('shade', 'Picture: darker', null, 0, 90, '%'), seg('fit', 'Picture: how it fits', [['fill', 'Fill'], ['tile', 'Repeat'], ['stretch', 'Stretch'], ['whole', 'Whole']], true), sl('pictureOpacity', 'Picture: opacity', null, 5, 100, '%'), fit === 'tile' && sl('zoom', 'Picture: size', 'Of one repetition.', 10, 400, '%')] : [], ...extra),
		look.PARTS[k][2] ? more(k, sl('corner', 'Corners', null, 0, 24, ' px'), sl('opacity', 'Opacity', 'Of the colour. Over a theme, 100% still lets a little of it through.', 0, 150, '%'), seg('outline', 'Outline', [['none', 'None'], ['original', 'Original'], ['own', 'Own']], true), own && tint(key('outlineColor'), 'Outline: colour', null, 'line', true), own && sl('outlineWidth', 'Outline: width', null, 1, 8, ' px')) : null,
	]
}

const SHAPES = { cut: { 'clip-path': 'polygon(.5em 0, 100% 0, 100% calc(100% - .5em), calc(100% - .5em) 100%, 0 100%, 0 .5em)' }, leaf: { 'border-radius': '1em 0' }, pill: { 'border-radius': '2em' }, rounded: { 'border-radius': '6px' }, slanted: { 'clip-path': 'polygon(.65em 0, 100% 0, calc(100% - .65em) 100%, 0 100%)' }, tab: { 'border-radius': '9px 9px 0 0' },
	arrow: { 'clip-path': 'polygon(0 0, calc(100% - .8em) 0, 100% 50%, calc(100% - .8em) 100%, 0 100%)' }, bubble: { 'border-radius': '1.1em 1.1em 1.1em 2px' }, hexagon: { 'clip-path': 'polygon(.75em 0, calc(100% - .75em) 0, 100% 50%, calc(100% - .75em) 100%, .75em 100%, 0 50%)' }, ticket: { 'border-radius': '3px', mask: 'radial-gradient(circle at 0 50%, #0000 .42em, #000 .45em) 0 0 / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, #0000 .42em, #000 .45em) 100% 0 / 51% 100% no-repeat' } }
function buttons() {
	return [sample(),
		title('All buttons', 'button'), part('button', null, [num('own.buttonShadow', 'Shadow'), num('own.buttonSize', 'Size'), pick('menuButtonStyle', 'Style', 'How they are drawn.')]),
		title('Each type', 'layers'), ...kinds(),
		title('Letters', 'type'), az(one('own.buttonText', 'Colour of the text'), pick('own.buttonCase', 'Letters'), num('own.buttonSpacing', 'Space between letters'), onoff('own.buttonIcons', 'Symbols beside the text')),
		title('Mouse over', 'pencil'), part('hover', 'Of what is under the mouse.', [one('own.hoverColor', 'Edge: colour'), pick('own.hoverEdge', 'Edge: width')]),
		title('Selected', 'check'), part('selected', 'Behind what is open in the navigation.', [pick('own.mark', 'Mark', 'Of what is open.')]), title('Shape', 'crop'), tiles('menuButtonShape', v => h('div.shot', { style: { 'aspect-ratio': '2.6' } }, h('div', { style: { width: '5.4em', height: '1.9em', background: 'var(--accent-fill)', ...SHAPES[v] } })))]
}
const cards = () => [sample(field({ icon: 'search', placeholder: 'A field' }), h('span.chip', 'Label'), h('span.chip.client', 'Client')),
	title('Cards', 'layers'), part('card', 'Behind settings, instances and tiles.', [pick('own.chips', 'Labels', 'Small marks such as the version.'), onoff('own.cardEdge', 'Edge under the mouse'), num('own.pictureCorner', 'Pictures: corners'), num('own.cardShadow', 'Shadow')]),
	title('Fields', 'pencil'), part('field', 'Behind text and choices.', [one('own.focusColor', 'Edge while typing'), num('own.fieldHeight', 'Height')]),
	title('Space', 'max'), az(num('own.cardGap', 'Between cards'), num('own.rowHeight', 'Height of rows'))]
/** Every type of button: each has a part to open, with one of its own in it. */
function kinds() {
	const noop = () => {}, samples = {
		accent: () => btn({ text: 'Save', icon: 'save', kind: 'accent' }, noop), bare: () => btn({ text: 'Cancel', kind: 'bare' }, noop), danger: () => btn({ text: 'Delete', icon: 'trash', kind: 'danger' }, noop), square: () => btn({ icon: 'folder', hint: 'Example' }, noop),
		play: () => { const b = btn({ text: 'Play', icon: 'play', kind: 'accent' }, noop); b.classList.add('play'); return b }, seg: () => segments([['a', 'First'], ['b', 'Second'], ['c', 'Third']], 'a', noop, { label: 'Example' }), pick: () => choose([['a', 'Value'], ['b', 'Another']], 'a', noop, { label: 'Example' }),
		menu: () => btn({ text: 'Open a menu', icon: 'down' }, e => { menu(e.currentTarget, [{ text: 'First', icon: 'box', on: true }, { text: 'Second', icon: 'folder' }, { text: 'Third', icon: 'image' }]) }),
	}
	return [h('p.dim', { style: { 'margin-bottom': '.8em' } }, 'Change one type by itself. What is not changed here is as set under All buttons.'), ...Object.entries(look.KINDS).map(([id, [name, small, , o]]) => {
		const k = x => `own.${id}-${x}`, paints = (x, n, s) => tint(k(x), n, s, 'part')
		return h('details.kind', { open: opened.has('kind-' + id), ontoggle: e => e.target.open ? opened.add('kind-' + id) : opened.delete('kind-' + id) },
			h('summary.p-card', icon('forward'), h('div.t', h('h2', name), h('small', small)), samples[id]?.()),
			az(paints('back', 'Colour'), one(k('text'), 'Colour of the text'), id === 'window' && pick('own.winButtons', 'Design'), num(k('line'), 'Outline'), needs(one(k('lineColor'), 'Outline: colour'), () => look.value(k('line')) > 0, 'Make the outline wider than 0 first.'), o.on && paints('onBack', 'Selected: colour'), o.on && one(k('onText'), 'Selected: text'), pick(k('shape'), 'Shape'), o.size !== false && num(k('size'), 'Size'), pick(k('style'), 'Style'), paints('hover', 'Under the mouse')))
	})]
}
const window_ = () => [title('Pattern', 'grid'), az(pick('own.pattern', 'Pattern', 'Behind every page.'), needs(num('own.patternStrength', 'Strength'), () => look.value('own.pattern') !== 'none', 'Pick a pattern first.')),
	title('Sidebar', 'layers'), part('sidebar', 'Behind the navigation.'), title('Window', 'window'), part('panel', 'Behind every page.', [
		plain('Cover the taskbar', 'The launcher fills the whole screen when it is maximized.', toggle(store.get('coverTaskbar', false), async v => { store.set({ coverTaskbar: v }); await store.flush(); await call('window_cover') }, { label: 'Cover the taskbar' })),
		needs(one('own.edgeColor', 'Edge: colour'), () => look.value('own.edgeWidth') > 0, 'Make the edge wider than 0 first.'), num('own.edgeWidth', 'Edge: width', 'All around the window.'), onoff('own.titleLine', 'Line under the title'), num('own.windowGap', 'Space around', 'Between the edge, the navigation and the page.'), num('panelBlur', 'Frosted glass', 'Blurs the theme behind the window.'), tint('style.line', 'Lines', null, 'line', true)])]
const BAR = () => document.documentElement.dataset.frame === 'top', NOBAR = 'Only when the navigation is a bar at the top or bottom.'
const layout = () => [title('Layouts', 'grid'), tiles('menuLayout', v => h('div.shot', h('img', { src: `img/layouts/${v}.webp`, alt: '' })), '13em'),
	title('Navigation', 'compass'), az(needs(pick('own.navAlign', 'Alignment', 'Of the buttons in the bar.'), BAR, NOBAR), onoff('own.logo', 'Logo'), needs(pick('own.navNames', 'Names and symbols'), BAR, NOBAR), pick('own.nav', 'Position', 'Where the navigation is.'), num('own.navSize', 'Size')),
	title('Pages', 'window'), az(plain('Jump back in', 'The instance you played last, above all the others.', toggle(store.get('showLast', true), v => store.set({ showLast: v }), { label: 'Jump back in' })), pick('layoutPictures', 'Pictures of instances', 'Behind the start page and on its tiles. Without a screenshot, one is drawn.'), num('own.tileSize', 'Size of tiles', 'In lists of instances, themes and pictures.'), pick('own.pageWidth', 'Width of pages', 'On wide screens.'))]
const motion = () => [sample(), title('Motion', 'wand'), az(opt('Animations', 'Everything that moves. Off is the lightest for the computer.', 'animations', toggle(look.value('animations'), v => look.change({ animations: v }), { label: 'Animations' })), pick('motion.idle', 'All the time', 'Buttons.'), pick('own.react', 'Buttons react', 'Every kind of button, under the mouse and when pressed.'), pick('own.menuMotion', 'Menus and dialogs', 'How they open.'), pick('own.pageMotion', 'Pages', 'How they open.'), onoff('own.restAway', 'Rest in the background', 'Nothing moves while another window is in front.'), num('animSpeed', 'Speed'), num('motion.strength', 'Strength'), pick('motion.hover', 'Under the mouse', 'An extra effect of buttons and cards.'), pick('motion.press', 'When clicked', 'An extra effect of every button.')),
	title('Sounds', 'sound'), az(...Object.entries(sound.USES).map(([k, name]) => opt(name, null, 'sound.' + k, choose(Object.entries(sound.SOUNDS).map(([id, s]) => [id, s.name]), look.all()['sound.' + k] || sound.standard(k), v => { look.change({ ['sound.' + k]: v === sound.standard(k) ? null : v }); setTimeout(() => sound.play('test', v), 60) }, { label: name }))), num('sound.pitch', 'Pitch'), num('sound.volume', 'Volume'))]
const switches = () => [sample(toggle(true, () => {}, { label: 'Example' }), toggle(false, () => {}, { label: 'Example' }), slider({ min: 0, max: 100, value: 60, unit: '%', label: 'Example' })), title('Scrollbar', 'down'), az(tint('style.scrollbar', 'Colour', null, 'line', true), num('own.scrollbar', 'Width', '0 hides it. The mouse wheel still scrolls.')),
	title('Sliders', 'sliders'), az(one('own.sliderColor', 'Colour'), pick('own.sliderLook', 'Design'), pick('own.sliderKnob', 'Knob'), num('own.sliderWidth', 'Width')),
	title('Switches', 'button'), az(num('own.switchSize', 'Size'), pick('style.switchDetail', 'Design'), pick('motion.switch', 'Motion'), pick('style.switchShape', 'Shape', 'Of switches, not of check boxes.'), pick('menuSwitches', 'Type'), tint('style.knob', 'Colour of the knob', 'Also of sliders.', 'knob'), tint('style.off', 'Colour when off', null, 'switch'), tint('style.on', 'Colour when on', null, 'switch'))]
const text = () => [title('Headings', 'type'), az(one('own.headColor', 'Colour'), pick('own.headings', 'Design'), pick('own.headCase', 'Letters'), num('own.headSize', 'Size')),
	title('Symbols', 'star'), az(one('own.symbolColor', 'Colour', 'In the navigation, headings and buttons.'), onoff('own.symbolFill', 'Filled in'), num('own.symbolSize', 'Size'), num('own.symbolWeight', 'Thickness')),
	title('Text', 'pencil'), az(one('own.selection', 'Colour of marked text'), num('own.lineHeight', 'Height of lines'), pick('own.textShadow', 'Shadow'), num('own.textSpacing', 'Space between letters'), pick('own.weight', 'Thickness'), tint('style.danger', 'Colour of warnings', null, 'text', true), tint('style.dimText', 'Colour of dim text', null, 'text', true), tint('style.faintText', 'Colour of faint text', null, 'text', true), tint('clientText', 'Colour of text', null, 'text', true))]

const menus = () => [sample(btn({ text: 'Dialog', icon: 'window' }, () => { ask('An example', 'This is how dialogs look.', 'Done') }), btn({ text: 'Menu', icon: 'down' }, e => { menu(e.currentTarget, [{ text: 'First', icon: 'box' }, { text: 'Second', icon: 'folder' }, null, { text: 'Delete', icon: 'trash', danger: true }]) }), btn({ text: 'Message', icon: 'chat' }, () => { toast('This is a message') })),
	title('Behind dialogs', 'layers'), az(num('own.veilBlur', 'Blur'), num('own.veil', 'Darkness')),
	title('Hints and messages', 'chat'), az(pick('own.hints', 'Hints', 'What a button is for, when the mouse rests on it.'), num('own.toastTime', 'Messages: how long'), pick('own.toastPlace', 'Messages: place')),
	title('Menus and dialogs', 'window'), az(one('own.menuColor', 'Colour'), num('own.dialogCorner', 'Corners of dialogs'), num('own.menuRoom', 'Height of menu lines'), num('own.menuOpacity', 'Opacity', 'What is behind them is blurred.'))]

/** A small launcher, drawn with what is picked. A click on a part of it goes to its settings. */
function scene() {
	const note = 'Click a part to change it.', said = h('small', note), dead = e => { e.inert = true; return e }
	const spot = (cls, page, tab, name, ...kids) => { const to = e => { e.stopPropagation(); go('settings', page, 'tab:' + tab) }; return h('div.spot' + cls, { role: 'link', tabindex: 0, 'aria-label': name, data: { name }, onclick: to, onkeydown: e => { if (e.key === 'Enter') to(e) } }, ...kids) }
	const say = e => { const s = e.target.closest?.('.spot'); said.textContent = s ? s.dataset.name : note }
	const nav = (ic, n) => h('span', icon(ic), n)
	return h('div.minilook', { onpointerover: say, onfocusin: say, onpointerleave: () => { said.textContent = note } },
		spot('.sc-window.p-panel', 'window', 'Window', 'Window: colour, picture, edge',
			spot('.sc-side.p-side', 'window', 'Sidebar', 'Behind the navigation: colour, picture',
				spot('.sc-on.p-selected', 'buttons', 'Selected', 'Selected: what is open', nav('box', 'Instances')), spot('', 'layout', 'Navigation', 'Navigation: position, size, names', nav('shirt', 'Cosmetics'), nav('image', 'Media'))),
			h('div.sc-page',
				spot('.sc-head', 'text', 'Headings', 'Headings: colour, design, size', title('Heading', 'sparkle')),
				spot('.sc-card.p-card', 'cards', 'Cards', 'Cards: colour, picture, corners', spot('.grow', 'text', 'Text', 'Text: colour, thickness, shadow', 'Text', h('small', 'Small text')), spot('', 'switches', 'Switches', 'Switches: design, shape, colour', dead(toggle(true, () => {}, { label: 'Example' })), dead(toggle(false, () => {}, { label: 'Example' })))),
				spot('.sc-card.p-card', 'cards', 'Cards', 'Cards: colour, picture, corners', spot('.grow', 'cards', 'Fields', 'Fields: colour, edge, height', dead(field({ icon: 'search', placeholder: 'Field' }))), spot('', 'switches', 'Sliders', 'Sliders: design, colour, width', dead(slider({ min: 0, max: 100, value: 60, unit: '%', label: 'Example' })))),
				h('div.sc-foot', spot('', 'buttons', 'All buttons', 'Buttons: colour, style, size', dead(btn({ text: 'Play', icon: 'play', kind: 'accent' })), dead(btn({ text: 'Button', icon: 'folder' }))), spot('.sc-toast', 'menus', 'Hints and messages', 'Messages: place, how long', icon('check'), 'Message')))), said)
}
function looks({ draw }) {
	const mine = store.get('myLooks', []), now = look.now()
	const mini = l => {
		const c = (k, std) => look.paint(look.color(l[k] || look.solid(std))), P = look.PARTS
		return h('div.mini', { style: { background: c('style.panel', P.panel[1]) } }, h('div.s', { style: { background: c('style.sidebar', P.sidebar[1]) } }, h('b', { style: { background: c('accent', '4F8CFF') } }), h('b', { style: { background: c('style.faintText', '60606C') } }), h('b', { style: { background: c('style.faintText', '60606C') } })), h('div.w', h('b', { style: { background: c('style.card', P.card[1]) } }), h('b', { style: { background: c('style.card', P.card[1]) } }), h('b', { style: { background: c('accent', '4F8CFF') } }), h('b', { style: { background: c('style.button', P.button[1]) } })))
	}
	const use = async l => {
		// a look that is nowhere else is not lost
		if (Object.keys(now).length && ![...look.READY, ...mine].some(x => look.same(x.look, now)) && !await ask('Use this look?', 'The present one is not saved and would be gone.', 'Use it')) return
		look.use(l)
		draw()
	}
	const save = h('div.bar', { style: { 'margin-bottom': '.9em' } }, btn({ text: 'Save this look', icon: 'save', kind: 'accent' }, async () => { const n = await askText('Save this look', '', 'Save', { placeholder: 'Name', max: 32 }); if (n) { store.set({ myLooks: [...mine, { name: n, look: now }] }); draw() } }))
	const chance = h('div.bar', { style: { 'margin-bottom': '.9em' } }, btn({ text: 'Surprise me', icon: 'wand', hint: 'Colours and shapes by chance' }, () => { const old = now; look.use(look.chance()); draw(); toast('A new look', { icon: 'wand', button: 'Undo', time: 9000, do: () => { look.use(old); draw() } }) }))
	const code = plain('Use a look from a friend', 'Paste the code that you were given.', btn({ text: 'Use a code', icon: 'download' }, async () => { const t = await askText('Use a code', '', 'Use it', { placeholder: 'CLOOK-…', max: 20000 }); if (!t) return; const l = look.decode(t); if (!l) return toast('That is not the code of a look', { bad: true }); await use(l) }))
	const own = mine.length ? h('div.grid.looks', mine.map((l, i) => h('button.tile.p-card.mv', { type: 'button', class: look.same(l.look, now) ? 'on' : '', onclick: () => use(l.look), oncontextmenu: e => { e.preventDefault(); menu(e, [{ text: 'Rename', icon: 'pencil', do: async () => { const n = await askText('Rename', l.name, 'Save', { max: 32 }); if (n) { store.set({ myLooks: mine.map((x, k) => k === i ? { ...x, name: n } : x) }); draw() } } }, { text: 'Delete', icon: 'trash', danger: true, do: () => { store.set({ myLooks: mine.filter((x, k) => k !== i) }); draw() } }]) } }, mini(l.look), h('span.ell', l.name)))) : empty('save', 'No look is saved yet. Make one you like, then save it here to come back to it.')
	return [
		title('Basics', 'sparkle'), scene(), az(tint('accent', 'Accent colour', 'Play, chosen things and sliders.', 'accent'), pick('corners', 'Corners', 'Of everything. Sharp wins over every single corner.'),
			opt('Font', 'One of these, or any font of this computer.', 'font', fontButton(look.value('font'), v => look.change({ font: v }), 'Font')), num('menuScale', 'Size of everything', '100% keeps the Vanilla font sharp.')),
		title('Ready looks', 'sparkle'), chance, h('div.grid.looks', look.READY.map(l => h('button.tile.p-card.mv', { type: 'button', class: look.same(l.look, now) ? 'on' : '', onclick: () => use(l.look) }, mini(l.look), h('span', l.name)))),
		title('Share', 'link'), az(code,
			plain('Give this look to a friend', 'Copies it as a line of text. Pictures are not in it.', btn({ text: 'Copy as code', icon: 'copy' }, async () => { await navigator.clipboard.writeText(look.code()); toast('The look is copied as a line of text') })),
			plain('Buttons and motion as in the client', 'Shape and style of buttons, switches and everything that moves follow what is set in the client, until something else is picked here.', toggle(look.together(), v => { store.set({ likeClient: v }); draw() }, { label: 'Buttons and motion as in the client' })),
			plain('Copy the client’s look', 'Colours, corners and pictures too.', btn({ text: 'Copy', icon: 'download' }, async () => { const old = { ...look.all() }; await look.fromClient(store.info.client); draw(); toast('The launcher looks like the client now', { button: 'Undo', time: 9000, do: () => { const now = look.all(); look.change({ ...Object.fromEntries(Object.keys(now).map(k => [k, null])), ...old }); draw() } }) })),
			plain('Give this look to the client', 'In every instance that shares client settings.', btn({ text: 'Give', icon: 'upload' }, async () => { if (!await ask('Give this look to the client?', 'Colours, buttons, switches and motion of the client become those of the launcher, in every instance that shares client settings. Its look from before is kept under Saved settings.', 'Do it')) return; await store.setClient(await look.toClient(store.info.client)); toast('The client gets it with the next start') }))),
		title('Your looks', 'user'), save, own,
		h('p.dim', { style: { 'margin-top': '1em' } }, 'A look is colours, corners, pictures and buttons. Layout, motion, sounds, sizes and themes stay as they are.'),
	]
}

// ---------- the game ----------

const modrinth = ({ draw }) => [az(
	plain('Modrinth App', store.info.modrinth ? 'It signs you in and starts the game.' : 'It was not found.', btn({ text: 'Find it', icon: 'folder', kind: 'bare' }, async () => { const [f] = await call('pick', { kind: 'program', title: 'Pick Modrinth App.exe' }); if (f) { store.set({ modrinthProgram: f }); await store.flush(); store.info.modrinth = true; store.loadInstances(); draw() } }), btn({ text: 'Open it', icon: 'link', off: !store.info.modrinth }, () => call('modrinth_show'))),
	flag('modrinthHidden', 'Keep it in the background', 'It starts your game without showing its window.'),
	plain('Folder of its data', store.get('modrinthFolder', '') || 'Found by itself.', store.get('modrinthFolder', '') && btn({ icon: 'undo', hint: 'Find it by itself' }, () => { store.set({ modrinthFolder: null }); store.flush().then(store.loadInstances); draw() }), btn({ text: 'Another one', icon: 'folder', kind: 'bare' }, async () => { const [f] = await call('pick', { kind: 'folder', title: 'The folder with app.db' }); if (f) { store.set({ modrinthFolder: f }); await store.flush(); store.loadInstances(); draw() } })))]
const sharing = () => [title('New instances share', 'link'), h('p.dim', { style: { 'margin-bottom': '.6em' } }, 'What is shared is the same in all instances that share it, and stays when one is deleted. Each instance can change it in its Settings tab.'), az(flag('share.client', 'Client settings', 'Mods, keys and look of Competent Client.'), flag('share.vanilla', 'Minecraft settings', 'Keys, video, sound and language.'), flag('share.configs', 'Mod configs', 'Between instances of the same version and loader.'), flag('share.cosmetics', 'Themes and wardrobe'))]

// ---------- general ----------

function controls({ draw }) {
	const keys = store.get('keys', {})
	const key = id => {
		const b = btn({ text: keyOf(id).replace('Arrow', '') || 'None' }, () => {
			b.querySelector('span').textContent = 'Press keys…'
			const end = () => { removeEventListener('keydown', f, true); draw() }
			const f = e => {
				e.preventDefault()
				e.stopImmediatePropagation()
				if (e.key === 'Escape') return end()
				const k = e.key === 'Delete' || e.key === 'Backspace' ? '' : keyName(e)
				if (k === null) return
				const other = k && Object.keys(KEYS).find(x => x !== id && keyOf(x) === k)
				if (other) toast(`${k} was “${KEYS[other][0]}”, which has no key now`)
				store.set({ keys: { ...store.get('keys', {}), [id]: k, ...other && { [other]: '' } } })
				end()
			}
			addEventListener('keydown', f, true)
			b.addEventListener('blur', end, { once: true })
		})
		b.dataset.keys = ''
		return plain(KEYS[id][0], null, id in keys && btn({ icon: 'undo', kind: 'bare small', hint: 'The original: ' + KEYS[id][1].replace('Arrow', '') }, () => { const k = { ...keys }; delete k[id]; store.set({ keys: k }); draw() }), b)
	}
	return [h('p.dim', { style: { 'margin-bottom': '.8em' } }, 'Click a key to change it. Delete takes it away, Esc stops.'), az(...Object.keys(KEYS).map(key))]
}
const launcher = ({ draw }) => [title('Files', 'folder'), az(plain('Folder of the launcher', store.info.folder, btn({ text: 'Open', icon: 'folder' }, () => call('open_folder', { id: null, sub: '' })))),
	title('Startup', 'bolt'), az(flag('closeToTray', 'Close to the tray', 'The launcher keeps running when its window is closed. Otherwise it ends, unless a game runs.', false), plain('Start page', null, choose([['cosmetics/themes', 'Themes'], ['cosmetics/wardrobe', 'Wardrobe'], ['instances', 'Instances'], ['media/screenshots', 'Screenshots']].sort((a, b) => a[1].localeCompare(b[1])), store.get('startPage', 'instances'), v => store.set({ startPage: v }), { label: 'Start page' }))),
	title('While playing', 'play'), az(
		plain('When a game starts', 'In the tray the launcher needs almost nothing of the computer.', choose([['minimize', 'Minimize'], ['keep', 'Stay open'], ['tray', 'To the tray']], store.get('whilePlaying', 'keep'), v => { store.set({ whilePlaying: v }); draw() })), store.get('whilePlaying', 'keep') === 'tray' && flag('comeBack', 'Come back after the game', 'The window opens again, without getting in front.'))]
/** What plays in Spotify, over the launcher (js/spotify.js). */
function spotify_({ draw }) {
	const on = spotify.value('on'), is = (k, name, small) => plain(name, small, toggle(spotify.value(k), v => spotify.change({ [k]: v }), { label: name }))
	const list = (k, name, small) => plain(name, small, choose(spotify.CHOICES[k], spotify.value(k), v => spotify.change({ [k]: v }), { label: name }))
	const per = (k, name, small, min) => plain(name, small, slider({ min, max: k === 'size' ? 150 : 100, value: spotify.value(k), unit: '%', label: name, live: v => spotify.change({ [k]: v }) }))
	return [rows(plain('Spotify overlay', 'Shows the song that plays in the Spotify app, with buttons for it. No sign-in is needed.', toggle(on, v => { spotify.change({ on: v }); draw() }, { label: 'Spotify overlay' }))),
		...on ? [title('Look', 'palette'), az(is('tint', 'Colour of the cover'), list('design', 'Design'), per('opacity', 'Opacity', null, 30), list('place', 'Place', 'Or drag it to where you want it.'), is('bar', 'Progress', 'A click on it goes to that part of the song.'), per('size', 'Size', null, 75)),
			title('When it shows', 'clock'), az(is('paused', 'While paused'), is('closed', 'While Spotify is closed', 'With a button that opens it.'))] : []]
}
function updates() {
	const u = store.info.update
	return [az(flag('clientUpdates', 'Update the client by itself', 'In instances made here, before the game starts.'), flag('launcherUpdates', 'Update the launcher by itself', 'When it starts, and every half an hour. Checked by its signature.'),
				plain('Competent Launcher ' + store.info.version, u?.ready ? `${u.version} is ready.` : u?.version ? `${u.version} is ${u.progress ? 'coming, ' + Math.round(u.progress * 100) + '%' : 'out'}.` : null, u?.ready ? btn({ text: 'Restart and update', icon: 'download', kind: 'accent' }, install) : btn({ text: 'Look for an update', icon: 'refresh' }, async () => { const r = await call('update_look'); if (!r) toast('This is the newest version') }))),
			u?.changes?.length ? h('ul.dim', { style: { padding: '.6em 0 0 1.8em' } }, u.changes.flatMap(c => (c.lines || []).map(l => h('li', l)))) : null]
}

// ---------- what is saved ----------

async function saved({ draw, actions }) {
	fill(actions, btn({ text: 'Save now', icon: 'refresh', hint: 'Bring all instances and what is saved together' }, async () => { await call('sync_now'); await draw(); toast('Everything is saved') }))
	const l = await call('saved_list')
	return [h('p.dim', { style: { 'margin-bottom': '.9em' } }, 'Settings that instances share. They are kept here, apart from any instance, with older copies to go back to.'), l.length ? rows(...l.map(s => row(s.title, [s.time && ago(s.time), s.from && 'from ' + s.from, many(s.files, 'file'), size(s.size)].filter(Boolean).join(', '),
			btn({ text: s.copies.length ? many(s.copies.length, 'older copy', 'older copies') : 'No older copies', icon: 'clock', off: !s.copies.length }, e => menu(e.currentTarget, s.copies.map(t => ({ text: when(t), do: async () => { if (await ask('Go back to this copy?', `${s.title} of ${when(t)}. The present ones become a copy, too. Instances that share them get it with the next start.`, 'Go back')) { await call('saved_restore', { part: s.part, time: t }); toast('The older copy is back') } } })), { right: true })),
			btn({ icon: 'trash', kind: 'bare danger', hint: 'Forget it' }, async () => { if (await ask(`Forget ${s.title}?`, 'Instances keep what they have. The saved ones and their older copies are deleted here.', 'Forget', true)) { await call('saved_forget', { part: s.part }); draw() } })))) : empty('save', 'Nothing is saved yet. It starts with the first instance that shares something.')]
}
