// The start page. Every layout (Customization > Layout) has its own; all of them show the same instances.
import { h, icon, btn, field, toggle, empty, wait, fill, call, menu, oops, ago, time, many, loaderName } from '../ui.js'
import * as store from '../store.js'
import * as look from '../look.js'
import { go } from '../app.js'
import { create, playButton, instanceMenu, actions, startGame, stateOf, needModrinth } from '../play.js'
import { art, face, backdrop, loadMedia, mediaOf, shot } from '../art.js'
import { load as loadWorn, wornName, wornPicture, figure } from '../figure.js'
import { updateAll } from '../fix.js'
import { openPart } from './cosmetics.js'
import { chips, page as all } from './instances.js'

export function page(ctx, sub) {
	if (sub === 'all') return all(ctx)
	const name = look.value('menuLayout'), root = h('div.scene', { 'data-scene': name })
	let scene, kind
	const draw = () => {
		if (!ctx.alive()) return
		const i = store.chosen()
		if (!i) { kind = 'none'; scene = null; backdrop('space'); return fill(root, h('div.nothing', store.loaded ? nothing() : wait())) }
		if (kind !== 'some') { kind = 'some'; scene = SCENES[name](ctx, root) }
		scene(i)
	}
	// many things at once make one picture
	let soon
	const later = () => { soon ||= requestAnimationFrame(() => { soon = null; draw() }) }
	for (const w of ['instances', 'state', 'picked', 'library', 'content']) ctx.on(w, x => { if (w === 'content' || w === 'instances') known.clear(); later() })
	ctx.on('look', later)
	ctx.on('client', c => (['capeChoice', 'shields.shield', 'wardrobe.skin'].some(k => k in c)) && later())
	ctx.on('settings', c => 'theme' in c && later())
	ctx.on('update', later)
	ctx.head('Instances')
	ctx.shown = () => { draw(); loadMedia().then(d => d && later()) }
	return root
}

/** Without any instance. */
function nothing() {
	if (store.problem) return empty('box', store.info.modrinth ? 'Open the Modrinth App once and sign in, then your instances show up here.' : 'The Modrinth App is needed: it signs you in to Minecraft and starts the game.', h('div.bar', btn({ text: 'Look again', icon: 'refresh' }, () => store.loadInstances()), store.info.modrinth ? btn({ text: 'Open the Modrinth App', kind: 'accent', icon: 'link' }, () => call('modrinth_show')) : btn({ text: 'Set it up', kind: 'accent' }, needModrinth)))
	return empty('box', 'No instances yet. Make one with a version you like, or start from a modpack.', h('div.bar', btn({ text: 'Browse modpacks', icon: 'compass' }, () => go('discover', 'modpack')), btn({ text: 'New instance', icon: 'plus', kind: 'accent' }, () => create())))
}

// ---------- pieces ----------

