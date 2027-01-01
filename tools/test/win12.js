// every layout on Windows, with the real instances; nothing is started or changed
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('FAIL page error ' + e.message)); addEventListener('unhandledrejection', e => say('FAIL rejected ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : JSON.stringify(x)}`), size = () => [innerWidth, innerHeight]
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js')
		for (let i = 0; i < 60 && !document.querySelector('.scene .which'); i++) await wait(100)
		ok(`starts with Lobby, ${store.instances.length} real instances`, document.querySelector('.scene')?.dataset.scene === 'lobby')
		await store.set({ welcomed: true }); document.querySelectorAll('.veil').forEach(v => v.remove()); await wait(1000); const first = size()
		for (const [l] of look.CHOICES.menuLayout[1]) {
			if (l === 'mini') continue
			const a = performance.now(); look.change({ menuLayout: l }); for (let i = 0; i < 60 && !(document.querySelector('.scene')?.dataset.scene === l && document.querySelector('.scene .play')); i++) await wait(20)
			const ms = Math.round(performance.now() - a); await wait(1500); const broken = [...document.querySelectorAll('.scene img, #art img')].filter(i => i.complete && !i.naturalWidth && i.getAttribute('src')).length
			ok(`${l}, ${ms} ms`, document.querySelector('.scene')?.dataset.scene === l && !broken, broken); await say('SHOT ' + l); await wait(1200)
		}
		look.change({ menuLayout: 'mini' }); await wait(1500); const small = size(); ok(`mini is small: ${small}`, small[0] < 470 && small[1] < 700, small); await say('SHOT mini'); await wait(1200)
		app.go('settings', 'customization', 'layout'); await wait(1200); ok('large again', Math.abs(size()[0] - first[0]) < 4 && Math.abs(size()[1] - first[1]) < 4, [first, size()]); await say('SHOT picker'); await wait(1200)
		look.change({ menuLayout: 'lobby' }); app.go('instances'); await wait(1200); await say('MEASURE lobby'); await wait(7000)
	} catch (e) { await say('FAIL ' + (e.stack || e)) }
	say('DONE')
})()
