// The page of one project on Modrinth.
import { h, icon, btn, segments, picture, empty, wait, fill, call, count, ago, date, loaderName, LOADERS, choose, toast, src, toggle } from '../ui.js'
import * as store from '../store.js'
import { go } from '../app.js'
import { addButton, add, makeOf, nice } from './discover.js'
import { markdown } from '../md.js'

export async function page(ctx, id, forId, world) {
	if (!store.instances.length) await store.loadInstances()
	const p = await call('project', { id })
	const target = store.instance(forId) || null
	const kind = p.project_type === 'mod' && p.loaders?.length && p.loaders.every(l => l === 'datapack') ? 'datapack' : p.project_type
	ctx.head(p.title, [{ text: 'Discover', to: ['discover', kind] }, target ? { text: target.name, to: ['instance', target.id, kind === 'datapack' ? 'worlds' : kind] } : null].filter(Boolean))
	const body = h('div')
	const about = () => fill(body, h('div.p-card', { style: { padding: '.4em 1.2em 1em' } }, p.body ? markdown(p.body) : h('p.dim', p.description)))
	const pictures = () => fill(body, p.gallery.length ? h('div.grid', { style: { '--min': '17em' } }, p.gallery.sort((a, b) => b.featured - a.featured || a.ordering - b.ordering).map(g => h('button.tile.p-card.mv', { type: 'button', onclick: () => show(g) }, h('div.shot', h('img', { src: g.url, loading: 'lazy' })), g.title && h('span.ell', g.title)))) : empty('image', 'No pictures.'))
	const show = g => { const v = h('div.veil', { onclick: () => v.remove(), style: { cursor: 'zoom-out' } }, h('img', { src: g.raw_url || g.url, style: { 'max-width': '94vw', 'max-height': '90vh', 'border-radius': '8px' } })); document.getElementById('layers').append(v) }
	const list = async () => {
		fill(body, wait())
		let fits = !!target, all
		const draw = async () => {
			const loaders = kind === 'datapack' ? ['datapack'] : target && kind === 'mod' ? target.loader === 'quilt' ? ['quilt', 'fabric'] : [target.loader] : []
			all = await call('project_versions', { id: p.id, mc: fits && target ? target.mc : '', loaders: fits ? loaders : [] })
			fill(body, target && h('div.bar', h('span.dim.grow', `Only for ${loaderName(target.loader)} ${target.mc}`), toggle(fits, v => { fits = v; return draw() }, { label: 'Only what fits' })), all.length ? h('div.rows', all.slice(0, 150).map(v => h('div.item.p-card', h('div.txt', h('div.ell', v.name || v.version_number, v.version_type !== 'release' && h('span.chip', { style: { 'margin-left': '.5em' } }, v.version_type)), h('small.ell', { style: { display: 'block' } }, [v.version_number, v.loaders.filter(l => l in LOADERS).map(loaderName).join(', '), versionRange(v.game_versions)].filter(Boolean).join('  ·  '))), h('small', ago(Date.parse(v.date_published))), h('small.hide-narrow', icon('download'), ' ' + count(v.downloads)),
				btn({ icon: kind === 'modpack' ? 'plus' : 'download', kind: 'small', hint: kind === 'modpack' ? 'Create an instance of it' : target ? 'Add this version to ' + target.name : 'Pick an instance at the top first', off: kind !== 'modpack' && (!target || kind === 'datapack' && !world) }, () => kind === 'modpack' ? makeOf(p, v) : add(p, kind, target, world, v))))) : empty('clock', 'No version fits.'))
		}
		await draw()
	}
	const links = [['issues_url', 'Problems', 'warn'], ['source_url', 'Source', 'file'], ['wiki_url', 'Wiki', 'info'], ['discord_url', 'Discord', 'chat']].filter(([k]) => p[k])
	about()
	return h('div',
		h('div.hero.p-card', picture(p.icon_url), h('div.grow', h('div.name', p.title), h('div.dim.lines2', { style: { margin: '.25em 0 .45em' } }, p.description), h('div.chips', h('span.chip', icon('download'), count(p.downloads)), h('span.chip', icon('star'), count(p.followers)), h('span.chip', 'Updated ' + ago(Date.parse(p.updated))), (p.categories || []).slice(0, 4).map(c => h('span.chip', nice(c))))), addButton(p, kind, target, world)),
		h('div.bar', segments([['about', 'About', 'info'], ['pictures', 'Pictures', 'image'], ['versions', 'Versions', 'clock']], 'about', v => ({ about, pictures, versions: () => list().catch(e => fill(body, empty('warn', String(e)))) })[v]()), h('span.grow'), links.map(([k, t, i]) => btn({ text: t, icon: i, kind: 'bare small' }, () => call('open_url', { url: p[k] }))), btn({ text: 'On modrinth.com', icon: 'link', kind: 'bare small' }, () => call('open_url', { url: `https://modrinth.com/${kind}/${p.slug}` }))),
		body)
}
/** 1.20, 1.20.1 ... as a few words */
const versionRange = l => { const r = l.filter(v => /^[\d.]+$/.test(v)); return r.length > 3 ? `${r[0]} – ${r.at(-1)}` : (r.length ? r : l.slice(-2)).join(', ') }
