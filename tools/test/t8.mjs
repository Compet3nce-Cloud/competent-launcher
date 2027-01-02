// the start pages: what their parts do, in every layout
const L = (process.env.L || 'bento,cover_flow,inventory,launch_pad,lobby,mini,orbit,shelf,split,stage,tabs,workbench').split(',')
export default async ({ page, go, click, wait, bad }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)), calls = c => page.evaluate(c => MOCK.calls.filter(x => x[0] === c), c)
	const ev = (f, ...a) => page.evaluate(f, ...a), at = () => ev(async () => (await import('/js/store.js')).chosen()?.id), shown = () => ev(() => document.querySelector('.scene')?.innerText || ''), title = () => ev(() => document.title)
	await ev(() => { MOCK.instances.forEach(i => { if (i.state === 'running') i.state = '' }); MOCK.emit('changed', 'instances') }); await wait(300)
	const all = await ev(async () => (await import('/js/look.js')).CHOICES.menuLayout)
	ok('12 layouts, A to Z, Lobby is the standard', all[0] === 'lobby' && all[1].length === 12 && all[1].map(x => x[1]).join() === all[1].map(x => x[1]).sort().join(), all)
	for (const old of ['dock', 'full_screen', 'rail', 'islands', 'sidebar', 'top_bar']) ok(`who had ${old} gets Lobby`, await ev(async o => { const s = await import('/js/store.js'), l = await import('/js/look.js'); s.info.settings.look = { menuLayout: o }; l.apply(); const v = l.value('menuLayout') + document.documentElement.dataset.layout; s.info.settings.look = {}; l.apply(); return v === 'lobbylobby' }, old))
	for (const l of L) {
		await go('settings', 'launcher'); await ev(async l => (await import('/js/look.js')).change({ menuLayout: l }), l); await go('instances'); await wait(350)
		ok(l + ': its own page', await ev(l => document.querySelector('.scene')?.dataset.scene === l && document.body.classList.contains('home'), l))
		await ev(async () => (await import('/js/store.js')).choose('competent')); await wait(150)
		const n = (await calls('inst_play')).length; await ev(() => document.querySelector('.scene .play.huge, .scene .mcfoot .play, .scene .play').click()); await wait(250); let c = await calls('inst_play'); ok(l + ': Play starts the picked one', c.length === n + 1 && c.at(-1)[1].id === 'competent', c.at(-1)); await ev(() => document.querySelectorAll('.veil').forEach(v => v.remove()))
		// another one, by its own way
		await wait(200)
		if (l === 'lobby' || l === 'launch_pad') { await ev(l => document.querySelector(l === 'lobby' ? '.which' : '.switcher').click(), l); await wait(150); ok(l + ': list of instances', await ev(() => /Fabulously/.test(document.querySelector('.menu')?.innerText))); await ev(() => [...document.querySelectorAll('.menu button')].find(b => /Fabulously/.test(b.textContent)).click()) }
		else if (l === 'cover_flow') { for (let k = 0; k < 8 && await at() !== 'fab'; k++) { await page.keyboard.press('ArrowRight'); await wait(60) } }
		else if (l === 'stage') await ev(() => document.querySelector('#faces [aria-label="Fabulously Optimized"]').click())
		else await ev(() => [...document.querySelectorAll('.scene :is(.one, .slot, .line, .planet, .sq, .strip button, .ico)')].find(b => /Fabulously/.test(b.textContent + b.ariaLabel)).click())
		await wait(250); ok(l + ': picks another one', await at() === 'fab' && (l === 'inventory' || /Fabul/.test(await ev(() => document.querySelector('.scene :is(h1, .which, .split2)')?.textContent))), [await at()])
		// a menu on it, and the way to its page
		if (!['workbench'].includes(l)) { await ev(() => document.querySelector('.scene [aria-label=More]')?.click()); await wait(150); const m = await ev(() => document.querySelector('.menu')?.innerText); if (l !== 'launch_pad') ok(l + ': menu', /Duplicate/.test(m), m); await page.keyboard.press('Escape'); await wait(50) }
		if (!['inventory', 'launch_pad', 'lobby'].includes(l)) await ev(() => document.querySelector('.scene h1').click()); else await ev(() => document.querySelector('.scene :is([aria-label="Mods and settings"], .short .btn:nth-child(2), .dock .wide)').click())
		await wait(450); ok(l + ': opens it', /Fabulously/.test(await title()) && !await ev(() => document.body.classList.contains('home')), await title())
		// the list of all, and back
		await ev(async () => (await import('/js/app.js')).back()); await wait(450); ok(l + ': back', await ev(() => !!document.querySelector('.scene')) && await at() === 'fab')
		await ev(() => [...document.querySelectorAll('[aria-label="All instances"]')].find(b => b.offsetWidth).click()); await wait(400); ok(l + ': all instances', await ev(() => document.querySelectorAll('.inst').length >= 5), await title())
		// without any, and with one
		const keep = await ev(() => { window.kept = MOCK.instances; MOCK.instances = []; MOCK.emit('changed', 'instances'); return kept.length }); await go('instances'); await wait(300); ok(l + ': none yet', /No instances yet/.test(await shown()), await shown())
		await ev(() => { MOCK.instances = [kept[4]]; MOCK.emit('changed', 'instances') }); await wait(350); ok(l + ': a single one without mods', l === 'inventory' || /Vanilla snap/.test(await shown()), await shown())
		await ev(() => { MOCK.instances = kept; MOCK.emit('changed', 'instances') }); await wait(200)
		const f = (await calls('window_mini')); if (l === 'mini') ok('mini: small only on its start page', f.map(x => +x[1].on).join('') === '1010101'.slice(0, f.length) && f.at(-1)[1].on === true, f.map(x => x[1]))
	}
	await go('settings', 'launcher'); await wait(100)
	ok('the small window is gone', (await calls('window_mini')).at(-1)?.[1].on !== true)
}
