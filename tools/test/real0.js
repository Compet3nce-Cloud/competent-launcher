(async () => {
	// an instance that shares nothing: what its player made and wears shows up here, and nothing changes in it
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js')
		const ids = async kind => (await I('lib_list', { kind })).map(x => x.id)
		document.querySelector('.veil')?.remove(); store.set({ welcomed: true, whilePlaying: 'keep' }); await store.flush()
		await wait(1200)
		const mine = store.instances.find(i => i.name === 'My Client'); ok('shares nothing', !Object.values(mine.share).some(x => x), mine.share)
		ok('theme and cape are here', (await ids('themes')).includes('dusk') && (await ids('capes')).includes('ruby'), [await ids('themes'), await ids('capes')])
		ok('what is worn', store.client('capeChoice') === 'custom/ruby' && store.client('menuTheme') === 'dusk', store.info.client)
		ok('no account before the first game', await I('account_look') === null)
		app.go('cosmetics', 'wardrobe'); await wait(1500)
		await store.job(I('inst_play', { id: mine.id, world: null, server: null })); await wait(18000)
		ok('the game ended', !(await I('inst_state', { id: mine.id })).state)
		ok('a shield made in the game', (await ids('shields')).includes('ingame'), await ids('shields'))
		const a = await I('account_look'); ok('account', a?.name === 'Tester' && a.slim && a.skin && a.cape, a)
		app.go('instances'); await wait(500); app.go('cosmetics', 'wardrobe'); await wait(2500); ok('its name in the wardrobe', /Tester/.test(document.getElementById('page').textContent)); await say('SHOT account'); await wait(1500)
		await I('lib_delete', { kind: 'themes', id: 'dusk' }); await I('lib_gather'); ok('deleted here stays deleted', !(await ids('themes')).includes('dusk')); ok('but not in the client', (await I('import_cosmetics', { path: mine.path })) === 1)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
