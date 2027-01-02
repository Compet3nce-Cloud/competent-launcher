// Instances: starting them, and the window that makes a new one.
import { h, icon, btn, call, fill, dialog, field, segments, toggle, choose, toast, oops, picture, row, src, menu, ask, askText, LOADERS, loaderName, wait, sortBy, size, many, ago } from './ui.js'
import * as store from './store.js'
import { go } from './app.js'
import * as sound from './sound.js'
import { misfit, updateAll, fix } from './fix.js'

// ---------- starting ----------

export const stateOf = i => i.waiting ? 'waiting' : i.state === 'running' ? 'running' : starting.has(i.id) ? 'starting' : i.missing ? 'missing' : 'ready'
const starting = new Set()
export async function startGame(id, extra = {}) {
	if (starting.has(id)) return
	starting.add(id)
	sound.play('start')
	store.tell('state', store.instance(id) || { id })
	try {
		await store.flush()
		const r = await store.job(call('inst_play', { id, world: extra.world ?? null, server: extra.server ?? null, anyway: !!extra.anyway }))
		if (r?.misfit) misfit(id, { why: r.misfit, again: extra })
	}
	catch (e) { oops(e) }
	finally { starting.delete(id); store.tell('state', store.instance(id) || { id }) }
}
export const stopGame = async i => { if (await ask('Stop ' + i.name + '?', 'The game closes at once. What was not saved in a world is lost.', 'Stop it', true)) await call('inst_kill', { id: i.id }) }

/** The Play button of an instance. It knows itself what the game is doing. */
export function playButton(i, kind = '') {
	const s = stateOf(i)
	const [text, ic, off, f] = {
		ready: ['Play', 'play', false, () => { startGame(i.id) }], running: ['Stop', 'stop', false, () => stopGame(i)], starting: ['Starting', 'clock', true], missing: ['Missing', 'warn', true],
		waiting: ['Setting up', 'clock', true],
	}[s]
	const e = btn({ text, icon: ic, kind: (s === 'ready' ? 'accent ' : s === 'running' ? 'danger ' : '') + kind, off, hint: s === 'missing' ? 'Its folder is not there any more' : null }, f)
	e.classList.add('play')
	return e
}

export const instanceMenu = (at, i, o = {}) => menu(at, actions(i, o), { right: o.right })
/** Everything that can be done with an instance, for menus. */
export function actions(i, o = {}) {
	const live = i.state === 'running'
	return [
		!o.here && { text: 'Open', icon: 'box', do: () => go('instance', i.id) },
		{ text: 'Duplicate', icon: 'copy', off: i.waiting, do: () => duplicate(i) },
		{ text: 'Export as a modpack', icon: 'upload', off: i.waiting || !!i.base && 'Modpacks only go with listed versions', do: () => exportPack(i) },
		{ text: i.favorite ? 'Remove from favourites' : 'Favourite', icon: 'star', do: () => call('inst_edit', { id: i.id, change: { favorite: !i.favorite } }) },
		i.loader !== 'vanilla' && { text: 'Fix the mods', icon: 'wand', off: i.waiting || i.missing || live && 'Close the game first', do: () => fix(i.id) },
		{ text: 'Folder', icon: 'folder', off: i.waiting, do: () => call('open_folder', { id: i.id, sub: '' }) },
		{ text: 'Group', icon: 'grid', small: i.group || '', do: async () => { const g = await askText('Group', i.group, 'Save', { text: 'Instances with the same group stand together. Empty takes it out.', empty: true, max: 32 }); if (g !== null) await call('inst_edit', { id: i.id, change: { group: g } }) } },
		{ text: 'Rename', icon: 'pencil', do: async () => { const n = await askText('Rename', i.name, 'Save'); if (n) await call('inst_edit', { id: i.id, change: { name: n } }) } },
		i.loader !== 'vanilla' && { text: 'Update all mods', icon: 'download', off: i.waiting || i.missing || live && 'Close the game first', do: () => updateAll(i.id) },
		null,
		{ text: 'Delete', icon: 'trash', danger: true, off: live && 'Close the game first', do: () => remove(i) },
	].filter(x => x !== false && x !== undefined)
}

