// One instance: what is in it, and everything that can be done with it.
import { h, icon, btn, field, toggle, choose, segments, picture, empty, wait, title, row, rows, fill, call, ask, askText, dialog, toast, oops, menu, size, ago, when, time, many, count, loaderName, src, sortBy } from '../ui.js'
import * as store from '../store.js'
import { go, swap } from '../app.js'
import { playButton, instanceMenu, startGame, remove, parts, PARTS, clientVersions } from '../play.js'
import { chips } from './instances.js'
import { updateAll } from '../fix.js'

const TABS = [['client', 'Client', 'bolt'], ['logs', 'Logs', 'file'], ['mod', 'Mods', 'puzzle'], ['resourcepack', 'Resource packs', 'layers'], ['servers', 'Servers', 'server'], ['settings', 'Settings', 'sliders'], ['shader', 'Shaders', 'sparkle'], ['worlds', 'Worlds', 'world']]

let shell
export async function page(ctx, id, tab, more) {
	if (!store.instances.length) await store.loadInstances()
	let i = store.instance(id)
	if (!i) return empty('box', 'This instance is not there any more.', btn({ text: 'All instances', icon: 'back' }, () => go('instances')))
	tab ||= i.loader === 'vanilla' ? 'worlds' : 'mod'
	const body = h('div')
	const draw = () => {
		ctx.head(i.name, [{ text: 'Instances', to: ['instances'] }], btn({ icon: 'dots', hint: 'More' }, e => instanceMenu(e.currentTarget, i, { right: true, here: true })), playButton(i))
		const pic = picture(i.icon, i.iconTime)
		pic.dataset.hint = 'Change the icon'
		pic.onclick = e => menu(e, [{ text: 'Another picture', icon: 'image', do: async () => { const [f] = await call('pick', { kind: 'picture', title: 'Pick an icon' }); if (f) await call('inst_edit', { id, change: { icon: f } }) } }, { text: 'The original', icon: 'undo', do: () => call('inst_edit', { id, change: { icon: null } }) }])
		ctx.lead(pic, h('div.chips', chips(i)), h('small.ell', i.lastPlayed ? `Played ${ago(i.lastPlayed)}${i.played >= 60000 ? ', ' + time(i.played) + ' in all' : ''}` : 'Not played yet'))
	}
	draw()
	const again = () => { const n = store.instance(id); if (!n) return go('instances'); i = n; draw() }
	ctx.on('instances', again)
	ctx.on('state', x => x.id === id && again())
	const list = TABS.filter(t => i.loader !== 'vanilla' || !['client', 'mod'].includes(t[0]))
	// the tabs stay where they are while going from one to the other
	if (shell?.id !== id || shell.of !== list.length) { const box = h('div'), seg = segments(list.map(t => t[0] === 'resourcepack' ? [t[0], h('span', h('span.long', 'Resource '), h('span.tail', 'packs')), t[2]] : t), tab, t => swap('instance', id, t), { label: 'Parts of the instance' }); seg.classList.add('parts2'); shell = { id, of: list.length, seg, box, root: h('div', h('div.bar', seg), box) } }
	shell.seg.set(tab)
	if (i.waiting) return h('div', empty('clock', 'It is being set up. If the Modrinth App shows a question, confirm it there.', h('div.bar', btn({ text: 'Delete', icon: 'trash', kind: 'danger' }, () => remove(i)), btn({ text: 'Open the Modrinth App', icon: 'link', kind: 'accent' }, () => call('modrinth_show')))))
	if (i.missing) return h('div', empty('warn', 'The folder of this instance is not there any more. Delete it in the Modrinth App, too.', btn({ text: 'Delete', icon: 'trash', kind: 'danger' }, () => remove(i))))
	const make = { client, logs, servers, settings, worlds }[tab] || (() => content(ctx, () => i, tab, more, body))
	Promise.resolve(make(ctx, () => i, body, more)).catch(e => { fill(body, empty('warn', String(e?.message || e))) })
	ctx.shown = () => shell.seg.set(tab)
	fill(shell.box, body)
	return shell.root
}

// ---------- mods, resource packs, shaders, data packs ----------

