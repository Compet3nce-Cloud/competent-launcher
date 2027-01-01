export default async ({ go, shot, click, page, wait }) => {
	const size = (width, height, deviceScaleFactor = 1) => page.setViewport({ width, height, deviceScaleFactor })
	await go('settings', 'motion'); await shot('a1')
	await go('settings', 'motion'); await shot('a2')
	await go('settings', 'switches'); await shot('a3')
	await go('settings', 'cards'); await shot('a4')
	await go('settings', 'buttons'); await page.evaluate(() => document.querySelector('.swatch').click()); await wait(200); await click('Animated'); await wait(300); await shot('a5'); await page.keyboard.press('Escape')
	await go('settings', 'buttons'); await shot('a6')
	await go('settings', 'cards'); await shot('a7')
	await size(900, 560); await go('instances'); await shot('b1'); await go('instance', 'competent', 'mod'); await shot('b2'); await go('cosmetics', 'wardrobe'); await shot('b3'); await go('settings', 'buttons'); await shot('b4'); await go('discover', 'mod'); await shot('b5')
	await go('instances'); await click('New instance'); await wait(300); await shot('b6'); await page.keyboard.press('Escape'); await go('project', 'sodium'); await shot('b7'); await go('cosmetics', 'themes'); await shot('b8')
}
