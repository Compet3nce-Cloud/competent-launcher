// every layout in the real window; Mini makes it small and every other page large again
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js'); await wait(800)
		document.querySelectorAll('.veil').forEach(v => v.remove()); await store.set({ welcomed: true })
		for (let i = 0; i < 40 && !innerWidth; i++) await wait(100)
		const size = () => [innerWidth, innerHeight], first = size()
		ok('starts with Lobby', document.querySelector('.scene')?.dataset.scene === 'lobby', document.getElementById('page').textContent.slice(0, 100))
		for (const [l] of look.CHOICES.menuLayout[1]) {
			if (l === 'mini') continue
			look.change({ menuLayout: l }); await wait(900)
			ok(l, document.querySelector('.scene')?.dataset.scene === l && /My Client/.test(document.querySelector('.scene').innerHTML) && !!document.querySelector('.scene .play, .mcfoot .play'), document.getElementById('page').textContent.slice(0, 100)); await say('SHOT ' + l); await wait(1300)
		}
		look.change({ menuLayout: 'mini' }); await wait(1200); const small = size(); ok('mini is small', small[0] < 460 && small[1] < 680, small); await say('SHOT mini'); await wait(1300)
		app.go('settings', 'launcher'); await wait(1000); ok('large again', Math.abs(size()[0] - first[0]) < 4 && Math.abs(size()[1] - first[1]) < 4, [first, size()])
		app.go('instances'); await wait(1000); ok('small again', size()[0] < 460, size()); await wait(900)
		const s = (await I('start_info')).settings; ok('the small size is not kept', !(s['window.w'] < 900), [s['window.w'], s['window.h']])
		look.change({ menuLayout: 'lobby' }); await wait(1000); ok('another layout is large', Math.abs(size()[0] - first[0]) < 4, size())
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