const version = i => `${loaderName(i.loader)} ${i.mc}`
const last = i => i.waiting ? 'Being set up' : i.state === 'running' ? 'Running' : i.lastPlayed ? ago(i.lastPlayed) : 'Not played yet'
const played = i => i.waiting ? 'Being set up' : i.lastPlayed ? 'Played ' + ago(i.lastPlayed) + (i.played >= 60000 ? ', ' + time(i.played) + ' in all' : '') : 'Not played yet'
const open = (i, ...to) => go('instance', i.id, ...to)
const play = (i, kind = 'huge') => playButton(i, kind)
/** Only its sign, for small places. */
const playSmall = i => { const e = playButton(i, 'small only'); e.dataset.hint ||= e.textContent; e.setAttribute('aria-label', `${e.textContent} ${i.name}`); return e }
const openB = (i, kind = '') => btn({ icon: 'sliders', kind, hint: i.loader === 'vanilla' ? 'Worlds and settings' : 'Mods and settings' }, () => open(i))
const moreB = (i, kind = '') => btn({ icon: 'dots', kind, hint: 'More' }, e => instanceMenu(e.currentTarget, i, { right: true }))
const newB = kind => btn({ icon: 'plus', text: 'New instance', kind }, () => create())
const sign = (ic, hint, f, kind = 'bare') => btn({ icon: ic, hint, kind }, f)
const folder = i => call('open_folder', { id: i.id, sub: '' })
const title = i => h('h1.ell', { onclick: () => open(i) }, i.name)
const logo = () => h('img.biglogo', { src: 'img/logo.png', alt: 'Competent Launcher' })
/** A click picks it, a double click plays it. */
const picks = i => ({ onclick: () => store.choose(i.id), ondblclick: () => stateOf(i) === 'ready' && startGame(i.id), oncontextmenu: e => { e.preventDefault(); instanceMenu(e, i) } })
const choices = (at, right) => menu(at, [...store.recent().map(i => ({ text: i.name, small: version(i), on: i === store.chosen(), do: () => store.choose(i.id) })), null, { text: 'All instances', icon: 'grid', do: () => go('instances', 'all') }, { text: 'New instance', icon: 'plus', do: () => create() }], { find: store.instances.length > 12, right })
const switcher = () => btn({ icon: 'down', hint: 'Another instance', kind: 'switcher' }, e => choices(e.currentTarget, true))
const line = (i, now, ...more) => h('button.line', { type: 'button', class: (i === now ? 'on ' : '') + (i.state === 'running' ? 'run' : ''), 'aria-pressed': String(i === now), ...picks(i) }, face(i), h('span.two', h('span.ell', i.name), ...more))
/** A list keeps its place when it is drawn again. */
function keep(root, sel, f) { const at = root.querySelector(sel), y = at?.scrollTop || 0, x = at?.scrollLeft || 0; f(); const e = root.querySelector(sel); if (e) { e.scrollTop = y; e.scrollLeft = x } }
const sideways = e => { const t = e.currentTarget; if (!e.deltaX && t.scrollWidth > t.clientWidth) { t.scrollLeft += e.deltaY; e.preventDefault() } }

/** What is in an instance, asked once it stays picked for a moment: {mods, worlds}. */
const known = new Map()
function inside(ctx, i, f) {
	const k = known.get(i.id)
	if (k) return k
	if (i.waiting || i.missing) return {}
	clearTimeout(inside.t)
	inside.t = setTimeout(async () => {
		if (!ctx.alive() || store.chosen()?.id !== i.id) return
		const [mods, worlds] = await Promise.all([i.loader === 'vanilla' ? null : call('content_list', { id: i.id, kind: 'mod', world: null }).catch(() => null), call('worlds', { id: i.id }).catch(() => null)])
		known.set(i.id, { mods, worlds })
		if (ctx.alive() && store.chosen()?.id === i.id) f(i)
	}, 180)
	return {}
}
/** The news of the client for this version: [[version, text]] */
const news = new Map()
function newsOf(ctx, i, f) {
	if (!news.has(i.mc)) { news.set(i.mc, null); call('client_release', { mc: i.mc }).then(r => { news.set(i.mc, (r?.changes || []).flatMap(c => (c.lines || []).slice(0, 2).map(l => [c.version, l])).slice(0, 4)); if (ctx.alive()) f() }).catch(() => news.delete(i.mc)) }
	return news.get(i.mc) || []
}

// ---------- the layouts, A to Z ----------