const WORDS = { mod: ['mod', 'jar', 'mods'], resourcepack: ['resource pack', 'zip', 'resourcepacks'], shader: ['shader', 'zip', 'shaderpacks'], datapack: ['data pack', 'zip', 'datapacks'] }

export async function content(ctx, get, kind, world, body) {
	const i = get(), id = i.id, [one, end, folder] = WORDS[kind]
	world = world || null
	const where = { id, kind, world }
	let all = null, word = '', show = 'all', updates = {}, known = {}
	const list = h('div.rows'), find_ = field({ icon: 'search', placeholder: `Search ${one}s`, live: v => { word = v; draw() } }), up = h('span')
	const load = async () => { all = await call('content_list', where); draw(); find() }
	const find = async () => {
		// icons and names from Modrinth for files that have none of their own
		const need = all.filter(f => f.sha1 && !(f.sha1 in known)).map(f => f.sha1)
		if (!need.length) return
		const v = await call('content_projects', { sha1: need }).catch(() => ({}))
		for (const s of need) known[s] = v[s] || null
		const ids = [...new Set(Object.values(v).map(x => x.project_id))]
		const p = ids.length ? await call('projects', { ids }).catch(() => []) : []
		for (const s in v) if (known[s]) known[s] = { ...known[s], project: p.find(x => x.id === known[s].project_id) }
		if (ctx.alive()) draw()
	}
	const toggleOne = async (f, on) => { f.file = await call('content_toggle', { ...where, file: f.file, on }); f.on = on; draw() }
	const draw = () => {
		const w = word.toLowerCase().trim()
		const l = all.filter(f => (!w || `${f.name} ${f.file} ${f.description}`.toLowerCase().includes(w)) && (show === 'all' || (show === 'on') === f.on))
		const off = all.filter(f => !f.on).length
		find_.input.placeholder = all.length > 1 ? `Search ${all.length} ${one}s${off ? `, ${off} off` : ''}` : `Search ${one}s`
		const n = Object.keys(updates).length
		// mods change together, so that they still fit
		if (kind === 'mod') fill(up, all.length ? btn({ text: n ? `Update all mods (${n})` : 'Update all mods', icon: 'download', off: get().state === 'running' && 'Close the game first' }, () => updateAll(id)) : null)
		else fill(up, n ? btn({ text: `Update ${n === 1 ? '1' : 'all ' + n}`, icon: 'download', kind: 'accent' }, async () => { for (const s of Object.keys(updates)) await update(all.find(f => f.sha1 === s), updates[s]); toast('Everything is up to date') }) : null)
		fill(list, l.length ? l.map(f => {
			const k = known[f.sha1], p = k?.project, u = updates[f.sha1]
			const open = p ? () => go('project', p.slug || p.id, id) : null
			return h('div.item.p-card', { class: f.on ? '' : 'off', oncontextmenu: e => { e.preventDefault(); more(e, f, open) } },
				picture(f.icon || p?.icon_url, f.time, { mod: 'puzzle', resourcepack: 'layers', shader: 'sparkle', datapack: 'data' }[kind], !!f.icon && kind !== 'mod'),
				h('div.txt', h('div.ell', open ? h('a', { onclick: open, style: { color: 'inherit' } }, f.name) : f.name, ' ', h('small', f.version)), h('small.ell', { style: { display: 'block' } }, f.description || p?.description || f.file)),
				u && btn({ icon: 'download', kind: 'small accent', hint: `Update to ${u.version_number}` }, async () => { await update(f, u); toast(f.name + ' is up to date') }),
				h('small.hide-narrow', size(f.size)), kind === 'resourcepack' || kind === 'datapack' && f.folder ? null : toggle(f.on, on => toggleOne(f, on), { label: f.name }), btn({ icon: 'dots', kind: 'bare small', hint: 'More' }, e => more(e.currentTarget, f, open)))
		}) : all.length ? empty('search', 'Nothing with this name.') : empty({ mod: 'puzzle', resourcepack: 'layers', shader: 'sparkle', datapack: 'data' }[kind], `No ${one}s yet. Get some from Modrinth, or drop files here.`, btn({ text: 'Browse Modrinth', icon: 'compass', kind: 'accent' }, browse)))
	}
	const update = async (f, v) => {
		const [file] = await store.job(call('content_install', { ...where, version: v.id, title: f.name }))
		// one that is turned off stays off
		if (!f.on && file) await call('content_toggle', { ...where, file, on: false }).catch(oops)
		delete updates[f.sha1]
	}
	/** What is newer, by the checksum of the file that is there. */
	const newer = async () => { const l = await call('content_updates', where), out = {}; for (const u of l) { const f = all.find(f => f.file === u.file); if (f) out[f.sha1] = u.version } return out }
	const more = (at, f, open) => menu(at, [
		open && { text: 'On Modrinth', icon: 'compass', do: open }, { text: 'Show the folder', icon: 'folder', do: () => call('open_folder', { id, sub: world ? `saves/${world}/datapacks` : folder }) }, known[f.sha1]?.project && { text: 'Other versions', icon: 'clock', do: () => go('project', known[f.sha1].project.id, id) }, null,
		{ text: 'Delete', icon: 'trash', danger: true, do: async () => { await call('content_remove', { ...where, file: f.file }); toast(f.name + ' is in the recycle bin') } },
	].filter(x => x !== false && x !== undefined))
	const browse = () => go('discover', kind, '', id, world || '')
	const add = async files => { const n = await call('content_add', { ...where, files }); toast(n ? `${many(n, one)} added` : `These are no ${one}s`) }
	ctx.drop = add
	ctx.dropText = `Drop ${one}s (.${end}) to add them`
	ctx.on('content', () => load().catch(() => {}))
	fill(body, world && h('div.bar', btn({ text: 'Worlds', icon: 'back', kind: 'bare' }, () => swap('instance', id, 'worlds')), h('span', 'Data packs of ' + world)), h('div.bar', h('div.grow', find_), kind === 'mod' && segments([['all', 'All'], ['off', 'Off'], ['on', 'On']], 'all', v => { show = v; draw() }), up,
		btn({ icon: 'dots', hint: 'More' }, e => menu(e.currentTarget, [
			{ text: 'Add files', icon: 'plus', do: async () => { const f = await call('pick', { kind: kind === 'mod' ? 'mod' : 'zip', title: `Add ${one}s`, many: true }); if (f.length) await add(f) } },
			{ text: 'Look for updates', icon: 'refresh', do: async () => { updates = await newer(); draw(); const n = Object.keys(updates).length; toast(n ? `${many(n, 'update')} found` : 'Everything is up to date') } },
			{ text: 'Show the folder', icon: 'folder', do: () => call('open_folder', { id, sub: world ? `saves/${world}/datapacks` : folder }) },
		], { right: true })), btn({ text: `Add ${one}s`, icon: 'plus', kind: 'accent' }, browse)), list)
	fill(list, wait())
	await load()
	if (kind !== 'datapack') newer().then(u => { updates = u; if (ctx.alive() && all) draw() }).catch(() => {})
}

