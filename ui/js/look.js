// How the launcher looks: the same parts, names and values as the client's look (Customization > Client look), so that a look can go
// from one to the other. What is not at its standard is kept in the setting "look".
import { get, set, tell } from './store.js'
import { call, src } from './ui.js'
import * as sound from './sound.js'

/** Parts with a colour, a picture, corners and an outline: key -> [name, colour, corner, how solid it is when a theme is behind it]. Alphabetical. */
export const PARTS = {
	button: ['Buttons', '24242C', 6, 1], card: ['Cards', '24242C', 6, .9], field: ['Fields', '0C0C10', 5, .8], hover: ['Under the mouse', '2E2E38', 0, .95],
	knob: ['Knob of switches', 'FFFFFF', 0, 1], selected: ['Selected', '2C2C36', 6, .95], sidebar: ['Sidebar', '1B1B21', 8, .8], off: ['Switch off', '4A4A55', 0, 1], on: ['Switch on', '2FCB6B', 0, 1], panel: ['Window', '141418', 10, .74],
}
/** Single colours. */
export const COLORS = { accent: ['Accent', '4F8CFF'], 'style.danger': ['Danger', 'FF5C5C'], 'style.dimText': ['Dim text', '9A9AA8'], 'style.faintText': ['Faint text', '60606C'], 'style.line': ['Lines', '2A2A33'], 'style.scrollbar': ['Scrollbar', '7A7A88'], clientText: ['Text', 'FFFFFF'] }
export const PICS = ['button', 'card', 'field', 'panel', 'selected', 'sidebar']
const SHORT = { sidebar: 'side' }

const names = (...l) => l.map(x => Array.isArray(x) ? x : [x.toLowerCase().replaceAll(' ', '_'), x])
export const CHOICES = {
	menuButtonStyle: ['filled', names('Filled', 'Glass', 'Left bar', 'Minimal', 'Neon', 'Outline', 'Raised', 'Soft', 'Underline')],
	menuButtonShape: ['rounded', names(['cut', 'Cut corners'], 'Leaf', 'Pill', 'Rounded', 'Sharp', 'Slanted', 'Tab')],
	menuLayout: ['lobby', names('Bento', 'Cover flow', 'Inventory', 'Launch pad', 'Lobby', 'Mini', 'Orbit', 'Shelf', 'Split', 'Stage', 'Tabs', 'Workbench')],
	layoutPictures: ['screenshots', names('Drawn', ['theme', 'My theme'], ['screenshots', 'Newest screenshot'])],
	menuSwitches: ['switch', names('Checkbox', 'Switch')],
	'style.switchShape': ['round', names('Round', 'Slim', 'Square')],
	'motion.hover': ['none', names('Glow', 'Grow', 'Lift', 'None', 'Pulse', ['running', 'Running light'], 'Shake', 'Shine')],
	'motion.press': ['none', names('Bounce', 'Flash', 'None', ['push', 'Push in'], 'Ripple', 'Sparks', 'Wave')],
	'motion.idle': ['none', names('Breathe', 'Float', 'None', ['running', 'Running light'], 'Shine')],
	'motion.switch': ['slide', names('Bounce', 'Drop', 'Fade', 'None', 'Slide', 'Spring', 'Stretch', 'Wave')],
	corners: ['rounded', names('Rounded', 'Sharp')],
	font: ['pixel', [['anta', 'Anta'], ['caveat', 'Caveat'], ['cormorant', 'Cormorant'], ['exo2', 'Exo 2'], ['monoton', 'Monoton'], ['oxanium', 'Oxanium'], ['pixel', 'Pixel'], ['system', 'System']]],
	instances: ['grid', names('Banners', 'Compact', 'Glass', 'Grid', 'List', 'Outlines', 'Table', 'Tiles')],
}
/** Where the navigation is: a bar at the top, if nothing else is said. */
const FRAME = { launch_pad: 'rail', orbit: 'float', stage: 'rail' }
const FONTS = { pixel: 'Pixel', anta: 'Anta', caveat: 'Caveat', cormorant: 'Cormorant', exo2: '"Exo 2"', monoton: 'Monoton', oxanium: 'Oxanium', system: '"Segoe UI"' }
/** name: [least, most, standard, unit] */
export const NUMBERS = { 'motion.strength': [30, 250, 100, '%'], animSpeed: [30, 250, 100, '%'], menuScale: [80, 150, 100, '%'], textScale: [80, 140, 100, '%'], themeShade: [0, 80, 0, '%'], themeBlur: [0, 20, 0, ' px'], panelBlur: [0, 20, 0, ' px'], 'sound.volume': [0, 100, 60, '%'] }

