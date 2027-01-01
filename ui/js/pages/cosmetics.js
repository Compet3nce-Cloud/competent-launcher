// Themes and the wardrobe: made here or in the client, and used in both.
import { h, icon, btn, field, toggle, slider, segments, row, rows, title, empty, fill, call, menu, ask, askText, toast, oops, src, dialog, size, many } from '../ui.js'
import * as store from '../store.js'
import * as look from '../look.js'
import * as theme from '../theme.js'
import { edit, ONE, RATIO } from '../editor.js'
import { Doll, front, skinUrl } from '../skin3d.js'
import { go } from '../app.js'
import { film, onTile, offTile } from '../film.js'

export const page = (ctx, what) => what === 'wardrobe' ? wardrobe(ctx) : themes(ctx)

const pretty = { capes: 'Capes', shields: 'Shields', skins: 'Skins', wallpapers: 'Wallpapers' }

/** A tile of the library: its picture, loaded when it comes into view. */
function tile(kind, it, on, pick, tall) {
	const shot = h('div.shot')
	const e = h('button.tile.p-card.mv', { type: 'button', class: (on ? 'on ' : '') + (tall ? 'tall' : ''), 'aria-pressed': String(on), onclick: pick, oncontextmenu: ev => { ev.preventDefault(); itemMenu(ev, kind, it) } }, shot, h('span.ell', it.name))
	if (kind === 'skins') front(skinUrl(it), it.slim).then(c => { c.style.cssText = 'height:92%;image-rendering:pixelated'; shot.append(c) }).catch(() => shot.append(icon('user')))
	else {
		// a small part of a big picture needs more of it than the small copy has
		const near = tall && !it.video && it.crop && !it.crop.fit && it.crop.width < .5
		call(near ? 'lib_still' : 'lib_thumb', { kind, id: it.id }).then(f => shot.prepend(tall ? cut(f, it) : picture(f, it))).catch(() => shot.append(icon('image')))
	}
	if (it.video && tall) onTile(shot, it)
	if (it.video) shot.append(h('span.mark', icon('film'), it.audio && icon('sound')))
	if (!it.builtIn) { const b = btn({ icon: 'dots', kind: 'small bare', hint: 'More' }, ev => itemMenu(ev.currentTarget, kind, it)); b.style.cssText = 'position:absolute;left:.3em;top:.3em;background:#000A;color:#fff'; b.classList.add('over'); shot.append(b) }
	return e
}
/** The part that was chosen, in the shape of the tile. */
function picture(file, it) {
	const i = h('img', { src: src(file, it.time), loading: 'lazy' }), c = it.crop
	if (c?.fit) i.style.objectFit = 'contain'
	else if (c && !(it.video && it.kind !== 'themes')) i.style.objectPosition = `${c.width < 1 ? c.x / (1 - c.width) * 100 : 50}% ${c.height < 1 ? c.y / (1 - c.height) * 100 : 50}%`
	return i
}
/** For the wardrobe: exactly the part that was chosen, in the shape of a cape, shield or phone. (Videos are cut already.) */
function cut(file, it) {
	const i = h('img', { src: src(file, it.time) }), c = it.video ? null : it.crop
	i.onerror = () => i.parentNode?.replaceWith(icon('image'))
	i.style.cssText = c && !c.fit ? `width:${100 / c.width}%;height:${100 / c.height}%;left:${-c.x / c.width * 100}%;top:${-c.y / c.height * 100}%;object-fit:fill` : `object-fit:${c?.fit ? 'contain' : 'cover'}`
	return h('div.cut', { style: { 'aspect-ratio': String(RATIO[it.kind]), background: '#000' } }, i)
}
/** Tiles that stay what they are: only what changed is made again, so nothing flickers and no click gets lost. */
function shelf() {
	const have = new Map(), off = t => { const s = t.e.querySelector?.('.shot'); if (s) offTile(s) }
	return {
		get(key, sig, on, make) {
			let t = have.get(key)
			if (!t || t.sig !== sig) { if (t) off(t); have.set(key, t = { sig, e: make() }) }
			t.e.classList.toggle('on', on)
			t.e.setAttribute('aria-pressed', String(on))
			return t.e
		},
		put(grid, list) {
			list.forEach((e, i) => { if (grid.children[i] !== e) grid.insertBefore(e, grid.children[i] || null) })
			while (grid.children.length > list.length) grid.lastChild.remove()
		},
		end() { have.forEach(off) },
	}
}
function itemMenu(at, kind, it) {
	if (it.builtIn) return
	menu(at, [
		kind === 'skins' ? { text: it.slim ? 'Wide arms' : 'Slim arms', icon: 'user', do: () => call('skin_save', { id: it.id, name: it.name, slim: !it.slim, png: null }) } : { text: 'Change', icon: 'pencil', do: () => edit({ kind, item: it }) },
		{ text: 'Rename', icon: 'file', do: async () => { const n = await askText('Rename', it.name, 'Save', { max: kind === 'skins' ? 24 : 32 }); if (n) await (kind === 'skins' ? call('skin_save', { id: it.id, name: n, slim: it.slim, png: null }) : call('lib_rename', { kind, id: it.id, name: n })) } },
		kind === 'skins' && { text: 'Save as a file', icon: 'save', do: async () => { const [to] = await call('pick', { kind: 'save', title: 'Save the skin', name: it.name + '.png' }); if (to) { await call('skin_export', { id: it.id, to }); toast('The skin is saved') } } }, null,
		{ text: 'Delete', icon: 'trash', danger: true, do: async () => { if (await ask(`Delete ${it.name}?`, `The ${ONE[kind]} also goes from the client, in every instance that shares it.`, 'Delete', true)) await call('lib_delete', { kind, id: it.id }) } },
	].filter(x => x !== false))
}
const plain = (name, ic, on, pick, tall, hint) => h('button.tile.p-card.mv', { type: 'button', hint, class: (on ? 'on ' : '') + (tall ? 'tall' : ''), 'aria-pressed': String(on), onclick: pick }, h('div.shot', typeof ic === 'string' ? icon(ic) : ic), h('span.ell', name))
const adder = (text, tall, f) => h('button.tile.p-card.mv', { type: 'button', class: tall ? 'tall' : '', onclick: f }, h('div.shot', icon('plus')), h('span', text))

