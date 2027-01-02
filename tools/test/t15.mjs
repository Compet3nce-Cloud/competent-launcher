// settings: parts of a page as tabs, the small launcher to click on, choices tried under the mouse, settings that need another one
export default async ({ go, shot, click, page, wait }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)), ev = (f, ...a) => page.evaluate(f, ...a)
	const state = () => ev(async () => { const l = await import('/js/look.js'); return [l.value('menuButtonStyle'), JSON.stringify(l.all()), document.documentElement.dataset.btn || ''] })
	const tab = () => ev(() => [document.title.split(' - ')[0], document.querySelector('.geartabs .on')?.textContent])
	const set = c => ev(async c => (await import('/js/look.js')).change(c), c)
	const list = async () => { await ev(() => [...document.querySelectorAll('.gearpage .row')].find(r => r.dataset.name === 'Style').querySelector('.v').click()); await wait(200); return page.$$('.menu [role=menuitem]') }
	for (const id of ['buttons', 'cards', 'layout', 'looks', 'menus', 'motion', 'switches', 'text', 'window']) {
		await go('settings', id)
		const t = await ev(() => [...document.querySelectorAll('.geartabs button')].map(b => b.textContent))
		ok(id + ': tabs from A to Z', t.length > 1 && t.join() === [...t].sort((a, b) => a.localeCompare(b)).join(), t)
		for (const n of t) {
			await ev(n => [...document.querySelectorAll('.geartabs button')].find(b => b.textContent === n).click(), n); await wait(60)
			const r = await ev(() => { const p = document.getElementById('page'); let n = 0; for (const e of document.querySelectorAll('.gearpage > *')) if (!e.matches('.away, .geartabs, .try')) n += e.offsetHeight; return [n, p.scrollWidth - p.clientWidth] })
			ok(`${id}, ${n}: filled, not too wide`, r[0] > 40 && r[1] <= 0, r)
		}
	}
	// the small launcher
	await go('settings', 'looks'); await click('Basics'); await shot('p1')
	const n = await ev(() => document.querySelectorAll('.minilook .spot').length)
	for (let i = 0; i < n; i++) {
		await go('settings', 'looks')
		const name = await ev(i => { const s = document.querySelectorAll('.minilook .spot')[i]; s.click(); return s.dataset.name }, i); await wait(300)
		const t = await tab(); ok(`${name} -> ${t}`, t[0] !== 'Looks' && !!t[1], t)
	}
	// a choice under the mouse is shown, and only a click keeps it
	await go('settings', 'buttons'); await click('All buttons'); const before = await state()
	let it = await list(); await it[8].hover(); await wait(150); let s = await state(); ok('shown under the mouse, not kept', s[0] === 'neon' && s[2] === 'neon' && s[1] === before[1], s)
	await page.mouse.move(400, 500); await wait(150); ok('gone with the mouse', (await state()).join() === before.join(), await state())
	await it[9].hover(); await page.keyboard.press('Escape'); await wait(150); ok('gone with the menu', (await state()).join() === before.join(), await state())
	it = await list(); await it[8].click(); await wait(200); s = await state(); ok('a click keeps it', s[0] === 'neon' && /neon/.test(s[1]), s); await set({ menuButtonStyle: null })
	// what needs another setting
	await go('settings', 'window'); await click('Pattern')
	const off = () => ev(() => [...document.querySelectorAll('.gearpage .row')].find(r => r.dataset.name === 'Strength').classList.contains('off'))
	ok('needs a pattern', await off()); await set({ 'own.pattern': 'dots' }); ok('and then not', !await off()); await set({ 'own.pattern': null })
	await ev(async () => { (await import('/js/pages/settings.js')).index().find(x => x.text === 'Space between letters' && /> Letters/.test(x.small)).do() }); await wait(500)
	ok('the search opens the tab', (await tab())[1] === 'Letters' && await ev(() => document.querySelector('.row.here')?.offsetHeight > 0), await tab())
}
