// The picture or video behind everything, with its sound. It stands still when nobody sees it.
import { h, src, call, fill } from './ui.js'
import { get, items, known, job, on } from './store.js'
import * as look from './look.js'

const bg = document.getElementById('bg')
let now = null, media, audio, trying

export const picked = () => get('theme', '')
const moving = () => get('animateThemes', true)
const loud = () => get('themeSound', true)
const volume = () => get('themeVolume', 50) / 100

/** Shows one for a moment (an id, or null for the picked one again). */
let trial = null
export function preview(id) { trial = id; show() }

export async function show() {
	const id = trial ?? picked()
	const t = id && id !== 'vanilla' ? (await items('themes').catch(() => [])).find(x => x.id === id) : null
	const key = t ? `${t.id}|${t.time}|${t.video && moving()}` : ''
	look.themed(!!t)
	if (key === now) return play()
	now = key
	trying = null
	stop()
	const old = media
	media = null
	if (!t) { old?.remove(); return }
	const still = h('img.media', { alt: '' })
	still.onload = () => { if (now === key) { place(still, t.crop); still.style.opacity = '' } }
	still.style.opacity = 0
	media = still
	bg.prepend(still)
	setTimeout(() => old?.remove(), 360)
	still.src = src(t.video ? await call('lib_still', { kind: 'themes', id: t.id }).catch(() => '') : t.source, t.time)
	if (now !== key || !t.video || !moving()) { sync(t); return }
	let file = t.preview
	if (!file) {
		// made once; until then its first picture is there
		const me = trying = {}
		try { file = await job(call('lib_preview', { kind: 'themes', id: t.id })) } catch { /* without ffmpeg the picture stays */ }
		if (trying !== me) return
	}
	if (now !== key || !file) return
	const v = h('video.media', { muted: true, loop: true, playsinline: true, disablePictureInPicture: true })
	v.muted = true
	v.style.opacity = 0
	v.addEventListener('loadeddata', () => { if (now !== key) return; place(v, t.crop); v.style.opacity = 1; media = v; setTimeout(() => still.remove(), 400); sync(t) }, { once: true })
	v.addEventListener('error', () => v.remove())
	v.src = src(file)
	still.after(v)
}

function sync(t) {
	stop()
	if (t.audio && loud() && volume() > 0) { audio = new Audio(src(t.audio, t.time)); audio.loop = true; audio.volume = volume() ** 1.6 }
	play()
}
function stop() { if (audio) { audio.pause(); audio.src = ''; audio = null } }

/** So that the chosen part covers the window, or all of it is seen. */
function place(m, c) {
	const w = m.videoWidth || m.naturalWidth, hh = m.videoHeight || m.naturalHeight
	if (!w) return
	const go = () => {
		const W = bg.clientWidth, H = bg.clientHeight
		const r = c && !c.fit ? c : { x: 0, y: 0, width: 1, height: 1 }
		const k = (c?.fit ? Math.min : Math.max)(W / (r.width * w), H / (r.height * hh))
		Object.assign(m.style, { width: w * k + 'px', height: hh * k + 'px', left: W / 2 - (r.x + r.width / 2) * w * k + 'px', top: H / 2 - (r.y + r.height / 2) * hh * k + 'px' })
	}
	m.go = go
	go()
}
addEventListener('resize', () => { for (const m of bg.querySelectorAll('.media')) m.go?.() })

let editing = false
/** An editor plays something itself. */
export function quiet(on) { editing = on; play() }

const seen = () => !document.hidden && !editing && (document.hasFocus() || !get('themePause', true))
function play() {
	const go = seen()
	for (const v of bg.querySelectorAll('video')) go ? v.play().catch(() => {}) : v.pause()
	if (!audio) return
	if (!go) return audio.pause()
	const v = bg.querySelector('video')
	if (v && audio.duration && Math.abs(v.currentTime - audio.currentTime) > .4) audio.currentTime = Math.min(v.currentTime, audio.duration - .05)
	audio.play().catch(() => {})
}
for (const e of ['focus', 'blur']) addEventListener(e, () => setTimeout(play, 60))
document.addEventListener('visibilitychange', play)

export function start() {
	bg.append(h('div.shade'))
	on('settings', c => {
		if ('theme' in c || 'animateThemes' in c) return show()
		if ('themeSound' in c || 'themeVolume' in c) {
			const t = known('themes').find(x => x.id === (trial ?? picked()))
			if (audio && loud() && volume() > 0) audio.volume = volume() ** 1.6
			else if (t) sync(t)
		}
		if ('themePause' in c) play()
	})
	on('library', show)
	return show()
}
const blur = () => bg.classList.toggle('soft', look.value('themeBlur') > 0)
on('look', blur)
setTimeout(blur)