// ---------- values ----------

export const all = () => get('look', {})
export function value(k) {
	const v = all()[k]
	// (a choice that is not there any more, as an old layout, counts as none)
	if (v !== undefined && !(CHOICES[k] && !CHOICES[k][1].some(x => x[0] === v))) return v
	if (CHOICES[k]) return CHOICES[k][0]
	if (NUMBERS[k]) return NUMBERS[k][2]
	if (COLORS[k]) return solid(COLORS[k][1])
	const [, part, what] = k.match(/^style\.(\w+)(?:\.(\w+))?$/) || []
	if (PARTS[part]) return { undefined: solid(PARTS[part][1]), corner: PARTS[part][2], opacity: 100, picture: '', fit: 'fill', pictureOpacity: 60, zoom: 100, shade: 0, under: false, outline: 'original', outlineColor: solid('5A5A66'), outlineWidth: 1 }[what]
	return k === 'animations' ? true : undefined
}
export function change(c, quiet) {
	const l = { ...all() }
	for (const [k, v] of Object.entries(c)) { if (v === null) delete l[k]; else l[k] = v }
	// back at the standard: it does not have to be kept
	for (const k of Object.keys(c)) if (l[k] !== undefined && l[k] === standardOf(k)) delete l[k]
	set({ look: l })
	apply()
	if (!quiet) tell('look', c)
}
function standardOf(k) { const keep = all(), had = k in keep, v = keep[k]; delete keep[k]; const d = value(k); if (had) keep[k] = v; return d }

// ---------- colours: "fade;100;FFFFFF,4F8CFF" ----------

export const solid = hex => 'solid;100;' + hex
export function color(s) {
	const p = String(s || '').split(';')
	const colors = (p[2] || '').split(',').map(x => x.replace('#', '').trim()).filter(x => /^[0-9a-f]{6}$/i.test(x)).slice(0, 5)
	if (p.length !== 3 || !colors.length) return { mode: 'solid', speed: 100, colors: ['FFFFFF'] }
	const mode = colors.length > 1 && ['fade', 'animated'].includes(p[0]) ? p[0] : 'solid'
	return { mode, speed: Math.min(300, Math.max(10, +p[1] || 100)), colors }
}
export const write = c => `${c.mode};${c.speed};${(c.mode === 'solid' ? c.colors.slice(0, 1) : c.colors).join(',')}`
const rgb = (hex, a = 1) => a >= 1 ? '#' + hex : `rgb(${parseInt(hex.slice(0, 2), 16)} ${parseInt(hex.slice(2, 4), 16)} ${parseInt(hex.slice(4), 16)} / ${+a.toFixed(3)})`
export function paint(c, a = 1) {
	if (c.mode === 'solid') return rgb(c.colors[0], a)
	const l = c.mode === 'animated' ? [...c.colors, c.colors[0]] : c.colors
	return `linear-gradient(90deg in oklab, ${l.map(x => rgb(x, a)).join(', ')})${c.mode === 'animated' ? ' 0 0 / 200% 100%' : ''}`
}
/** How bright a colour looks, 0..1. */
export function light(hex) { const f = i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(0) + .7152 * f(2) + .0722 * f(4) }

// ---------- putting it on ----------

const pics = {}
let theme = false
export const themed = on => { if (on !== theme) { theme = on; apply() } }

