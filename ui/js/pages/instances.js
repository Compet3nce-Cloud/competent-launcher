// All instances in one list, with groups, sorting and a search.
import { h, icon, btn, field, choose, segments, picture, empty, wait, title, ago, time, loaderName, fill, call, many, toast } from '../ui.js'
import * as store from '../store.js'
import * as look from '../look.js'
import { go } from '../app.js'
import { create, playButton, instanceMenu, stateOf, needModrinth } from '../play.js'

const SORTS = [['created', 'Created'], ['played', 'Last played'], ['name', 'Name'], ['time', 'Time played'], ['mc', 'Version']]
let word = ''

export function page(ctx) {
	const list = h('div'), last = h('div')
	const head = () => ctx.head('All instances', [{ text: 'Instances', to: ['instances'] }], btn({ text: 'New instance', icon: 'plus', kind: 'accent' }, () => create()))
	const search = field({ icon: 'search', placeholder: 'Search', value: word, live: v => { word = v; draw() } })
	const view = choose(look.CHOICES.instances[1], look.value('instances'), v => look.change({ instances: v }), { label: 'View' })
	view.dataset.hint = 'View'
	view.style.minWidth = '8em'
	const bar = h('div.bar', h('div.grow', search), choose(SORTS, store.get('sort', 'played'), v => store.set({ sort: v }), { label: 'Sorted by' }), view)

	function draw() {
		if (!store.instances.length) {
			bar.hidden = true
			fill(last)
			if (store.problem) return fill(list, empty('box', store.info.modrinth ? 'Open the Modrinth App once and sign in, then your instances show up here.' : 'The Modrinth App is needed: it signs you in to Minecraft and starts the game.', h('div.bar', btn({ text: 'Look again', icon: 'refresh' }, () => store.loadInstances()), store.info.modrinth ? btn({ text: 'Open the Modrinth App', kind: 'accent', icon: 'link' }, () => call('modrinth_show')) : btn({ text: 'Set it up', kind: 'accent' }, needModrinth))))
			return fill(list, empty('box', 'No instances yet. Make one with a version you like, or start from a modpack.', h('div.bar', btn({ text: 'Browse modpacks', icon: 'compass' }, () => go('discover', 'modpack')), btn({ text: 'New instance', icon: 'plus', kind: 'accent' }, () => create()))))
		}
		bar.hidden = false
		const sort = store.get('sort', 'played'), w = word.toLowerCase().trim()
		const by = { created: i => -(i.created || 0), played: i => -(i.lastPlayed || 0), time: i => -i.played, name: () => 0, mc: () => 0 }[sort]
		const all = store.instances.filter(i => !w || `${i.name} ${i.mc} ${i.loader} ${i.group}`.toLowerCase().includes(w))
		const live = i => ['running', 'starting'].includes(stateOf(i))
		all.sort((a, b) => (b.waiting - a.waiting) || (b.favorite - a.favorite) || by(a) - by(b) || (sort === 'mc' ? b.mc.localeCompare(a.mc, 'en', { numeric: true }) : 0) || a.name.localeCompare(b.name, 'en', { numeric: true }))
		// what plays stands above everything else
		const playing = all.filter(live), rest = all.filter(i => !live(i))
		const groups = [...new Set(rest.map(i => i.group))].sort((a, b) => !a - !b || a.localeCompare(b))
		const v = look.value('instances')
		const shut = store.get('groupsFolded', [])
		fill(list, all.length ? [playing.length ? [h('h2', icon('play'), 'Now playing'), h('div.grid.insts', { 'data-view': v }, playing.map(card))] : null, ...groups.map(g => [groups.length > 1 || g || playing.length ? h('h2', { onclick: () => { store.set({ groupsFolded: shut.includes(g) ? shut.filter(x => x !== g) : [...shut, g] }); draw() } }, icon(shut.includes(g) ? 'forward' : 'down'), g || (groups.length > 1 ? 'Without a group' : 'Instances')) : null, shut.includes(g) ? null : h('div.grid.insts', { 'data-view': v }, rest.filter(i => i.group === g).map(card))])] : empty('search', 'Nothing with this name.'))
		const l = w || !store.get('showLast', true) ? null : [...store.instances].filter(i => !i.waiting && i.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0]
		fill(last, l && h('div.hero.p-card', { onclick: () => go('instance', l.id) }, picture(l.icon, l.iconTime), h('div.grow', h('small', 'Jump back in'), h('div.name.ell', l.name), h('div.chips', chips(l), h('small', 'Played ' + ago(l.lastPlayed)))), playButton(l)))
	}
	ctx.on('instances', draw)
	ctx.on('state', draw)
	ctx.on('look', c => 'instances' in c && draw())
	ctx.on('settings', c => 'sort' in c && draw())
	ctx.drop = null
	head()
	draw()
	return h('div', last, bar, list)
}

export const chips = i => [h('span.chip', { hint: i.base && `Your own version, based on ${i.base}` }, `${loaderName(i.loader)} ${i.mc}`), i.client && h('span.chip.client', { hint: 'Competent Client ' + i.client.version + (i.client.on ? '' : ', switched off') }, 'Client ' + i.client.version), i.missing && h('span.chip.bad', 'Folder missing')]

function card(i) {
	const s = stateOf(i)
	const e = h('div.inst.p-card.mv', { class: s === 'running' ? 'run' : '', tabindex: 0, onclick: () => go('instance', i.id), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) go('instance', i.id) }, oncontextmenu: e => { e.preventDefault(); instanceMenu(e, i) } },
		picture(i.icon, i.iconTime),
		h('div.txt', h('div.name.ell', i.favorite && icon('star'), i.favorite && ' ', i.name), h('div.chips.more', chips(i)), h('small.when.ell', i.waiting ? 'Being set up' : i.lastPlayed ? ago(i.lastPlayed) + (i.played >= 60000 ? ', ' + time(i.played) : '') : 'Not played yet')),
		h('div.go', playButton(i), btn({ icon: 'dots', kind: 'bare menu-b', hint: 'More' }, e => instanceMenu(e.currentTarget, i, { right: true }))))
	e.querySelector('.name svg')?.classList.add('star')
	return e
}