// ---------- the client ----------

async function client(ctx, get, body) {
	const draw = async () => {
		const i = get(), has = await clientVersions(), fits = has.includes(i.mc) && i.loader === 'fabric'
		if (!i.client) return fill(body, empty('bolt', fits ? 'Competent Client is not in this instance. It brings its mods, themes, wardrobe and menus, and stays up to date by itself.' : i.loader !== 'fabric' ? 'The client needs Fabric.' : `There is no client for Minecraft ${i.mc} yet. It exists for ${has.join(', ')}.`, fits && btn({ text: 'Add Competent Client', icon: 'plus', kind: 'accent', off: i.state === 'running' }, () => store.job(call('client_install', { id: i.id })).then(() => toast('Competent Client is in')))))
		const latest = await call('client_release', { mc: i.mc }).catch(() => null)
		const newer = latest && latest.version !== i.client.version
		fill(body, h('div.rows', row('Competent Client ' + i.client.version, newer ? `${latest.version} is out.` : latest ? 'This is the newest version.' : 'The newest version is not known right now.', newer && btn({ text: 'Update', icon: 'download', kind: 'accent', off: i.state === 'running' }, () => store.job(call('client_install', { id: i.id }))), btn({ text: 'What changed', icon: 'file', kind: 'bare' }, () => call('open_url', { url: `https://github.com/Compet3nce-Cloud/competent-client-${i.mc}/releases` })),
			btn({ text: 'Remove', icon: 'trash', kind: 'danger', off: i.state === 'running' }, async () => { if (await ask('Remove the client?', 'The jar goes to the recycle bin. Your settings, themes and wardrobe stay.', 'Remove', true)) await call('client_remove', { id: i.id }) }))))
	}
	ctx.on('instances', draw)
	await draw()
}

