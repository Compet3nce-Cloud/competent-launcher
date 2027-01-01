// What is known: settings, instances, the library, running work. Pages ask here and are told when something changed.
import { call, listen, toast, oops } from './ui.js'

const ears = {}
/** on('instances', f) -> off(). Pages use app.js' page.on, which lets go by itself. */
export function on(what, f) { (ears[what] ||= new Set()).add(f); return () => ears[what].delete(f) }
export function tell(what, x) { for (const f of [...ears[what] || []]) f(x) }

export let info = { settings: {}, client: {}, tasks: [], version: '' }
export let instances = []
export const jobs = new Map()
const library = {}

// ---------- settings ----------

export const get = (k, standard) => info.settings[k] ?? standard
let waiting = {}, timer
/** Saves settings; null takes one out. Many changes in a row (a slider) become one. */
export function set(change) {
	for (const [k, v] of Object.entries(change)) { if (v === null) delete info.settings[k]; else info.settings[k] = v }
	Object.assign(waiting, change)
	clearTimeout(timer)
	timer = setTimeout(flush, 250)
	tell('settings', change)
}
export function flush() {
	clearTimeout(timer)
	if (!Object.keys(waiting).length) return Promise.resolve()
	const w = waiting
	waiting = {}
	return call('settings_patch', { change: w }).catch(oops)
}
addEventListener('beforeunload', flush)
addEventListener('blur', flush)

/** Settings of the client, which the instances share. */
export const client = k => info.client[k]
const onTheWay = new Set()
let line = Promise.resolve(), asked = 0
const put = (to, change) => { for (const [k, v] of Object.entries(change)) { if (v === null) delete to[k]; else to[k] = String(v) } return to }
/** Shows at once; saved one after the other, so that the last choice is the one that stays. */
export function setClient(change) {
	put(info.client, change)
	onTheWay.add(change)
	tell('client', change)
	const saved = line.then(() => call('client_set', { change }))
	line = saved.catch(() => {})
	return saved.finally(() => onTheWay.delete(change)).catch(async e => { await readClient(); throw e })
}
/** What is saved, with the choices on top that are still being saved. Only the newest answer counts. */
async function readClient() {
	const n = ++asked, c = await call('client_get').catch(() => null)
	if (!c || n !== asked) return
	for (const w of onTheWay) put(c, w)
	const old = info.client, diff = {}
	for (const k of new Set([...Object.keys(old), ...Object.keys(c)])) if (old[k] !== c[k]) diff[k] = c[k] ?? null
	info.client = c
	if (Object.keys(diff).length) tell('client', diff)
}

// ---------- instances ----------

let loading, again
/** Whether the list of instances was read at all. */
export let loaded = false
/** Two things that change at once make one list. */
export function loadInstances() {
	if (loading) { again = true; return loading }
	return loading = (async () => {
		do { again = false; try { instances = await call('inst_list'); problem = null } catch (e) { instances = []; problem = String(e) } } while (again)
		loading = null
		loaded = true
		tell('instances')
	})()
}
export let problem = null
export const instance = id => instances.find(i => i.id === id)
/** What runs or is being made comes first, then the one that was played last. */
export const recent = () => [...instances].sort((a, b) => (b.state === 'running') - (a.state === 'running') || b.waiting - a.waiting || (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.favorite - a.favorite || a.name.localeCompare(b.name, 'en', { numeric: true }))
let picked
/** The instance that the start page shows large: the picked one, one that runs, or the one played last. */
export const chosen = () => instance(picked) || instances.find(i => i.state === 'running') || recent().find(i => !i.waiting) || instances[0]
export function choose(id) { picked = id; tell('picked', id) }

// ---------- the library ----------

export async function items(kind, fresh) { if (fresh || !library[kind]) library[kind] = await call('lib_list', { kind }); return library[kind] }
export const known = kind => library[kind] || []

/** The skin and cape of the account: {name, skin, slim, cape}, or null when it is not known. */
let player, playerTime = 0
export function account() {
	// it may have been changed meanwhile, or the first game was only played now
	if (!player || Date.now() - playerTime > 120000) { playerTime = Date.now(); player = call('account_look').then(a => { if (!a) playerTime = 0; return a }).catch(e => { console.info('account: ' + e); playerTime = 0; return null }) }
	return player
}

// ---------- work ----------

const done = new Map()
/** The result of work that was started: await job(call('inst_create', ...)). live is told its state. */
export async function job(id, live) {
	id = await id
	const j = jobs.get(id)
	if (j?.done) { jobs.delete(id); return end(j) }
	if (j && live) live(j)
	return new Promise((yes, no) => done.set(id, { live, over: j => { try { yes(end(j)) } catch (e) { no(e) } } }))
}
function end(j) { if (j.stopped) throw new Error('Stopped'); if (j.error) throw new Error(j.error); return j.result }

function task(t) {
	jobs.set(t.id, t)
	const d = done.get(t.id)
	d?.live?.(t)
	if (t.done) {
		if (d) { done.delete(t.id); jobs.delete(t.id); d.over(t) }
		// nobody waits for it: it was started before the window was opened, or by itself
		else setTimeout(() => { if (jobs.delete(t.id)) { if (t.error && !t.stopped) oops(t.error); tell('jobs') } }, 400)
	}
	tell('jobs')
	tell('task', t)
}

export async function start() {
	await Promise.all([
		listen('task', task),
		listen('changed', async w => {
			if (w === 'instances') loadInstances()
			if (w === 'library') { const k = Object.keys(library); await Promise.all(k.map(x => items(x, true).catch(() => {}))); tell('library') }
			if (w === 'saved') { await readClient(); tell('saved') }
			if (w === 'content') tell('content')
		}),
		listen('note', n => toast(n.text, { bad: n.bad })),
		listen('game', g => tell('game', g)),
		listen('misfit', m => tell('misfit', m)),
		listen('slow', s => tell('slow', s)),
		listen('update', u => { info.update = u; tell('update') }),
	])
	info = await call('start_info')
	info.settings ||= {}
	for (const t of info.tasks) jobs.set(t.id, t)
}
