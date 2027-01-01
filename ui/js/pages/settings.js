// Settings: the client's mods, how the launcher looks, the game, keys and updates, what is saved.
import { h, icon, btn, field, toggle, slider, segments, choose, row, rows, title, empty, wait, fill, call, menu, ask, askText, toast, oops, size, when, ago, many, dialog } from '../ui.js'
import * as store from '../store.js'
import * as look from '../look.js'
import * as sound from '../sound.js'
import { go, swap, KEYS, keyOf, keyName } from '../app.js'
import { swatch } from '../color.js'
import { edit } from '../editor.js'
import clientMods from '../clientmods.js'

export const page = (ctx, what, sub) => ({ client, customization, game, general, saved })[what](ctx, sub)

// ---------- the client ----------

const STANDARD_ON = ['fps', 'chat']
function client(ctx) {
	let word = '', show = 'all'
	const body = h('div'), list = h('div')
	const shares = () => store.instances.filter(i => i.share?.client && !i.waiting)
	const on = m => { const v = store.client(m.id + '.enabled'); return v === undefined ? STANDARD_ON.includes(m.id) && store.client('mods.startOff') !== 'true' : v === 'true' }
	const draw = () => {
		const w = word.toLowerCase(), l = clientMods.filter(m => (!w || (m.name + ' ' + m.desc).toLowerCase().includes(w)) && (show === 'all' || on(m) === (show === 'on')))
		fill(list, l.length ? [...new Set(l.map(m => m.group))].sort().map(g => [title(g), h('div.grid', { style: { '--min': '21em', gap: '5px' } }, l.filter(m => m.group === g).map(m => row(m.name, m.desc, toggle(on(m), v => store.setClient(v ? { [m.id + '.enabled']: 'true', [m.id + '.shown']: 'true' } : { [m.id + '.enabled']: 'false' }), { label: m.name }))))]) : empty('search', 'Nothing with this name.'))
	}
	ctx.head('Client', ['Settings'])
	ctx.on('client', c => { if (!Object.keys(c).length) draw() })
	const n = shares().length
	fill(body, h('p.dim', { style: { 'margin-bottom': '.9em' } }, n ? `The mods of Competent Client, for ${n === 1 ? shares()[0].name : many(n, 'instance')} sharing these settings. A game that is running takes them over the next time it starts. What each mod can do is set in the client.` : 'The mods of Competent Client. No instance shares these settings yet: turn it on in the Settings tab of an instance.'),
		h('div.bar', h('div.grow', field({ icon: 'search', placeholder: 'Search the client’s mods', live: v => { word = v; draw() } })), segments([['all', 'All'], ['off', 'Off'], ['on', 'On']], 'all', v => { show = v; draw() })), list)
	draw()
	return body
}

// ---------- how the launcher looks ----------

const PARTS = [['buttons', 'Buttons', 'grid'], ['colors', 'Colours', 'palette'], ['instances', 'Instances', 'box'], ['layout', 'Layout', 'layers'], ['looks', 'Looks', 'sparkle'], ['motion', 'Motion', 'wand'], ['parts', 'Parts', 'sliders'], ['sounds', 'Sounds', 'sound'], ['switches', 'Switches', 'check'], ['text', 'Text and size', 'pencil']]

function customization(ctx, tab = 'looks') {
	ctx.head('Customization', ['Settings'], btn({ icon: 'undo', text: 'Reset all', kind: 'bare' }, async () => { if (await ask('Reset the whole look?', 'Colours, buttons, motion, layout, sounds and sizes go back to the original. Looks you saved stay.', 'Reset', true)) { look.change(Object.fromEntries(Object.keys(look.all()).map(k => [k, null]))); swap('settings', 'customization', tab) } }))
	const body = h('div')
	const draw = () => fill(body, { buttons, colors, instances, layout, looks, motion, parts, sounds, switches, text }[tab](draw))
	ctx.on('look', c => { if (c.redraw) draw() })
	draw()
	return h('div', h('div.seg.p-field', { style: { 'margin-bottom': '1em' } }, PARTS.map(([id, n, ic]) => h('button', { type: 'button', class: id === tab ? 'on' : '', onclick: () => swap('settings', 'customization', id) }, icon(ic), n))), body)
}

