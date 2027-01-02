// the size of everything: used when the slider is let go, not while it moves
export default async ({ go, page, wait, shot }) => {
	const ok = (n, c, x = '') => console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x))
	const scale = () => page.evaluate(async () => (await import('/js/look.js')).value('menuScale'))
	const see = () => page.evaluate(() => { const r = document.querySelector('.row[data-name="Size of everything"]'), b = r.querySelector('.track').getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width, h: r.getBoundingClientRect().height, text: r.querySelector('.v').textContent, back: r.querySelector('.back').style.visibility } })
	await go('settings', 'looks'); await page.evaluate(() => document.querySelector('.row[data-name="Size of everything"]').scrollIntoView({ block: 'center' })); await wait(100); const a = await see()
	await page.mouse.move(a.x + a.w * .3, a.y); await page.mouse.down(); await page.mouse.move(a.x + a.w * .8, a.y, { steps: 6 }); await wait(300)
	const b = await see(); ok('number moves along', b.text !== a.text && parseInt(b.text) > 125, b); ok('nothing grows while moving', await scale() === 100 && b.h === a.h && b.w === a.w, [a, b]); await shot('size1')
	await page.mouse.up(); await wait(400); const c = await see(); ok('used after letting go', await scale() === parseInt(b.text) && c.h > a.h && c.text === b.text, [b, c]); ok('arrow back is there', c.back === '', c); await shot('size2')
	await page.focus('.row[data-name="Size of everything"] .track'); await page.keyboard.press('ArrowLeft'); await wait(200); ok('keys work', await scale() === parseInt(b.text) - 1, await scale())
	await page.evaluate(() => document.querySelector('.row[data-name="Size of everything"] .back').click()); await wait(200); ok('original again', await scale() === 100 && (await see()).text === '100%')
}
