// Capes, shields and wallpapers that are videos: they play on the figure and on their tiles, as they do in the game.
import { src, call } from './ui.js'
import { job } from './store.js'

const files = new Map()
let line = Promise.resolve()
/** The address of an item's video, or null without ffmpeg. Made once, one after the other, so that the computer stays quick. */
export function film(it) {
	const key = `${it.kind}/${it.id}/${it.time}`
	if (!files.has(key)) {
		const f = it.preview ? Promise.resolve(it.preview) : line = line.catch(() => {}).then(() => job(call('lib_preview', { kind: it.kind, id: it.id })))
		files.set(key, f.then(p => src(p), e => { console.info('video: ' + e); files.delete(key); return null }))
	}
	return files.get(key)
}

/** A silent video that starts again and again. It is never heard: the sound is the game's. */
export function player(url) {
	const v = document.createElement('video')
	Object.assign(v, { crossOrigin: 'anonymous', muted: true, loop: true, playsInline: true, disablePictureInPicture: true, src: url })
	all.add(v)
	return v
}
const all = new Set(), away = new WeakSet()
const awake = () => !document.hidden && document.hasFocus()
function play(v) { if (awake() && !away.has(v)) v.play().catch(() => {}); else v.pause() }
/** Nothing plays that nobody sees. */
function every() { for (const v of all) play(v) }
for (const e of ['focus', 'blur']) addEventListener(e, () => setTimeout(every, 60))
document.addEventListener('visibilitychange', every)
export function drop(v) { all.delete(v); v.pause(); v.removeAttribute('src'); v.load() }

const seen = new IntersectionObserver(l => { for (const e of l) { const v = e.target.film; if (!v) continue; if (e.isIntersecting) away.delete(v); else away.add(v); play(v) } })

/** Puts the video over the still picture of a tile, once it can be seen. */
export async function onTile(box, it) {
	const url = await film(it)
	if (!url) return
	const v = player(url)
	v.className = 'film'
	box.film = v
	away.add(v)
	v.addEventListener('loadeddata', () => box.append(v), { once: true })
	v.addEventListener('error', () => { drop(v); v.remove() })
	seen.observe(box)
}
/** A page that is gone lets go of its videos. */
export function offTile(box) { if (!box.film) return; seen.unobserve(box); drop(box.film); box.film.remove(); box.film = null }