// ---------- themes ----------

const PLACES = { client: 'Client', launcher: 'Launcher', vanilla: 'Vanilla' }
const pickedIn = { client: () => store.client('menuTheme') || 'vanilla', launcher: () => store.get('theme', '') || 'vanilla', vanilla: () => store.get('vanilla.theme', '') || 'vanilla' }
async function put(place, id) {
	if (place === 'launcher') return store.set({ theme: id === 'vanilla' ? null : id })
	if (place === 'client') return store.setClient({ menuTheme: id })
	store.set({ 'vanilla.theme': id === 'vanilla' ? null : id })
	await applyVanilla()
}
async function applyVanilla() {
	await store.flush()
	const bad = await call('vanilla_apply')
	if (bad.length) toast(`Not changed in ${bad.map(b => b.name).join(', ')}: ${bad[0].error}`, { bad: true })
}

let place = 'launcher'
async function themes(ctx) {
	call('lib_gather').catch(oops)
	await store.items('themes')
	const body = h('div'), kept = shelf()
	let choose
	const draw = () => {
		const linked = store.get('themeLinked', true), on = linked ? pickedIn.launcher() : pickedIn[place]()
		const pick = async id => { try { for (const p of linked ? Object.keys(PLACES) : [place]) await put(p, id) } catch (e) { oops(e) } draw() }
		choose = pick
		const list = store.known('themes')
		// the options of what is picked: the launcher and the client keep their own, linked ones change together
		const flag = k => linked || place === 'launcher' ? store.get(k, true) : store.client(k) !== 'false'
		const both = async (k, v) => { if (linked || place === 'launcher') store.set({ [k]: v }); if (linked || place === 'client') await store.setClient({ [k]: String(v) }) }
		fill(body, h('div.bar', !linked && segments(Object.entries(PLACES), place, v => { place = v; draw() }), h('span.grow'), h('span.dim', 'The same everywhere'), toggle(linked, async v => { store.set({ themeLinked: v }); if (v) await pick(pickedIn.launcher()); draw() }, { label: 'The same theme everywhere' })),
			h('div.grid', { style: { '--min': '13em' } }, plain(linked ? 'None' : place === 'launcher' ? 'None' : 'Vanilla', 'x', on === 'vanilla', () => pick('vanilla')), list.map(t => kept.get(t.id, JSON.stringify(t), on === t.id, () => tile('themes', t, false, () => choose(t.id)))), adder('Add a theme', false, () => edit({ kind: 'themes', done: pick }))),
			title('Options', 'sliders'), rows(
				...place === 'vanilla' && !linked ? [] : [row('Animated', 'Videos play. Otherwise their first picture is shown.', toggle(flag('animateThemes'), v => both('animateThemes', v), { label: 'Animated' }))],
				...linked || place === 'launcher' ? [row('Blur', 'Of the picture behind the launcher.', slider({ min: 0, max: 20, value: look.value('themeBlur'), unit: ' px', label: 'Blur', live: v => look.change({ themeBlur: v }) })), row('Darker', 'So that text is easy to read.', slider({ min: 0, max: 80, value: look.value('themeShade'), unit: '%', label: 'Darker', live: v => look.change({ themeShade: v }) }))] : [],
				...linked || place === 'vanilla' ? [row('Music in vanilla', 'The sound of the theme takes the place of the menu music, in instances with the vanilla theme.', toggle(store.get('vanilla.music', true), v => { store.set({ 'vanilla.music': v }); return applyVanilla() }, { label: 'Music in vanilla' }))] : [],
				...linked || place === 'launcher' ? [row('Pause in the background', 'Nothing plays while another window is in front.', toggle(store.get('themePause', true), v => store.set({ themePause: v }), { label: 'Pause in the background' }))] : [],
				...place === 'vanilla' && !linked ? [] : [row('Sound', 'Videos with sound are heard.', toggle(flag('themeSound'), v => both('themeSound', v), { label: 'Sound' })),
					row('Volume', null, slider({ min: 0, max: 100, value: linked || place === 'launcher' ? store.get('themeVolume', 50) : +(store.client('themeVolume') ?? 100), unit: '%', label: 'Volume', live: v => { if (linked || place === 'launcher') store.set({ themeVolume: v }) }, done: v => { if (linked || place === 'client') store.setClient({ themeVolume: String(v) }).catch(oops) } }))]))
	}
	ctx.head('Themes', ['Cosmetics'])
	ctx.on('library', draw)
	ctx.on('client', c => 'menuTheme' in c && draw())
	ctx.drop = files => edit({ kind: 'themes', file: files[0] })
	ctx.dropText = 'Drop a picture or video to make a theme'
	draw()
	return body
}

