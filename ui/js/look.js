// How the launcher looks: the same parts, names and values as the client's look (Customization > Client look), so that a look can go
// from one to the other. What is not at its standard is kept in the setting "look".
import * as store from './store.js'
import { call, src, h } from './ui.js'
import { player, drop } from './film.js'
import * as sound from './sound.js'
import * as own from './more.js'

const { get, set, tell } = store

/** Parts with a colour, a picture, corners and an outline: key -> [name, colour, corner, how solid it is when a theme is behind it]. Alphabetical. */
export const PARTS = {
	button: ['Buttons', '24242C', 6, 1], card: ['Cards', '24242C', 6, .9], field: ['Fields', '0C0C10', 5, .8], hover: ['Under the mouse', '2E2E38', 0, .95],
	knob: ['Knob of switches', 'FFFFFF', 0, 1], selected: ['Selected', '2C2C36', 6, .95], sidebar: ['Sidebar', '1B1B21', 8, .8], off: ['Switch off', '4A4A55', 0, 1], on: ['Switch on', '2FCB6B', 0, 1], panel: ['Window', '141418', 10, .74],
}
/** Single colours. */
export const COLORS = { accent: ['Accent', '4F8CFF'], 'style.danger': ['Danger', 'FF5C5C'], 'style.dimText': ['Dim text', '9A9AA8'], 'style.faintText': ['Faint text', '60606C'], 'style.line': ['Lines', '2A2A33'], 'style.scrollbar': ['Scrollbar', '7A7A88'], clientText: ['Text', 'FFFFFF'] }
export { KINDS } from './more.js'
export const PICS = ['button', 'card', 'field', 'panel', 'selected', 'sidebar']
const SHORT = { sidebar: 'side' }

