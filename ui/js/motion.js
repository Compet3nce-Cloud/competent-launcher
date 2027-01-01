// What a button does when it is pressed; the rest is in motion.css.
const el = document.documentElement

export function press(b, e) {
	const how = el.dataset.press
	if (!how || how === 'none' || how === 'push' || el.dataset.still !== undefined) return
	if (how === 'bounce' || how === 'flash') {
		b.classList.remove('fx-' + how)
		void b.offsetWidth
		b.classList.add('fx-' + how)
		b.addEventListener('animationend', () => b.classList.remove('fx-' + how), { once: true })
		return
	}
	// drawn above it, so that it still shows when the page changes
	const r = b.getBoundingClientRect(), f = document.createElement('div'), s = parseFloat(getComputedStyle(el).getPropertyValue('--s')) || 1
	f.className = 'fx ' + how
	f.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(b).borderRadius}`
	const x = e.clientX - r.left, y = e.clientY - r.top
	if (how === 'ripple') {
		const i = document.createElement('i')
		i.style.cssText = `left:${x}px;top:${y}px;--big:${Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) / 5}`
		f.append(i)
	}
	if (how === 'sparks') for (let n = 0; n < 9; n++) {
		const i = document.createElement('i'), a = n / 9 * 6.283 + Math.random() * .5, d = (16 + Math.random() * 20) * s
		i.style.cssText = `left:${x}px;top:${y}px;--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px`
		f.append(i)
	}
	document.body.append(f)
	setTimeout(() => f.remove(), 900)
}
