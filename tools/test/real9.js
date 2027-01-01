(async () => {
	// the launcher stays open while a game runs, and what is picked in the wardrobe is worn in an instance that shared nothing before
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js')
		document.querySelectorAll('#layers > *').forEach(x => x.remove()); store.set({ welcomed: true }); await store.flush(); await wait(800)
		const mine = store.instances.find(i => i.name === 'My Client'), find = t => [...document.querySelectorAll('#page button')].find(b => b.textContent.trim() === t)
		app.go('cosmetics', 'wardrobe'); await wait(1500); ok('the client’s cape is on', find('Ruby')?.classList.contains('on'), document.getElementById('page').textContent)
		ok('says that it is not shared', /Not worn in My Client/.test(document.getElementById('page').textContent))
		find('None').click(); ok('shows at once', find('None').classList.contains('on')); await wait(300)
		const node = find('Ruby'); find('Share them').click(); await wait(5000)
		ok('shares now', store.instance(mine.id).share.client && store.instance(mine.id).share.cosmetics, store.instance(mine.id).share); ok('note is gone', !/Not worn in/.test(document.getElementById('page').textContent))
		ok('still picked', find('None').classList.contains('on') && !find('Ruby').classList.contains('on')); ok('tiles stayed', node.isConnected)
		ok('its other settings came', (await I('client_get'))['fps.enabled'] === 'true'); await say('SYNCED')
		await store.job(I('inst_play', { id: mine.id, world: null, server: null })); await wait(3000)
		ok('runs', (await I('inst_state', { id: mine.id })).state === 'running', await I('inst_state', { id: mine.id })); ok('the window is still there', document.visibilityState === 'visible'); await say('SHOT playing')
		await wait(15000); ok('ended, and still there', !(await I('inst_state', { id: mine.id })).state)
		ok('what was made in the game is here', !!store.known('shields').find(s => s.id === 'ingame')); ok('the cape stayed off', store.client('capeChoice') === 'none', store.client('capeChoice'))
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