export async function remove(i) {
	const yes = await ask(`Delete ${i.name}?`, i.waiting ? 'It is not finished yet. What the Modrinth App already made stays there.' : 'Its folder with worlds, mods and screenshots goes to the recycle bin. Settings you share stay saved here. An empty entry stays in the Modrinth App until you delete it there, too.', 'Delete', true)
	if (!yes) return false
	const bin = await call('inst_delete', { id: i.id })
	toast(bin ? `${i.name} is in the recycle bin` : `${i.name} is gone`)
	return true
}

async function duplicate(i) {
	const name = field({ value: i.name + ' copy', max: 64 })
	let mc = i.mc
	const pick = choose(() => versionList(i.mc), mc, v => { mc = v; note() })
	const text = h('small')
	const note = () => text.textContent = mc === i.mc ? 'Everything is copied: mods, worlds, settings.' : 'Mods are looked up on Modrinth for this version. Those without one are left out and listed.'
	note()
	dialog({
		title: 'Duplicate', icon: 'copy', body: [h('label', 'Name'), name, h('label', 'Version'), pick, h('p', { style: { 'margin-top': '.8em' } }, text)],
		buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Duplicate', kind: 'accent', do: () => { store.job(call('inst_duplicate', { id: i.id, name: name.input.value.trim() || i.name, mc, loader: i.loader })).catch(oops) } }],
	})
}

export const PARTS = [['client', 'Client settings and cosmetics'], ['configs', 'Mod configs'], ['mods', 'Mods'], ['resourcepacks', 'Resource packs'], ['saves', 'Worlds'], ['screenshots', 'Screenshots'], ['servers', 'Servers'], ['shaderpacks', 'Shaders'], ['vanilla', 'Minecraft settings and keys']]
PARTS.sort((a, b) => a[1].localeCompare(b[1]))

/** Check boxes for what is taken along. sizes: {part: {files, size}} */
export function parts(chosen, sizes, off = {}, notes = {}) {
	const e = h('div.grid', { style: { '--min': '15em', gap: '4px' } })
	fill(e, PARTS.filter(([k]) => !sizes || sizes[k]).map(([k, name]) => row(name, off[k] || notes[k] || (sizes ? size(sizes[k].size) : null), toggle(chosen.has(k) && !off[k], v => { v ? chosen.add(k) : chosen.delete(k) }, { off: !!off[k], label: name }))))
	return e
}

