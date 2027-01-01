// The window: navigation, the bar above the page, running work, search.
import { h, icon, btn, call, listen, fill, menu, dialog, field, toast, oops, src, closeMenu, size, loaderName } from './ui.js'
import * as store from './store.js'
import * as look from './look.js'
import * as theme from './theme.js'
import { startGame, create, stateOf } from './play.js'
import { misfit } from './fix.js'
import * as update from './update.js'

/** The sections: the instances, then the others A to Z: [id, name, icon, [[id, name, icon]]] */
const NAV = [
	['instances', 'Instances', 'box', []],
	['cosmetics', 'Cosmetics', 'shirt', [['themes', 'Themes', 'palette'], ['wardrobe', 'Wardrobe', 'shirt']]],
	['media', 'Media', 'image', [['replays', 'Replays', 'film'], ['screenshots', 'Screenshots', 'camera']]],
	['settings', 'Settings', 'gear', [['customization', 'Customization', 'sliders'], ['game', 'Game', 'play'], ['general', 'General', 'gear'], ['saved', 'Saved settings', 'save']]],
]
const PAGES = { instances: () => import('./pages/instances.js'), instance: () => import('./pages/instance.js'), discover: () => import('./pages/discover.js'), project: () => import('./pages/project.js'), cosmetics: () => import('./pages/cosmetics.js'), media: () => import('./pages/media.js'), settings: () => import('./pages/settings.js') }

const $ = id => document.getElementById(id)
const bar = $('bar'), page = $('page'), side = $('side')
const history = [], keep = new Map()
let at = -1, here, ctx

// ---------- going somewhere ----------

const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i])
export function go(...to) {
	closeMenu()
	if (to.length === 1 && NAV.find(n => n[0] === to[0])?.[3].length) { const last = store.get('last.' + to[0]); const l = NAV.find(n => n[0] === to[0])[3]; to.push(l.some(x => x[0] === last) ? last : l[0][0]) }
	if (same(to, here)) return
	history.length = at + 1
	history.push(to)
	if (history.length > 60) history.shift()
	at = history.length - 1
	open(to)
}
/** The same place, but another tab: back does not go through every one. */
export function swap(...to) { history[at] = to; open(to, true) }
export function back(d = -1) { if (history[at + d]) { at += d; open(history[at]) } }
export const reload = () => open(here, true)

async function open(to, quiet) {
	if (here) keep.set(here.join('/'), page.scrollTop)
	const from = here
	here = to
	ctx?.end()
	const off = []
	const me = ctx = {
		alive: () => ctx === me,
		/** Listens as long as the page is there. */
		on: (what, f) => off.push(store.on(what, f)),
		later: f => off.push(f),
		end: () => { for (const f of off) f(); me.drop = null },
		head: (name, crumbs = [], ...actions) => { fill(crumb, crumbs.flatMap((c, i) => [i ? h('span', '/') : null, c.to ? h('button', { type: 'button', onclick: () => go(...c.to) }, c.text) : h('span', c.text || c)])); title.textContent = name; fill(actionsBox, actions); document.title = name + ' - Competent Launcher' },
		drop: null, el: page,
	}
	if (to[0] !== 'instance' && to[0] !== 'project' && to[1]) store.set({ ['last.' + to[0]]: to[1] })
	nav()
	try {
		const m = await PAGES[to[0]]()
		if (ctx !== me) return
		const el = await m.page(me, ...to.slice(1))
		if (ctx !== me) return
		fill(page, tabs(), el)
		page.scrollTop = quiet && same(from?.slice(0, 2), to.slice(0, 2)) ? keep.get(from.join('/')) || 0 : keep.get(to.join('/')) || 0
	} catch (e) { if (ctx === me) { console.error(e); fill(page, h('div.empty', icon('warn'), h('p', String(e?.message || e)), btn({ text: 'Try again', icon: 'refresh' }, reload))) } }
	arrows()
}