const pick = (k, name, small, redraw) => row(name, small, choose(look.CHOICES[k][1], look.value(k), v => { look.change({ [k]: v }); redraw?.() }, { label: name }))
const num = (k, name, small) => { const [min, max, , unit] = look.NUMBERS[k]; return row(name, small, slider({ min, max, value: look.value(k), unit, label: name, live: v => look.change({ [k]: v }) })) }
const sample = () => h('div.bar.p-card', { style: { padding: '1em', 'justify-content': 'center' } }, btn({ text: 'Play', icon: 'play', kind: 'accent' }, () => {}), btn({ text: 'Button', icon: 'folder' }, () => {}), btn({ text: 'Delete', icon: 'trash', kind: 'danger' }, () => {}), toggle(true, () => {}, { label: 'Example' }), toggle(false, () => {}, { label: 'Example' }))

/** Tiles to pick one, each showing itself. */
const tiles = (k, draw, make, min = '9em') => h('div.grid', { style: { '--min': min } }, look.CHOICES[k][1].map(([v, name]) => h('button.tile.p-card', { type: 'button', class: look.value(k) === v ? 'on' : '', onclick: () => { look.change({ [k]: v }); draw() } }, make(v), h('span', name))))

const buttons = draw => [sample(), title('Shape', 'crop'), tiles('menuButtonShape', draw, v => h('div.shot', { style: { 'aspect-ratio': '2.6' } }, h('div', { style: { width: '5.4em', height: '1.9em', background: 'var(--accent-fill)', ...{ cut: { 'clip-path': 'polygon(.5em 0, 100% 0, 100% calc(100% - .5em), calc(100% - .5em) 100%, 0 100%, 0 .5em)' }, leaf: { 'border-radius': '1em 0' }, pill: { 'border-radius': '2em' }, rounded: { 'border-radius': '6px' }, slanted: { 'clip-path': 'polygon(.65em 0, 100% 0, calc(100% - .65em) 100%, 0 100%)' }, tab: { 'border-radius': '9px 9px 0 0' } }[v] } }))),
	title('Style', 'palette'), rows(pick('menuButtonStyle', 'Style of buttons', null), pick('corners', 'Corners of everything', 'Sharp ones win over the shape and the single corners.'))]

const colors = draw => [rows(...Object.entries(look.COLORS).map(([k, [name, std]]) => row(name, k === 'accent' ? 'Play, selected things, sliders. It can fade or move.' : null, swatch(look.value(k), v => look.change({ [k]: v }), { label: name, standard: look.solid(std), single: k !== 'accent' })))), title('Backgrounds', 'layers'), rows(...Object.entries(look.PARTS).map(([p, [name, std]]) => row(name, null, swatch(look.value('style.' + p), v => look.change({ ['style.' + p]: v }), { label: name, standard: look.solid(std), single: ['hover', 'knob', 'selected', 'on', 'off'].includes(p) }))))]

const instances = draw => [tiles('instances', draw, v => h('div.shot', icon({ banners: 'image', compact: 'dots', glass: 'sparkle', grid: 'grid', list: 'file', outlines: 'max', table: 'data', tiles: 'box' }[v])), '8em'), title('Start page', 'box'), rows(row('Jump back in', 'The instance you played last, above the others.', toggle(store.get('showLast', true), v => store.set({ showLast: v }), { label: 'Jump back in' })))]

