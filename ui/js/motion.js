// How buttons, cards and switches move when they are used, with the client's own times and curves. What goes on by itself or under
// the mouse is in motion.css.
const el = document.documentElement
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const num = (k, d) => parseFloat(el.style.getPropertyValue(k)) || d
/** How long things take (1 = as in the client at 100%), and how far they go. */
export const time = () => num('--t', 1)
const strength = () => num('--s', 1)
/** While another window is in front, for those who want everything to rest then. */
for (const e of ['focus', 'blur']) addEventListener(e, () => document.body.classList.toggle('away', e === 'blur'))
export const still = () => el.dataset.still !== undefined || calm.matches
const noise = t => t * t * (3 - 2 * t)

/** A big thing grows by as many pixels as a small one, not by as many percent. */
const grow = b => Math.min(.14, 10 / Math.max(b.offsetWidth, b.offsetHeight, 1))
addEventListener('pointerover', e => { const b = e.target.closest?.('.mv'); if (b && !b.contains(e.relatedTarget)) b.style.setProperty('--k', grow(b).toFixed(4)) })

/** Frames of f(0..1), for curves that CSS does not know. */
const frames = (n, f) => Array.from({ length: n + 1 }, (x, i) => f(i / n))

/** What is picked for a click, or how; x, y: where the mouse is, light: how bright a ripple is. */
export function press(b, X, Y, how = el.dataset.press, light = 0) {
	const s = strength(), t = time()
	if (!how || how === 'none' || still()) return
	const k = grow(b) * s
	if (how === 'bounce') return b.animate(frames(28, t => ({ transform: `scale(${1 - 1.6 * k * Math.cos(3 * Math.PI * t) * (1 - t) ** 2})` })), { duration: 420 * t, composite: 'add' })
	if (how === 'push') {
		const small = `scale(${1 - 1.4 * k})`, at = performance.now()
		b.animate([{ transform: 'none' }, { transform: small }], { duration: 60 * t, fill: 'forwards', easing: 'ease-out', id: 'push', composite: 'add' })
		const up = () => {
			removeEventListener('pointerup', up, true)
			removeEventListener('pointercancel', up, true)
			setTimeout(() => { for (const a of b.getAnimations()) if (a.id === 'push') a.cancel(); b.animate([{ transform: small }, { transform: 'none' }], { duration: 140 * t, easing: 'ease-out', composite: 'add' }) }, Math.max(0, 90 * t - (performance.now() - at)))
		}
		addEventListener('pointerup', up, true)
		addEventListener('pointercancel', up, true)
		return
	}
	// drawn above it, so that it still shows when the page changes
	const r = b.getBoundingClientRect(), f = document.createElement('div'), look = getComputedStyle(b.querySelector(':scope > .face') || b)
	const x = X - r.left, y = Y - r.top, put = css => { const i = document.createElement('i'); i.style.cssText = css; f.append(i); return i }
	f.className = 'fx ' + how
	f.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${look.borderRadius};clip-path:${['flash', 'ripple'].includes(how) ? look.clipPath : 'none'}`
	document.body.append(f)
	let last
	if (how === 'flash') last = f.animate([{ background: `rgb(255 255 255 / ${Math.min(1, .565 * s)})` }, { background: 'rgb(255 255 255 / 0)' }], { duration: 260 * t })
	if (how === 'ripple') {
		const R = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))
		const i = put(`left:${x - R * 1.25}px;top:${y - R * 1.25}px;width:${R * 2.5}px;height:${R * 2.5}px${light ? ';background:' + getComputedStyle(b).color : ''}`)
		last = i.animate(frames(16, t => ({ transform: `scale(${Math.max(8 / R / 1.25, 1 - (1 - t) ** 2)})`, opacity: Math.min(1, (light || .47) * s) * (1 - t) })), { duration: 480 * t })
	}
	if (how === 'sparks') for (let n = 0; n < 12; n++) {
		const i = put(`left:${x - 2}px;top:${y - 2}px;background:${n % 3 ? 'var(--accent)' : '#fff'}`), a = n * 2.399, d = (9 + n * 7 % 11) * 2 * s
		last = i.animate(frames(12, t => { const o = 1 - (1 - t) ** 2; return { transform: `translate(${Math.cos(a) * d * o}px, ${Math.sin(a) * d * o + 12 * t * t}px) scale(${1 - .6 * t})`, opacity: 1 - t * t } }), { duration: 520 * t })
	}
	if (how === 'wave') last = f.animate(frames(12, t => ({ outlineOffset: 14 * s * (1 - (1 - t) ** 2) + 'px', opacity: .78 * (1 - t) })), { duration: 420 * t })
	last.onfinish = last.oncancel = () => f.remove()
	setTimeout(() => f.remove(), 1500 * t)
}

/** A switch goes over. Sliding, bouncing and springing are in motion.css; the others need to know where it came from. */
export function flip(e, change) {
	const how = el.dataset.flip, knob = e.firstElementChild, t = time(), box = el.dataset.switches === 'checkbox'
	if (still() || box || !['drop', 'fade', 'stretch', 'wave'].includes(how)) return change()
	const from = knob.getBoundingClientRect().left
	change()
	const dx = from - knob.getBoundingClientRect().left
	if (!dx) return
	const here = getComputedStyle(knob).transform.replace('none', '') // where it is now; moving comes on top of it
	if (how === 'fade') knob.animate(frames(12, t => ({ transform: `${here} translateX(${t < .5 ? dx : 0}px)`, opacity: Math.abs(1 - 2 * t) })), { duration: 180 * t })
	if (how === 'drop') knob.animate(frames(16, t => ({ transform: `${here} translateX(${t < .5 ? dx : 0}px) scale(${Math.abs(1 - 2 * t)})` })), { duration: 280 * t })
	if (how === 'stretch') knob.animate(frames(16, t => { const w = .55 * Math.sin(Math.PI * t), p = noise(t); return { transform: `${here} translateX(${dx * (1 - p)}px) scaleX(${1 + w})`, transformOrigin: dx < 0 ? 'left' : 'right' } }), { duration: 280 * t })
	if (how === 'wave') {
		knob.animate(frames(16, t => ({ transform: `${here} translateX(${dx * (1 - Math.min(1, 1.6 * noise(t)))}px)` })), { duration: 380 * t })
		const r = knob.getBoundingClientRect(), i = document.createElement('div')
		i.className = 'fx ring'
		i.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`
		document.body.append(i)
		i.animate([{ transform: 'scale(.9)', opacity: .9 }, { transform: 'scale(2.8)', opacity: 0 }], { duration: 380 * t, easing: 'ease-out' }).onfinish = () => i.remove()
	}
}
