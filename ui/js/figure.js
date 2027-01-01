// What is worn in the client, for the start pages: the figure with its skin, cape and shield, and small pictures of them.
import { h, icon, call, src, fill } from './ui.js'
import * as store from './store.js'
import * as look from './look.js'
import { Doll, front, skinUrl } from './skin3d.js'
import { film } from './film.js'
import { RATIO } from './editor.js'

const KEY = { capes: 'capeChoice', shields: 'shields.shield', skins: 'wardrobe.skin' }
const KINDS = Object.keys(KEY)
const raw = k => store.client(KEY[k]) || ''
/** The item of the library that is worn, if it is one. */
export function item(k) { const v = raw(k), id = k === 'skins' ? v : v.startsWith('custom/') ? v.slice(7) : ''; return id ? store.known(k).find(i => i.id === id) : undefined }
/** The cape of the account shows when none was picked, or a picked one is gone. */
const ownCape = () => { const v = raw('capes'); return !v || v === 'vanilla' || (v.startsWith('custom/') && !item('capes')) }
const CAPE = { x: 1 / 64, y: 1 / 32, width: 10 / 64, height: 16 / 32 }
let me = null
export const wornName = k => item(k)?.name || (k === 'capes' ? { none: 'None', essential: 'Essential' }[raw(k)] || (me?.cape ? 'Account' : 'None') : k === 'shields' ? 'Minecraft’s' : me?.name || 'Account')

/** Everything that is needed to show it; f is called again once the account is known. */
export async function load(ctx, f) {
	await Promise.all(KINDS.map(k => store.items(k).catch(() => [])))
	if (!ctx.alive()) return
	store.account().then(a => { if (a && a !== me) { me = a; if (ctx.alive()) f() } })
	f()
}

/** The chosen part of a picture, in the shape of what it is for. */
function part(file, kind, c, time) {
	const i = h('img', { src: src(file, time), alt: '' })
	i.onerror = () => i.remove()
	i.style.cssText = 'position:absolute;max-width:none;' + (c && !c.fit ? `width:${100 / c.width}%;height:${100 / c.height}%;left:${-c.x / c.width * 100}%;top:${-c.y / c.height * 100}%` : `inset:0;width:100%;height:100%;object-fit:${c?.fit ? 'contain' : 'cover'}`)
	return h('div.worn', { style: { 'aspect-ratio': String(RATIO[kind]) } }, i)
}
export function wornPicture(k) {
	const e = h('div.wornbox'), i = item(k)
	if (k === 'skins') {
		front(i ? skinUrl(i) : me?.skin ? src(me.skin) : skinUrl(), !!(i || me)?.slim).then(c => { c.className = 'head'; fill(e, h('div.headbox', c)) }).catch(() => fill(e, icon('user')))
	} else if (i) call('lib_thumb', { kind: k, id: i.id }).then(f => fill(e, part(f, k, i.video ? null : i.crop, i.time))).catch(() => fill(e, icon(k === 'capes' ? 'cape' : 'shield')))
	else if (k === 'capes' && ownCape() && me?.cape) { const p = part(me.cape, k, CAPE); p.firstChild.classList.add('pix'); e.append(p) }
	else e.append(icon(k === 'capes' ? 'cape' : 'shield'))
	return e
}

/** The figure: put .el somewhere, dress() after every change. */
export function figure(ctx, back) {
	const el = h('canvas'), on = {}
	let d
	const set = async (name, key, f) => { if (on[name] === key) return; on[name] = key; try { await f(() => on[name] === key && !d.over) } catch (e) { delete on[name]; console.info('figure: ' + e) } }
	const cover = (name, ratio, i) => set(name, i ? i.id + ' ' + i.time : '', async still => {
		const u = i ? src(await call('lib_still', { kind: i.kind, id: i.id }), i.time) : null
		if (still()) await d.cover(name, u, i?.video ? null : i?.crop, ratio)
		if (!i?.video || !still()) return
		const f = await film(i)
		if (f && still()) d.film(name, f)
	})
	const dress = () => {
		if (!el.isConnected || !ctx.alive()) return
		if (!d) { d = new Doll(el, { still: !look.value('animations') }); if (back) d.yaw = Math.PI + .5 }
		if (d.over) return
		const s = item('skins'), c = item('capes'), u = s || !me?.skin ? skinUrl(s) : src(me.skin), slim = !!(s || me)?.slim
		set('skin', u + slim, () => d.skin(u, slim))
		if (!c && ownCape() && me?.cape) set('cape', me.cape, () => d.cover('cape', src(me.cape), CAPE, 10 / 16, true)); else cover('cape', 10 / 16, c)
		cover('shield', .5, item('shields'))
	}
	ctx.later(() => d?.end())
	return { el, dress }
}
