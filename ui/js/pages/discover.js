// Modrinth: modpacks, mods, resource packs, shaders and data packs.
import { h, icon, btn, field, choose, segments, picture, empty, wait, fill, call, toast, oops, menu, count, loaderName, LOADERS, many, ago, toggle } from '../ui.js'
import * as store from '../store.js'
import { go, swap } from '../app.js'
import { create, versions, clientVersions } from '../play.js'

const NAMES = { datapack: 'Data packs', mod: 'Mods', modpack: 'Modpacks', resourcepack: 'Resource packs', shader: 'Shaders' }
export const TITLES = { datapack: 'data pack', mod: 'mod', modpack: 'modpack', resourcepack: 'resource pack', shader: 'shader' }
const SORTS = [['downloads', 'Downloads'], ['follows', 'Followers'], ['newest', 'Newest'], ['relevance', 'Relevance'], ['updated', 'Updated']]
/** What was looked for, for each kind, as long as the launcher is open. */
const was = {}

/** The instance things are for: then only what fits is shown, and one click puts it in. */
export async function page(ctx, kind, text, forId, world) {
	const q = was[kind] ||= { text: '', mc: '', loader: '', categories: [], sort: 'relevance' }
	if (text) q.text = text
	if (!store.instances.length) await store.loadInstances()
	let target = store.instance(forId) || null
	const list = h('div.grid', { style: { '--min': '23em', gap: '6px' } }), more = h('div', { style: { display: 'grid', 'place-items': 'center', padding: '1em' } })
	const crumbs = [{ text: 'Instances', to: ['instances'] }]
	// for an instance its own page comes before it
	ctx.head(NAMES[kind], target ? [...crumbs, { text: target.name, to: ['instance', target.id, kind === 'datapack' ? 'worlds' : kind] }] : crumbs)
	let run = 0, offset = 0, total = 0, busy = false, had = new Set()

	const load = async fresh => {
		const me = fresh ? ++run : run
		if (fresh) { offset = 0; total = 0; fill(list); had = new Set(); ctx.el.scrollTop = 0 } else if (busy || offset >= total) return
		busy = true
		fill(more, h('div.spin'))
		try {
			const r = await call('search', { query: { kind, text: q.text, mc: target ? target.mc : q.mc, loader: target ? target.loader : q.loader, categories: q.categories, sort: q.sort, offset, limit: 24 } })
			if (me !== run || !ctx.alive()) return
			total = r.total_hits
			offset += r.hits.length
			if (!r.hits.length) offset = total
			list.append(...r.hits.filter(x => !had.has(x.project_id) && had.add(x.project_id)).map(hit))
			fill(more, !total && empty('search', 'Nothing was found. Try other words or fewer filters.'))
		} catch (e) { if (me === run) fill(more, empty('warn', 'Modrinth can’t be reached: ' + e, btn({ text: 'Try again', icon: 'refresh' }, () => load(!offset)))) }
		finally { if (me === run) { busy = false; if (more.isConnected && ctx.el.scrollHeight <= ctx.el.clientHeight + 200) load() } }
	}
	const hit = p => h('div.proj.p-card.mv', { tabindex: 0, onclick: () => go('project', p.slug || p.project_id, target?.id || '', world || ''), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) go('project', p.slug || p.project_id, target?.id || '', world || '') } },
		picture(p.icon_url, 0, { mod: 'puzzle', modpack: 'box', resourcepack: 'layers', shader: 'sparkle', datapack: 'data' }[kind]),
		h('div.txt', h('div.ell', p.title, h('small', ' by ' + p.author)), h('small.lines2', p.description), h('div.chips', h('span.chip', { hint: 'Downloads' }, icon('download'), count(p.downloads)), p.display_categories?.filter(c => !(c in LOADERS)).slice(0, 2).map(c => h('span.chip', nice(c))))),
		addButton(p, kind, target, world, true))

	const io = new IntersectionObserver(e => { if (e[0].isIntersecting && offset) load() }, { root: ctx.el, rootMargin: '500px' })
	io.observe(more)
	ctx.later(() => io.disconnect())

	const filters = h('div.bar')
	const draw = () => {
		const mods = kind === 'mod' || kind === 'modpack'
		fill(filters, h('div.grow', search), kind !== 'modpack' && choose(() => [['', 'Any instance'], ...store.instances.filter(i => !i.waiting && !i.missing && (kind !== 'mod' || i.loader !== 'vanilla')).map(i => [i.id, i.name, loaderName(i.loader) + ' ' + i.mc])], target?.id || '', id => { target = store.instance(id) || null; world = null; draw(); load(true) }, { text: target ? 'For ' + target.name : 'Any instance', label: 'For which instance' }),
			!target && choose(async () => { const [v, c] = await Promise.all([versions(), clientVersions()]); return [['', 'Any version'], ...v.filter(x => x.kind === 'release').map(x => [x.id, x.id, c.includes(x.id) ? 'Client' : ''])] }, q.mc, v => { q.mc = v; load(true) }, { text: q.mc || 'Any version', label: 'Version of Minecraft' }),
			!target && mods && choose([['', 'Any loader'], ...Object.entries(LOADERS).filter(([k]) => k !== 'vanilla')], q.loader, v => { q.loader = v; load(true) }, { label: 'Mod loader' }),
			choose(async () => { const c = await call('categories'); return [['', 'All categories'], ...c.filter(x => x.project_type === (kind === 'datapack' ? 'mod' : kind)).map(x => [x.name, nice(x.name)]).sort((a, b) => a[1].localeCompare(b[1]))] }, q.categories[0] || '', v => { q.categories = v ? [v] : []; load(true) }, { text: q.categories[0] ? nice(q.categories[0]) : 'All categories', label: 'Category' }),
			choose(SORTS, q.sort, v => { q.sort = v; load(true) }, { label: 'Sorted by' }))
	}
	const search = field({ icon: 'search', placeholder: `Search ${NAMES[kind].toLowerCase()}`, value: q.text, live: v => { q.text = v.trim(); load(true) }, wait: 350 })
	draw()
	load(true)
	return h('div', filters, world && h('p.dim', { style: { margin: '-.3em 0 .8em' } }, `For the world “${world}”.`), list, more)
}

