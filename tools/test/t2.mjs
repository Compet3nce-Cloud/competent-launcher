export default async ({ go, shot, click, page, wait }) => {
	const look = c => page.evaluate(async c => { (await import('/js/look.js')).change(c) }, c)
	await go('cosmetics', 'wardrobe'); await click('Shields'); await wait(900); await shot('a1')
	await go('discover', 'mod'); await wait(300); await shot('a2')
	await go('project', 's0', 'competent'); await wait(300); await shot('a3')
	await go('settings', 'customization', 'looks'); await shot('a4')
	await go('settings', 'customization', 'parts'); await shot('a5')
	await go('settings', 'customization', 'buttons'); await shot('a6')
	await go('settings', 'general'); await shot('a7')
	await go('instances', 'all')
	for (const [n, l] of [['b1', { menuLayout: 'bento', instances: 'banners' }], ['b2', { menuLayout: 'shelf', instances: 'tiles', menuButtonStyle: 'outline', menuButtonShape: 'pill' }], ['b3', { menuLayout: 'launch_pad', instances: 'table', menuButtonStyle: 'raised', menuButtonShape: 'cut' }], ['b4', { menuLayout: 'orbit', instances: 'glass', menuButtonStyle: 'neon', menuButtonShape: 'rounded' }], ['b5', { menuLayout: 'stage', instances: 'list', menuButtonStyle: 'soft', font: 'exo2' }]]) { await look(l); await wait(500); await shot(n) }
	await look({ menuLayout: 'lobby', instances: 'grid', menuButtonStyle: 'filled', font: 'pixel' })
	await page.evaluate(async () => { const l = await import('/js/look.js'); l.use(l.READY.find(x => x.name === 'Light').look) }); await wait(400); await shot('b6')
	await page.evaluate(async () => { const l = await import('/js/look.js'); l.use(l.READY.find(x => x.name === 'Glass').look) }); await wait(400); await shot('b7')
	await page.evaluate(async () => { const l = await import('/js/look.js'); l.use(l.READY.find(x => x.name === 'Soft').look) }); await go('media', 'screenshots'); await wait(500); await shot('b8')
}
