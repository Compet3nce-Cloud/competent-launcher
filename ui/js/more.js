// The launcher's own options of its look, which the client does not have: one table, and how they get onto the window.
// A percentage becomes --o-name: 1.2, pixels --o-name: 12px, a colour --o-name: #.... Everything that is not at its standard is also
// data-xname on <html>. css/more.css and the rest of the css use them, always with the standard as the fallback.
const names = (...l) => l.map(x => Array.isArray(x) ? x : [x.toLowerCase().replaceAll(' ', '_'), x])
const CASES = [['written', 'As written'], ['upper', 'CAPITALS'], ['lower', 'small letters']]

export const CHOICES = {
	'own.buttonCase': ['written', CASES],
	'own.chips': ['filled', names('Accent', 'Filled', 'Outline', ['text', 'Only text'])],
	'own.headCase': ['written', CASES],
	'own.headings': ['line', names(['bar', 'Bar at the left'], ['box', 'Box'], 'Line', ['middle', 'Middle'], 'Plain', 'Underline')],
	'own.hints': ['normal', names(['once', 'At once'], 'Late', 'Never', 'Normal', 'Soon')],
	'own.hoverEdge': ['normal', names('None', 'Normal', 'Thick', 'Thin')],
	'own.mark': ['edge', names(['edge', 'Edge'], 'Filled', 'Frame', 'None')],
	'own.menuMotion': ['grow', names('Drop', 'Fade', 'Grow', 'None', 'Rise', 'Unfold')],
	'own.nav': ['layout', names(['layout', 'As the layout'], ['bottom', 'Bar at the bottom'], ['top', 'Bar at the top'], 'Floating', ['rail', 'Left edge'])],
	'own.navAlign': ['left', names('Left', 'Middle', 'Right')],
	'own.navNames': ['both', names(['names', 'Only names'], ['symbols', 'Only symbols'], ['both', 'Symbols and names'])],
	'own.pageMotion': ['rise', names('Drop', 'Fade', 'None', 'Rise', 'Slide', 'Turn', 'Zoom')],
	'own.pageWidth': ['full', names('Full', 'Medium', 'Narrow')],
	'own.pattern': ['none', names(['checks', 'Checks'], 'Diagonal', 'Dots', 'Glow', 'Grid', 'Lines', 'None')],
	'own.pointer': ['system', names('Cross', 'Dot', 'Pickaxe', ['pixel', 'Pixel arrow'], 'Ring', 'Sword', ['system', 'Windows'])],
	'own.sliderKnob': ['round', names('Bar', 'Diamond', 'None', 'Round', 'Square')],
	'own.sliderLook': ['line', names('Blocks', 'Dots', 'Filled', 'Line', 'Thick', 'Wedge')],
	'own.textShadow': ['none', names('Glow', ['hard', 'Minecraft'], 'None', 'Soft')],
	'own.toastPlace': ['bottom_right', names('Bottom left', 'Bottom middle', 'Bottom right', 'Top left', 'Top middle', 'Top right')],
	'own.weight': ['normal', names(['black', 'Black'], 'Bold', 'Light', 'Normal', 'Strong')],
	'own.winButtons': ['plain', names('Dots', 'Plain', 'Round')],
}
/** name: [least, most, standard, unit] */
export const NUMBERS = {
	'own.buttonShadow': [0, 20, 0, ' px'], 'own.buttonSize': [75, 150, 100, '%'], 'own.buttonSpacing': [0, 30, 0, '%'],
	'own.cardGap': [0, 400, 100, '%'], 'own.cardShadow': [0, 30, 0, ' px'], 'own.dialogCorner': [0, 30, 10, ' px'], 'own.edgeWidth': [0, 6, 0, ' px'],
	'own.fieldHeight': [80, 150, 100, '%'], 'own.headSize': [70, 180, 100, '%'], 'own.lineHeight': [100, 200, 135, '%'],
	'own.menuOpacity': [40, 100, 100, '%'], 'own.menuRoom': [60, 250, 100, '%'], 'own.navSize': [80, 130, 100, '%'],
	'own.patternStrength': [10, 200, 100, '%'], 'own.pictureCorner': [0, 40, 5, ' px'], 'own.pointerSize': [12, 64, 28, ' px'],
	'own.rowHeight': [75, 170, 100, '%'], 'own.scrollbar': [0, 20, 10, ' px'], 'own.sliderWidth': [60, 170, 100, '%'], 'own.switchSize': [70, 150, 100, '%'],
	'own.symbolSize': [70, 150, 100, '%'], 'own.symbolWeight': [50, 170, 100, '%'], 'own.textSpacing': [0, 20, 0, '%'], 'own.tileSize': [60, 200, 100, '%'],
	'own.toastTime': [40, 400, 100, '%'], 'own.veil': [0, 95, 53, '%'], 'own.veilBlur': [0, 20, 0, ' px'], 'own.windowGap': [0, 24, 0, ' px'],
}
/** [name, colour or whose colour it is until another one is picked] */
export const COLORS = {
	'own.buttonText': ['Text of buttons', 'clientText'], 'own.edgeColor': ['Edge of the window', 'accent'], 'own.focusColor': ['Field in use', 'accent'], 'own.headColor': ['Headings', 'clientText'],
	'own.hoverColor': ['Edge under the mouse', 'accent'], 'own.menuColor': ['Menus', '19191E'], 'own.pointerColor': ['Mouse pointer', 'FFFFFF'],
	'own.selection': ['Marked text', 'accent'], 'own.sliderColor': ['Sliders', 'accent'], 'own.symbolColor': ['Symbols', 'style.dimText'],
}
export const FLAGS = { 'own.buttonIcons': true, 'own.cardEdge': false, 'own.logo': true, 'own.restAway': false, 'own.symbolFill': false, 'own.titleLine': true }
const KEYS = [CHOICES, NUMBERS, COLORS, FLAGS].flatMap(Object.keys)

