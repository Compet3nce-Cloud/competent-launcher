// The launcher's own update: a newer version that is found right after the start goes in at once, later ones wait for a click or the end.
import { h, icon, btn, call, oops, toast } from './ui.js'
import * as store from './store.js'

const born = performance.now()
let veil, bar, text, later = false, going = false, told = ''

/** Only when nobody has begun anything yet, and not again and again when a setup doesn't work. */
const atOnce = u => !later && store.get('launcherUpdates', true) && (u.tries || 0) < 2 && performance.now() - born < 20000 && !document.querySelector('.veil:not(.ghost)') && !store.instances.some(i => i.state === 'running') && ![...store.jobs.values()].some(j => !j.done)

function close() { veil?.remove(); veil = null }
function open(u) {
	bar = h('i')
	text = h('p.dim', 'Downloading')
	const news = (u.changes || []).flatMap(c => c.lines || []).slice(0, 5)
	veil = h('div.veil.updating', h('div.dialog', h('div.body', { style: { padding: '1.6em', 'text-align': 'center' } }, h('img', { src: 'img/logo.png', alt: '', style: { height: '2.2em', 'max-width': '80%', 'object-fit': 'contain' } }), h('h2', { style: { 'justify-content': 'center' } }, icon('download'), `Updating to ${u.version}`), h('div.track', bar), text,
		news.length ? h('ul.dim', { style: { 'text-align': 'left', padding: '.8em 0 0 1.4em' } }, news.map(l => h('li', l))) : null, h('div', { style: { 'margin-top': '1.2em' } }, btn({ text: 'Later', kind: 'bare' }, () => { later = true; close() })))))
	document.getElementById('layers').append(veil)
}

export async function install() {
	if (going) return
	going = true
	try { await store.flush(); await call('update_install') } catch (e) { going = false; later = true; close(); oops(e) }
}

/** Something new is known about the update. */
export function news() {
	const u = store.info.update
	if (!u?.version) return close()
	if (!veil && atOnce(u)) open(u)
	if (veil) {
		bar.style.setProperty('--k', u.ready ? 1 : u.progress || 0)
		text.textContent = u.ready ? 'The launcher starts again' : u.progress ? `Downloading, ${Math.round(u.progress * 100)}%` : 'Downloading'
		if (u.ready && !going) setTimeout(() => { if (veil) install() }, 500)
		return
	}
	if (u.ready && told !== u.version) { told = u.version; toast(`Launcher ${u.version} is ready`, { time: 12000, button: 'Restart and update', do: install }) }
}
