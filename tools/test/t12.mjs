// the launcher's own options (js/more.js), every type of button by itself, looks as code, covering the taskbar
export default async ({ go, shot, click, page, wait, bad }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)), ev = (f, ...a) => page.evaluate(f, ...a)
	const set = c => ev(async c => (await import('/js/look.js')).change(c), c), clear = () => ev(async () => { const l = await import('/js/look.js'); l.change(Object.fromEntries(Object.keys(l.all()).map(k => [k, null]))) })
	const css = (q, p, part) => ev((q, p, part) => { const e = document.querySelector(q); return e ? getComputedStyle(e, part)[p] : 'no ' + q }, q, p, part)
	// every option changes something that can be measured, and nothing is left when it is taken back
	const snap = () => ev(() => { const s = document.documentElement; return JSON.stringify([s.getAttribute('style'), { ...s.dataset }, document.getElementById('moving').textContent]) })
	await go('settings', 'buttons'); await wait(200)
	const before = await snap()
	const keys = await ev(async () => { const l = await import('/js/look.js'); const o = await import('/js/more.js'); return [...Object.keys(l.CHOICES).filter(k => k.startsWith('own.')).flatMap(k => l.CHOICES[k][1].map(x => [k, x[0]])), ...Object.keys(l.NUMBERS).filter(k => k.startsWith('own.')).flatMap(k => [[k, l.NUMBERS[k][0]], [k, l.NUMBERS[k][1]]]), ...Object.keys(o.COLORS).map(k => [k, 'solid;100;12AB34']), ...Object.entries(o.FLAGS).map(([k, v]) => [k, !v])].filter(([k, v]) => v !== l.original(k)) })
	const dead = [], left = []
	// (a colour of an outline or of the window's edge shows with it)
	const needs = { '-lineColor': k => ({ [k.replace('Color', '')]: 2 }) }
	for (const [k, v] of keys) {
		const more = k.endsWith('-lineColor') ? needs['-lineColor'](k) : {}
		await set(more); const a = await snap(); await set({ [k]: v }); if (await snap() === a) dead.push([k, v]); await set({ [k]: null, ...Object.fromEntries(Object.keys(more).map(x => [x, null])) }); if (await snap() !== before) left.push(k)
	}
	ok(`${keys.length} values do something`, !dead.length, dead); ok('nothing stays behind', !left.length, [...new Set(left)])
	const where = await ev(async () => { const l = await import('/js/look.js'), s = (await import('/js/pages/settings.js')), names = s.index(); const o = await import('/js/more.js'); return [names.length, [...Object.keys(o.CHOICES), ...Object.keys(o.NUMBERS), ...Object.keys(o.COLORS), ...Object.keys(o.FLAGS)].length] }); ok('found by the search: ' + where, where[0] > 250)
	const shown = new Set(); for (const id of ['buttons', 'kinds', 'cards', 'layout', 'menus', 'motion', 'pointer', 'switches', 'symbols', 'text', 'window']) { await go('settings', id); for (const k of await ev(() => [...document.querySelectorAll('.gearpage .row')].flatMap(r => r.keys || []))) { if (shown.has(k)) bad.push('twice: ' + k); shown.add(k) } }
	const all = await ev(async () => { const o = await import('/js/more.js'); return [o.CHOICES, o.NUMBERS, o.COLORS, o.FLAGS].flatMap(Object.keys) }); ok('every option has its row', all.every(k => shown.has(k) || k === 'own.pointer'), all.filter(k => !shown.has(k)))
	// some of them, measured
	await go('settings', 'buttons'); await set({ 'own.buttonSize': 150, 'own.rowHeight': 150, 'own.cardGap': 300, 'own.headSize': 150, 'own.buttonCase': 'upper' }); await wait(250)
	ok('bigger buttons', parseFloat(await css('.try .btn', 'minHeight')) === 54, await css('.try .btn', 'minHeight')); ok('capitals', await css('.try .btn', 'textTransform') === 'uppercase'); ok('space between rows', await css('.gearpage .rows', 'rowGap') === '12px', await css('.gearpage .rows', 'rowGap')); await shot('o1'); await clear()
	for (const s of ['bevel', 'dashed', 'double', 'gradient']) { await set({ menuButtonStyle: s }); await wait(200); await shot('style_' + s) } await set({ menuButtonStyle: null })
	for (const s of ['arrow', 'bubble', 'hexagon', 'ticket']) { await set({ menuButtonShape: s, menuButtonStyle: s === 'ticket' ? 'gradient' : null }); await wait(200); await shot('shape_' + s) } await clear()
	// types of buttons
	await set({ 'own.nav-style': 'outline', 'own.nav-shape': 'pill', 'own.nav-back': 'solid;100;22AA66', 'own.nav-onBack': 'solid;100;AA2266', 'own.seg-style': 'neon', 'own.seg-shape': 'cut', 'own.play-back': 'fade;100;FF9A3C,FF4F6B', 'own.play-shape': 'hexagon', 'own.arrows-style': 'raised', 'own.list-shape': 'pill', 'own.list-onBack': 'solid;100;225588', 'own.pick-line': 2, 'own.pick-shape': 'pill', 'own.danger-style': 'neon', 'own.window-back': 'solid;100;334455', 'own.window-shape': 'pill', 'own.menu-text': 'solid;100;FFCC00' })
	await go('settings', 'kinds'); await wait(400); await ev(() => { document.querySelectorAll('details.kind')[5].open = true }); await wait(300); await shot('k_types'); await go('cosmetics', 'themes'); await wait(300); await shot('k_themes'); await go('instances'); await wait(500); await shot('k_home')
	ok('navigation has its own shape', await css('#nav button', 'borderTopLeftRadius') === '32px', await css('#nav button', 'borderTopLeftRadius')); ok('other buttons stay', (await css('#nav > .gl', 'boxShadow')).includes('170, 34, 102'), await css('#nav > .gl', 'boxShadow')); await clear()
	await go('settings', 'kinds'); await wait(300); await shot('k_plain'); await ev(() => [...document.querySelectorAll('details.kind summary button')].find(b => /Open a menu/.test(b.textContent)).click()); await wait(250); await shot('k_menu'); ok('its menu opens, not the part', await ev(() => !!document.querySelector('.menu') && !document.querySelector('details.kind[open]:has(summary button.btn)'))); await page.keyboard.press('Escape')
	// going to a setting inside a type
	await ev(async () => { (await import('/js/pages/settings.js')).index().find(x => x.text === 'Shape' && /Navigation/.test(x.small) && /types/.test(x.small)).do() }); await wait(500); ok('search opens the type', await ev(() => !!document.querySelector('details.kind[open] .row.here'))); 
	// pages
	await set({ 'own.nav': 'bottom' }); await go('instances'); await wait(500); await shot('n_bottom'); await go('settings', 'layout'); await wait(300); await shot('n_bottom2')
	await set({ 'own.nav': 'rail' }); await wait(500); await shot('n_rail2'); await go('instances'); await wait(400); await shot('n_rail'); await set({ 'own.nav': 'floating' }); await wait(500); await shot('n_float'); await clear()
	await set({ 'own.windowGap': 12, 'own.winButtons': 'dots', 'own.pattern': 'dots', 'own.edgeWidth': 2, 'own.navAlign': 'middle' }); await go('settings', 'window'); await wait(400); await shot('w1'); await go('instances'); await wait(400); await shot('w2'); await set({ 'own.winButtons': 'round', 'own.pattern': 'glow', 'own.nav': 'bottom' }); await go('settings', 'window'); await wait(400); await shot('w3'); await clear()
	await set({ 'own.sliderLook': 'blocks', 'own.sliderKnob': 'bar', 'own.switchSize': 140, 'own.scrollbar': 20 }); await go('settings', 'switches'); await wait(300); await shot('s1'); await set({ 'own.sliderLook': 'wedge', 'own.sliderKnob': 'diamond' }); await wait(200); await shot('s2'); await clear()
	await set({ 'own.headings': 'box', 'own.weight': 'bold', 'own.textShadow': 'hard', 'own.textSpacing': 5 }); await go('settings', 'text'); await wait(300); await shot('x1'); await clear()
	await set({ 'own.symbolFill': true, 'own.symbolWeight': 60, 'own.symbolSize': 140, 'own.symbolColor': 'solid;100;FFCC00' }); await go('settings', 'symbols'); await wait(300); await shot('y_sym'); await clear()
	await go('settings', 'cards'); await set({ 'own.cardShadow': 24, 'own.chips': 'outline', 'own.cardEdge': true }); await wait(200); await shot('c_cards'); await clear()
	await go('settings', 'pointer'); await wait(200); await shot('p1'); await click('Sword'); ok('pointer', /svg/.test(await css('body', 'cursor')) && /svg/.test(await css('.gearlist button', 'cursor')) && await css('.gearside input', 'cursor') === 'text', await css('body', 'cursor')); await clear()
	// menus and messages
	await go('settings', 'menus'); await set({ 'own.toastPlace': 'top_middle', 'own.menuOpacity': 60, 'own.dialogCorner': 28, 'own.veil': 20, 'own.veilBlur': 8 }); await click('Message'); await click('Dialog'); await wait(300); await shot('m_dialog')
	ok('message at the top, in the middle', await ev(() => { const r = document.querySelector('.toast').getBoundingClientRect(); return r.top < 120 && Math.abs(r.left + r.width / 2 - innerWidth / 2) < 3 })); await page.keyboard.press('Escape'); await wait(200); await clear()
	await set({ 'own.hints': 'never' }); await page.hover('#side .find'); await wait(700); ok('no hints', !await page.$('.hint')); await set({ 'own.hints': 'once' }); await page.hover('#nav button'); await page.hover('#side .find'); await wait(80); ok('hints at once', !!await page.$('.hint')); await clear()
	// motion
	await set({ 'own.pageMotion': 'turn' }); await go('settings', 'text'); ok('pages turn', /go-turn/.test(await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--o-pagemotion')))); await clear()
	// a look as a line of text
	await ev(async () => { const l = await import('/js/look.js'); l.use(l.READY.find(x => x.name === 'Terminal').look) }); const r = await ev(async () => { const l = await import('/js/look.js'), c = l.code(); return [l.same(l.decode(c), l.now()), l.decode('CLOOK-!!'), l.decode('hello'), l.decode('CLOOK-' + btoa(JSON.stringify({ accent: 'url(x);1;zz', 'own.edgeWidth': 9999, 'style.panel.picture': 'x', menuLayout: 'mini', nonsense: 1, 'own.chips': 'evil' })))] }); ok('code there and back', r[0], r); ok('no code', r[1] === null && r[2] === null, r); ok('only what is allowed', JSON.stringify(r[3]) === '{"accent":"solid;100;FFFFFF","own.edgeWidth":6}', r[3]); await clear()
	await go('settings', 'looks'); await wait(300); await shot('l_looks'); for (const n of ['Cherry', 'Deepslate', 'Terminal', 'Ocean']) { await ev(async n => { const l = await import('/js/look.js'); l.use(l.READY.find(x => x.name === n).look) }, n); await go('settings', 'buttons'); await wait(300); await shot('look_' + n) } await clear()
	for (let i = 0; i < 3; i++) { await ev(async () => { const l = await import('/js/look.js'); l.use(l.chance()) }); await wait(200); await shot('chance' + i) } await clear()
	// nothing of this goes to the client, and kinds it does not have become the nearest
	await set({ menuButtonStyle: 'dashed', menuButtonShape: 'hexagon', 'own.chips': 'outline', 'own.nav-shape': 'pill' }); const c = await ev(async () => (await import('/js/look.js')).toClient((await import('/js/store.js')).info.client)); ok('the client gets what it knows', c.menuButtonStyle === 'outline' && c.menuButtonShape === 'slanted' && !Object.keys(c).some(k => k.startsWith('own.')), c); await clear()
	// the taskbar
	await go('settings', 'window'); await ev(() => [...document.querySelectorAll('.gearpage .row')].find(r => r.dataset.name === 'Cover the taskbar').querySelector('.sw').click()); await wait(400); ok('cover the taskbar', await ev(() => MOCK.calls.some(c => c[0] === 'window_cover') && MOCK.calls.some(c => c[0] === 'settings_patch' && c[1].change.coverTaskbar === true))); await ev(() => document.querySelector('#windowbuttons button:nth-child(2)').click()); await wait(100); ok('its button', await ev(() => MOCK.calls.some(c => c[0] === 'window_max')))
}