const MINI = { dock: [0, 1, 0, 'b'], full_screen: [0, 0, 0, 't'], rail: [1, 0, 1, 'l'], islands: [1, 0, 0, 'i'], sidebar: [1, 0, 0, 'l'], top_bar: [0, 0, 0, 't'] }
const layout = draw => [tiles('menuLayout', draw, v => {
	const how = MINI[v][3], bar = (st) => h('div', { style: { position: 'absolute', background: 'var(--accent)', opacity: '.8', 'border-radius': '2px', ...st } }), pane = st => h('div', { style: { position: 'absolute', background: 'var(--scroll)', opacity: '.45', 'border-radius': '2px', ...st } })
	return h('div.shot', v === 'islands' ? [bar({ left: '8%', top: '14%', bottom: '14%', width: '20%' }), pane({ left: '33%', top: '14%', bottom: '14%', right: '8%' })] : how === 'l' ? [bar({ left: 0, top: 0, bottom: 0, width: v === 'rail' ? '9%' : '25%' }), pane({ left: v === 'rail' ? '14%' : '30%', top: '8%', bottom: '8%', right: '5%' })] : how === 'b' ? [bar({ left: '25%', right: '25%', bottom: '8%', height: '15%' }), pane({ left: '5%', right: '5%', top: '8%', bottom: '32%' })] : [bar({ left: v === 'full_screen' ? '15%' : 0, right: v === 'full_screen' ? '15%' : 0, top: v === 'full_screen' ? '8%' : 0, height: '15%' }), pane({ left: v === 'full_screen' ? '15%' : '5%', right: v === 'full_screen' ? '15%' : '5%', top: '30%', bottom: '8%' })])
}, '12em')]

const motion = draw => [sample(), rows(row('Animations', 'Everything that moves. Off is the lightest for the computer.', toggle(look.value('animations'), v => { look.change({ animations: v }) }, { label: 'Animations' })), pick('motion.idle', 'All the time', 'For buttons.'), num('animSpeed', 'Speed'), num('motion.strength', 'Strength'), pick('motion.hover', 'Under the mouse', 'For buttons and cards.'), pick('motion.press', 'When clicked'))]

const switches = draw => [sample(), rows(pick('motion.switch', 'How they move'), pick('style.switchShape', 'Shape', 'For switches, not check boxes.'), pick('menuSwitches', 'Type'))]

const sounds = draw => [rows(...Object.entries(sound.USES).map(([k, name]) => row(name, null, choose(Object.entries(sound.SOUNDS).map(([id, s]) => [id, s.name]), look.all()['sound.' + k] || sound.standard(k), v => { look.change({ ['sound.' + k]: v === sound.standard(k) ? null : v }); setTimeout(() => sound.play('test', v), 60) }, { label: name }))), num('sound.volume', 'Volume'))]

const text = draw => [h('div.grid', { style: { '--min': '11em' } }, look.CHOICES.font[1].map(([v, name]) => h('button.tile.p-card', { type: 'button', class: look.value('font') === v ? 'on' : '', onclick: () => { look.change({ font: v }); draw() } }, h('div', { style: { 'font-family': { pixel: 'Pixel', exo2: '"Exo 2"', system: '"Segoe UI"' }[v] || name, 'font-size': '1.5em', padding: '.35em 0' } }, 'Play 1.21'), h('span', name)))), title('Size', 'max'), rows(num('menuScale', 'Size of everything', '100% keeps the pixel font sharp.'))]

