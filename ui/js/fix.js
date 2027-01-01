// Mods that don't fit together, and bringing all of them up to date: what is wrong, what would change, and doing it.
import { h, icon, btn, call, dialog, fill, wait, toast, oops } from './ui.js'
import * as store from './store.js'
import { startGame } from './play.js'

const WHAT = { version: ['refresh', c => `${c.from || '?'} → ${c.to}`], add: ['plus', c => `${c.to}, added`], off: ['x', () => 'No version fits, so it is turned off'], on: ['check', () => 'Turned on'] }
const list = changes => h('div.rows', { style: { 'max-height': '19em', overflow: 'auto' } }, changes.map(c => h('div.row.p-card', icon(WHAT[c.what][0]), h('div.t', h('span', c.name), h('small', WHAT[c.what][1](c))))))
const lines = l => h('ul', { style: { padding: '.5em 0 0 1.3em', 'max-height': '12em', overflow: 'auto' } }, l.map(x => h('li.sel', { style: { 'overflow-wrap': 'anywhere' } }, x)))
const open = new Set()

/** The mods don't fit: o.why are the reasons in words, o.bad the ids of mods the game blames, o.again: it can be tried anyway. */
export async function misfit(id, o = {}) {
	if (open.has(id)) return
	open.add(id)
	const i = store.instance(id), name = i?.name || 'The game'
	// what the mods say themselves counts more than what the log names
	const why = o.why || await call('mods_check', { id }).catch(() => []), bad = why.length ? [] : o.bad || []
	const can = why.length || bad.length
	let fixing = false
	dialog({
		title: o.title || `The mods of ${name} don’t fit together`, icon: 'warn', body: [why.length ? [h('p', 'The game can’t start like this:'), lines(why)] : h('p', bad.length ? `The game blames ${bad.join(', ')}.` : 'The log says more about it.'), o.text && h('p.dim.sel', { style: { 'margin-top': '.6em', 'overflow-wrap': 'anywhere' } }, o.text), can ? h('p.dim', { style: { 'margin-top': '.8em' } }, 'Fix it looks on Modrinth for the versions that fit together and shows you what changes first.') : null],
		buttons: [{ text: 'Close', kind: 'bare' }, o.log && { text: 'Open the report', icon: 'file', do: o.log }, o.again && { text: 'Start anyway', do: () => { startGame(id, { ...o.again, anyway: true }) } }, can ? { text: 'Fix it', kind: 'accent', icon: 'wand', do: () => { fixing = true; open.delete(id); fix(id, bad) } } : { text: 'Update all mods', kind: 'accent', icon: 'download', do: () => { fixing = true; open.delete(id); updateAll(id, true) } }].filter(Boolean),
		onclose: () => { if (!fixing) open.delete(id) },
	})
}

/** Works out a plan in a window, and hands it to show(plan). Closing the window stops it. */
async function plan(id, bad, update) {
	const text = h('p.dim', 'Looking at the mods')
	let task, over = false
	const close = dialog({ title: update ? 'Looking for updates' : 'Looking for what fits', icon: update ? 'download' : 'wand', body: h('div.empty', h('div.spin'), text), buttons: [{ text: 'Stop', kind: 'bare' }], onclose: () => { if (!over && task) call('task_stop', { id: task }) } })
	try { task = await call('mods_plan', { id, bad, update }); return await store.job(task, j => { if (j.status) text.textContent = j.status }) } catch (e) { oops(e); return null } finally { over = true; close() }
}
const apply = id => call('mods_apply', { id }).then(t => store.job(t))

export async function fix(id, bad = []) {
	const p = await plan(id, bad, false)
	if (!p) return
	const i = store.instance(id)
	if (!p.changes.length) return dialog({ title: p.left.length ? 'This can’t be fixed by itself' : 'The mods fit together', icon: p.left.length ? 'warn' : 'check', body: p.left.length ? lines(p.left) : h('p', 'Nothing has to change.'), buttons: [{ text: 'Close', kind: 'accent' }] })
	const go = play => () => { apply(id).then(() => { toast('The mods are fixed'); if (play) startGame(id) }).catch(oops) }
	dialog({ title: 'This makes them fit', icon: 'wand', wide: true, body: [list(p.changes), p.left.length ? [h('p.bad', { style: { 'margin-top': '.8em' } }, 'This is left:'), lines(p.left)] : null, h('p.dim', { style: { 'margin-top': '.8em' } }, `Older files go to the recycle bin. Worlds and settings of ${i?.name || 'the instance'} stay.`)], buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Only change them', do: go(false) }, { text: 'Fix and play', kind: 'accent', icon: 'play', do: go(true) }] })
}

/** All mods of an instance to the newest versions that fit together. */
export async function updateAll(id, stuck) {
	const i = store.instance(id)
	if (i?.state === 'running' && !stuck) return toast('Close the game first', { bad: true })
	const p = await plan(id, [], true)
	if (!p) return
	if (!p.changes.length) return toast(`The mods of ${i?.name || 'the instance'} are up to date`)
	const run = () => apply(id).then(() => dialog({ title: `${p.changes.length === 1 ? '1 mod is' : p.changes.length + ' mods are'} up to date`, icon: 'check', wide: true, body: [list(p.changes), p.left.length ? [h('p.bad', { style: { 'margin-top': '.8em' } }, 'These still don’t fit:'), lines(p.left)] : null], buttons: [{ text: 'Close', kind: 'bare' }, { text: 'Play', kind: 'accent', icon: 'play', do: () => { startGame(id) } }] })).catch(oops)
	// nothing is turned off without asking
	if (!p.changes.some(c => c.what === 'off')) return run()
	dialog({ title: 'Some mods would be turned off', icon: 'warn', wide: true, body: [list(p.changes)], buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Update', kind: 'accent', icon: 'download', do: () => { run() } }] })
}