const SCENES = {
	bento(ctx, root) {
		const fig = figure(ctx, true)
		const tile = (area, text, ic, f, ...more) => h('button.tile2', { type: 'button', style: { 'grid-area': area }, class: 't-' + area, onclick: f }, ...more, h('span.label', icon(ic), text))
		const draw = now => {
			backdrop('space')
			const rest = store.recent().filter(i => i !== now).slice(0, 4)
			fill(root, h('div.bento', { 'data-n': rest.length },
				h('div.tile2.now', { style: { 'grid-area': 'a' }, oncontextmenu: picks(now).oncontextmenu }, art(now, true), h('div.over', title(now), h('div.chips', chips(now))), h('div.acts', openB(now), moreB(now), play(now))),
				rest.map((i, n) => h('div.tile2.one', { role: 'button', tabindex: 0, style: { 'grid-area': 'bcde'[n] }, ...picks(i), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) store.choose(i.id) } }, art(i), h('span.label', playSmall(i), h('span.ell', i.name)))),
				tile('n', 'New instance', 'plus', () => create()), tile('r', 'Replays', 'film', () => go('media', 'replays')), tile('s', 'Screenshots', 'camera', () => go('media', 'screenshots'), newest()),
				tile('g', 'Settings', 'gear', () => go('settings')), tile('t', 'Themes', 'palette', () => go('cosmetics', 'themes'), themePicture()), tile('w', 'Wardrobe', 'shirt', () => go('cosmetics', 'wardrobe'), fig.el)))
			fig.dress()
		}
		loadWorn(ctx, () => root.isConnected && fig.dress())
		return draw
	},

	cover_flow(ctx, root) {
		const covers = new Map(), ring = h('div.covers'), under = h('div.under')
		let order = []
		// with enough of them they stand in a ring
		const ringed = () => order.length > 4
		const step = d => { let n = order.findIndex(i => i.id === store.chosen()?.id) + d; if (ringed()) n = (n + order.length) % order.length; if (order[n]) store.choose(order[n].id) }
		const prev = btn({ icon: 'back', hint: 'The one before', kind: 'turn l' }, () => step(-1)), next = btn({ icon: 'forward', hint: 'The next one', kind: 'turn r' }, () => step(1))
		let turned = 0
		root.addEventListener('wheel', e => { if (Date.now() - turned > 110 && Math.abs(e.deltaY) > 3) { turned = Date.now(); step(Math.sign(e.deltaY)) } }, { passive: true })
		const keys = e => { if (e.defaultPrevented || e.altKey || e.ctrlKey || document.querySelector('.veil:not(.ghost), .menu:not(.ghost)') || e.target.tagName === 'INPUT') return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) step(d) }
		addEventListener('keydown', keys)
		ctx.later(() => removeEventListener('keydown', keys))
		fill(root, ring, prev, next, under)
		return now => {
			backdrop(now)
			order = store.recent()
			const at = order.indexOf(now)
			for (const [id, c] of covers) if (!order.some(i => i.id === id)) { c.e.remove(); covers.delete(id) }
			order.forEach((i, n) => {
				let d = n - at
				if (ringed()) { if (d > order.length / 2) d -= order.length; else if (d < -order.length / 2) d += order.length }
				const far = Math.abs(d) > 2
				let c = covers.get(i.id)
				if (!c && far) return
				const sig = `${i.icon}${look.value('layoutPictures')}${mediaOf('screenshots', i)[0]?.path}`
				if (!c) { covers.set(i.id, c = { e: h('button.cover', { type: 'button', ...picks({ ...i }) }) }); ring.append(c.e); c.e.onclick = () => store.chosen()?.id === i.id ? open(i) : store.choose(i.id) }
				if (c.sig !== sig) { c.sig = sig; fill(c.e, art(i, true), h('div.mirror', art(i))) }
				c.e.setAttribute('aria-label', i.name)
				c.e.style.setProperty('--d', Math.max(-4, Math.min(4, d)))
				c.e.style.setProperty('--side', Math.sign(d))
				c.e.style.zIndex = 10 - Math.abs(d)
				c.e.classList.toggle('far', far)
				c.e.classList.toggle('on', !d)
			})
			prev.disabled = !ringed() && at < 1
			next.disabled = !ringed() && at >= order.length - 1
			fill(under, h('div.over', title(now), h('div.chips', chips(now), h('small', played(now)))), h('div.acts', sign('plus', 'New instance', () => create(), ''), openB(now), play(now), moreB(now)))
		}
	},

	inventory(ctx, root) {
		const fig = figure(ctx)
		let word = ''
		const search = field({ icon: 'search', placeholder: 'Search', live: v => { word = v.toLowerCase().trim(); slots() } })
		const grid = h('div.slots'), tip = h('div.mctip'), foot = h('div.mcfoot'), who = h('small')
		const tab = (ic, name, f, on) => h('button.mctab', { type: 'button', class: on ? 'on' : '', hint: name, 'aria-label': name, onclick: f }, icon(ic))
		const slot = (x, f) => h('button.slot', { type: 'button', ...x }, f)
		const tell = (e, i) => {
			fill(tip, h('b', i.name), h('span.aqua', [version(i), i.client && 'Client ' + i.client.version].filter(Boolean).join(', ')), h('span', played(i)), h('span.yellow', 'Double click to play'), h('span.yellow', 'Right click for more'))
			tip.classList.add('there')
			const r = e.currentTarget.getBoundingClientRect(), b = root.getBoundingClientRect(), t = tip.getBoundingClientRect()
			tip.style.left = Math.max(4, Math.min(r.right - b.left - r.width * .3, b.width - t.width - 8)) + 'px'
			tip.style.top = Math.max(4, Math.min(r.bottom - b.top - r.height * .2, b.height - t.height - 8)) + 'px'
		}
		const hide = () => tip.classList.remove('there')
		const slots = () => {
			hide()
			const l = store.recent().filter(i => !word || `${i.name} ${version(i)} ${i.group}`.toLowerCase().includes(word)), y = grid.scrollTop
			const n = Math.max(36, Math.ceil((l.length + 1) / 9) * 9)
			fill(grid, l.map(i => slot({ class: (i === store.chosen() ? 'on ' : '') + (i.state === 'running' ? 'run' : ''), 'aria-label': i.name, ...picks(i), onpointerenter: e => tell(e, i), onpointerleave: hide }, face(i))), slot({ hint: 'New instance', 'aria-label': 'New instance', onclick: () => create() }, icon('plus')), Array.from({ length: n - l.length - 1 }, () => h('div.slot')))
			grid.scrollTop = y
		}
		const quick = [['shirt', 'Wardrobe', () => go('cosmetics', 'wardrobe')], ['palette', 'Themes', () => go('cosmetics', 'themes')], ['film', 'Replays', () => go('media', 'replays')], ['camera', 'Screenshots', () => go('media', 'screenshots')], ['folder', 'Folder of the picked instance', () => folder(store.chosen())], null, ['grid', 'All instances', () => go('instances', 'all')], ['refresh', 'Look for instances again', () => store.loadInstances()], ['gear', 'Settings', () => go('settings')]]
		fill(root, h('button.mcfig', { type: 'button', 'aria-label': 'Wardrobe', onclick: () => go('cosmetics', 'wardrobe') }, fig.el, who),
			h('div.mcbox', h('div.mctabs', tab('box', 'Instances', () => {}, true), tab('shirt', 'Cosmetics', () => go('cosmetics')), tab('image', 'Media', () => go('media')), tab('gear', 'Settings', () => go('settings'))),
				h('div.mc', h('div.mchead', h('span', 'Instances'), search), grid, h('span', 'Quick links'), h('div.slots.quick', quick.map(q => q ? slot({ hint: q[1], 'aria-label': q[1], onclick: q[2] }, icon(q[0])) : h('div.slot')))), foot), tip)
		loadWorn(ctx, () => { who.textContent = wornName('skins'); if (root.isConnected) fig.dress() })
		return now => {
			backdrop('forest')
			slots()
			const p = play(now)
			p.querySelector('span')?.append(' ' + now.name)
			fill(foot, p, openB(now), moreB(now))
			fig.dress()
		}
	},

	launch_pad(ctx, root) {
		return now => {
			backdrop('space')
			const p = play(now, 'huge wide2')
			p.querySelector('span')?.append(h('small', now.name))
			keep(root, '.list', () => fill(root, h('div.pad', logo(), h('i'), h('div.split2', p, switcher()), h('small.over', now.client ? `Client ${now.client.version}, ${played(now).toLowerCase()}` : played(now)),
				h('div.short', btn({ icon: 'folder', text: 'Folder' }, () => folder(now)), btn({ icon: 'sliders', text: now.loader === 'vanilla' ? 'Open' : 'Mods' }, () => open(now)), btn({ icon: 'shirt', text: 'Skin' }, () => openPart('skins')), btn({ icon: 'palette', text: 'Theme' }, () => go('cosmetics', 'themes')))),
			h('div.back.p-card', h('div.head', 'Jump back in'), h('div.list', store.recent().map(i => line(i, now, h('small.ell', last(i))))), newB('bare'))))
		}
	},

	lobby(ctx, root) {
		const fig = figure(ctx), look_ = h('div.yours'), dock = h('div.dock')
		const card = (name, value, pic, f) => h('button.wear', { type: 'button', onclick: f }, pic, h('span.two', h('small', name), h('span.ell', value)))
		const yours = () => fill(look_, h('div.head.over', 'Your look'),
			card('Cape', wornName('capes'), wornPicture('capes'), () => openPart('capes')), card('Shield', wornName('shields'), wornPicture('shields'), () => openPart('shields')), card('Skin', wornName('skins'), wornPicture('skins'), () => openPart('skins')),
			card('Theme', store.known('themes').find(t => t.id === store.get('theme', ''))?.name || 'None', h('div.wornbox', themePicture() || icon('palette')), () => go('cosmetics', 'themes')), btn({ text: 'Open wardrobe', icon: 'shirt' }, () => go('cosmetics', 'wardrobe')))
		fill(root, look_, h('div.stand', h('i'), fig.el), dock)
		let sig
		const mine = () => { const s = JSON.stringify([...['capes', 'shields', 'skins'].map(k => [wornName(k), store.client({ capes: 'capeChoice', shields: 'shields.shield', skins: 'wardrobe.skin' }[k])]), store.get('theme'), ...['capes', 'shields', 'skins', 'themes'].map(k => store.known(k).map(i => i.id + i.time))]); if (s !== sig) { sig = s; yours() } fig.dress() }
		store.items('themes').catch(() => []).then(() => loadWorn(ctx, () => root.isConnected && mine()))
		return now => {
			backdrop('dusk')
			mine()
			fill(dock, h('div.which', { role: 'button', tabindex: 0, 'aria-label': 'Another instance', onclick: e => choices(e.currentTarget, true), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) choices(e.currentTarget, true) }, oncontextmenu: picks(now).oncontextmenu }, art(now), h('div.two.over', h('span.name.ell', now.name), h('small.ell', version(now)), now.client ? h('small', `Client ${now.client.version}`) : null, h('small.ell', last(now))), icon('down')),
				h('div.acts', btn({ icon: 'sliders', text: now.loader === 'vanilla' ? 'Worlds and settings' : 'Mods and settings', kind: 'wide' }, () => open(now)), moreB(now)), play(now, 'huge own'))
		}
	},

	mini(ctx, root) {
		return now => {
			backdrop('space')
			keep(root, '.list', () => fill(root, h('div.card1', h('div.top', { 'data-tauri-drag-region': '', oncontextmenu: picks(now).oncontextmenu }, art(now, true), logo(), h('div.over', title(now), h('div.chips', chips(now)))),
				h('div.acts', play(now), moreB(now)), h('div.list', store.recent().filter(i => i !== now).map(i => h('div.mrow', line(i, now, h('small.ell', version(i))), playSmall(i)))),
				h('div.signs', sign('grid', 'All instances', () => go('instances', 'all')), sign('shirt', 'Cosmetics', () => go('cosmetics')), sign('image', 'Media', () => go('media')), sign('gear', 'Settings', () => go('settings')), sign('plus', 'New instance', () => { go('instances', 'all'); create() })))))
		}
	},

	orbit(ctx, root) {
		// [half width, half height] of the rings in percent, and the places on them in degrees; what was played last is nearest
		const RINGS = [[21, 14.5], [33, 25], [42, 36.5]], AT = [[0, 125], [0, 232], [1, 145], [1, 318], [2, 205], [2, 350], [1, 20], [2, 240], [1, 262], [2, 172], [2, 300]]
		return now => {
			backdrop('space', true)
			const l = store.recent().slice(0, AT.length)
			// the picked one is always there
			if (!l.includes(now)) l[l.length - 1] = now
			const more = store.instances.length - l.length
			fill(root, h('div.rings', RINGS.map(([a, b]) => h('i.ring', { style: { width: a * 2 + '%', height: b * 2 + '%' } })), l.map((i, n) => {
				const [r, a] = AT[n], x = Math.cos(a * Math.PI / 180) * RINGS[r][0], y = Math.sin(a * Math.PI / 180) * RINGS[r][1]
				return h('button.planet', { type: 'button', class: `r${r} ` + (i === now ? 'on ' : '') + (i.state === 'running' ? 'run' : ''), style: { left: 49.8 + x + '%', top: 48.4 + y + '%' }, 'aria-pressed': String(i === now), ...picks(i) }, h('div.ball', face(i)), h('span.over.ell', i.name))
			})), logo(), h('small.hintline.over', more > 0 ? `${many(more, 'more instance')} under All instances` : 'Closer: played more recently'),
			h('div.info.p-card', title(now), h('div.chips', chips(now)), h('small', played(now)), h('div.acts', play(now), openB(now), moreB(now))))
		}
	},

	shelf(ctx, root) {
		const draw = now => {
			backdrop(now)
			const k = inside(ctx, now, draw), shots = mediaOf('screenshots', now), reps = mediaOf('replays', now)
			const card = (text, small, pic, f) => h('button.info2', { type: 'button', onclick: f }, pic, h('span.two', h('span', text), h('small.ell', small)))
			keep(root, '.row2', () => fill(root, h('div.row2', { onwheel: sideways }, store.recent().map(i => h('button.sq', { type: 'button', hint: i.name, 'aria-label': i.name, 'aria-pressed': String(i === now), class: (i === now ? 'on ' : '') + (i.state === 'running' ? 'run' : ''), ...picks(i) }, face(i))), h('button.sq.add', { type: 'button', hint: 'New instance', 'aria-label': 'New instance', onclick: () => create() }, icon('plus'))),
				h('div.big.over', title(now), h('div.chips', chips(now), h('span.chip', played(now))), h('div.acts', play(now), openB(now), moreB(now))),
				h('div.cards2', now.loader !== 'vanilla' && card('Mods', k.mods ? many(k.mods.length, 'mod') : '…', h('div.art', icon('puzzle')), () => open(now, 'mod')), card('Replays', reps.length ? many(reps.length, 'replay') : 'None yet', h('div.art', icon('film')), () => go('media', 'replays', now.id)),
					card('Screenshots', shots.length ? many(shots.length, 'picture') : 'None yet', shots[0] ? shot(shots[0]) : h('div.art', icon('camera')), () => go('media', 'screenshots', now.id)), card('Worlds', k.worlds ? k.worlds.length ? many(k.worlds.length, 'world') : 'None yet' : '…', h('div.art', icon('world')), () => open(now, 'worlds')))))
			root.querySelector('.sq.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
		}
		return draw
	},

	split(ctx, root) {
		let word = ''
		const list = h('div.list'), main = h('div.right')
		const names = () => {
			const now = store.chosen(), y = list.scrollTop, l = store.recent().filter(i => !word || `${i.name} ${version(i)} ${i.group}`.toLowerCase().includes(word)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
			const fav = l.filter(i => i.favorite), rest = l.filter(i => !i.favorite), groups = [...new Set(rest.map(i => i.group).filter(Boolean))].sort((a, b) => a.localeCompare(b)), none = rest.filter(i => !i.group)
			const part = (text, x) => x.length ? [h('small.cap', text), x.map(i => line(i, now))] : null
			fill(list, part('Favourites', fav), groups.map(g => part(g, rest.filter(i => i.group === g))), part(fav.length || groups.length ? 'Everything else' : 'Instances', none), l.length ? null : h('small.cap', 'Nothing with this name.'))
			list.scrollTop = y
		}
		fill(root, h('div.left.p-card', field({ icon: 'search', placeholder: 'Search', live: v => { word = v.toLowerCase().trim(); names() } }), list, newB()), main)
		const draw = now => {
			backdrop(null)
			names()
			const k = inside(ctx, now, draw), shots = mediaOf('screenshots', now)
			const fact = (a, b) => h('div.fact', h('small', a), h('span.ell', b))
			keep(root, '.mods', () => fill(main, h('div.banner', art(now, true), h('div.over', title(now), h('div.chips', chips(now)))),
				h('div.facts', play(now), fact('Last played', last(now)), fact('Play time', now.played >= 60000 ? time(now.played) : 'None yet'), fact('Version', version(now)), h('span.grow'), sign('star', now.favorite ? 'Remove from favourites' : 'Favourite', () => call('inst_edit', { id: now.id, change: { favorite: !now.favorite } }), now.favorite ? 'fav' : ''), openB(now), moreB(now)),
				h('div.panes', now.loader === 'vanilla' ? worldsPane(now, k) : h('div.pane.p-card', h('div.head', 'Mods', h('span.grow'), btn({ text: 'Update all', icon: 'download', kind: 'small', off: now.waiting || now.missing || now.state === 'running' && 'Close the game first' }, () => updateAll(now.id))),
					h('div.mods', !k.mods ? wait() : !k.mods.length ? h('small', 'No mods yet.') : k.mods.map(m => h('div.mod', h('span.ell', m.name), h('small.ell', m.version), toggle(m.on, async on => { m.file = await call('content_toggle', { id: now.id, kind: 'mod', world: null, file: m.file, on }); m.on = on }, { label: m.name }))))),
				h('div.pane.p-card.shots', h('div.head', 'Screenshots', h('span.grow'), shots.length ? btn({ text: 'All', kind: 'small' }, () => go('media', 'screenshots', now.id)) : null), shots.length ? h('div.pics', shots.slice(0, 6).map(v => h('button', { type: 'button', 'aria-label': v.file, onclick: () => go('media', 'screenshots', now.id) }, shot(v)))) : h('small', 'None yet. Press F2 in the game.')))))
		}
		const worldsPane = (now, k) => h('div.pane.p-card', h('div.head', 'Worlds'), h('div.mods', !k.worlds ? wait() : k.worlds.length ? k.worlds.map(w => h('div.mod', h('span.ell', w.name), h('small.ell', w.mode), btn({ icon: 'play', kind: 'small', hint: 'Play this world', off: stateOf(now) !== 'ready' }, () => { startGame(now.id, { world: w.folder }) }))) : h('small', 'No worlds yet.')))
		return draw
	},

	stage(ctx, root) {
		const draw = now => {
			backdrop(now)
			const l = now.client ? newsOf(ctx, now, () => { const i = store.chosen(); i && draw(i) }) : []
			fill(root, h('div.name2.over', title(now), h('div.chips', chips(now))),
				l.length ? h('div.news', h('div.head', 'What’s new in the client'), l.map(([v, t]) => h('div.ell', { hint: t }, h('small', v), ' ', t))) : null,
				h('div.signs', sign('folder', 'Folder', () => folder(now), 'round'), sign('sliders', now.loader === 'vanilla' ? 'Worlds and settings' : 'Mods and settings', () => open(now), 'round'), sign('film', 'Replays', () => go('media', 'replays', now.id), 'round'), sign('camera', 'Screenshots', () => go('media', 'screenshots', now.id), 'round'), sign('palette', 'Themes', () => go('cosmetics', 'themes'), 'round'), sign('shirt', 'Wardrobe', () => go('cosmetics', 'wardrobe'), 'round')),
				h('div.start', h('small.over', played(now)), h('div.acts', play(now, 'huge own'), moreB(now, 'round'))))
		}
		return draw
	},

	tabs(ctx, root) {
		const draw = now => {
			backdrop(now)
			const shots = mediaOf('screenshots', now), rep = mediaOf('replays', now)[0]
			const link = (ic, text, f) => btn({ icon: ic, text, kind: 'bare' }, f)
			const card = (text, small, pic, f) => h('button.news2', { type: 'button', onclick: f }, pic, h('span.two', h('span', text), h('small.ell', small)))
			const cape = h('div.art.capebox', wornPicture('capes'))
			keep(root, '.strip', () => fill(root, h('div.strip', { onwheel: sideways }, store.recent().map(i => h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === now), class: (i === now ? 'on ' : '') + (i.state === 'running' ? 'run' : ''), ...picks(i) }, face(i), h('span.ell', i.name))), h('button.add', { type: 'button', hint: 'New instance', 'aria-label': 'New instance', onclick: () => create() }, icon('plus'))),
				h('div.left2.over', title(now), h('small', played(now)), h('div.links', link('folder', 'Folder', () => folder(now)), link('sliders', 'Instance settings', () => open(now, 'settings')), now.loader !== 'vanilla' && link('puzzle', 'Mods', () => open(now, 'mod')), link('camera', 'Screenshots', () => go('media', 'screenshots', now.id)), link('world', 'Worlds', () => open(now, 'worlds')))),
				h('div.foot2', h('div.chips', chips(now)), h('div.acts', play(now), moreB(now))),
				h('div.cards3', card('Newest screenshot', shots[0] ? ago(shots[0].time) : 'None yet', shots[0] ? shot(shots[0]) : h('div.art', icon('camera')), () => go('media', 'screenshots', now.id)),
					card('Last replay', rep ? `${rep.name}, ${ago(rep.time)}` : 'None yet', h('div.art', icon('film')), () => go('media', 'replays', now.id)), card('Your cape', wornName('capes'), cape, () => openPart('capes')))))
			root.querySelector('.strip .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
		}
		loadWorn(ctx, () => { const i = store.chosen(); if (i && root.isConnected) draw(i) })
		return draw
	},

	workbench(ctx, root) {
		return now => {
			backdrop(null)
			const l = store.recent().sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })), groups = [...new Set(l.map(i => i.group))].sort((a, b) => !a - !b || a.localeCompare(b))
			const total = store.instances.reduce((n, i) => n + (i.played || 0), 0)
			keep(root, '.bench', () => fill(root, h('div.bench', groups.map(g => [groups.length > 1 || g ? h('h2', g || 'Without a group') : null, h('div.icons', l.filter(i => i.group === g).map(i => h('button.ico', { type: 'button', 'aria-pressed': String(i === now), class: (i === now ? 'on ' : '') + (i.state === 'running' ? 'run' : ''), ...picks(i) }, face(i), h('span.lines2', i.name))))])),
				h('div.tools', face(now), title(now), h('small', version(now) + (now.client ? `, Client ${now.client.version}` : '')), play(now), h('div.acts2', actions(now).map(a => a ? btn({ icon: a.icon, text: a.text, kind: 'bare' + (a.danger ? ' danger' : ''), off: a.off }, a.do) : h('hr')))),
				h('div.status', h('small.ell', `${now.name}: ${played(now).toLowerCase()}`), h('span.grow'), h('small', many(store.instances.length, 'instance') + (total >= 60000 ? ', ' + time(total) + ' in all' : '')))))
		}
	},
}

/** The picture of the theme that is picked. */
function themePicture() {
	const t = store.known('themes').find(t => t.id === store.get('theme', ''))
	if (!t) return null
	const i = h('img', { alt: '' })
	call('lib_thumb', { kind: 'themes', id: t.id }).then(f => { i.src = window.__TAURI__.core.convertFileSrc(f) + '?' + t.time }).catch(() => i.remove())
	return h('div.art', i)
}
/** The newest screenshot of all. */
function newest() {
	const v = store.instances.map(i => mediaOf('screenshots', i)[0]).filter(Boolean).sort((a, b) => b.time - a.time)[0]
	return v ? shot(v) : null
}