// parts: how solid, corners, outline, picture
let open = 'panel'
function parts(draw) {
	const k = open, key = x => `style.${k}.${x}`, [name] = look.PARTS[k], set = (x, v) => look.change({ [key(x)]: v })
	const sl = (x, n, small, min, max, unit) => row(n, small, slider({ min, max, value: look.value(key(x)), unit, label: n, live: v => set(x, v) }))
	const pic = look.value(key('picture')), fit = look.value(key('fit')), own = look.value(key('outline')) === 'own'
	const choose_ = (x, n, list) => row(n, null, segments(list, look.value(key(x)), v => { set(x, v); draw() }))
	return [
		h('div.bar', segments(look.PICS.map(p => [p, look.PARTS[p][0]]), open, v => { open = v; draw() }), h('span.grow'), btn({ text: 'Reset this part', icon: 'undo', kind: 'bare' }, () => { look.change(Object.fromEntries(Object.keys(look.all()).filter(x => x === 'style.' + k || x.startsWith(`style.${k}.`)).map(x => [x, null]))); draw() })),
		k === 'panel' && rows(num('panelBlur', 'Frosted glass', 'The theme behind the window is blurred. It costs the graphics card a little.')), k === 'panel' && h('div', { style: { height: '4px' } }),
		rows(sl('corner', 'Corners', null, 0, 24, ' px'), sl('opacity', 'How solid', 'Of the colour. With a theme, 100% still lets a little of it through.', 0, 150, '%'), choose_('outline', 'Outline', [['none', 'None'], ['original', 'Original'], ['own', 'Own']]),
			...own ? [row('Outline colour', null, swatch(look.value(key('outlineColor')), v => set('outlineColor', v), { single: true, standard: look.solid('5A5A66') })), sl('outlineWidth', 'Outline width', null, 1, 8, ' px')] : []),
		title('Picture', 'image'), rows(row(pic ? 'Your picture' : 'No picture', `On ${name.toLowerCase()}. A .gif keeps moving.`, h('div.bar', { style: { margin: 0 } }, pic && btn({ text: 'Remove', icon: 'x' }, () => { set('picture', null); draw() }), btn({ text: pic ? 'Another one' : 'Pick one', icon: 'image', kind: 'accent' }, () => edit({ pictures: true, title: 'Picture on ' + name.toLowerCase(), ratio: { button: 5, card: 2.4, field: 8, panel: 1.6, selected: 7, sidebar: .4 }[k], save: async ({ image, crop }) => { const n = await call('look_save', { part: { panel: 'window', sidebar: 'side' }[k] || k, image, crop }); set('picture', n); draw() } })))),
			...pic ? [choose_('fit', 'How it fits', [['fill', 'Fill'], ['tile', 'Repeat'], ['stretch', 'Stretch'], ['whole', 'Whole']]), sl('pictureOpacity', 'How solid', 'Of the picture.', 5, 100, '%'), sl('shade', 'Darker', null, 0, 90, '%'), ...fit === 'tile' ? [sl('zoom', 'Size', 'Of one repetition.', 10, 400, '%')] : []] : []),
	]
}

// looks: ready ones, own ones, and the one of the client
function looks(draw) {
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
	return [
		h('div.bar', btn({ text: 'Save this look', icon: 'save', kind: 'accent' }, async () => { const n = await askText('Save this look', '', 'Save', { placeholder: 'Name', max: 32 }); if (n) { store.set({ myLooks: [...mine, { name: n, look: now }] }); draw() } }), h('span.grow'),
			btn({ text: 'From the client', icon: 'download', hint: 'The launcher looks like your client' }, async () => { await look.fromClient(store.info.client); toast('The launcher looks like the client now'); draw() }),
			btn({ text: 'To the client', icon: 'upload', hint: 'The client looks like the launcher' }, async () => { if (!await ask('Give this look to the client?', 'Colours, buttons, switches and motion of the client become those of the launcher, in every instance that shares client settings. Its look from before is kept under Saved settings.', 'Do it')) return; await store.setClient(await look.toClient(store.info.client)); toast('The client gets it with the next start') })),
		mine.length ? title('Yours', 'user') : null,
		mine.length ? h('div.grid.looks', mine.map((l, i) => h('button.tile.p-card.mv', { type: 'button', class: look.same(l.look, now) ? 'on' : '', onclick: () => use(l.look), oncontextmenu: e => { e.preventDefault(); menu(e, [{ text: 'Rename', icon: 'pencil', do: async () => { const n = await askText('Rename', l.name, 'Save', { max: 32 }); if (n) { store.set({ myLooks: mine.map((x, k) => k === i ? { ...x, name: n } : x) }); draw() } } }, { text: 'Delete', icon: 'trash', danger: true, do: () => { store.set({ myLooks: mine.filter((x, k) => k !== i) }); draw() } }]) } }, mini(l.look), h('span.ell', l.name)))) : null,
		title('Ready', 'sparkle'), h('div.grid.looks', look.READY.map(l => h('button.tile.p-card.mv', { type: 'button', class: look.same(l.look, now) ? 'on' : '', onclick: () => use(l.look) }, mini(l.look), h('span', l.name)))),
		h('p.dim', { style: { 'margin-top': '1em' } }, 'A look is colours, corners, pictures and buttons. Layout, motion, sounds, sizes and themes stay as they are.'),
	]
}

