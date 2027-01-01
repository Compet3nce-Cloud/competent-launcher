// the update at the start, the order, moving capes, the fixer, updating all mods
export default async ({ go, shot, click, page, wait, bad }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)), text = () => page.evaluate(() => document.body.innerText), called = c => page.evaluate(c => MOCK.calls.filter(x => x[0] === c).length, c)
	const emit = (e, p) => page.evaluate((e, p) => MOCK.emit(e, p), e, p)
	ok('instances first', await page.evaluate(() => document.querySelector('#nav .top').textContent === 'Instances' && !!document.querySelector('.scene')))
	await go('instances', 'all')
	ok('the running one first', await page.evaluate(() => document.querySelector('.inst .name').textContent.trim() === 'PvP 1.21.11'), await page.evaluate(() => document.querySelector('.inst .name').textContent))
	// (a game runs: nothing may start again by itself)
	const U = { version: '1.1.0', ready: false, tries: 0, changes: [{ lines: ['Capes move', 'Fix the mods'] }] }
	await emit('update', U); await wait(100); ok('not while a game runs', !await page.$('.updating'))
	await page.evaluate(() => { MOCK.instances[1].state = ''; MOCK.emit('changed', 'instances') }); await wait(200)
	await emit('update', { ...U, tries: 2 }); await wait(50); ok('not after two tries', !await page.$('.updating'))
	await emit('update', { ...U, progress: .4 }); await wait(300); ok('update shows', /Updating to 1.1.0/.test(await text()) && /40%/.test(await text())); await shot('u1')
	await emit('update', { ...U, ready: true }); await wait(900); ok('and installs once', await called('update_install') === 1)
	await page.evaluate(() => document.querySelector('.updating')?.remove())
	// capes
	await page.evaluate(() => { MOCK.lib.capes.push({ kind: 'capes', id: 'film', name: 'Film', video: true, source: '/pics/cape.png', crop: null, time: 2 }); MOCK.client.capeChoice = 'custom/film'; MOCK.emit('changed', 'library'); MOCK.emit('changed', 'saved') })
	await go('cosmetics', 'wardrobe'); await wait(1500); await page.bringToFront(); await wait(800)
	const grab = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => { const c = document.querySelector('.ward canvas'), o = document.createElement('canvas'); o.width = o.height = 64; const v = document.querySelector('.tile video.film'); r({ v: v && [v.currentTime, v.paused, v.readyState] }) })))
	const a = await grab(), c = await page.$('.ward canvas'), s1 = await c.screenshot({ path: 'out/f1.png' }); await wait(1000); const b = await grab(), s2 = await c.screenshot({ path: 'out/f2.png' })
	ok('tile plays', a.v && b.v && b.v[0] !== a.v[0] && !b.v[1], [a, b]); ok('figure moves', !Buffer.from(s1).equals(Buffer.from(s2))); await shot('u2')
	ok('one video made', await called('lib_preview') === 1, await called('lib_preview'))
	await click('Ruby'); await wait(500); await c.screenshot({ path: 'out/f3.png' }); ok('no video left on the figure', await page.evaluate(() => document.querySelectorAll('video.film').length === 1))
	// fixer
	await go('instances', 'all'); ok('videos let go', await page.evaluate(() => !document.querySelector('video.film')))
	await page.evaluate(() => { MOCK.bad = ['Iris needs Sodium 0.7.x, but 0.8.1 is there', 'Mod Menu needs cloth-config >=20, which is missing'] })
	await click('Play'); await wait(500); ok('says what is wrong', /0\.7\.x/.test(await text()) && /Start anyway/.test(await text())); await shot('x1')
	await click('Fix it'); await wait(700); ok('plan', /0\.8\.1 → 0\.7\.3/.test(await text()) && /turned off/.test(await text())); await shot('x2')
	await page.evaluate(() => { MOCK.bad = null }); await click('Fix and play'); await wait(900); ok('done and started', await called('mods_apply') === 1 && await called('inst_play') === 2, [await called('mods_apply'), await called('inst_play')])
	await emit('game', { id: 'pvp', state: '', crash: { file: 'crash-reports/a.txt', why: 'Initializing game', error: 'java.lang.X', mods: ['zoomy'] } }); await wait(300); ok('crash names the mod', /blames zoomy/.test(await text())); await shot('x3'); await click('Close')
	await emit('misfit', { id: 'pvp', mods: ['a', 'b'] }); await emit('misfit', { id: 'pvp', mods: ['a', 'b'] }); await wait(300); ok('once', await page.evaluate(() => document.querySelectorAll('.dialog').length === 1)); await click('Close')
	// updating
	await go('instance', 'competent', 'mod'); await wait(300); ok('update known', /Update all mods \(1\)/.test(await text())); await shot('m1'); await click('Update all mods (1)'); await wait(800); ok('updated', /2 mods are up to date/.test(await text())); await shot('m2'); await click('Close')
	await click('More'); await shot('m3')
}
