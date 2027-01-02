export default async ({ go, shot, click, page, wait, bad }) => {
	const t = f => page.evaluate(f)
	if (await t(() => /discover/i.test(document.getElementById('side').textContent))) bad.push('Discover is still in the navigation')
	await t(() => { MOCK.client.capeChoice = 'vanilla'; MOCK.client['shields.shield'] = '' }); await shot('n0')
	await go('cosmetics', 'wardrobe'); await wait(900); await shot('n1'); await click('Skins'); await wait(900); await shot('n2')
	await go('instance', 'competent', 'mod'); await click('Add mods'); await wait(500); await shot('n3')
	await go('settings', 'sharing'); await t(() => MOCK.emit('slow', { id: 'competent' })); await wait(300); await shot('n4')
	await go('discover', 'modpack'); await wait(300); await shot('n5')
}