const names = (...l) => l.map(x => Array.isArray(x) ? x : [x.toLowerCase().replaceAll(' ', '_'), x])
export const CHOICES = {
	menuButtonStyle: ['filled', names('Bevel', 'Dashed', 'Double', 'Filled', 'Glass', 'Gradient', 'Left bar', 'Minimal', 'Neon', 'Outline', 'Raised', 'Soft', 'Underline')],
	menuButtonShape: ['rounded', names('Arrow', 'Bubble', ['cut', 'Cut corners'], 'Hexagon', 'Leaf', 'Pill', 'Rounded', 'Sharp', 'Slanted', 'Tab', 'Ticket')],
	menuLayout: ['lobby', names('Bento', 'Cover flow', 'Inventory', 'Launch pad', 'Lobby', 'Mini', 'Orbit', 'Shelf', 'Split', 'Stage', 'Tabs', 'Workbench')],
	layoutPictures: ['screenshots', names('Drawn', ['theme', 'My theme'], ['screenshots', 'Newest screenshot'])],
	menuSwitches: ['switch', names('Checkbox', 'Switch')],
	'style.switchShape': ['round', names('Round', 'Slim', 'Square')],
	'style.switchDetail': ['plain', names(['day', 'Day and night'], 'Depth', 'Glass', 'Glow', 'Neon', 'Plain', 'Symbols')],
	'motion.hover': ['none', names('Glow', 'Grow', 'Lift', 'None', 'Pulse', ['running', 'Running light'], 'Shake', 'Shine')],
	'motion.press': ['none', names('Bounce', 'Flash', 'None', ['push', 'Push in'], 'Ripple', 'Sparks', 'Wave')],
	'motion.idle': ['none', names('Breathe', 'Float', 'None', ['running', 'Running light'], 'Shine')],
	'motion.switch': ['slide', names('Bounce', 'Drop', 'Fade', 'None', 'Slide', 'Spring', 'Stretch', 'Wave')],
	corners: ['rounded', names('Rounded', 'Sharp')],
	instances: ['grid', names('Banners', 'Compact', 'Glass', 'Grid', 'List', 'Outlines', 'Table', 'Tiles')],
	...own.CHOICES,
}
/** Kinds of buttons the client does not have, and what is nearest to them there. */
const NEAREST = { menuButtonStyle: { bevel: 'raised', dashed: 'outline', double: 'outline', gradient: 'filled' }, menuButtonShape: { arrow: 'slanted', bubble: 'rounded', hexagon: 'slanted', ticket: 'cut' } }
/** Where the navigation is: a bar at the top, if nothing else is said. */
const FRAME = { launch_pad: 'rail', orbit: 'float', stage: 'rail' }
/** The fonts that come along, with the names they have in the client: [id, name, family]. Any font of the computer is "device:Its name". */
export const FONTS = [['caveat', 'Caveat', 'Caveat'], ['cormorant', 'Cormorant Garamond', 'Cormorant'], ['exo2', 'Exo 2', '"Exo 2"'], ['monoton', 'Monoton', 'Monoton'], ['oxanium', 'Oxanium', 'Oxanium'], ['anta', 'Smooth', 'Anta'], ['uniform', 'Uniform', 'Uniform'], ['pixel', 'Vanilla', 'Pixel']]
export const fontName = id => id.startsWith('device:') ? id.slice(7) : FONTS.find(f => f[0] === id)?.[1] || 'Vanilla'
const faces = new Map()
/** What to write for font-family. A font of the computer is asked for by its full name ("Arial Bold"), and by its family if that is none. */
export function family(id) {
	if (!id.startsWith('device:')) return FONTS.find(f => f[0] === id)?.[2] || 'Pixel'
	const name = id.slice(7).replace(/["\\\n]/g, '')
	if (!faces.has(name)) { const own = 'device-' + faces.size; faces.set(name, own); const f = new FontFace(own, `local("${name}")`); document.fonts.add(f); f.load().catch(() => {}) }
	return `"${faces.get(name)}", "${name}"`
}
/** name: [least, most, standard, unit] */
export const NUMBERS = { 'motion.strength': [30, 250, 100, '%'], animSpeed: [30, 250, 100, '%'], menuScale: [80, 150, 100, '%'], textScale: [80, 140, 100, '%'], themeShade: [0, 80, 0, '%'], themeBlur: [0, 20, 0, ' px'], panelBlur: [0, 20, 0, ' px'], 'sound.pitch': [50, 200, 100, '%'], 'sound.volume': [0, 100, 60, '%'], ...own.NUMBERS }

// ---------- values ----------

export const all = () => get('look', {})
let tried
/** Shows a value without keeping it, while the mouse is on it in a list. Nothing: back to what is picked. */
export function peek(c) { if (!c && !tried) return; tried = c; apply() }
/** What the client has for something that looks and moves the same in both, as long as nothing else is picked here. */
const TOGETHER = ['menuButtonShape', 'menuButtonStyle', 'menuSwitches', 'style.switchShape', 'style.switchDetail', 'animations', 'animSpeed', 'motion.hover', 'motion.press', 'motion.idle', 'motion.switch', 'motion.strength']
export const together = () => get('likeClient', true)
function ofClient(k) { return together() && TOGETHER.includes(k) ? read(k, store.info.client?.[k]) : undefined }
export const fromTheClient = k => !(k in all()) && ofClient(k) !== undefined && ofClient(k) !== original(k)
export function value(k) {
	let v = tried && k in tried ? tried[k] : all()[k]
	if (k === 'font') return typeof v !== 'string' ? 'pixel' : v === 'system' ? 'device:Segoe UI' : v.startsWith('device:') || FONTS.some(f => f[0] === v) ? v : 'pixel'
	// (a choice that is not there any more, as an old layout, counts as none)
	if (v !== undefined && !(CHOICES[k] && !CHOICES[k][1].some(x => x[0] === v))) return v
	return ofClient(k) ?? original(k)
}
/** Without anything that was picked, here or in the client. */
export function original(k) {
	if (k === 'font') return 'pixel'
	if (CHOICES[k]) return CHOICES[k][0]
	if (NUMBERS[k]) return NUMBERS[k][2]
	if (k in own.FLAGS) return own.FLAGS[k]
	// (the first colour of another one, until one is picked)
	if (own.COLORS[k]) { const c = own.COLORS[k][1]; return solid(/^[0-9A-F]{6}$/.test(c) ? c : color(value(c)).colors[0]) }
	if (COLORS[k]) return solid(COLORS[k][1])
	const [, part, what] = k.match(/^style\.(\w+)(?:\.(\w+))?$/) || []
	if (PARTS[part]) return { undefined: solid(PARTS[part][1]), corner: PARTS[part][2], opacity: 100, picture: '', fit: 'fill', pictureOpacity: ['knob', 'on', 'off'].includes(part) ? 100 : 60, zoom: 100, shade: 0, under: false, outline: 'original', outlineColor: solid('5A5A66'), outlineWidth: 1 }[what]
	return k === 'animations' ? true : undefined
}
export function change(c, quiet) {
	tried = null
	const l = { ...all() }
	for (const [k, v] of Object.entries(c)) { if (v === null) delete l[k]; else l[k] = v }
	// back at the standard: it does not have to be kept
	for (const k of Object.keys(c)) if (l[k] !== undefined && l[k] === standardOf(k)) delete l[k]
	set({ look: l })
	apply()
	if (!quiet) tell('look', c)
}
export const standardOf = k => ofClient(k) ?? original(k)
/** Whether something else than the standard is picked for it. */
export const changed = k => { const v = all()[k]; return v !== undefined && v !== standardOf(k) }
/** A value as the client writes it, in ours; undefined when it is nothing we have. */
function read(k, t) {
	const s = original(k)
	if (t === undefined || t === null || s === undefined) return undefined
	const v = typeof s === 'number' ? Math.round(+t) : typeof s === 'boolean' ? FLAG[t] : String(t).includes(';') ? write(color(t)) : String(t).toLowerCase()
	return v === undefined || Number.isNaN(v) || (CHOICES[k] && !CHOICES[k][1].some(x => x[0] === v)) ? undefined : v
}
const FLAG = { true: true, false: false }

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

/** The colour at a place (0..1) of it, as an animated one is there now. */
export const first = c => '#' + c.colors[0]

// ---------- putting it on ----------

const pics = {}
let theme = false
export const themed = on => { if (on !== theme) { theme = on; apply() } }

export function apply() {
	const el = document.documentElement, s = el.style, v = {}, data = {}
	let extra = ''
	const films = {}, moves = value('animations')
	const sharp = value('corners') === 'sharp'
	const moving = (sel, c) => { if (c.mode === 'animated') extra += `${sel} { animation: flow ${(300 / c.speed).toFixed(2)}s steps(${Math.round(9000 / c.speed)}) infinite }\n` }
	for (const [k, [, , corner, alpha]] of Object.entries(PARTS)) {
		const n = SHORT[k] || k, c = color(value('style.' + k)), o = value(`style.${k}.opacity`) / 100
		const a = theme || o < 1 ? Math.min(1, alpha * o) : 1
		v['--' + n] = paint(c, a)
		// (where two colours are mixed, one of a fade has to do)
		v[`--${n}-1`] = rgb(c.colors[0], a)
		moving({ button: '.btn:not(.accent):not(.bare) > .face', hover: '.btn:hover > .face, .tile:hover, .inst:hover, .item:hover, .proj:hover', knob: '.sw i', on: '.sw.on', off: '.sw:not(.on)', selected: '.p-selected, #nav button.on, .gear button.on' }[k] || '.p-' + n, c)
		if (!corner) continue
		const shape = n === 'button' && value('menuButtonShape')
		v['--r-' + n] = sharp || shape === 'sharp' ? '0px' : shape === 'pill' ? '2em' : value(`style.${k}.corner`) + 'px'
		const line = value(`style.${k}.outline`)
		v[`--${n}-lw`] = line === 'own' ? value(`style.${k}.outlineWidth`) + 'px' : line === 'original' && k === 'field' ? '1px' : '0px'
		v[`--${n}-lc`] = line === 'own' ? rgb(color(value(`style.${k}.outlineColor`)).colors[0]) : line === 'original' && k === 'field' ? 'var(--line)' : 'transparent'
		const name = PICS.includes(k) && value(`style.${k}.picture`), p = pics[name]
		if (name && !p) load(name)
		if (p?.url) {
			const fit = value(`style.${k}.fit`), zoom = value(`style.${k}.zoom`), shade = value(`style.${k}.shade`) / 100
			// a video plays in the window and in the sidebar; on small things it is a moving picture
			if (p.video && p.moving && moves && BIG[k]) { films[k] = { url: p.moving, fit, shade, po: value(`style.${k}.pictureOpacity`) / 100 }; data[n + 'film'] = '' }
			const url = !BIG[k] && moves && p.moving || p.url
			v[`--${n}-pic`] = `${shade ? `linear-gradient(rgb(0 0 0 / ${shade}), rgb(0 0 0 / ${shade})), ` : ''}url("${url}") ${fit === 'tile' ? `0 0 / ${Math.round(p.width * zoom / 100)}px auto repeat` : 'center / ' + { fill: 'cover', whole: 'contain', stretch: '100% 100%' }[fit] + ' no-repeat'}`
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
	const hex = k => color(value(k)).colors[0]
	own.put(v, data, value, original, hex, sharp)
	extra += own.kinds(value, original, hex, k => paint(color(value(k))), (sel, k) => moving(sel, color(value(k))))
	const panel = hex('style.panel')
	// menus and dialogs are always readable, and the window is never see-through to nothing
	v['--dialog'] = `color-mix(in srgb, #${panel} 88%, ${light(panel) > .4 ? '#FFF' : '#3A3A48'})`
	if ('xmenucolor' in data) v['--dialog'] = v['--o-menucolor']
	if ('xmenuopacity' in data) v['--dialog'] = `color-mix(in srgb, ${v['--dialog']} ${value('own.menuOpacity')}%, transparent)`
	v['--base'] = '#' + panel
	if (light(panel) > .4) data.light = ''
	v['--font'] = family(value('font'))
	// dots of the pixel font on whole pixels of the screen, as long as no other size is wanted
	const k = value('menuScale') / 100 * value('textScale') / 100, d = devicePixelRatio || 1
	v['--scale'] = k === 1 && value('font') === 'pixel' && d % 1 ? Math.max(8, Math.round((16 * d - .01) / 8) * 8) / 16 / d : k
	v['--t'] = 100 / value('animSpeed')
	v['--s'] = value('motion.strength') / 100
	v['--theme-shade'] = value('themeShade') / 100
	v['--theme-blur'] = value('themeBlur')
	v['--blur'] = value('panelBlur')
	Object.assign(data, {
		btn: value('menuButtonStyle').replace('_', ''), shape: sharp && value('menuButtonShape') === 'rounded' ? 'sharp' : value('menuButtonShape'), layout: value('menuLayout').replace('_', ''), switches: value('menuSwitches'), swshape: value('style.switchShape'), swlook: value('style.switchDetail'),
		hover: value('motion.hover'), press: value('motion.press'), idle: value('motion.idle'), flip: value('motion.switch'), font: value('font').split(':')[0],
	})
	const nav = value('own.nav')
	data.frame = { layout: FRAME[value('menuLayout')] || 'top', bottom: 'top', floating: 'float' }[nav] || nav
	// some layouts have a Play button of their own colour, until an accent is picked
	if (value('accent') === solid(COLORS.accent[1]) && data.btn === 'filled') data.plain = ''
	if (data.btn === 'filled') delete data.btn
	if (!moves) data.still = ''
	if (value('panelBlur') && theme) data.blur = ''
	for (const [n, x] of Object.entries(v)) if (s.getPropertyValue(n) !== String(x)) s.setProperty(n, x)
	for (const n of [...s]) if (n.startsWith('--o-') && !(n in v)) s.removeProperty(n)
	for (const n of Object.keys(el.dataset)) if (!(n in data)) delete el.dataset[n]
	for (const [n, x] of Object.entries(data)) if (el.dataset[n] !== x) el.dataset[n] = x
	const st = document.getElementById('moving') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'moving' }))
	if (extra) extra += '@keyframes flow { to { background-position: -200% 0 } }'
	if (st.textContent !== extra) st.textContent = extra
	for (const k in BIG) film(k, films[k])
	sound.setup(all())
}
store.on('client', c => { if (TOGETHER.some(k => k in c)) apply() })
store.on('settings', c => { if ('likeClient' in c) { apply(); tell('look', { redraw: true }) } })
matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => apply())