export function apply() {
	const el = document.documentElement, s = el.style, v = {}, data = {}
	let extra = ''
	const sharp = value('corners') === 'sharp'
	const moving = (sel, c) => { if (c.mode === 'animated') extra += `${sel} { animation: flow ${(600 / c.speed).toFixed(2)}s steps(${Math.round(12000 / c.speed)}) infinite }\n` }
	for (const [k, [, , corner, alpha]] of Object.entries(PARTS)) {
		const n = SHORT[k] || k, c = color(value('style.' + k)), o = value(`style.${k}.opacity`) / 100
		v['--' + n] = paint(c, theme || o < 1 ? Math.min(1, alpha * o) : 1)
		if (['button', 'card', 'field', 'panel', 'sidebar'].includes(k)) moving(k === 'button' ? '.btn:not(.accent):not(.bare)' : '.p-' + n, c)
		if (!corner) continue
		v['--r-' + n] = (sharp ? 0 : value(`style.${k}.corner`)) + 'px'
		const line = value(`style.${k}.outline`)
		v[`--${n}-lw`] = line === 'own' ? value(`style.${k}.outlineWidth`) + 'px' : line === 'original' && k === 'field' ? '1px' : '0px'
		v[`--${n}-lc`] = line === 'own' ? rgb(color(value(`style.${k}.outlineColor`)).colors[0]) : line === 'original' && k === 'field' ? 'var(--line)' : 'transparent'
		const name = PICS.includes(k) && value(`style.${k}.picture`), p = pics[name]
		if (name && !p) load(name)
		if (p?.url) {
			const fit = value(`style.${k}.fit`), zoom = value(`style.${k}.zoom`), shade = value(`style.${k}.shade`) / 100
			v[`--${n}-pic`] = `${shade ? `linear-gradient(rgb(0 0 0 / ${shade}), rgb(0 0 0 / ${shade})), ` : ''}url("${p.url}") ${fit === 'tile' ? `0 0 / ${Math.round(p.width * zoom / 100)}px auto repeat` : 'center / ' + { fill: 'cover', whole: 'contain', stretch: '100% 100%' }[fit] + ' no-repeat'}`
			v[`--${n}-po`] = value(`style.${k}.pictureOpacity`) / 100
			data[n + 'pic'] = ''
		}
	}
	const a = color(value('accent'))
	v['--accent'] = '#' + a.colors[0]
	v['--accent-fill'] = a.mode === 'fade' ? paint(a) : 'var(--accent)'
	v['--on-accent'] = a.colors.reduce((n, c) => n + light(c), 0) / a.colors.length > .42 ? '#14161C' : '#FFFFFF'
	if (a.mode === 'animated') {
		const n = a.colors.length
		extra += `@keyframes accent { ${[...a.colors, a.colors[0]].map((c, i) => `${(i / n * 100).toFixed(1)}% { --accent: #${c} }`).join(' ')} }\n`
		v['--accent-time'] = (300 / a.speed).toFixed(2) + 's'
		data.accentmove = ''
	}
	const one = (name, k) => v[name] = '#' + color(value(k)).colors[0]
	one('--text', 'clientText'); one('--dim', 'style.dimText'); one('--faint', 'style.faintText'); one('--line', 'style.line'); one('--scroll', 'style.scrollbar'); one('--danger', 'style.danger')
	// over a picture or video grey text is hard to read
	if (theme) { v['--dim'] = `color-mix(in srgb, ${v['--dim']} 55%, ${v['--text']})`; v['--faint'] = `color-mix(in srgb, ${v['--faint']} 50%, ${v['--text']})`; data.themed = '' }
	const panel = color(value('style.panel')).colors[0]
	// menus and dialogs are always readable, and the window is never see-through to nothing
	v['--dialog'] = `color-mix(in srgb, #${panel} 88%, ${light(panel) > .4 ? '#FFF' : '#3A3A48'})`
	v['--base'] = '#' + panel
	if (light(panel) > .4) data.light = ''
	v['--font'] = FONTS[value('font')] || 'Pixel'
	// dots of the pixel font on whole pixels of the screen, as long as no other size is wanted
	const k = value('menuScale') / 100 * value('textScale') / 100, d = devicePixelRatio || 1
	v['--scale'] = k === 1 && value('font') === 'pixel' && d % 1 ? Math.max(8, Math.round((16 * d - .01) / 8) * 8) / 16 / d : k
	v['--t'] = 100 / value('animSpeed')
	v['--s'] = value('motion.strength') / 100
	v['--theme-shade'] = value('themeShade') / 100
	v['--theme-blur'] = value('themeBlur')
	v['--blur'] = value('panelBlur')
	Object.assign(data, {
		btn: value('menuButtonStyle').replace('_', ''), shape: sharp && value('menuButtonShape') === 'rounded' ? 'sharp' : value('menuButtonShape'), layout: value('menuLayout').replace('_', ''), switches: value('menuSwitches'), swshape: value('style.switchShape'),
		hover: value('motion.hover'), press: value('motion.press'), idle: value('motion.idle'), flip: value('motion.switch'), font: value('font'),
	})
	data.frame = FRAME[value('menuLayout')] || 'top'
	// some layouts have a Play button of their own colour, until an accent is picked
	if (value('accent') === solid(COLORS.accent[1]) && data.btn === 'filled') data.plain = ''
	if (data.btn === 'filled') delete data.btn
	if (!value('animations')) data.still = ''
	if (value('panelBlur') && theme) data.blur = ''
	for (const [n, x] of Object.entries(v)) if (s.getPropertyValue(n) !== String(x)) s.setProperty(n, x)
	for (const n of Object.keys(el.dataset)) if (!(n in data)) delete el.dataset[n]
	for (const [n, x] of Object.entries(data)) if (el.dataset[n] !== x) el.dataset[n] = x
	const st = document.getElementById('moving') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'moving' }))
	if (extra) extra += '@keyframes flow { to { background-position: -200% 0 } }'
	if (st.textContent !== extra) st.textContent = extra
	sound.setup(all())
}
matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => apply())