// ---------- wardrobe ----------

const CLIENT_KEY = { capes: 'capeChoice', shields: 'shields.shield', skins: 'wardrobe.skin', wallpapers: 'phone.picture' }
let side = 'client', part = 'capes'
/** The wardrobe opens with this kind. */
export function openPart(k) { side = 'client'; part = k; go('cosmetics', 'wardrobe') }

async function wardrobe(ctx) {
	call('lib_gather').catch(oops)
	await Promise.all(Object.keys(pretty).map(k => store.items(k)))
	const canvas = h('canvas'), figure = h('div'), bar = h('div.bar'), grid = h('div.grid', { style: { '--min': '8.5em' } }), more = h('div'), body = h('div', bar, grid, more)
	const kept = shelf()
	let doll, me = null, asked = false
	const custom = (k, v) => k === 'skins' ? v : v.startsWith('custom/') ? v.slice(7) : side === 'vanilla' ? v : ''
	const raw = k => side === 'client' ? store.client(CLIENT_KEY[k]) || '' : k === 'shields' ? store.get('vanilla.shield', '') : k === 'skins' ? store.get('vanilla.skin', '') : ''
	const find = (k, id) => id ? store.known(k).find(i => i.id === id) : undefined
	const item = k => find(k, custom(k, raw(k)))
	/** What is on. Something that was deleted is not: then it is the standard. */
	const worn = k => { const v = raw(k), id = custom(k, v); return id && !find(k, id) ? '' : v }

	// ---------- the figure ----------

	/** What each part of the figure shows, or is about to. */
	const shown = {}
	const part3d = async (name, key, f) => {
		if (shown[name] === key) return
		shown[name] = key
		// something else may have been picked while this one was looked up
		try { await f(() => shown[name] === key) } catch (e) { if (shown[name] === key) { delete shown[name]; if (ctx.alive()) oops(e) } }
	}
	const cover = (name, ratio, i) => part3d(name, i ? `${i.id} ${i.time}` : '', async still => {
		const u = i ? src(await call('lib_still', { kind: i.kind, id: i.id }), i.time) : null
		if (still()) await doll.cover(name, u, i?.video ? null : i?.crop, ratio)
		if (!i?.video || !still()) return
		const f = await film(i)
		if (f && still() && !doll.over) doll.film(name, f)
	})
	const dress = () => {
		doll ||= new Doll(canvas, { still: !look.value('animations') })
		if (doll.over) return
		const s = item('skins'), cape = worn('capes'), c = side === 'client' ? item('capes') : null
		// not somebody else first, while the account is looked up
		if (s || asked) { const u = s || !me?.skin ? skinUrl(s) : src(me.skin), slim = !!(s || me)?.slim; part3d('skin', u + slim, () => doll.skin(u, slim)) }
		const mine = !c && (side === 'vanilla' || !cape || cape === 'vanilla') ? me?.cape : null
		if (mine) part3d('cape', mine, () => doll.cover('cape', src(mine), { x: 1 / 64, y: 1 / 32, width: 10 / 64, height: 16 / 32 }, 10 / 16, true)); else cover('cape', 10 / 16, c)
		cover('shield', .5, item('shields'))
	}

	// ---------- what there is ----------

	const put = async (k, v) => {
		if (side === 'client') return store.setClient({ [CLIENT_KEY[k]]: v === '' ? null : k === 'skins' || ['none', 'vanilla', 'essential'].includes(v) ? v : 'custom/' + v }).catch(oops)
		store.set({ ['vanilla.' + ONE[k]]: v || null })
		update()
		if (k === 'shields') await applyVanilla().catch(oops)
	}
	const drawBar = () => {
		const kinds = side === 'client' ? ['capes', 'shields', 'skins', 'wallpapers'] : ['shields', 'skins']
		if (!kinds.includes(part)) part = kinds[0]
		fill(bar, segments([['client', 'Client'], ['vanilla', 'Vanilla']], side, v => { side = v; drawBar(); update(); doll?.face(part === 'capes') }), segments(kinds.map(x => [x, pretty[x]]), part, v => { part = v; draw(); doll?.face(v === 'capes') }))
	}
	// how the account looks, in the tile for it
	const face = () => { const e = h('span', { style: { display: 'contents' } }, icon('user')); if (me?.skin) front(src(me.skin), me.slim).then(c => { c.style.cssText = 'height:92%;image-rendering:pixelated'; fill(e, c) }).catch(() => {}); return e }
	const draw = () => {
		const k = part, now = worn(k), id = custom(k, now)
		const first = (v, name, ic, on, hint) => kept.get(`${k}:${v}`, typeof ic === 'string' ? '' : 'me ' + me?.skin, on, () => plain(name, typeof ic === 'string' ? ic : ic(), false, () => put(k, v), true, hint))
		kept.put(grid, [
			...{ capes: () => [first('none', 'None', 'x', now === 'none'), first('vanilla', 'Account', 'cape', !now || now === 'vanilla'), first('essential', 'Essential', 'cape', now === 'essential', 'Only where the Essential mod is installed')],
				shields: () => [first('', 'Minecraft’s', 'shield', !now)], skins: () => [first('', 'Account', face, !now)], wallpapers: () => [first('', 'The original', 'phone', !now)] }[k](),
			...store.known(k).map(i => kept.get(`${k}/${i.id}`, JSON.stringify(i), i.id === id, () => tile(k, i, false, () => put(k, i.id), true))),
			kept.get(k + '+', '', false, () => adder('Add a ' + ONE[k], true, () => add(k))),
		])
		fill(more, h('p.dim', { style: { 'margin-top': '1em' } }, { capes: 'You and other players with the client see your cape.', shields: side === 'client' ? 'Your picture on your shield; the rim stays Minecraft’s.' : 'As a resource pack, in instances with “Vanilla theme and shield”.', skins: side === 'client' ? 'Worn in the client. Your account keeps its own skin.' : 'For your account, so that everybody sees it. Minecraft’s page opens, and the file is ready to be uploaded there.', wallpapers: 'The picture behind the phone in the client.' }[k]),
			side === 'vanilla' && k === 'skins' && btn({ text: 'Use it on my account', icon: 'link', kind: 'accent', off: !item('skins') }, account), side === 'client' && apart())
		const rowOf = (n, x) => h('div.kv', h('span', n), h('span.ell', x))
		const name = k => item(k)?.name || { none: 'None', essential: 'Essential' }[worn(k)] || (k === 'shields' ? 'Minecraft’s' : k === 'skins' && me?.name || 'Account')
		fill(figure, side === 'client' && rowOf('Cape', name('capes')), rowOf('Shield', name('shields')), rowOf('Skin', name('skins')), side === 'client' && rowOf('Wallpaper', item('wallpapers')?.name || 'The original'))
	}
	const update = () => { draw(); dress() }
	/** Instances with the client that don't get what is picked here: it has to be said, or it looks broken. */
	const apart = () => {
		const l = store.instances.filter(i => i.client && !i.waiting && !i.missing && !(i.share?.client && i.share?.cosmetics))
		if (!l.length) return null
		const join = async i => {
			// the first one brings its settings along; what is picked here stays picked
			if (store.instances.some(x => x.share?.client && !x.waiting) || i.state === 'running') return go('instance', i.id, 'settings')
			const picks = Object.fromEntries(Object.values(CLIENT_KEY).map(k => [k, store.client(k) ?? null]))
			await call('inst_edit', { id: i.id, change: { share: { ...i.share, client: true, cosmetics: true }, savedFirst: false } })
			await call('sync_now')
			await store.setClient(picks)
			toast(`${i.name} wears it from the next start`)
		}
		return h('div.rows', { style: { 'margin-top': '1em' } }, l.map(i => row('Not worn in ' + i.name, 'This instance does not share its client settings and wardrobe with the launcher.', btn({ text: 'Share them', icon: 'link' }, () => join(i)))))
	}
	const add = k => k === 'skins' ? addSkin() : edit({ kind: k, done: id => put(k, id) })
	const addSkin = async f => {
		[f] = f ? [f] : await call('pick', { kind: 'skin', title: 'Pick a skin (.png, 64 x 64)' })
		if (!f) return
		let slim = await call('skin_slim', { png: f })
		const c = h('canvas', { style: { width: '100%', height: '17em' } }), name = field({ value: f.split(/[\\/]/).pop().replace(/\.png$/i, '').slice(0, 24), placeholder: 'Name', max: 24 })
		let d
		const close = dialog({ title: 'New skin', icon: 'user', body: [c, h('label', 'Name'), name, h('label', 'Arms'), segments([[true, 'Slim'], [false, 'Wide']], slim, v => { slim = v; d.skin(src(f), v) })], buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Save', kind: 'accent', do: async () => { try { const id = await call('skin_save', { id: null, name: name.input.value, slim, png: f }); await store.items('skins', true); put('skins', id) } catch (e) { oops(e); return false } } }] })
		d = new Doll(c, { still: !look.value('animations') })
		try { await d.skin(src(f), slim) } catch (e) { close(); oops(e) }
	}
	const account = async () => {
		const s = item('skins'), [to] = await call('pick', { kind: 'save', title: 'Save the skin, to upload it', name: s.name + '.png' })
		if (!to) return
		await call('skin_export', { id: s.id, to })
		await call('open_url', { url: 'https://www.minecraft.net/en-us/msaprofile/mygames/editskin' })
		toast(`Sign in there, pick “${s.slim ? 'Slim' : 'Wide'}” and upload the file you just saved`, { time: 15000 })
	}
	ctx.head('Wardrobe', ['Cosmetics'], btn({ text: 'Bring over', icon: 'download', kind: 'bare' }, async e => {
		const at = e.currentTarget, l = (await call('import_sources')).filter(s => ['Competent Launcher', 'Modrinth App'].includes(s.kind))
		menu(at, l.map(s => ({ text: s.name, small: s.mc, do: async () => { const n = await call('import_cosmetics', { path: s.path }); toast(n ? `${many(n, 'new item')} came over` : 'There is nothing new in it') } })), { right: true, find: l.length > 8 })
	}))
	ctx.on('library', update)
	ctx.on('client', update)
	ctx.on('instances', draw)
	ctx.drop = files => part === 'skins' ? addSkin(files[0]) : edit({ kind: part, file: files[0], done: id => put(part, id) })
	ctx.dropText = 'Drop a file to add it'
	ctx.later(() => { doll?.end(); kept.end() })
	drawBar()
	draw()
	const known = a => { if (ctx.alive() && (!asked || a)) { asked = true; me = a; update() } }
	store.account().then(known)
	// without the internet it takes long: then the standard one until it is there
	setTimeout(() => { if (!asked) known(null) }, 2500)
	setTimeout(() => { if (ctx.alive()) { dress(); doll.face(part === 'capes') } })
	return h('div.ward', body, h('div.doll.p-card', canvas, figure))
}
