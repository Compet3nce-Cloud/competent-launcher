// Replays and screenshots of all instances.
import { h, icon, btn, field, choose, empty, wait, fill, call, menu, ask, askText, toast, oops, src, size, when, many, time } from '../ui.js'
import * as store from '../store.js'
import { go } from '../app.js'
import { startGame } from '../play.js'

export async function page(ctx, kind, only = '') {
	const shots = kind === 'screenshots'
	let list = [], word = '', from = only
	const grid = h('div.grid', { style: { '--min': shots ? '15em' : '19em' } }), box = h('div', wait()), info = h('span.dim')
	ctx.head(shots ? 'Screenshots' : 'Replays', ['Media'])
	// pictures are made small when they come into view, a few at a time
	const queue = []
	let busy = 0
	const next = () => { while (busy < 3 && queue.length) { const [e, v] = queue.shift(); if (!e.isConnected) continue; busy++; call('media_small', { path: v.path }).then(f => e.prepend(h('img', { src: src(f, v.time) }))).catch(() => e.append(icon('image'))).finally(() => { busy--; next() }) } }
	const io = new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting) { io.unobserve(x.target); queue.push([x.target, x.target.item]) } next() }, { root: ctx.el, rootMargin: '300px' })
	ctx.later(() => io.disconnect())
	const load = async () => { list = await call('media_list', { kind }); draw() }
	const shown = () => list.filter(v => (!from || v.id === from) && (!word || `${v.file} ${v.instance} ${v.where || ''} ${v.server || ''}`.toLowerCase().includes(word)))
	const draw = () => {
		const l = shown()
		info.textContent = list.length ? many(l.length, shots ? 'picture' : 'replay') : ''
		if (!l.length) return fill(box, empty(shots ? 'camera' : 'film', list.length ? 'Nothing with this name.' : shots ? 'No screenshots yet. Press F2 in the game.' : 'No replays yet. Record one with the Replay mod of the client.'))
		fill(box, grid)
		fill(grid, l.slice(0, 400).map(v => {
			const shot = h('div.shot')
			if (shots) { shot.item = v; io.observe(shot) } else shot.append(icon('film'), h('span.mark', time(v.seconds * 1000)))
			return h('button.tile.p-card.mv', { type: 'button', onclick: () => shots ? show(v) : watch(v), oncontextmenu: e => { e.preventDefault(); more(e, v) } }, shot, h('span.ell', shots ? when(v.time) : v.name), h('small.ell', shots ? v.instance : [v.where || v.server, v.instance, when(v.time)].filter(Boolean).join(', ')))
		}))
	}
	const where = v => ({ id: v.id, kind, file: v.file })
	const more = (at, v) => menu(at, [
		!shots && { text: 'Watch', icon: 'play', do: () => watch(v) }, { text: 'Show the file', icon: 'folder', do: () => call('media_show', where(v)) }, shots && { text: 'As the icon of the instance', icon: 'image', do: () => call('inst_edit', { id: v.id, change: { icon: v.path } }) },
		{ text: 'Rename', icon: 'pencil', do: async () => { const n = await askText('Rename', v.file.replace(/\.\w+$/, ''), 'Save', { max: 100 }); if (n) { await call('media_rename', { ...where(v), to: n }); load() } } }, null,
		{ text: 'Delete', icon: 'trash', danger: true, do: async () => { await call('media_delete', where(v)); toast('It is in the recycle bin'); load() } },
	].filter(x => x !== false))
	/** A replay is watched in the game: the client shows them under Applications. */
	const watch = v => {
		const i = store.instance(v.id)
		if (!i || i.state === 'running') return toast('Open it in the game: Media > Replays in the client')
		startGame(v.id)
		toast('Replays are watched in the client, under Replay. The game is starting.')
	}
	const show = v => {
		let n = shown().indexOf(v)
		const img = h('img', { style: { 'max-width': '92vw', 'max-height': '82vh', 'border-radius': '8px' } }), text = h('span.dim')
		const veil = h('div.veil', { tabindex: -1 }, h('div', { style: { display: 'grid', gap: '.7em', 'justify-items': 'center' } }, img, h('div.bar', { style: { margin: 0 } }, btn({ icon: 'back', hint: 'The one before' }, () => step(-1)), text, btn({ icon: 'dots', hint: 'More' }, e => more(e.currentTarget, shown()[n])), btn({ icon: 'forward', hint: 'The next one' }, () => step(1)))))
		const step = d => { const l = shown(); if (!l.length) return veil.remove(); n = (n + d + l.length) % l.length; img.src = src(l[n].path, l[n].time); text.textContent = `${l[n].file}, ${l[n].instance}` }
		veil.addEventListener('pointerdown', e => { if (e.target === veil) veil.remove() })
		veil.addEventListener('keydown', e => { if (e.key === 'Escape') veil.remove(); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1) })
		document.getElementById('layers').append(veil)
		step(0)
		veil.focus()
	}
	load().catch(e => fill(box, empty('warn', String(e))))
	return h('div', h('div.bar', h('div.grow', field({ icon: 'search', placeholder: 'Search', live: v => { word = v.toLowerCase().trim(); draw() }, wait: 150 })), choose(() => [['', 'All instances'], ...[...new Map(list.map(v => [v.id, v.instance]))].sort((a, b) => a[1].localeCompare(b[1]))], from, v => { from = v; draw() }, { text: store.instance(from)?.name || 'All instances', label: 'Instance' }), info, btn({ icon: 'refresh', hint: 'Look again' }, load)), box)
}