// ---------- every type of button by itself ----------

const SHAPES = [['same', 'As all buttons'], ...names('Arrow', 'Bubble', ['cut', 'Cut corners'], 'Hexagon', 'Leaf', 'Pill', 'Rounded', 'Sharp', 'Slanted', 'Tab', 'Ticket')]
const STYLES = [['same', 'As it was made'], ...names('Bevel', 'Filled', 'Glass', 'Gradient', 'Neon', ['text', 'Only text'], 'Outline', 'Raised', 'Soft', 'Underline')]
/** id: [name, what it is, where, {btn: is drawn on a face, on: where the chosen one is drawn, onText: the chosen one, back/text/on.../: whose colours they are, size: false when it is set elsewhere}]. A to Z. */
export const KINDS = {
	arrows: ['Back and forward', 'The arrows beside the title.', '#bar .arrows button', { back: 'style.panel', text: 'style.dimText' }],
	seg: ['Choices and tabs', 'One of a few, side by side.', '.seg button', { on: ['.seg > .gl', '.seg:not(.glides) button.on'], onText: '.seg button.on', back: 'style.field', text: 'style.dimText', onBack: 'accent' }],
	danger: ['Delete', 'What takes something away.', '.btn.danger:not(.bare)', { btn: true, back: 'style.button', text: 'style.danger' }],
	accent: ['Main buttons', 'Save, Create and the like.', '.btn.accent:not(.play)', { btn: true, back: 'accent', text: 'clientText' }],
	menu: ['Menus', 'The lines of a menu.', '.menu button', { on: ['.menu button.on'], onText: '.menu button.on', back: 'own.menuColor', text: 'clientText', onBack: 'own.menuColor', onTextOf: 'accent' }],
	nav: ['Navigation', 'Instances, Cosmetics, Media and Settings.', '#nav button', { on: ['#nav > .gl'], onText: '#nav button.on', back: 'style.sidebar', text: 'style.dimText', onBack: 'style.selected', size: false }],
	play: ['Play', 'Starts a game.', '.btn.play.accent', { btn: true, back: 'accent', text: 'clientText' }],
	bare: ['Quiet buttons', 'Without a background until the mouse is on them.', '.btn.bare:not(.danger)', { btn: true, back: 'style.card', text: 'style.dimText' }],
	find: ['Search in the navigation', 'And the symbols beside it.', '#side .find', { back: 'style.field', text: 'style.dimText', size: false }],
	list: ['Settings list', 'The list at the left of this page.', '.gearlist button', { on: ['.gearlist > .gl'], onText: '.gearlist button.on', back: 'style.panel', text: 'style.dimText', onBack: 'style.selected' }],
	square: ['Symbol buttons', 'With a symbol and no text.', '.btn.square:not(.bare):not(.accent):not(.danger)', { btn: true, back: 'style.button', text: 'clientText' }],
	pick: ['Value pickers', 'With an arrow at both sides.', '.pick', { back: 'style.field', text: 'clientText', size: false }],
	window: ['Window buttons', 'Minimize, maximize and close.', '#windowbuttons button', { back: 'style.panel', text: 'style.dimText' }],
}
const KIND = new Set()
for (const [id, [name, , , o]] of Object.entries(KINDS)) {
	const k = x => { const n = `own.${id}-${x}`; KIND.add(n); return n }
	CHOICES[k('shape')] = ['same', SHAPES]
	CHOICES[k('style')] = ['same', STYLES]
	COLORS[k('back')] = [name, o.back]
	COLORS[k('hover')] = [name, 'style.hover']
	COLORS[k('text')] = [name, o.text]
	COLORS[k('lineColor')] = [name, 'style.scrollbar']
	NUMBERS[k('line')] = [0, 6, 0, ' px']
	if (o.size !== false) NUMBERS[k('size')] = [75, 150, 100, '%']
	if (o.on) { COLORS[k('onBack')] = [name, o.onBack]; COLORS[k('onText')] = [name, o.onTextOf || 'clientText'] }
}
const RADIUS = { rounded: '6px', sharp: '0', pill: '2em', leaf: '1em 0', tab: '9px 9px 0 0', bubble: '1.1em 1.1em 1.1em 2px', ticket: '3px' }
const CUT = {
	arrow: 'polygon(0 0, calc(100% - .7em) 0, 100% 50%, calc(100% - .7em) 100%, 0 100%)', cut: 'polygon(.5em 0, 100% 0, 100% calc(100% - .5em), calc(100% - .5em) 100%, 0 100%, 0 .5em)',
	hexagon: 'polygon(.6em 0, calc(100% - .6em) 0, 100% 50%, calc(100% - .6em) 100%, .6em 100%, 0 50%)', slanted: 'polygon(.55em 0, 100% 0, calc(100% - .55em) 100%, 0 100%)',
}
const TICKET = 'radial-gradient(circle at 0 50%, #0000 .36em, #000 .39em) 0 0 / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, #0000 .36em, #000 .39em) 100% 0 / 51% 100% no-repeat'
/** [background, [edges]] of a style. b: its colour, a: the colour of its lines. */
const drawn = (style, b, a) => ({
	bevel: [b, ['inset 2px 2px #ffffff45', 'inset -2px -2px #00000066', 'inset 0 0 0 1px #000']], filled: [b, []], glass: ['linear-gradient(#ffffff2e, #ffffff12)', ['inset 0 0 0 1px #ffffff38', 'inset 0 1px #ffffff50']],
	gradient: [`linear-gradient(rgb(255 255 255 / .16), rgb(0 0 0 / .22)), ${b}`, []], neon: ['#0006', [`inset 0 0 0 1.5px ${a}`, `0 0 .5em ${a}`]], text: ['none', []], outline: ['none', [`inset 0 0 0 1.5px ${a}`]],
	raised: [b, ['inset 0 -3px #0006', 'inset 0 1px #ffffff2e']], soft: [`color-mix(in srgb, ${a} 20%, transparent)`, []], underline: ['none', [`inset 0 -2px ${a}`]],
}[style])