// ---------- worlds ----------

async function worlds(ctx, get, body, world) {
	if (world) return content(ctx, get, 'datapack', world, body)
	const id = get().id
	const load = async () => {
		const l = await call('worlds', { id })
		fill(body, h('div.bar', h('span.dim.grow', l.length ? many(l.length, 'world') : ''), btn({ text: 'Backups', icon: 'folder' }, () => call('open_folder', { id, sub: 'backups' })), btn({ text: 'Folder', icon: 'folder' }, () => call('open_folder', { id, sub: 'saves' }))),
			h('div.rows', l.length ? l.map(w => h('div.item.p-card', picture(w.icon, w.played, 'world', true), h('div.txt', h('div.ell', w.name), h('small', [w.mode, w.version, ago(w.played)].filter(Boolean).join(', '))),
				btn({ text: 'Play', icon: 'play', kind: 'small', off: get().state === 'running' }, () => { startGame(id, { world: w.folder }) }), btn({ icon: 'dots', kind: 'bare small', hint: 'More' }, e => menu(e.currentTarget, [
					{ text: 'Back up', icon: 'save', do: () => store.job(call('world_backup', { id, world: w.folder })).then(() => toast(w.name + ' is backed up')) }, { text: 'Data packs', icon: 'data', do: () => swap('instance', id, 'worlds', w.folder) }, { text: 'Folder', icon: 'folder', do: () => call('open_folder', { id, sub: 'saves/' + w.folder }) }, null,
					{ text: 'Delete', icon: 'trash', danger: true, off: get().state === 'running' && 'Close the game first', do: async () => { if (await ask(`Delete ${w.name}?`, 'The world goes to the recycle bin.', 'Delete', true)) { await call('world_delete', { id, world: w.folder }); load() } } },
				], { right: true })))) : empty('world', 'No worlds yet.')))
	}
	ctx.on('state', x => x.id === id && load().catch(() => {}))
	fill(body, wait())
	await load()
}

// ---------- servers ----------

/** Words of a server with its colours left out. */
const words = m => typeof m === 'string' ? m.replace(/§./g, '') : Array.isArray(m) ? m.map(words).join('') : m ? words(m.text || '') + words(m.extra || '') : ''

async function servers(ctx, get, body) {
	const id = get().id
	const edit = s => {
		const name = field({ value: s?.name || '', placeholder: 'Name', max: 64 }), address = field({ value: s?.address || '', placeholder: 'play.example.net', max: 255 })
		dialog({ title: s ? 'Change the server' : 'Add a server', icon: 'server', body: [h('label', 'Name'), name, h('label', 'Address'), address], buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Save', kind: 'accent', do: async () => {
			const a = address.input.value.trim()
			if (!a) return false
			try { await call('server_set', { id, index: s ? s.index : null, was: s?.address || '', name: name.input.value.trim() || a, address: a }) } catch (e) { oops(e); return false }
			load()
		} }] })
	}
	const load = async () => {
		const l = await call('servers', { id })
		fill(body, h('div.bar', h('span.dim.grow', l.length ? many(l.length, 'server') : ''), btn({ icon: 'refresh', hint: 'Ask them again' }, load), btn({ text: 'Add a server', icon: 'plus', kind: 'accent', off: get().state === 'running' }, () => edit())),
			h('div.rows', l.length ? l.map(s => {
				const state = h('small', 'Asking…'), text = h('small.ell', { style: { display: 'block' } }, s.address)
				call('server_ping', { address: s.address }).then(p => { state.textContent = `${count(p.online)} / ${count(p.max)}, ${p.ms} ms`; state.className = 'good'; const m = words(p.motd).replace(/\s+/g, ' ').trim(); if (m) text.textContent = m }).catch(() => { state.textContent = 'Not reachable'; state.className = 'bad' })
				return h('div.item.p-card', picture(s.icon, 0, 'server', true), h('div.txt', h('div.ell', s.name), text), state, btn({ text: 'Join', icon: 'play', kind: 'small', off: get().state === 'running' }, () => { startGame(id, { server: s.address }) }), btn({ icon: 'dots', kind: 'bare small', hint: 'More' }, e => menu(e.currentTarget, [
					{ text: 'Change', icon: 'pencil', do: () => edit(s) }, { text: 'Copy the address', icon: 'copy', do: () => navigator.clipboard.writeText(s.address) }, null, { text: 'Delete', icon: 'trash', danger: true, do: async () => { if (await ask(`Delete ${s.name}?`, 'It leaves the list of servers of this instance.', 'Delete', true)) { await call('server_set', { id, index: s.index, was: s.address, name: s.name, address: null }); load() } } },
				], { right: true })))
			}) : empty('server', 'No servers yet.')))
	}
	fill(body, wait())
	await load()
}

