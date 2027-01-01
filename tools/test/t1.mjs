export default async ({ go, shot, click, page, wait }) => {
	await shot('inst')
	await go('instance', 'competent', 'mod'); await shot('mods')
	await go('cosmetics', 'wardrobe'); await wait(900); await shot('ward')
	await go('cosmetics', 'themes'); await shot('themes')
	await go('instances'); await click('New instance'); await wait(300); await shot('create')
}
