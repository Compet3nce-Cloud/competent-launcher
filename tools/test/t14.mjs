// Every kind of button answers the mouse and the keyboard (ui/js/react.js).
export default async ({ page, go, shot, wait, bad }) => {
	const ok = (n, t, x) => { if (!t) bad.push(`NOT: ${n} ${x === undefined ? '' : JSON.stringify(x)}`); else console.log('ok', n) }
	const ev = (f, ...a) => page.evaluate(f, ...a), set = s => ev(async s => (await import('/js/look.js')).change(s), s)
	const away = async () => { await page.mouse.move(600, 2); await wait(900) }
	// the element itself is marked, as its place in the page can change
	const mark = (s, n = 0) => ev((s, n) => { document.querySelectorAll('[data-t]').forEach(x => delete x.dataset.t); const e = [...document.querySelectorAll(s)].filter(x => x.offsetWidth && !x.disabled && x.getBoundingClientRect().top < innerHeight - 30)[n]; if (!e) return null; e.dataset.t = 1; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height] }, s, n)
	const w = () => ev(() => { const e = document.querySelector('[data-t]'), v = e?.querySelector(':scope > svg'); return e && [+getComputedStyle(e).scale || 1, v ? +getComputedStyle(v).scale || 1 : null] })
	const kind = async (name, s, { grows = true, still } = {}) => {
		await away(); const c = await mark(s); if (!c) return ok(name + ' is there', false)
		await page.mouse.move(c[0], c[1]); await wait(400); const a = await w()
		ok(name + ' under the mouse', grows ? a[0] > 1.002 : a[1] === null || a[1] > 1.05, a)
		if (still) return
		await page.mouse.down(); await wait(110); const b = await w(); ok(name + ' pressed', b && b[0] < a[0] - .003, [a, b])
		await page.mouse.move(600, 2); await page.mouse.up(); await wait(900); const z = await w(); ok(name + ' back at rest', !z || z[0] === 1 && (z[1] === null || z[1] === 1), z)
	}
	await go('instances', 'all'); await kind('instance card', '.inst'); await kind('button on a card', '.inst .btn'); await kind('navigation', '#nav button:not(.on)', { grows: false }); await kind('search', '#side .find'); await kind('window button', '#windowbuttons button')
	await go('settings', 'motion'); await wait(300); await kind('settings list', '.gearlist button:not(.on)', { grows: false }); await kind('switch', '.sw'); await kind('value', '.pick .v', { grows: false }); await kind('arrow', '.pick .st', { grows: false })
	await go('settings', 'buttons'); await wait(300); await kind('swatch', '.swatch'); await go('settings', 'layout'); await wait(300); await kind('tile', '.tile')
	await go('cosmetics'); await wait(400); await kind('tab', '.seg button:not(.on)', { grows: false }); await kind('cosmetic', '.tile')
	// those beside it make room
	await go('settings', 'motion'); await wait(300); await away(); let c = await mark('.try .btn', 1); await page.mouse.move(c[0], c[1]); await wait(400)
	const n = await ev(() => { const e = document.querySelector('[data-t]'); return [e.previousElementSibling.style.translate, e.nextElementSibling.style.translate] }); ok('room beside it', parseFloat(n[0]) < -1 && parseFloat(n[1]) > 1, n); await shot('r_over')
	await page.mouse.down(); await wait(90); await shot('r_down'); await page.mouse.up(); await wait(900)
	// a click at the very edge, which shrinks away
	for (const [s, x] of [['.try .btn', 0], ['.try .sw', 0]]) { await away(); c = await mark(s, x); await ev(() => { window.N = 0; document.querySelector('[data-t]').addEventListener('click', () => N++) }); await page.mouse.move(c[0] - c[2] / 2 + .5, c[1]); await page.mouse.down(); await wait(150); await page.mouse.up(); await wait(150); ok('one click at the edge of ' + s, await ev(() => N) === 1, await ev(() => N)) }
	// quickly pressed again and again: one click each
	await ev(() => { N = 0 }); await page.mouse.move(c[0], c[1]); for (let i = 0; i < 5; i++) { await page.mouse.down(); await page.mouse.up() } ok('five quick clicks', await ev(() => N) === 5)
	// the light goes from one to the next
	await away(); c = await mark('.gearlist button:not(.on)', 2); await page.mouse.move(c[0], c[1]); await wait(300); const top = () => ev(() => { const g = document.querySelector('.gearlist .hv'); return [parseFloat(getComputedStyle(g).top), +getComputedStyle(g).opacity] }); const a = await top(); await page.mouse.move(c[0], c[1] + c[3] * 1.1); await wait(60); const b = await top(); await wait(400); const z = await top(); await shot('r_list'); ok('the light glides', a[1] === 1 && b[0] > a[0] && b[0] < z[0] && b[1] > .9, [a, b, z]); await away(); ok('and goes out', (await top())[1] === 0)
	// a menu
	await ev(() => document.querySelector('.pick .v').click()); await wait(300); await page.keyboard.press('ArrowDown'); await wait(300); ok('light in a menu with the keys', await ev(() => { const g = document.querySelector('.menu .hv.on'); return g && Math.abs(g.offsetTop - document.activeElement.offsetTop) < 1 })); await shot('r_menu'); await page.keyboard.press('Escape'); await wait(200)
	// the keyboard
	await away(); await mark('.try .btn', 1); await ev(() => document.querySelector('.try .btn').focus()); await page.keyboard.press('Tab'); await wait(400); const k = await w(); await page.keyboard.down('Space'); await wait(100); const k2 = await w(); await page.keyboard.up('Space'); ok('keyboard', k[0] > 1.002 && k2[0] < k[0], [k, k2]); await ev(() => document.activeElement.blur())
	// with effects that are picked, for every kind
	await set({ 'motion.press': 'sparks' }); c = await mark('.gearlist button:not(.on)', 1); await page.mouse.move(c[0], c[1]); await page.mouse.down(); await wait(40); ok('sparks in the list', !!await page.$('.fx.sparks')); await page.mouse.move(600, 2); await page.mouse.up(); await wait(700)
	await set({ 'motion.press': 'none', 'motion.hover': 'lift' }); c = await mark('.try .btn', 1); await page.mouse.move(c[0], c[1]); await wait(300); ok('lift stays what it was', await ev(() => { const s = getComputedStyle(document.querySelector('[data-t]')); return s.translate.includes('-3.2px') && s.scale === 'none' })); await page.mouse.down(); await wait(80); ok('and is pushed', await ev(() => document.querySelector('[data-t]').getAnimations().some(a => a.id === 'push'))); await page.mouse.up(); await set({ 'motion.hover': 'none' }); await away()
	// off, and no animations at all
	for (const s of [{ 'own.react': 'off' }, { animations: false }]) { await set(s); c = await mark('.try .btn', 1); await page.mouse.move(c[0], c[1]); await wait(300); await page.mouse.down(); await wait(80); ok('nothing with ' + Object.keys(s)[0], (await w()).every(x => x === 1 || x === null) && !await page.$('.fx, .hv.on:not([hidden])') || await ev(() => !document.querySelector('.fx') && [...document.querySelectorAll('.hv')].every(g => getComputedStyle(g).display === 'none')), await w()); await page.mouse.up(); await set({ 'own.react': 'normal', animations: true }); await away() }
	ok('nothing is left over', await ev(() => !document.querySelector('.rx, .fx') && ![...document.querySelectorAll('[style]')].some(e => e.style.scale)), await ev(() => [...document.querySelectorAll('.rx')].map(e => e.outerHTML.slice(0, 120))))
}
