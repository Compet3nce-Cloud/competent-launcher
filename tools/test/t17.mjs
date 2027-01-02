// the buttons at the side of a mouse: back and forward through the pages
export default async ({ go, click, page, wait }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x))
	const at = () => page.evaluate(() => document.body.classList.contains('home') ? 'home' : document.querySelector('#bar h1').textContent)
	const side = async b => { await page.mouse.click(700, 420, { button: b }); await wait(500); return at() }
	const url = page.url()
	await go('instances'); await go('instances', 'all'); await wait(400); const all = await at()
	await go('settings', 'general'); await wait(500); const set = await at()
	ok('three different pages', all !== set && all !== 'home', [all, set])
	let s = await side('back'); ok('back', s === all, s)
	s = await side('back'); ok('back again', s === 'home', s)
	s = await side('forward'); ok('forward', s === all, s)
	s = await side('forward'); ok('forward again', s === set, s)
	s = await side('forward'); ok('nothing after the last one', s === set, s)
	await page.evaluate(async () => { (await import('/js/play.js')).create() }); await wait(500)
	await page.mouse.click(5, 420, { button: 'back' }); await wait(400); s = await at()
	ok('a window that is open stays, and so does the page', s === set && !!await page.$('.veil:not(.ghost)'), s)
	await page.keyboard.press('Escape'); await wait(500)
	s = await side('back'); ok('back after it is closed', s === all, s)
	ok('still the same web page', page.url() === url)
}