/** The css of the types that are not as they were made. paint(k): a colour as a background, moving(where, k): makes it move if it does. */
export function kinds(value, standard, hex, paint, moving) {
	let css = ''
	const R = 'html:root:root:root:root:root:root:root '
	const rule = (l, d) => { const t = Object.entries(d).filter(x => x[1] !== undefined).map(([p, x]) => `${p}: ${x}`).join('; '); if (t) css += `${[l].flat().map(s => R + s).join(', ')} { ${t} }\n` }
	for (const [id, [, , where, o]] of Object.entries(KINDS)) {
		const k = x => `own.${id}-${x}`, is = x => value(k(x)) !== standard(k(x)), get = x => is(x) ? value(k(x)) : undefined
		const shape = get('shape'), style = get('style'), line = get('line'), size = get('size'), colour = is('back')
		const put = (s, back, edges) => rule(s, o.btn ? { '--fb': back, '--fs': edges } : { background: back, 'box-shadow': edges })
		const edge = line ? [`inset 0 0 0 ${line}px ${is('lineColor') ? '#' + hex(k('lineColor')) : 'var(--scroll)'}`] : []
		const over = b => b === 'none' ? 'rgb(255 255 255 / .1)' : `linear-gradient(rgb(255 255 255 / .1) 0 0), ${b}`
		const filled = { accent: 'var(--accent-fill)', play: 'var(--accent-fill)', pick: 'var(--field)', find: 'var(--field)' }[id] || 'var(--button)'
		// how it is, and under the mouse
		if (style || colour || line) {
			const own = colour ? paint(k('back')) : undefined, [b, e] = style ? drawn(style, own || filled, colour ? '#' + hex(k('back')) : id === 'danger' ? 'var(--danger)' : 'var(--accent)') : [own, []]
			const lines = [...edge, ...e].join(', ') || (style || colour && o.btn ? 'none' : undefined)
			put(where, b, lines)
			if (b) put(where + ':hover:not(:disabled):not(.on)', is('hover') ? paint(k('hover')) : over(b), lines)
			if (colour && (!style || ['bevel', 'filled', 'raised'].includes(style))) moving(R + where + (o.btn ? ' > .face' : ''), k('back'))
		}
		if (is('hover') && !(style || colour)) put(where + ':hover:not(:disabled):not(.on)', paint(k('hover')))
		// the chosen one
		if (o.on) {
			if (style || is('onBack') || line) {
				const own = is('onBack') ? paint(k('onBack')) : undefined, [b, e] = style ? drawn(style, own || (id === 'seg' ? 'var(--accent-fill)' : 'var(--selected)'), is('onBack') ? '#' + hex(k('onBack')) : 'var(--accent)') : [own, []]
				put(o.on, b, [...edge, ...e].join(', ') || undefined)
				// its button itself stays clear: the marker behind it is what shows
				if (o.on[0].endsWith('.gl') && (style || colour || line)) rule(o.onText, { background: 'none', 'box-shadow': 'none' })
				if (is('onBack') && (!style || ['bevel', 'filled', 'raised'].includes(style))) for (const s of o.on) moving(R + s, k('onBack'))
			}
			if (is('onText')) rule([o.onText, o.onText + ' svg'], { color: '#' + hex(k('onText')) })
			else if (style && ['text', 'outline', 'underline', 'soft', 'neon', 'glass'].includes(style)) rule(o.onText, { color: 'var(--text)' })
		}
		if (is('text')) { rule(where + (o.on ? ':not(.on)' : ''), { color: '#' + hex(k('text')) }); if (id === 'pick') rule('.pick .st', { color: 'inherit' }) }
		else if (o.back === 'accent' && ['text', 'outline', 'underline', 'neon'].includes(style)) rule(where, { color: colour ? '#' + hex(k('back')) : 'var(--accent)' })
		else if (o.back === 'accent' && ['soft', 'glass'].includes(style)) rule(where, { color: 'var(--text)' })
		else if (o.back === 'accent' && colour) rule(where, { color: lightOf(hex(k('back'))) > .42 ? '#14161C' : '#FFFFFF' })
		if (shape) {
			const all = [where, ...(o.on || [])], faces = o.btn ? where + ' > .face' : all
			rule(all, { 'border-radius': RADIUS[shape] || '0' })
			rule(faces, { 'clip-path': CUT[shape] || 'none', mask: shape === 'ticket' ? TICKET : 'none' })
		}
		if (size) rule(where, id === 'window' ? { zoom: size / 100 } : { 'font-size': `calc(1em * ${size / 100})` })
	}
	return css
}
const lightOf = h => { const f = i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(0) + .7152 * f(2) + .0722 * f(4) }

