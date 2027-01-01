(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js')
		const J = (c, a) => store.job(I(c, a))
		for (let i = 0; i < 40 && !document.querySelector('.scene h1, .scene .which'); i++) await wait(100)
		ok('window', store.instances.length === 2 && !!document.querySelector('.scene h1, .scene .which'), document.getElementById('page').textContent.slice(0, 200))
		await store.set({ welcomed: true }); document.querySelector('.dialog')?.remove(); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		const id = store.instances.find(i => i.name === 'My Client').id; await store.flush(); await I('client_remove', { id }); say('PLAY'); await J('inst_play', { id, world: null, server: null }); await wait(60000)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
