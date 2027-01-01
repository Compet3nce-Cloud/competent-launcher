(async () => {
	// Cover the taskbar: needs a window manager (real14.sh); the sizes are read from outside
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js')
		await wait(2000); await store.set({ welcomed: true }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		const size = n => say(`SIZE ${n} ${innerWidth}x${innerHeight}`), max = async () => { document.querySelector('#windowbuttons button:nth-child(2)').click(); await wait(1200) }
		if (store.get('coverTaskbar')) { await size('started again'); await max(); await size('its own again'); say('DONE'); return }
		await size('at first'); await max(); await size('large'); await max(); await size('back')
		app.go('settings', 'window'); await wait(800)
		const sw = () => [...document.querySelectorAll('.gearpage .row')].find(r => r.dataset.name === 'Cover the taskbar').querySelector('.sw').click()
		sw(); await wait(1500); await size('covers'); await max(); await size('back from it'); await max(); await size('covers again'); sw(); await wait(1500); await size('switched off, still large'); await max(); await size('and back')
		sw(); await wait(1500); await size('covers at the end'); I('quit')
	} catch (e) { say('FAIL ' + (e.stack || e)) }
})()