// ---------- the bar ----------

const crumb = h('div.crumb'), title = h('h1'), actionsBox = h('div.side')
const backB = h('button', { type: 'button', hint: 'Back', 'aria-label': 'Back', onclick: () => back() }, icon('back')), nextB = h('button', { type: 'button', hint: 'Forward', 'aria-label': 'Forward', onclick: () => back(1) }, icon('forward'))
function arrows() { backB.disabled = at < 1; nextB.disabled = at >= history.length - 1 }
bar.append(h('div.arrows', backB, nextB), h('div', { style: { 'min-width': 0 }, 'data-tauri-drag-region': '' }, crumb, title), actionsBox)
addEventListener('mouseup', e => { if (e.button === 3) back(); if (e.button === 4) back(1) })

// ---------- navigation ----------

const navBox = h('nav', { id: 'nav', 'aria-label': 'Sections' }), foot = h('div.foot')
let shown = ''
function nav() {
	const section = { instance: 'instances', project: 'instances', discover: 'instances' }[here[0]] || here[0]
	const folded = store.get('folded', [])
	const out = []
	for (const [id, name, ic, subs] of NAV) {
		const open = subs.length && !folded.includes(id)
		out.push(h('button.top', { type: 'button', class: (section === id && (subs.length || here[0] === id || !['sidebar', 'islands'].includes(look.value('menuLayout')) || !store.instance(here[1])?.favorite) ? 'on ' : '') + (subs.length ? open ? 'open' : '' : 'alone'), hint: ['rail', 'dock'].includes(look.value('menuLayout')) ? name : null, onclick: () => {
			if (!subs.length) return go(id)
			const flat = !['sidebar', 'islands'].includes(look.value('menuLayout'))
			if (flat || (folded.includes(id) && section !== id)) { store.set({ folded: folded.filter(x => x !== id) }); return go(id) }
			store.set({ folded: open ? [...folded, id] : folded.filter(x => x !== id) })
			nav()
		} }, icon(ic), h('span', name)))
		if (open) for (const [s, text, i] of subs) out.push(h('button.sub', { type: 'button', class: here[0] === id && here[1] === s ? 'on' : '', onclick: () => go(id, s) }, icon(i), h('span', text)))
		// the favourites are one click away
		if (id === 'instances') for (const i of store.instances.filter(i => i.favorite).slice(0, 8)) out.push(h('button.sub', { type: 'button', class: here[0] === 'instance' && here[1] === i.id ? 'on' : '', onclick: () => go('instance', i.id) }, i.icon ? h('img', { src: src(i.icon, i.iconTime) }) : icon('star'), h('span', i.name), i.state === 'running' ? h('span.n.good', '●') : null))
	}
	const top = navBox.scrollTop
	fill(navBox, out)
	navBox.scrollTop = top
	const on = [...navBox.querySelectorAll('.on')].pop(), at = here.join('/')
	if (!on || at === shown) return
	shown = at
	// from the top when it can be seen there, otherwise just far enough
	const end = on.offsetTop - navBox.offsetTop + on.offsetHeight
	navBox.scrollTop = end < navBox.clientHeight ? 0 : Math.max(top, end - navBox.clientHeight + 6)
}
/** In layouts without subpages in the navigation they stand above the page. */
function tabs() {
	const n = NAV.find(n => n[0] === here[0])
	if (!n || n[3].length < 2) return null
	return h('div.tabs.nav', h('div.seg.p-field', n[3].map(([id, name, ic]) => h('button', { type: 'button', class: here[1] === id ? 'on' : '', onclick: () => go(n[0], id) }, icon(ic), name))))
}
side.append(h('div.logo', { 'data-tauri-drag-region': '' }, h('img', { src: 'img/logo.png', alt: 'Competent Launcher' })), h('button.find.p-field', { type: 'button', onclick: () => palette() }, icon('search'), h('span', '\u00a0Search…'), h('kbd', 'Ctrl K')), navBox, foot)
side.classList.add('p-side')
$('main').classList.add('p-panel')
side.setAttribute('data-tauri-drag-region', '')