/** Belongs to a look that is saved or given to somebody: colours and shapes, not sizes, places, motion or the mouse. */
const LOOK = new Set(['buttonShadow', 'buttonText', 'cardEdge', 'cardShadow', 'chips', 'dialogCorner', 'edgeColor', 'edgeWidth', 'focusColor', 'headColor', 'headings', 'hoverColor', 'hoverEdge', 'mark', 'menuColor', 'menuOpacity', 'pattern', 'patternStrength', 'pictureCorner', 'selection', 'sliderColor', 'sliderKnob', 'sliderLook', 'symbolColor', 'symbolFill', 'textShadow', 'winButtons'].map(k => 'own.' + k))
export const inLook = k => LOOK.has(k) || KIND.has(k) && !k.endsWith('-size')

const WEIGHT = { light: 300, strong: 600, bold: 700, black: 900 }, EDGE = { none: '0px', thin: '1px', thick: '3px' }
/** v: what becomes a property, data: what becomes data-..., hex(k): the (first) colour of k. */
export function put(v, data, value, standard, hex, sharp) {
	for (const k of KEYS) {
		const x = value(k)
		if (x === standard(k)) continue
		const n = k.slice(4).toLowerCase()
		if (sharp && ['dialogcorner', 'picturecorner'].includes(n)) continue
		data['x' + n] = k in CHOICES ? x.replace('_', '') : ''
		if (k in NUMBERS) v['--o-' + n] = NUMBERS[k][3] === '%' ? x / 100 : x + 'px'
		if (k in COLORS) v['--o-' + n] = '#' + hex(k)
	}
	if (data.xweight) v['--o-weight'] = WEIGHT[data.xweight]
	if (data.xhoveredge) v['--o-hoveredge'] = EDGE[data.xhoveredge]
	if (data.xpagemotion) v['--o-pagemotion'] = data.xpagemotion === 'none' ? 'none' : 'go-' + data.xpagemotion
	if (data.xmenumotion) v['--o-menumotion'] = data.xmenumotion === 'none' ? 'none' : 'go-' + data.xmenumotion
	if (data.xpointer) v['--o-cursor'] = cursor(data.xpointer, value('own.pointerSize'), hex('own.pointerColor'))
}