async function exportPack(i) {
	const chosen = new Set(['configs', 'mods', 'resourcepacks', 'shaderpacks'])
	const where = await call('import_look', { path: i.path })
	const { screenshots, saves, client, ...sizes } = where.sizes || {}
	if (saves) sizes.saves = saves
	dialog({
		title: 'Export as a modpack', icon: 'upload', wide: true, body: [h('p.dim', { style: { 'margin-bottom': '.8em' } }, 'A .mrpack file that any launcher with Modrinth packs can open. Mods from Modrinth are only linked in it.'), parts(chosen, sizes)],
		buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Save as…', kind: 'accent', icon: 'save', do: async () => {
			const [to] = await call('pick', { kind: 'pack-save', title: 'Save the modpack', name: i.name.replace(/[\\/:*?"<>|]/g, '') + '.mrpack' })
			if (!to) return false
			store.job(call('inst_export', { id: i.id, to, take: [...chosen].filter(k => sizes[k]) })).then(() => toast('The modpack is saved')).catch(oops)
		} }],
	})
}

// ---------- versions ----------

let minecraft
export const versions = () => minecraft ||= call('minecraft_versions').catch(e => { minecraft = null; throw e })
let clients
export const clientVersions = () => clients ||= call('client_versions').catch(() => { clients = null; return ['26.2', '1.21.11'] })
async function versionList(now, snapshots) {
	const [l, c] = await Promise.all([versions(), clientVersions()]), all = [...l]
	// one of one's own is in no list
	if (now && !all.some(v => v.id === now)) all.unshift({ id: now, kind: 'your own' })
	return all.filter(v => v.kind === 'release' || v.id === now || snapshots && v.kind === 'snapshot').map(v => [v.id, v.id, c.includes(v.id) ? 'Client' : v.kind === 'release' ? '' : v.kind])
}

// ---------- a new one ----------

/** create({file}) a pack file, create({pack: version, project}) one of Modrinth */
export async function create(o = {}) {
	if (!store.info.modrinth && !store.info.test) return needModrinth()
	const body = h('div')
	let how = o.file || o.pack ? 'pack' : 'custom', close
	const tabs = segments([['custom', 'Custom', 'box'], ['file', 'From a file', 'file'], ['import', 'From a launcher', 'download'], ['modrinth', 'From Modrinth', 'compass']], 'custom', async v => {
		if (v === 'custom') return custom()
		if (v === 'modrinth') { close(); return go('discover', 'modpack') }
		if (v === 'import') return sources()
		const [f] = await call('pick', { kind: 'pack', title: 'Pick a modpack' }).catch(e => { oops(e); return [] })
		if (f) { close(); create({ file: f }) } else { close(); create() }
	}, { wide: true })
	const plan = { name: '', mc: '', loader: 'fabric', loaderVersion: '', icon: null, client: store.get('create.client', true), faster: store.get('create.faster', true), from: null, take: [], jar: null, base: '' }
	let wish = plan.client
	const take = new Set(['client', 'configs', 'mods', 'resourcepacks', 'servers', 'shaderpacks', 'vanilla'])
	let from = null
	const go_ = btn({ text: 'Create', kind: 'accent', icon: 'plus' }, async () => {
		const p = { ...plan, from: from?.path || null, take: from ? [...take].filter(k => from.sizes?.[k]) : [] }
		if (how === 'custom' && !p.name.trim()) p.name = suggested()
		if (o.file) p.packFile = o.file
		if (o.pack) p.packVersion = o.pack
		if (!p.client) p.share = null
		close()
		go('instances')
		try { const id = await store.job(call('inst_create', { plan: p })); store.choose(id); toast(`${store.instance(id)?.name || p.name || 'The instance'} is ready`, { button: 'Play', do: () => { startGame(id) } }) } catch (e) { oops(e) }
	})
	const suggested = () => { const base = (plan.client && ok() ? 'Competent ' : LOADERS[plan.loader] + ' ') + plan.mc; let n = base, i = 2; while (store.instances.some(x => x.name === n)) n = `${base} (${i++})`; return n }
	const known = await clientVersions()
	const ok = () => !plan.jar && plan.loader === 'fabric' && known.includes(plan.mc)
	const why = () => plan.jar ? 'It only goes with listed versions.' : !known.includes(plan.mc) ? `There is no client for Minecraft ${plan.mc || '…'} yet. It exists for ${known.join(', ')}.` : plan.loader !== 'fabric' ? 'The client needs Fabric.' : null

	// icon and name, which every kind has
	const pic = h('button.iconpick.mv', { type: 'button', hint: 'Icon' })
	const drawPic = () => fill(pic, plan.icon ? h('img', { src: src(plan.icon), style: { width: '100%', height: '100%', 'object-fit': 'cover' } }) : icon('image'))
	pic.onclick = async () => { const [f] = await call('pick', { kind: 'picture', title: 'Pick an icon' }); if (f) { plan.icon = f; drawPic() } }
	drawPic()
	const name = field({ placeholder: 'Name', max: 64, live: v => plan.name = v })
	const clientBox = h('div'), fromBox = h('div')
	const drawClient = () => {
		const w = why(), on = wish && !w
		plan.client = on
		fill(clientBox, row('Competent Client', w || 'The newest version is installed and kept up to date.', toggle(on, v => { plan.client = wish = v; store.set({ 'create.client': v }); hint() }, { off: !!w, label: 'Competent Client' })),
			how === 'custom' && row('Performance mods', plan.jar ? 'They are only picked for listed versions. Add mods by hand later.' : plan.loader === 'vanilla' ? 'They need a mod loader.' : 'Entity Culling, FerriteCore, ImmediatelyFast, Lithium and Sodium, where they exist for this version.', toggle(plan.faster && plan.loader !== 'vanilla' && !plan.jar, v => { plan.faster = v; store.set({ 'create.faster': v }) }, { off: plan.loader === 'vanilla' || !!plan.jar, label: 'Performance mods' })))
	}
	const hint = () => { if (how === 'custom') name.input.placeholder = plan.mc ? suggested() : 'Name' }
	const drawFrom = list => {
		const pick = choose([['', 'Nothing, start fresh'], ...list.map(s => [s.path, s.name, [s.kind, s.mc].filter(Boolean).join(', ')])], from?.path || '', async p => {
			if (!p) { from = null; return drawFrom(list) }
			from = { path: p, ...(await call('import_look', { path: p }).catch(oops)) }
			drawFrom(list)
		}, { text: from ? from.name || from.path : undefined, label: 'Bring over from' })
		pick.style.maxWidth = '24em'
		const other = btn({ icon: 'folder', hint: 'Another folder' }, async () => { const [p] = await call('pick', { kind: 'folder', title: 'Pick a game folder' }); if (p) { const l = await call('import_look', { path: p }); from = l; drawFrom(l.path && !list.some(s => s.path === l.path) ? [...list, { path: l.path, name: l.path.split(/[\\/]/).slice(-2).join('/'), kind: 'Folder', mc: l.mc }] : list) } })
		const differ = from && how === 'custom' && (from.mc !== plan.mc || from.loader !== plan.loader)
		fill(fromBox, row('Bring over from', 'Settings, mods, worlds and more of another instance. It stays as it is.', h('div.bar', { style: { margin: 0, 'flex-wrap': 'nowrap' } }, pick, other)),
			from && h('div', { style: { 'margin-top': '4px' } }, Object.keys(from.sizes || {}).length ? parts(take, from.sizes, how === 'pack' ? { mods: 'The modpack has its own.' } : {}, differ ? { mods: plan.loader === 'vanilla' ? 'They need a mod loader.' : 'Looked up on Modrinth for this version.' } : {}) : h('p.dim', 'There is nothing to take in this folder.')))
	}
	const more = () => { drawClient(); drawFrom([]); call('import_sources').then(drawFrom).catch(() => {}) }

	function custom() {
		how = 'custom'
		const box = h('div'), versionBox = h('div.bar', { style: { margin: 0 } }), loaderBox = h('div')
		fill(body, box)
		fill(box, h('div.bar', { style: { 'margin-top': '.9em', 'flex-wrap': 'nowrap' } }, pic, h('div.grow', name)), h('label', 'Version of Minecraft'), versionBox, h('label', 'Mod loader'), loaderBox, h('label', 'Extras'), h('div.rows', clientBox, fromBox))
		let snaps = false
		const pick = choose(() => versionList(plan.mc, snaps), plan.mc, v => { plan.mc = v; loaders() })
		const listed = () => fill(versionBox, pick, btn({ text: 'Import a jar', icon: 'upload', hint: 'A version that is not in the list' }, importJar), h('span.grow'), h('span.dim', 'Snapshots'), toggle(snaps, v => { snaps = v }, { label: 'Snapshots' }))
		// a version out of a jar: what it is, what it is based on, and which loaders go with it
		let own = null
		async function importJar() {
			const [f] = await call('pick', { kind: 'version', title: 'Pick the jar of a version, or the zip or json it came with' })
			if (f) await inspect(f, '')
		}
		async function inspect(f, base) {
			// one that came without its jar is downloaded now
			if (!own) fill(versionBox, wait('Looking into it'))
			const x = await call('version_look', { path: f, base }).catch(e => { if (!own) listed(); throw e })
			if (how !== 'custom' || !box.isConnected) return
			if (x.same) { leave(x.same); return toast(`This is Minecraft ${x.same} itself, so it was picked from the list. Every mod loader goes with it.`) }
			own = x
			Object.assign(plan, { jar: f, base: x.base, mc: x.id })
			if (!x.loaders[plan.loader]?.ok) plan.loader = 'vanilla'
			const on = choose(async () => (await versions()).map(v => [v.id, v.id, v.kind === 'release' ? '' : v.kind]), x.base, v => { inspect(f, v).catch(e => { oops(e); on.set(own.base) }) }, { label: 'Based on', text: x.base })
			fill(versionBox, h('div.rows', { style: { width: '100%' } },
				row(x.id, x.file, btn({ icon: 'x', kind: 'bare', hint: 'Back to the list' }, () => leave())),
				row('Based on', x.problem ? h('span.bad', x.problem + '.') : x.sure ? 'The closest listed version. It lends its libraries, sounds and Java.' : 'Only a guess: the jar doesn’t say how old it is. Pick the listed version closest to it.', on)))
			loaders()
		}
		function leave(mc) {
			own = null
			Object.assign(plan, { jar: null, base: '', mc: mc || known[0] || '' })
			pick.set(plan.mc, [[plan.mc, plan.mc]])
			pick.set(plan.mc, () => versionList(plan.mc, snaps))
			pick.querySelector('span').textContent = plan.mc
			listed()
			loaders()
		}
		listed()
		const loaders = async () => {
			drawClient()
			hint()
			if (from) drawFrom([])
			let list = []
			const mc = plan.mc, l = plan.loader
			const version = choose(async () => { const v = await call('loader_versions', { loader: l, mc: plan.base || mc }); return [['', 'Newest stable'], ...v.map(([id, stable]) => [id, id, stable ? '' : 'beta'])] }, '', v => { plan.loaderVersion = v }, { text: 'Newest stable', off: l === 'vanilla' })
			plan.loaderVersion = ''
			const seg = segments(Object.entries(LOADERS).map(([k, t]) => [k, t, null, own && !own.loaders[k].ok && own.loaders[k].why]), l, v => { plan.loader = v; loaders() })
			fill(loaderBox, h('div.bar', { style: { margin: 0 } }, seg, h('span.grow'), version), h('small.bad', { hidden: true }), own && h('small.dim.loaderwhy', { style: { display: 'block', 'margin-top': '.5em' } }, Object.entries(own.loaders).filter(([, x]) => !x.ok).map(([, x]) => h('div', x.why))))
			go_.disabled = !mc || !!own?.problem
			if (own) return
			if (l === 'vanilla' || !mc) return
			try { list = await call('loader_versions', { loader: l, mc }) } catch { return }
			if (plan.mc !== mc || plan.loader !== l || !loaderBox.isConnected) return
			const none = !list.length, t = loaderBox.querySelector('small')
			t.hidden = !none
			t.textContent = `There is no ${LOADERS[l]} for Minecraft ${mc} yet.`
			go_.disabled = none
		}
		more()
		loaders()
		versions().then(all => {
			if (plan.mc || how !== 'custom') return
			const release = all.filter(v => v.kind === 'release').map(v => v.id)
			// the newest version with the client, or simply the newest one
			plan.mc = store.get('create.client', true) ? known.find(k => release.includes(k)) || release[0] : release[0]
			pick.set(plan.mc, [[plan.mc, plan.mc]])
			pick.set(plan.mc, () => versionList(plan.mc, snaps))
			pick.querySelector('span').textContent = plan.mc
			loaders()
		}).catch(e => fill(versionBox, h('span.bad', 'The versions can’t be loaded: ' + e)))
	}

	async function sources() {
		how = 'import'
		fill(body, wait('Looking for game folders'))
		go_.disabled = true
		const l = await call('import_sources').catch(e => { oops(e); return [] })
		if (how !== 'import') return
		const other = l.filter(s => !['Competent Launcher', 'Modrinth App'].includes(s.kind))
		const use = async s => {
			const x = await call('import_look', { path: s.path })
			if (!x.mc) return toast('The version of this folder is not known. Pick one yourself, under Custom.', { bad: true })
			Object.assign(plan, { mc: x.mc, loader: x.loader || 'vanilla', name: s.name === '.minecraft' ? 'Minecraft ' + x.mc : s.name })
			plan.faster = false
			from = x
			for (const [k] of PARTS) take.add(k)
			how = 'custom'
			fill(body, h('div.bar', { style: { 'margin-top': '.9em', 'flex-wrap': 'nowrap' } }, pic, h('div.grow', name)), h('p.dim', `${loaderName(plan.loader)} ${plan.mc}. The old one stays as it is.`), h('label', 'Extras'), h('div.rows', clientBox, fromBox))
			name.input.value = plan.name
			drawClient()
			drawFrom(l)
			go_.disabled = false
		}
		fill(body, h('div.rows', { style: { 'margin-top': '.9em' } }, other.map(s => h('button.item.p-card.mv', { type: 'button', onclick: () => use(s).catch(oops) }, picture(s.icon), h('div.txt', h('div.ell', s.name), h('small', [s.kind, s.mc && loaderName(s.loader) + ' ' + s.mc].filter(Boolean).join(', ')))))),
			!other.length && h('div.empty', icon('folder'), h('p', 'No instances of CurseForge, MultiMC, Prism Launcher or the Minecraft Launcher were found. Those of the Modrinth App are here already.')),
			h('div.bar', { style: { 'margin-top': '.8em' } }, btn({ text: 'Another folder', icon: 'folder' }, async () => { const [p] = await call('pick', { kind: 'folder', title: 'Pick a game folder' }); if (p) await use({ path: p, name: p.split(/[\\/]/).filter(x => x && x !== '.minecraft').pop() }) })))
	}

	async function pack() {
		fill(body, wait())
		const i = o.file ? await call('pack_info', { file: o.file }) : null
		const dep = i?.dependencies || {}
		plan.mc = i ? dep.minecraft || '' : o.mc
		plan.loader = i ? dep['fabric-loader'] ? 'fabric' : dep['quilt-loader'] ? 'quilt' : dep.neoforge ? 'neoforge' : dep.forge ? 'forge' : 'vanilla' : o.loader
		plan.faster = false
		name.input.placeholder = i ? i.name : o.title
		fill(body, h('div.bar', { style: { 'flex-wrap': 'nowrap' } }, pic, h('div.grow', name)), h('div.chips', h('span.chip', loaderName(plan.loader)), h('span.chip', plan.mc), i && h('span.chip', many(i.files?.length || 0, 'mod')), o.version && h('span.chip', o.version)),
			o.file && h('p.dim', { style: { 'margin-top': '.8em' } }, 'Only open packs of people you trust: mods are programs.'), h('label', 'Extras'), h('div.rows', clientBox, fromBox))
		more()
	}

	close = dialog({ title: o.title || 'New instance', icon: 'plus', wide: true, stay: true, body: how === 'pack' ? body : [tabs, body], buttons: [] })
	close.box.append(h('footer', btn({ text: 'Cancel', kind: 'bare' }, () => close()), go_))
	how === 'pack' ? pack().catch(e => { close(); oops(e) }) : custom()
	name.input.focus()
}

export function needModrinth() {
	dialog({
		title: 'The Modrinth App is needed', icon: 'box',
		body: h('p.dim', 'Competent Launcher makes and manages your instances. The Modrinth App signs you in to Minecraft and starts the game. Install it, open it once and sign in.'),
		buttons: [{ text: 'Find it myself', kind: 'bare', do: async () => { const [f] = await call('pick', { kind: 'program', title: 'Pick Modrinth App.exe' }); if (!f) return false; store.set({ modrinthProgram: f }); await store.flush(); store.info.modrinth = true; store.loadInstances() } }, { text: 'Get the Modrinth App', kind: 'accent', icon: 'link', do: () => call('open_url', { url: 'https://modrinth.com/app' }) }],
	})
}