// ---------- the game ----------

function game(ctx) {
	const body = h('div')
	const flag = (k, name, small, std = true) => row(name, small, toggle(store.get(k, std), v => { store.set({ [k]: v }); return store.flush() }, { label: name }))
	const draw = () => fill(body,
		title('New instances share', 'save'), h('p.dim', { style: { 'margin-bottom': '.6em' } }, 'What is shared is the same in all instances that share it, and stays when one is deleted. Each instance can change it in its Settings tab.'), rows(flag('share.client', 'Client settings', 'Mods, keys and look of Competent Client.'), flag('share.vanilla', 'Minecraft settings', 'Keys, video, sound and language.'), flag('share.configs', 'Mod configs', 'Between instances of the same version and loader.'), flag('share.cosmetics', 'Themes and wardrobe')),
		title('Modrinth App', 'box'), rows(
			row('Modrinth App', store.info.modrinth ? 'It signs you in and starts the game.' : 'It was not found.', btn({ text: 'Find it', icon: 'folder', kind: 'bare' }, async () => { const [f] = await call('pick', { kind: 'program', title: 'Pick Modrinth App.exe' }); if (f) { store.set({ modrinthProgram: f }); await store.flush(); store.info.modrinth = true; store.loadInstances(); draw() } }), btn({ text: 'Open it', icon: 'link', off: !store.info.modrinth }, () => call('modrinth_show'))),
			flag('modrinthHidden', 'Keep it in the background', 'It starts your game without showing its window.'),
			row('Folder of its data', store.get('modrinthFolder', '') || 'Found by itself.', store.get('modrinthFolder', '') && btn({ icon: 'undo', hint: 'Find it by itself' }, () => { store.set({ modrinthFolder: null }); store.flush().then(store.loadInstances); draw() }), btn({ text: 'Another one', icon: 'folder', kind: 'bare' }, async () => { const [f] = await call('pick', { kind: 'folder', title: 'The folder with app.db' }); if (f) { store.set({ modrinthFolder: f }); await store.flush(); store.loadInstances(); draw() } }))),
		title('While playing', 'play'), rows(
			row('When a game starts', 'In the tray the launcher needs almost nothing of the computer.', segments([['keep', 'Stay'], ['minimize', 'Minimize'], ['tray', 'To the tray']], store.get('onPlay', 'tray'), v => store.set({ onPlay: v }))), flag('comeBack', 'Come back after the game', 'The window opens again, without getting in front.')))
	ctx.head('Game', ['Settings'])
	draw()
	return body
}

// ---------- general ----------