// ---------- mouse pointers ----------

/** Drawn on 16 x 16 dots: # is the edge, o the colour, d the colour darker, w wood. */
const DOTS = {
	pixel: ['#', '##', '#o#', '#oo#', '#ooo#', '#oooo#', '#ooooo#', '#oooooo#', '#ooooooo#', '#oooo####', '#oo#oo#', '#o##oo#', '##  #oo#', '#   #oo#', '     ##'],
	sword: ['####', '#oo##', '#ooo##', '##ooo##', ' ##ooo##', '  ##ooo##', '   ##ooo##', '    ##ooo## ##', '     ##ooo##d#', '      ##ood#d#', '       ##dd##', '       #dd#w#', '        ###ww##', '         ##www#', '            #ww#', '             ###'],
	pickaxe: ['  #####', ' #ooood##', '#########d##', '     ##www#d#', '      #ww##od#', '     #ww# #od#', '    #ww#   #od#', '   #ww#    #od#', '  #ww#     #od#', ' #ww#      #od#', '#ww#        ###', '###'],
}
const TIP = { pixel: [0, 0], sword: [0, 0], pickaxe: [1, 1], cross: [8, 8], dot: [8, 8], ring: [8, 8] }
/** A picture of it, and the value for css. */
export const pointer = (kind, size, hex = 'FFFFFF') => `data:image/svg+xml,${encodeURIComponent(drawing(kind, size, hex))}`
const cursor = (kind, size, hex) => `url("${pointer(kind, size, hex)}") ${TIP[kind].map(t => Math.round(t / 16 * size)).join(' ')}, default`
function drawing(kind, size, hex) {
	const c = '#' + hex, dark = '#' + [0, 2, 4].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * .62).toString(16).padStart(2, '0')).join('')
	const body = DOTS[kind] ? DOTS[kind].flatMap((l, y) => [...l].map((d, x) => d === ' ' ? '' : `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${{ '#': '#111', o: c, d: dark, w: '#8A5A2B' }[d]}"/>`)).join('')
		: kind === 'dot' ? `<circle cx="8" cy="8" r="4.5" fill="${c}" stroke="#111" stroke-width="1.2"/>`
		: kind === 'ring' ? `<circle cx="8" cy="8" r="5.6" fill="none" stroke="#111" stroke-width="3.2"/><circle cx="8" cy="8" r="5.6" fill="none" stroke="${c}" stroke-width="1.8"/><circle cx="8" cy="8" r="1.1" fill="${c}"/>`
		: `<path d="M8 1v14M1 8h14" stroke="#111" stroke-width="3.2"/><path d="M8 1.7v12.6M1.7 8h12.6" stroke="${c}" stroke-width="1.5"/>`
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="${DOTS[kind] ? 'crispEdges' : 'auto'}">${body}</svg>`
}