async function load(name) {
	pics[name] = { url: '' }
	try { const p = await call('look_picture', { name }); pics[name] = { url: src(p.file), width: p.width }; apply() } catch { /* it is gone: the colour shows */ }
}

// ---------- ready looks ----------

const ORDER = ['panel', 'sidebar', 'card', 'button', 'hover', 'selected', 'field']
function make(name, colors, opacity, texts, more = {}) {
	const l = {}
	if (colors) colors.split(',').forEach((c, i) => l['style.' + ORDER[i]] = solid(c))
	if (opacity) opacity.forEach((o, i) => { if (o !== 100) l[`style.${ORDER[i]}.opacity`] = o })
	if (texts) texts.split(',').forEach((c, i) => l['style.' + ['line', 'scrollbar', 'dimText', 'faintText'][i]] = solid(c))
	for (const [k, v] of Object.entries(more)) {
		if (k.startsWith('line-')) { l[`style.${k.slice(5)}.outline`] = 'own'; l[`style.${k.slice(5)}.outlineColor`] = solid(v) } else l[k] = v
	}
	return { name, look: l }
}
const corners = (...c) => Object.fromEntries(['panel', 'sidebar', 'card', 'selected', 'field'].map((k, i) => [`style.${k}.corner`, c[i]]))
export const READY = [
	make('Default'),
	make('Glass', '10141C,0C1017,9FB4D8,9FB4D8,B4C6E6,B4C6E6,080A10', [72, 45, 16, 24, 34, 40, 60], '5A6478,8A97AE,B6C0D2,8C98AE', { 'line-panel': '6D7A92', 'line-card': '46516A', accent: solid('4FA8E8'), 'style.off': solid('59657C') }),
	make('Light', 'EEF1F6,E0E5EE,FFFFFF,D5DCE8,CBD6E8,C6D4EC,FFFFFF', [140, 140, 100, 100, 100, 100, 100], 'C2CAD8,8995A8,4A5A78,66779A', { 'style.danger': solid('C62828'), clientText: solid('1A1E28'), 'line-panel': 'B4BECE', 'line-field': 'B4BECE', accent: solid('5B9BFF'), 'style.knob': solid('2C3648'), 'style.on': solid('2FBE6A'), 'style.off': solid('A9B3C2') }),
	make('Midnight', '0A0F1F,0D1428,151E3A,1A2546,22315C,20305A,060A15', [130, 130, 100, 100, 100, 100, 100], '26345A,5C6C9A,96A4C8,6C7AA2', { 'line-panel': '26345A', accent: solid('6470F0'), 'style.on': solid('6470F0'), 'style.off': solid('36426A') }),
	make('Sharp', '101012,151517,202023,27272B,303036,303036,09090A', [130, 130, 100, 100, 100, 100, 100], '3A3A40,7A7A82,A2A2AC,74747E', { corners: 'sharp', menuButtonShape: 'sharp', ...corners(0, 0, 0, 0, 0), 'line-panel': '5A5A62', accent: solid('D9541E') }),
	make('Soft', '1F1B26,26212E,322C3C,3A3346,443C52,443B54,16131B', [130, 130, 100, 100, 100, 100, 100], '3E374A,7D7290,B2A8C2,857A98', { menuButtonShape: 'pill', ...corners(14, 14, 10, 8, 8), accent: solid('9A6AD8'), 'style.on': solid('9A6AD8'), 'style.off': solid('5A5068') }),
]
/** A look is only how things are coloured and shaped: never the layout, sizes, fonts, motion or sounds. */
export const part = k => (k.startsWith('style.') && k !== 'style.switchShape' && standardOf(k) !== undefined) || ['accent', 'clientText', 'corners', 'menuButtonShape', 'menuButtonStyle'].includes(k)
export const now = (l = all()) => Object.fromEntries(Object.entries(l).filter(([k]) => part(k)))
export function use(look) { const c = {}; for (const k of Object.keys(all())) if (part(k)) c[k] = null; change({ ...c, ...look }) }
export const same = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => String(a[x]) === String(b[x])) }