// ---------- window ----------

const win = () => window.__TAURI__.window.getCurrentWindow()
$('windowbuttons').append(...[['minus', 'Minimize', () => win().minimize()], ['max', 'Maximize', () => win().toggleMaximize()], ['x', 'Close', () => store.flush().finally(() => win().close())]].map(([i, t, f]) => h('button', { type: 'button', 'aria-label': t, onclick: f }, icon(i))))

// ---------- running work ----------

const lines = new Map()
function jobs() {
	const box = $('jobs')
	for (const [id, l] of lines) if (!store.jobs.has(id) || store.jobs.get(id).done) { l.e.remove(); lines.delete(id) }
	for (const j of store.jobs.values()) {
		if (j.done) continue
		let l = lines.get(j.id)
		if (!l) {
			const text = h('span.ell'), i = h('i'), track = h('div.track', i)
			lines.set(j.id, l = { text, i, track, e: h('div.job', h('div.spin'), text, track, btn({ icon: 'x', kind: 'bare small', hint: 'Stop' }, () => call('task_stop', { id: j.id }))) })
			box.append(l.e)
		}
		const known = j.progress !== null && j.progress !== undefined
		const t = [j.title, j.status].filter(Boolean).join(': ') + (known ? `, ${Math.round(j.progress * 100)}%` : '')
		if (l.text.textContent !== t) l.text.textContent = t
		l.track.classList.toggle('any', !known)
		if (known) l.i.style.setProperty('--k', j.progress)
	}
	box.classList.toggle('p-side', lines.size > 0)
	document.documentElement.style.setProperty('--jobs', lines.size)
}

// ---------- the update of the launcher, what runs ----------

function footer() {
	const u = store.info.update, run = store.instances.filter(i => i.state === 'running')
	fill(foot, run.map(i => h('div', h('span.good', '● '), i.name)), u?.ready ? btn({ text: `Update to ${u.version}`, icon: 'download', kind: 'small accent', hint: 'The launcher starts again. Without a click it is installed when you close the launcher.' }, update.install) : h('div', u?.version ? `${u.version} is coming` + (u.progress ? `, ${Math.round(u.progress * 100)}%` : '') : 'Launcher ' + store.info.version))
}

// ---------- search everything: Ctrl K ----------

