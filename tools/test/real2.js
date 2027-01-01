(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js')
		const J = (c, a) => store.job(I(c, a))
		for (let i = 0; i < 40 && !document.querySelector('.scene h1, .scene .which'); i++) await wait(100)
		ok('window', store.instances.length === 2 && !!document.querySelector('.scene h1, .scene .which'), document.getElementById('page').textContent.slice(0, 200))
		await store.set({ whilePlaying: 'keep', welcomed: true }); document.querySelector('.dialog')?.remove(); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		const id = await J('inst_create', { plan: { name: 'Fresh', mc: '26.2', loader: 'fabric', client: true, take: [] } }); await store.loadInstances()
		await store.setClient({ 'tps.enabled': 'true' }); await wait(2600)
		// play
		const started = J('inst_play', { id, world: null, server: 'example.net' }).catch(e => say('FAIL play ' + e)); const states = new Set(); for (let t = 0; t < 30; t++) { await wait(500); states.add((await I('inst_state', { id })).state) ; if (states.has('running') && !(await I('inst_state', { id })).state) break } await started
		say('     states: ' + [...states].join('|')); ok('ran and ended', states.has('running') && (await I('inst_state', { id })).state === ''); await wait(2500)
		const c = await I('client_get'); ok('what was changed in the game is saved', c['zoom.enabled'] === 'true' && c['tps.enabled'] === 'true', c)
		const log = await I('log_read', { id, file: 'logs/latest.log' }); ok('token is hidden', /careful/.test(log) && !/secret123/.test(log), log)
		ok('saved', (await I('saved_list')).length >= 2, await I('saved_list'))
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
