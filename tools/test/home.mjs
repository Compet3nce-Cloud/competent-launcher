// every layout's start page; what sticks out of the window or lies under something else is told
const ALL = (process.env.L || 'bento,cover_flow,inventory,launch_pad,lobby,mini,orbit,shelf,split,stage,tabs,workbench').split(',')
export default async ({ page, go, shot, wait, bad }) => {
	for (const l of ALL) {
		if (l === 'mini') await page.setViewport({ width: 400, height: 592 }); else await page.setViewport({ width: +(process.env.W || 1180), height: +(process.env.HH || 740) })
		await page.evaluate(async l => { (await import('/js/look.js')).change({ menuLayout: l }) }, l); await wait(1100)
		await shot((process.env.P || '') + l)
		bad.push(...await page.evaluate(l => {
			const out = [], W = innerWidth, H = innerHeight
			for (const e of document.querySelectorAll('.scene :is(button, h1, small, .chip), #side button, #windowbuttons button')) {
				const r = e.getBoundingClientRect(), s = getComputedStyle(e)
				if (!r.width || s.visibility === 'hidden' || e.closest('.far, .mirror')) continue
				const name = (e.className || e.tagName) + ' "' + (e.ariaLabel || e.textContent).slice(0, 24) + '"'
				let p = e.parentElement, scroll = false; for (; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX + getComputedStyle(p).overflowY)) scroll = true
				if (!scroll && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.push(`${l}: outside: ${name}`)
				if (e.tagName === 'BUTTON' && r.top >= 0 && r.bottom <= H && r.left >= 0 && r.right <= W) { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (t && !e.contains(t) && !t.contains(e) && !e.classList.contains('cover') && !scroll) out.push(`${l}: covered: ${name} by ${t.className || t.tagName}`) }
			}
			return out
		}, l))
	}
}