export function palette(start = '') {
	if (document.querySelector('.find-box')) return
	const veil = h('div.veil'), hits = h('div.hits')
	const f = field({ icon: 'search', placeholder: 'Search instances, pages, settings…', value: start, live: draw })
	let list = [], cur = 0
	const close = () => veil.remove()
	const all = [
		...store.instances.map(i => ({ text: i.name, small: 'Instance', words: i.mc + ' ' + i.loader, pic: i, do: () => go('instance', i.id) })),
		...store.instances.filter(i => !i.waiting).map(i => ({ text: 'Play ' + i.name, small: 'Start', icon: 'play', late: true, do: () => startGame(i.id) })),
		...NAV.flatMap(([id, name, ic, subs]) => subs.length ? subs.map(([s, t, i]) => ({ text: t, small: name, icon: i, do: () => go(id, s) })) : [{ text: name, small: 'Page', icon: ic, do: () => go(id) }]),
		{ text: 'New instance', small: 'Instances', icon: 'plus', do: () => create() },
		...look.READY.map(l => ({ text: l.name + ' look', small: 'Look', icon: 'palette', late: true, do: () => look.use(l.look) })),
		...store.known('themes').map(t => ({ text: t.name, small: 'Theme', icon: 'image', late: true, do: () => go('cosmetics', 'themes') })),
		...SETTINGS.map(([text, small, ...to]) => ({ text, small, icon: 'sliders', late: true, do: () => go(...to) })),
	]
	function draw() {
		const w = f.input.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
		const score = x => { const t = (x.text + ' ' + (x.words || '') + ' ' + x.small).toLowerCase(); if (!w.every(y => t.includes(y))) return -1; return (x.text.toLowerCase().startsWith(w[0] || '') ? 2 : 0) + (x.late ? 0 : 1) }
		list = w.length ? all.map(x => [score(x), x]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, 30) : all.filter(x => !x.late).slice(0, 30)
		cur = 0
		show()
	}
	function show() {
		fill(hits, list.map((x, i) => h('button', { type: 'button', class: i === cur ? 'cur' : '', onclick: () => { close(); x.do() }, onpointermove: () => { if (cur !== i) { hits.children[cur]?.classList.remove('cur'); hits.children[cur = i].classList.add('cur') } } }, x.pic?.icon ? h('img', { src: src(x.pic.icon, x.pic.iconTime) }) : icon(x.icon || 'box'), h('span.ell', x.text), h('small', x.small))))
	}
	veil.append(h('div.find-box', f, hits))
	veil.addEventListener('pointerdown', e => { if (e.target === veil) close() })
	veil.addEventListener('keydown', e => {
		const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
		if (d && list.length) { e.preventDefault(); hits.children[cur].classList.remove('cur'); cur = (cur + d + list.length) % list.length; hits.children[cur].classList.add('cur'); hits.children[cur].scrollIntoView({ block: 'nearest' }) }
		if (e.key === 'Enter') { e.preventDefault(); const x = list[cur]; if (x) { close(); x.do() } }
		if (e.key === 'Escape') { e.stopPropagation(); close() }
	})
	$('layers').append(veil)
	draw()
	f.input.focus()
}
/** Settings that can be searched: [name, where, page...] */
const SETTINGS = [
	['Accent colour', 'Customization', 'settings', 'customization', 'colors'], ['Animations', 'Customization', 'settings', 'customization', 'motion'], ['Button shape and style', 'Customization', 'settings', 'customization', 'buttons'], ['Button sounds', 'Customization', 'settings', 'customization', 'sounds'],
	['Font', 'Customization', 'settings', 'customization', 'text'], ['Layout', 'Customization', 'settings', 'customization', 'layout'], ['Pictures on parts', 'Customization', 'settings', 'customization', 'parts'], ['Switches', 'Customization', 'settings', 'customization', 'switches'],
	['Modrinth App', 'Game', 'settings', 'game'], ['Close to the tray', 'General', 'settings', 'general'], ['Controls', 'General', 'settings', 'general'], ['Updates', 'General', 'settings', 'general'],
]

// ---------- keys ----------