// ---------- between the launcher and the client ----------

/** What the two have in common. Sizes of text and menus, fonts, layouts and sounds are each one's own. */
const SHARED = k => part(k) || ['menuSwitches', 'style.switchShape', 'animations', 'animSpeed', 'motion.hover', 'motion.press', 'motion.idle', 'motion.switch', 'motion.strength'].includes(k)
const FLAG = { true: true, false: false }
export async function fromClient(client) {
	const c = {}
	for (const k of Object.keys(all())) if (SHARED(k)) c[k] = null
	const pictures = []
	for (const [k, t] of Object.entries(client)) {
		if (!SHARED(k) || standardOf(k) === undefined) continue
		const s = standardOf(k)
		let v = typeof s === 'number' ? Math.round(+t) : typeof s === 'boolean' ? FLAG[t] : String(t).includes(';') ? write(color(t)) : String(t).toLowerCase()
		if (v === undefined || Number.isNaN(v) || (CHOICES[k] && !CHOICES[k][1].some(x => x[0] === v))) continue
		if (k.endsWith('.picture')) { v = String(t); if (!v) continue; pictures.push(v) }
		c[k] = v
	}
	// (corners of the client are for its smaller menus)
	if (pictures.length) await call('look_take', { names: pictures })
	change(c)
}
/** Settings for the client that make it look like the launcher; what is at its standard is taken out. */
export async function toClient(client) {
	const c = {}
	for (const k of Object.keys(client)) if (SHARED(k)) c[k] = null
	const pictures = []
	for (const [k, v] of Object.entries(all())) if (SHARED(k)) { c[k] = typeof v === 'boolean' || typeof v === 'number' ? String(v) : v; if (k.endsWith('.picture') && v) pictures.push(v) }
	if (pictures.length) await call('look_send', { names: pictures })
	return c
}