async function load(name) {
	pics[name] = { url: '' }
	try {
		const p = await call('look_picture', { name })
		const me = pics[name] = { url: src(p.file), width: p.width, video: p.video }
		apply()
		// made once; until then, or without ffmpeg, its first picture is there
		if (p.video) { me.moving = src(await store.job(call('look_moving', { name }))); apply() }
	} catch { /* it is gone: the colour shows */ }
}

const BIG = { panel: 'main', sidebar: 'side' }, playing = {}
/** The video behind the window or the sidebar. */
function film(k, f) {
	const now = playing[k]
	if (now && now.src !== f?.url) { drop(now.v); now.v.remove(); delete playing[k] }
	if (!f) return
	const v = playing[k]?.v || player(f.url)
	v.style.cssText = `object-fit:${{ whole: 'contain', stretch: 'fill' }[f.fit] || 'cover'};opacity:${f.po};filter:${f.shade ? `brightness(${1 - f.shade})` : 'none'}`
	if (playing[k]) return
	playing[k] = { src: f.url, v }
	v.className = 'partfilm'
	v.setAttribute('aria-hidden', 'true')
	document.getElementById(BIG[k]).prepend(v)
	v.play().catch(() => {})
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
	make('Amethyst', '1A1426,150F20,261C38,33264C,432F66,4A3372,120C1C', [130, 130, 100, 100, 100, 100, 100], '3D2E5A,7C68A4,B8A6DA,8672AE', { menuButtonStyle: 'gradient', ...corners(12, 12, 9, 9, 7), accent: solid('A66BFF'), 'style.on': solid('A66BFF'), 'style.off': solid('52446E') }),
	make('Cherry', '24161C,1E1116,35202A,472A38,5C3446,5C3446,180D12', [130, 130, 100, 100, 100, 100, 100], '52323F,96707F,D8B4C2,A3808E', { menuButtonShape: 'bubble', ...corners(14, 14, 12, 12, 10), accent: solid('FF8FB4'), 'style.on': solid('FF8FB4'), 'style.off': solid('6A4655'), 'own.mark': 'filled' }),
	make('Deepslate', '1E1F23,191A1D,2A2B30,3A3B42,4A4C55,484A53,121316', [130, 130, 100, 100, 100, 100, 100], '3E4047,7C7F8A,ABAEB9,7F828D', { corners: 'sharp', menuButtonShape: 'sharp', menuButtonStyle: 'bevel', accent: solid('6FA8C9'), 'style.off': solid('50525B'), 'own.sliderKnob': 'square' }),
	make('Emerald', '0E1A15,0B1511,16281F,1E382B,284C3A,27503C,08100C', [130, 130, 100, 100, 100, 100, 100], '24412F,5B8A71,9CC7AF,6C9880', { menuButtonShape: 'hexagon', accent: solid('2ECC7A'), 'style.on': solid('2ECC7A'), 'style.off': solid('3A5447'), 'own.headings': 'bar' }),
	make('Glass', '10141C,0C1017,9FB4D8,9FB4D8,B4C6E6,B4C6E6,080A10', [72, 45, 16, 24, 34, 40, 60], '5A6478,8A97AE,B6C0D2,8C98AE', { 'line-panel': '6D7A92', 'line-card': '46516A', accent: solid('4FA8E8'), 'style.off': solid('59657C') }),
	make('Light', 'EEF1F6,E0E5EE,FFFFFF,D5DCE8,CBD6E8,C6D4EC,FFFFFF', [140, 140, 100, 100, 100, 100, 100], 'C2CAD8,8995A8,4A5A78,66779A', { 'style.danger': solid('C62828'), clientText: solid('1A1E28'), 'line-panel': 'B4BECE', 'line-field': 'B4BECE', accent: solid('5B9BFF'), 'style.knob': solid('2C3648'), 'style.on': solid('2FBE6A'), 'style.off': solid('A9B3C2') }),
	make('Midnight', '0A0F1F,0D1428,151E3A,1A2546,22315C,20305A,060A15', [130, 130, 100, 100, 100, 100, 100], '26345A,5C6C9A,96A4C8,6C7AA2', { 'line-panel': '26345A', accent: solid('6470F0'), 'style.on': solid('6470F0'), 'style.off': solid('36426A') }),
	make('Nether', '1E0F0F,180B0B,2E1616,421D1B,5A2622,5E2620,120707', [130, 130, 100, 100, 100, 100, 100], '4C2320,96605A,D8AAA2,A3736B', { menuButtonShape: 'cut', menuButtonStyle: 'gradient', accent: solid('FF6A2B'), 'style.on': solid('FF8A2B'), 'style.off': solid('5E3430'), 'own.cardEdge': true }),
	make('Ocean', '0B1A24,08151E,102733,163645,1E495C,1C4C62,061018', [130, 130, 100, 100, 100, 100, 100], '1C4254,5688A0,9CC6D8,6893A6', { menuButtonShape: 'pill', ...corners(14, 14, 10, 10, 9), accent: solid('28B8D8'), 'style.on': solid('28B8D8'), 'style.off': solid('345463'), 'own.sliderLook': 'thick' }),
	make('Sharp', '101012,151517,202023,27272B,303036,303036,09090A', [130, 130, 100, 100, 100, 100, 100], '3A3A40,7A7A82,A2A2AC,74747E', { corners: 'sharp', menuButtonShape: 'sharp', ...corners(0, 0, 0, 0, 0), 'line-panel': '5A5A62', accent: solid('D9541E') }),
	make('Soft', '1F1B26,26212E,322C3C,3A3346,443C52,443B54,16131B', [130, 130, 100, 100, 100, 100, 100], '3E374A,7D7290,B2A8C2,857A98', { menuButtonShape: 'pill', ...corners(14, 14, 10, 8, 8), accent: solid('9A6AD8'), 'style.on': solid('9A6AD8'), 'style.off': solid('5A5068') }),
	make('Sunset', '251A20,1E141A,362530,4A3038,60403F,63413F,181015', [130, 130, 100, 100, 100, 100, 100], '54383F,A07A74,E0BEB0,AE8A80', { ...corners(12, 12, 9, 8, 7), accent: 'fade;100;FF9A3C,FF4F6B', 'style.on': solid('FF8A4A'), 'style.off': solid('6A4A4C'), 'own.hoverColor': solid('FFB070') }),
	make('Terminal', '070B07,050805,0B120B,0D170D,122412,143014,030503', [130, 130, 100, 100, 100, 100, 100], '1B3A1B,2E7A2E,58C858,3A923A', { corners: 'sharp', menuButtonShape: 'sharp', menuButtonStyle: 'outline', clientText: solid('8CFF8C'), accent: solid('33E233'), 'style.knob': solid('8CFF8C'), 'style.on': solid('1E8A1E'), 'style.off': solid('1F3A1F'), 'own.chips': 'outline', 'own.pattern': 'lines', 'own.sliderLook': 'blocks' }),
]
/** A look is only how things are coloured and shaped: never the layout, sizes, fonts, motion or sounds. */
export const part = k => (k.startsWith('style.') && !k.startsWith('style.switch') && original(k) !== undefined) || ['accent', 'clientText', 'corners', 'menuButtonShape', 'menuButtonStyle'].includes(k) || own.inLook(k)
/** The look as it is, also what comes from the client. */
export const now = () => Object.fromEntries([...new Set([...Object.keys(all()), 'menuButtonShape', 'menuButtonStyle'])].filter(k => part(k) && value(k) !== original(k)).map(k => [k, value(k)]))
export function use(look) {
	const c = {}
	for (const k of Object.keys(all())) if (part(k)) c[k] = null
	// what the look leaves as it was made is not what the client has
	for (const k of TOGETHER) if (part(k) && !(k in look)) c[k] = original(k)
	change({ ...c, ...look })
}
const plain = l => Object.entries(l).filter(([k, v]) => v !== original(k))
export const same = (a, b) => { const x = plain(a); return x.length === plain(b).length && x.every(([k, v]) => String(v) === String(b[k])) }