/** What can be done with keys: id -> [name, standard, what]. They are set in Settings > General > Controls. */
export const KEYS = {
	back: ['Back', 'Alt+ArrowLeft', () => back()], forward: ['Forward', 'Alt+ArrowRight', () => back(1)], create: ['New instance', 'Ctrl+N', () => create()], last: ['Play the last instance', 'Ctrl+Enter', () => { const i = [...store.instances].filter(i => !i.waiting && i.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0]; i ? startGame(i.id) : toast('Nothing was played yet') }],
	reload: ['Reload the page', 'F5', () => { store.loadInstances(); reload() }], search: ['Search', 'Ctrl+K', () => palette()],
	...Object.fromEntries(NAV.map(([id, name], i) => ['go-' + id, ['Open ' + name, 'Ctrl+' + (i + 1), () => go(id)]])),
}
export const keyOf = id => store.get('keys', {})[id] ?? KEYS[id][1]
export function keyName(e) {
	if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null
	const k = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : e.key === ' ' ? 'Space' : e.key
	return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+')
}
addEventListener('keydown', e => {
	const k = keyName(e)
	// the window is not a web page: no printing, no finding, no reloading
	if (['F3', 'F5', 'F7', 'Ctrl+R', 'Ctrl+P', 'Ctrl+F', 'Ctrl+G', 'Ctrl+U', 'Ctrl+S', 'Ctrl+Shift+R'].includes(k)) e.preventDefault()
	if (!k || e.defaultPrevented && k !== 'F5' || document.querySelector('.veil') || e.target.closest?.('[data-keys]')) return
	const typing = ['INPUT', 'TEXTAREA'].includes(e.target.tagName)
	for (const id in KEYS) if (keyOf(id) === k) { if (typing && !/^(Ctrl|Alt|F\d)/.test(k)) return; e.preventDefault(); KEYS[id][2](); return }
	if (k === 'Ctrl+F') page.querySelector('.field input')?.focus()
})
addEventListener('contextmenu', e => { if (!['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !getSelection().toString()) e.preventDefault() })
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
document.addEventListener('dragstart', e => e.preventDefault())

// ---------- files dropped on the window ----------

let dropBox
listen('tauri://drag-enter', () => { if (!document.querySelector('.veil') || ctx?.dropOver) { dropBox?.remove(); dropBox = h('div.drop', h('span', ctx?.dropText || 'Drop a modpack (.mrpack) to add it')); document.body.append(dropBox) } })
listen('tauri://drag-leave', () => { dropBox?.remove() })
listen('tauri://drag-drop', async e => {
	dropBox?.remove()
	const files = e.paths || []
	const packs = files.filter(f => /\.mrpack$/i.test(f)), rest = files.filter(f => !/\.mrpack$/i.test(f))
	try { if (packs.length) create({ file: packs[0] }); else if (rest.length && ctx?.drop) await ctx.drop(rest); else if (rest.length) toast('This page can’t use these files') } catch (x) { oops(x) }
})

// ---------- start ----------

store.on('jobs', jobs)
store.on('instances', () => { nav(); footer() })
store.on('update', () => { footer(); update.news() })
store.on('misfit', m => misfit(m.id, { bad: m.mods }))
store.on('look', c => { if ('menuLayout' in c) reload() })
store.on('slow', s => toast(`${store.instance(s.id)?.name || 'The game'} has not started yet. The Modrinth App may still be downloading, or it needs you.`, { time: 30000, button: 'Show it', do: () => call('modrinth_show') }))
store.on('game', g => {
	const i = store.instance(g.id)
	if (i) { i.state = g.state; nav(); footer(); store.tell('state', i) }
	if (g.crash) {
		const c = g.crash
		const log = c.file ? () => go('instance', g.id, 'logs', c.file) : () => go('instance', g.id, 'logs')
		if (c.misfit || c.mods?.length) return misfit(g.id, { bad: c.mods, title: c.misfit ? null : `${i?.name || 'The game'} crashed`, text: [c.why, c.error].filter(Boolean).join(' '), log })
		dialog({ title: `${i?.name || 'The game'} crashed`, icon: 'warn', body: [h('p', c.why || 'The game ended with an error.'), c.error && h('p.dim.sel', { style: { 'margin-top': '.6em', 'overflow-wrap': 'anywhere' } }, c.error)], buttons: [{ text: 'Close', kind: 'bare' }, { text: 'Open the report', kind: 'accent', icon: 'file', do: () => go('instance', g.id, 'logs', c.file) }] })
	}
})

async function start() {
	try {
		await store.start()
		look.apply()
		jobs()
		await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 400))])
		const first = store.loadInstances()
		footer()
		const at = store.get('startPage', 'instances').split('/')
		go(...NAV.some(n => n[0] === at[0]) ? at : ['instances'])
		// shown once there is something to see
		requestAnimationFrame(() => requestAnimationFrame(() => call('window_ready')))
		theme.start().catch(oops)
		update.news()
		await first
		if (!store.get('welcomed')) (await import('./pages/welcome.js')).welcome()
	} catch (e) { call('window_ready').catch(() => {}); fill(page, h('div.empty', icon('warn'), h('p', String(e?.message || e)))); console.error(e) }
}
start()