export const nice = s => s.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())

/** The button that puts a project into an instance, or makes one of a modpack. */
export function addButton(p, kind, target, world, small) {
	const id = p.project_id || p.id, word = small ? null : kind === 'modpack' ? 'Create an instance' : target ? 'Add to ' + target.name : 'Add to an instance'
	return btn({ text: word, icon: kind === 'modpack' ? 'plus' : 'download', kind: small ? 'small' : 'accent', hint: small ? kind === 'modpack' ? 'Create an instance' : target ? 'Add to ' + target.name : 'Add to an instance' : null }, async e => {
		if (kind === 'modpack') {
			const v = await call('project_versions', { id, mc: '', loaders: [] })
			const best = v.find(x => x.version_type === 'release') || v[0]
			if (!best) return toast('This modpack has no version yet')
			return makeOf(p, best)
		}
		const at = e.currentTarget || e.target
		if (target) return pickWorld(at, p, kind, target, world)
		const l = store.instances.filter(i => !i.waiting && !i.missing && (kind !== 'mod' || i.loader !== 'vanilla'))
		if (!l.length) return toast('Make an instance first', { button: 'New instance', do: () => create() })
		menu(at, l.map(i => ({ text: i.name, small: loaderName(i.loader) + ' ' + i.mc, do: () => pickWorld(at, p, kind, i) })), { right: true, find: l.length > 8 })
	})
}
export const makeOf = (p, v) => create({ pack: v.id, title: p.title, version: v.version_number, mc: v.game_versions.at(-1), loader: v.loaders.find(l => l in LOADERS && l !== 'vanilla') || 'vanilla' })

/** Data packs belong to a world. */
async function pickWorld(at, p, kind, i, world) {
	if (kind !== 'datapack' || world) return add(p, kind, i, world)
	const l = await call('worlds', { id: i.id })
	if (!l.length) return toast(`${i.name} has no world yet`)
	menu(at, l.map(w => ({ text: w.name, icon: 'world', do: () => add(p, kind, i, w.folder) })), { right: true })
}
export async function add(p, kind, i, world, version) {
	let v = version
	if (!v) {
		const loaders = { mod: i.loader === 'quilt' ? ['quilt', 'fabric'] : [i.loader], datapack: ['datapack'] }[kind] || []
		const l = await call('project_versions', { id: p.project_id || p.id, mc: i.mc, loaders })
		v = l.find(x => x.version_type === 'release') || l[0]
		if (!v) return toast(`${p.title} has no version for ${loaderName(i.loader)} ${i.mc}`, { bad: true })
	}
	await store.job(call('content_install', { id: i.id, kind, world: world || null, version: v.id, title: p.title }))
	toast(`${p.title} is in ${i.name}`)
}