// ---------- looks as a line of text, and by chance ----------

/** Whether v is something that k can be; what it is then, or undefined. */
function fits(k, v) {
	const s = part(k) && !/\.(picture|fit|pictureOpacity|zoom|shade)$/.test(k) ? original(k) : undefined
	if (s === undefined || typeof v !== typeof s) return undefined
	if (CHOICES[k]) return CHOICES[k][1].some(x => x[0] === v) ? v : undefined
	if (typeof v === 'number') { const [min, max] = NUMBERS[k] || { corner: [0, 24], opacity: [0, 150], outlineWidth: [1, 8] }[k.split('.')[2]] || [0, 100]; return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined }
	if (typeof v === 'boolean') return v
	return k.endsWith('.outline') ? ['none', 'original', 'own'].includes(v) ? v : undefined : v.includes(';') ? write(color(v)) : undefined
}
const clean = l => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, fits(k, v)]).filter(x => x[1] !== undefined))
/** The present look without its pictures, to give to somebody. */
export const code = () => 'CLOOK-' + btoa(JSON.stringify(clean(now())))
/** A look out of such a line; null when it is none. What is not known is left out. */
export function decode(text) {
	try { const l = JSON.parse(atob(text.trim().match(/^CLOOK-([\w+/=]+)$/)[1])); return l && typeof l === 'object' && !Array.isArray(l) ? clean(l) : null } catch { return null }
}
/** Dark colours of one kind, an accent that goes with them, and shapes: everything stays readable. */
export function chance() {
	const any = l => l[Math.floor(Math.random() * l.length)], hue = Math.random() * 360, deep = .18 + Math.random() * .3
	const hsl = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12; return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0') }; return (f(0) + f(8) + f(4)).toUpperCase() }
	const a = solid(hsl((hue + any([0, 0, 30, 150, 180, 210])) % 360, .6 + Math.random() * .35, .6)), r = any([0, 4, 8, 12, 16]), kind = k => any(CHOICES[k][1])[0]
	return make('', [.09, .075, .135, .18, .24, .25, .05].map(l => hsl(hue, deep, l)).join(), [130, 130, 100, 100, 100, 100, 100], [.24, .5, .74, .55].map(l => hsl(hue, deep * .7, l)).join(), { ...corners(r, r, r * .7 | 0, r * .7 | 0, r * .6 | 0), accent: a, 'style.on': a, 'style.off': solid(hsl(hue, deep * .6, .32)), menuButtonShape: kind('menuButtonShape'), menuButtonStyle: kind('menuButtonStyle'), 'own.chips': kind('own.chips'), 'own.headings': kind('own.headings'), 'own.mark': kind('own.mark'), 'own.sliderKnob': any(['bar', 'diamond', 'round', 'square']), 'own.sliderLook': kind('own.sliderLook') }).look
}