// ---------- logs ----------

async function logs(ctx, get, body, wanted) {
	const id = get().id
	const l = await call('logs', { id })
	if (!l.length) return fill(body, empty('file', 'Nothing was written yet: start the game once.'))
	let file = l.some(x => x.file === wanted) ? wanted : l[0].file, text = '', word = '', only = false
	const box = h('div.log.p-field', { tabindex: 0 })
	const draw = () => {
		const end = box.scrollTop + box.clientHeight > box.scrollHeight - 30
		const w = word.toLowerCase()
		let bad = false
		const out = document.createDocumentFragment()
		let lines = text.split('\n')
		// (a very long log would only make the window slow)
		if (lines.length > 6000 && !w && !only) lines = ['… the beginning is left out, open the folder for all of it', ...lines.slice(-6000)]
		for (const t of lines) {
			const head = /^\[[^\]]*\]\s*\[[^\]]*?(?:\/(\w+))?\]/.exec(t)
			if (head) bad = head[1] === 'ERROR' || head[1] === 'FATAL'
			const c = bad || /^\s+at |^Caused by|Exception/.test(t) ? 'e' : head?.[1] === 'WARN' ? 'w' : ''
			if (only && !c || w && !t.toLowerCase().includes(w)) continue
			if (c) out.append(h('span.' + c, t + '\n')); else out.append(t + '\n')
		}
		fill(box, out)
		if (end) box.scrollTop = box.scrollHeight
	}
	const load = async () => { text = await call('log_read', { id, file }); draw(); box.scrollTop = box.scrollHeight }
	fill(body, h('div.bar', choose(l.map(x => [x.file, x.file.split('/').pop(), when(x.time)]), file, f => { file = f; load().catch(oops) }, { label: 'File' }), h('div.grow', field({ icon: 'search', placeholder: 'Search the log', live: v => { word = v; draw() }, wait: 200 })), h('span.dim', 'Only problems'), toggle(false, v => { only = v; draw() }, { label: 'Only problems' }),
		btn({ icon: 'copy', hint: 'Copy' }, async () => { await navigator.clipboard.writeText(text); toast('The log is copied. Look over it before you share it: it can name folders of your computer.') }), btn({ icon: 'folder', hint: 'Folder' }, () => call('open_folder', { id, sub: 'logs' }))), box)
	await load()
	// what the running game writes
	const t = setInterval(async () => {
		if (get().state !== 'running' || file !== 'logs/latest.log' || document.hidden || !document.hasFocus()) return
		const n = await call('log_read', { id, file }).catch(() => text)
		if (n !== text && ctx.alive()) { text = n; draw() }
	}, 1500)
	ctx.later(() => clearInterval(t))
}

// ---------- settings of the instance ----------

