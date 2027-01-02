// a version out of a jar of one's own, in the window for a new instance
export default async ({ shot, click, page, wait }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)), ev = (f, ...a) => page.evaluate(f, ...a)
	const pick = p => ev(p => { MOCK.pick = { version: p ? [p] : [] }; MOCK.calls.length = 0 }, p)
	const state = () => ev(() => { const d = document.querySelector('.dialog'), seg = [...d.querySelectorAll('.seg')].pop(); return { text: d.innerText, on: seg.querySelector('.on')?.textContent, off: [...seg.querySelectorAll('button:disabled')].map(b => b.textContent), why: d.querySelector('.loaderwhy')?.innerText || '', create: !d.querySelector('footer .accent').disabled, wide: d.scrollWidth - d.clientWidth, client: d.querySelector('[aria-label="Competent Client"]').disabled, faster: d.querySelector('[aria-label="Performance mods"]').disabled } })
	const toast = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join())
	const open = async () => { await ev(async () => { (await import('/js/play.js')).create() }); await wait(500) }
	await open(); let s = await state(); ok('as before', s.on === 'Fabric' && !s.off.length && s.create && !s.why, s); await shot('j0')
	await pick(''); await click('Import a jar'); ok('nothing picked, nothing changed', (await state()).text === s.text)
	await pick('C:\\v\\combat.jar'); await click('Import a jar'); s = await state(); await shot('j1')
	ok('a test version with Fabric', s.on === 'Fabric' && s.off.join() === 'Forge,NeoForge,Quilt' && /1\.16_combat-3/.test(s.text) && s.create && s.client && s.faster && s.wide <= 0, s)
	await click('Back to the list'); s = await state(); ok('back to the list', s.on === 'Fabric' && !s.off.length && !s.client && /Snapshots/.test(s.text), s)
	await pick('C:\\v\\a1.0.1.jar'); await click('Import a jar'); s = await state(); await shot('j2')
	ok('an old one is Vanilla only', s.on === 'Vanilla' && s.off.length === 4 && /guess/.test(s.text) && /1\.14/.test(s.why), s)
	const based = async v => { await ev(() => document.querySelector('.dialog [aria-label="Based on"]').click()); await wait(200); await ev(v => [...document.querySelectorAll('.menu [role=menuitem]')].find(b => b.textContent.startsWith(v)).click(), v); await wait(300) }
	await based('1.20.1'); s = await state(); ok('one that doesn’t fit is refused', !s.create && /another way/.test(s.text), s)
	await based('1.8.9'); s = await state(); ok('one that fits', s.create && !/another way/.test(s.text), s)
	await click('Create'); const c = await ev(() => MOCK.calls.find(c => c[0] === 'inst_create')?.[1].plan); ok('what is asked for', c?.jar === 'C:\\v\\a1.0.1.jar' && c.base === '1.8.9' && c.loader === 'vanilla' && !c.client && c.name === 'Vanilla a1.0.1', c)
	await wait(300); await open(); await pick('same.jar'); await click('Import a jar'); s = await state(); ok('an unchanged one is the listed version', !s.off.length && /1\.20\.1/.test(s.text) && /itself/.test(await toast()), s)
	await pick('mod.jar'); await click('Import a jar'); s = await state(); ok('a mod is refused', /is a mod/.test(await toast()) && !s.off.length)
}
