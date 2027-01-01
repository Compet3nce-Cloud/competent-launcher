// The picture or video behind everything, with its sound. It stands still when nobody sees it.
import { h, icon, src, call, fill, oops } from './ui.js'
import { get, set, setClient, items, known, job, on } from './store.js'
import * as look from './look.js'

const bg = document.getElementById('bg')
let now = null, media, audio, trying

export const picked = () => get('theme', '')
const moving = () => get('animateThemes', true)
const loud = () => get('themeSound', true)
const volume = () => get('themeVolume', 50) / 100
/** As loud as the client plays it at the same percentage. */
const gain = () => volume() ** 2

/** Shows one for a moment (an id, or null for the picked one again). */
let trial = null
export function preview(id) { trial = id; show() }

export async function show() {
	const id = trial ?? picked()
	const t = id && id !== 'vanilla' ? (await items('themes').catch(() => [])).find(x => x.id === id) : null
	const key = t ? `${t.id}|${t.time}|${t.video && moving()}` : ''
	look.themed(!!t)
	music = !!t?.audio
	speaker()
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
	if (t.audio && loud() && volume() > 0) { audio = new Audio(src(t.audio, t.time)); audio.loop = true; audio.volume = gain() }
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

// ---------- the speaker in the corner, as in the client ----------

/** Whether the theme that is shown has music. */
let music = false
let knob
const give = c => { set(c); if (get('themeLinked', true)) setClient(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, String(v)]))).catch(oops) }
/** A click turns the music on or off. The slider comes out beside it while the mouse is there, and a moment longer. */
function makeSpeaker() {
	const dot = h('i'), track = h('div.line', h('b'), dot), text = h('span')
	const pill = h('div.pill', { tabindex: 0, role: 'slider', 'aria-label': 'Volume of the theme', 'aria-valuemin': 0, 'aria-valuemax': 100 }, track, text)
	const b = h('button', { type: 'button', onclick: () => give({ themeSound: !loud() }) })
	const e = h('div', { id: 'speaker' }, pill, b)
	let later, held = null
	const out = on => { clearTimeout(later); if (on) e.classList.add('out'); else later = setTimeout(() => { if (held === null && !e.matches(':focus-within:has(:focus-visible)')) e.classList.remove('out') }, 400) }
	e.addEventListener('pointerenter', () => out(true))
	e.addEventListener('pointerleave', () => out(false))
	e.addEventListener('focusin', () => { if (e.matches(':has(:focus-visible)')) out(true) })
	e.addEventListener('focusout', () => out(false))
	const draw = () => {
		const v = held ?? get('themeVolume', 50), on = loud() && v > 0
		e.style.setProperty('--v', v / 100)
		text.textContent = v + '%'
		pill.setAttribute('aria-valuenow', v)
		if (b.dataset.on !== String(on)) { b.dataset.on = on; fill(b, icon(on ? 'sound' : 'mute')) }
		b.setAttribute('aria-label', loud() ? 'Turn the music off' : 'Turn the music on')
	}
	// heard at once, saved when it is let go; turning it up also turns the music on
	const to = v => {
		held = Math.round(Math.max(0, Math.min(1, v)) * 100)
		if (audio) audio.volume = (held / 100) ** 2
		draw()
	}
	const save = () => {
		const v = held
		held = null
		give({ themeVolume: v, ...v > 0 && !loud() && { themeSound: true } })
		draw()
	}
	const at = ev => { const r = track.getBoundingClientRect(); to((ev.clientX - r.left) / r.width) }
	pill.addEventListener('pointerdown', ev => { if (ev.button) return; pill.setPointerCapture(ev.pointerId); at(ev); pill.onpointermove = at })
	const end = () => { if (!pill.onpointermove) return; pill.onpointermove = null; save(); if (!e.matches(':hover')) out(false) }
	pill.addEventListener('pointerup', end)
	pill.addEventListener('pointercancel', end)
	pill.addEventListener('keydown', ev => {
		const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 }[ev.key]
		if (d) { ev.preventDefault(); ev.stopPropagation(); to((get('themeVolume', 50) + d) / 100); save() }
	})
	e.draw = draw
	return e
}
function speaker() {
	if (!music) { knob?.remove(); return }
	knob ||= makeSpeaker()
	if (!knob.isConnected) document.body.append(knob)
	knob.draw()
}

export function start() {
	bg.append(h('div.shade'))
	on('settings', c => {
		if ('theme' in c || 'animateThemes' in c) return show()
		if ('themeSound' in c || 'themeVolume' in c) {
			speaker()
			const t = known('themes').find(x => x.id === (trial ?? picked()))
			if (audio && loud() && volume() > 0) audio.volume = gain()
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