function general(ctx) {
	const body = h('div')
	const flag = (k, name, small, std = true) => row(name, small, toggle(store.get(k, std), v => { store.set({ [k]: v }); return store.flush() }, { label: name }))
	const draw = () => {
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
			return row(KEYS[id][0], null, id in keys && btn({ icon: 'undo', kind: 'bare small', hint: 'The original: ' + KEYS[id][1].replace('Arrow', '') }, () => { const k = { ...keys }; delete k[id]; store.set({ keys: k }); draw() }), b)
		}
		const u = store.info.update
		fill(body, title('Controls', 'sliders'), h('div.grid', { style: { '--min': '21em', gap: '4px' } }, Object.keys(KEYS).sort((a, b) => KEYS[a][0].localeCompare(KEYS[b][0])).map(key)), h('p.dim', { style: { 'margin-top': '.5em' } }, 'Delete takes a key away, Esc stops.'),
			title('Files', 'folder'), rows(row('Folder of the launcher', store.info.folder, btn({ text: 'Open', icon: 'folder' }, () => call('open_folder', { id: null, sub: '' })))),
			title('Startup', 'bolt'), rows(flag('closeToTray', 'Close to the tray', 'The launcher keeps running when its window is closed. Otherwise it ends, unless a game runs.', false), row('Start page', null, choose([['cosmetics/themes', 'Themes'], ['cosmetics/wardrobe', 'Wardrobe'], ['instances', 'Instances'], ['media/screenshots', 'Screenshots']].sort((a, b) => a[1].localeCompare(b[1])), store.get('startPage', 'instances'), v => store.set({ startPage: v }), { label: 'Start page' }))),
			title('Updates', 'download'), rows(flag('clientUpdates', 'Update the client by itself', 'In instances made here, before the game starts.'), flag('launcherUpdates', 'Update the launcher by itself', 'Downloaded in the background, checked by its signature, and installed when you close it.'),
				row('Competent Launcher ' + store.info.version, u?.ready ? `${u.version} is ready.` : u?.version ? `${u.version} is out.` : null, u?.ready ? btn({ text: 'Restart and update', icon: 'download', kind: 'accent' }, async () => { await store.flush(); await call('update_install') }) : btn({ text: 'Look for an update', icon: 'refresh' }, async () => { const r = await call('update_look'); if (!r) toast('This is the newest version') }))),
			u?.changes?.length ? h('ul.dim', { style: { padding: '.6em 0 0 1.8em' } }, u.changes.flatMap(c => (c.lines || []).map(l => h('li', l)))) : null)
	}
	ctx.head('General', ['Settings'])
	ctx.on('update', draw)
	draw()
	return body
}

// ---------- what is saved ----------

async function saved(ctx) {
	const body = h('div')
	const draw = async () => {
		const l = await call('saved_list')
		fill(body, h('p.dim', { style: { 'margin-bottom': '.9em' } }, 'Settings that instances share. They are kept here, apart from any instance, with older copies to go back to.'), l.length ? rows(...l.map(s => row(s.title, [s.time && ago(s.time), s.from && 'from ' + s.from, many(s.files, 'file'), size(s.size)].filter(Boolean).join(', '),
			btn({ text: s.copies.length ? many(s.copies.length, 'older copy', 'older copies') : 'No older copies', icon: 'clock', off: !s.copies.length }, e => menu(e.currentTarget, s.copies.map(t => ({ text: when(t), do: async () => { if (await ask('Go back to this copy?', `${s.title} of ${when(t)}. The present ones become a copy, too. Instances that share them get it with the next start.`, 'Go back')) { await call('saved_restore', { part: s.part, time: t }); toast('The older copy is back') } } })), { right: true })),
			btn({ icon: 'trash', kind: 'bare danger', hint: 'Forget it' }, async () => { if (await ask(`Forget ${s.title}?`, 'Instances keep what they have. The saved ones and their older copies are deleted here.', 'Forget', true)) { await call('saved_forget', { part: s.part }); draw() } })))) : empty('save', 'Nothing is saved yet. It starts with the first instance that shares something.'))
	}
	ctx.head('Saved settings', ['Settings'], btn({ text: 'Save now', icon: 'refresh', hint: 'Bring all instances and what is saved together' }, async () => { await call('sync_now'); await draw(); toast('Everything is saved') }))
	ctx.on('saved', () => draw().catch(() => {}))
	await draw()
	return body
}
