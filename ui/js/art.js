// The pictures of the start page: an instance's newest screenshot or one that is drawn, and what is behind the whole window.
import { h, src, call, icon } from './ui.js'
import * as store from './store.js'
import * as look from './look.js'
import * as theme from './theme.js'

const DRAWN = ['dusk', 'end', 'snow', 'forest', 'nether', 'ocean']
/** Every instance keeps the one it got: in the order in which they were made. */
const drawn = i => `img/art/${DRAWN[[...store.instances].sort((a, b) => (a.created || 0) - (b.created || 0) || (a.id < b.id ? -1 : 1)).indexOf(i) % DRAWN.length] || DRAWN[0]}.png`

// ---------- screenshots and replays, by instance ----------

let media = { screenshots: new Map(), replays: new Map() }, time = 0, running
/** Looks at most twice a minute. True when something is different from before. */
export function loadMedia() {
	if (running || Date.now() - time < 30000) return running || Promise.resolve(false)
	return running = (async () => {
		const old = JSON.stringify([...media.screenshots, ...media.replays])
		for (const kind of ['screenshots', 'replays']) {
			const m = new Map()
			for (const v of await call('media_list', { kind }).catch(() => []) || []) { const e = m.get(v.id); if (e) e.push(v); else m.set(v.id, [v]) }
			media[kind] = m
		}
		time = Date.now()
		running = null
		return JSON.stringify([...media.screenshots, ...media.replays]) !== old
	})()
}
/** The newest first. */
export const mediaOf = (kind, i) => media[kind].get(i.id) || []

// ---------- pictures ----------

const small = new Map()
/** The address of a screenshot: small ones are made once. */
async function address(v, big) {
	if (big) return src(v.path, v.time)
	const k = v.path + v.time
	if (!small.has(k)) small.set(k, call('media_small', { path: v.path }).then(f => src(f, v.time)).then(u => { small.set(k, u); return u }))
	return small.get(k)
}
const loads = u => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(u); i.onerror = no; i.src = u })

/** A picture that fills its box: first what is there at once, then the screenshot. */
export function shot(v, big, first) {
	const i = h('img', { alt: '', class: first ? 'pix' : '' }), ready = !big && small.get(v.path + v.time)
	const put = u => { i.className = ''; i.src = u }
	if (typeof ready === 'string') put(ready)
	else { if (first) i.src = first; address(v, big).then(loads).then(put).catch(() => {}) }
	return h('div.art', i)
}
export function art(i, big) {
	const v = look.value('layoutPictures') !== 'drawn' && mediaOf('screenshots', i)[0]
	return v ? shot(v, big, drawn(i)) : h('div.art', h('img.pix', { src: drawn(i), alt: '' }))
}
/** For small places: its icon, or its picture when it has none. */
export const face = i => i.icon ? h('div.art', h('img', { src: src(i.icon, i.iconTime), alt: '', onerror: e => e.target.replaceWith(icon('box')) })) : art(i)

// ---------- behind the window ----------

const box = document.getElementById('art')
let now = null
const themed = () => theme.picked() && theme.picked() !== 'vanilla'
/** An instance, or the name of a drawn picture that the picked theme takes the place of; always: the theme does not. */
export function backdrop(x, always) {
	const pictures = look.value('layoutPictures')
	if (x && !always && themed() && (typeof x === 'string' || pictures === 'theme')) x = null
	const v = x?.id && pictures !== 'drawn' && mediaOf('screenshots', x)[0]
	const key = !x ? null : typeof x === 'string' ? x : v ? v.path + v.time : drawn(x)
	if (key === now) return
	now = key
	const old = [...box.children]
	if (x) box.append(typeof x === 'string' ? h('div.art', h('img', { class: x === 'space' ? '' : 'pix', src: `img/art/${x}.${x === 'space' ? 'jpg' : 'png'}`, alt: '' })) : art(x, true))
	setTimeout(() => old.forEach(e => e.remove()), x ? 350 : 0)
	box.classList.toggle('there', !!x)
}