async function settings(ctx, get, body) {
	const draw = () => {
		const i = get(), id = i.id, s = i.share
		const set = change => call('inst_edit', { id, change })
		const share = (k, v) => {
			// the saved ones and the ones of this instance meet for the first time: whose count?
			if (!v || k === 'cosmetics') return set({ share: { ...s, [k]: v } })
			const what = { client: 'client settings', configs: 'mod configs', vanilla: 'Minecraft settings' }[k]
			return new Promise((yes, no) => {
				let done
				const go = first => async () => { done = true; await set({ share: { ...s, [k]: true }, savedFirst: first }); yes() }
				dialog({ title: 'Which ones count?', icon: 'save', body: h('p.dim', `From now on this instance shares its ${what} with the others. Where both have some: take those saved in the launcher, or those of ${i.name}? The others are kept as an older copy.`), buttons: [{ text: `Those of ${i.name}`, do: go(false) }, { text: 'The saved ones', kind: 'accent', do: go(true) }], onclose: () => { if (!done) no('') } })
			})
		}
		const notes = field({ lines: 4, value: i.notes, placeholder: 'Notes', max: 10000, done: v => set({ notes: v }) })
		fill(body, title('Saved and shared', 'save'), rows(
			row('Client settings', 'Mods, keys, look and everything else of Competent Client.', toggle(s.client, v => share('client', v), { label: 'Client settings', off: !['fabric', 'quilt'].includes(i.loader) })),
			row('Minecraft settings', 'Keys, video, sound and language.', toggle(s.vanilla, v => share('vanilla', v), { label: 'Minecraft settings' })),
			row('Mod configs', `With instances of the same version and loader: ${loaderName(i.loader)} ${i.mc}.`, toggle(s.configs, v => share('configs', v), { label: 'Mod configs', off: i.loader === 'vanilla' })),
			row('Themes and wardrobe', 'Both ways between the launcher and the client.', toggle(s.cosmetics, v => share('cosmetics', v), { label: 'Themes and wardrobe', off: !['fabric', 'quilt'].includes(i.loader) })),
			row('Vanilla theme and shield', 'The ones picked for vanilla, as a resource pack in this instance.', toggle(i.vanillaLook, v => set({ vanillaLook: v }), { label: 'Vanilla theme and shield' }))),
			title('Data', 'data'), rows(
				row('Back up worlds before playing', 'Each world that changed goes into the folder “backups”.', toggle(i.backup, v => set({ backup: v }), { label: 'Back up worlds' })),
				row('Import', 'Settings, mods, worlds and more from another instance or folder.', btn({ text: 'Import…', icon: 'download', off: i.state === 'running' }, () => importInto(i))),
				row('Memory, Java, window size', 'They belong to the start of the game, so they are set in the Modrinth App.', btn({ text: 'Open it', icon: 'link' }, () => call('modrinth_show')))),
			title('Notes', 'pencil'), notes,
			title('Delete', 'trash'), rows(row('Delete this instance', 'Its folder goes to the recycle bin.', btn({ text: 'Delete', icon: 'trash', kind: 'danger', off: i.state === 'running' }, async () => { if (await remove(i)) go('instances') }))))
	}
	ctx.on('instances', () => { if (!body.contains(document.activeElement) || document.activeElement.tagName !== 'TEXTAREA') draw() })
	draw()
}

async function importInto(i) {
	const take = new Set(), box = h('div')
	let from
	const l = (await call('import_sources')).filter(s => s.path !== i.path)
	const show = async p => {
		fill(box, wait())
		from = await call('import_look', { path: p })
		const other = from.mc !== i.mc || from.loader !== i.loader
		fill(box, Object.keys(from.sizes).length ? parts(take, from.sizes, {}, other ? { mods: 'Looked up on Modrinth for this version.' } : {}) : h('p.dim', 'There is nothing to take in this folder.'))
	}
	const pick = choose(l.map(s => [s.path, s.name, [s.kind, s.mc].filter(Boolean).join(', ')]), '', p => show(p).catch(oops), { plain: true, text: 'Pick an instance' })
	dialog({
		title: 'Import into ' + i.name, icon: 'download', wide: true, body: [h('div.bar', pick, btn({ text: 'Another folder', icon: 'folder' }, async () => { const [p] = await call('pick', { kind: 'folder', title: 'Pick a game folder' }); if (p) await show(p) })), h('p.dim', { style: { 'margin-bottom': '.7em' } }, 'The other one stays as it is. Files with the same name are replaced here; worlds get another name.'), box],
		buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Import', kind: 'accent', do: () => { if (!from || !take.size) return false; store.job(call('import_take', { id: i.id, from: from.path, take: [...take] })).then(() => toast('Everything is there')).catch(oops) } }],
	})
}