// ---------- between the launcher and the client ----------

/** What the two have in common. Sizes of text and menus, fonts, layouts and sounds are each one's own. */
const SHARED = k => !k.startsWith('own.') && (part(k) || TOGETHER.includes(k))
export async function fromClient(client) {
	const c = {}
	for (const k of Object.keys(all())) if (SHARED(k)) c[k] = null
	const pictures = []
	for (const [k, t] of Object.entries(client)) {
		if (!SHARED(k)) continue
		if (k.endsWith('.picture')) { if (t) { c[k] = String(t); pictures.push(String(t)) } continue }
		const v = read(k, t)
		if (v !== undefined) c[k] = v
	}
	// (corners of the client are for its smaller menus)
	if (pictures.length) await call('look_take', { names: pictures })
	change(c)
}
/** Settings for the client that make it look like the launcher; what is at its standard is taken out. */
export async function toClient(client) {
	const c = {}
	for (const k of Object.keys(client)) if (SHARED(k) && !(k in all()) && ofClient(k) === undefined && !(TOGETHER.includes(k) && read(k, client[k]) === undefined)) c[k] = null
	const pictures = []
	for (const [k, v] of Object.entries(all())) if (SHARED(k)) { c[k] = typeof v === 'boolean' || typeof v === 'number' ? String(v) : NEAREST[k]?.[v] || v; if (k.endsWith('.picture') && v) pictures.push(v) }
	if (pictures.length) await call('look_send', { names: pictures })
	return c
}
