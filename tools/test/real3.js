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
		// export
		await J('inst_export', { id, to: '/tmp/cl-export.mrpack', take: ['mods', 'configs'] }); const px = await I('pack_info', { file: '/tmp/cl-export.mrpack' }); ok('export', px.files.length >= 1 && px.dependencies.minecraft === '26.2', px)
		const u = await I('update_look'); ok('update found and checked', u?.ready && u.version === '9.0.1', u)
		for (const p of [['instances'], ['instance', id, 'mod'], ['instance', id, 'logs'], ['instance', id, 'worlds'], ['instance', id, 'servers'], ['instance', id, 'client'], ['instance', id, 'settings'], ['discover', 'mod'], ['discover', 'modpack'], ['project', 'sodium', id], ['cosmetics', 'themes'], ['cosmetics', 'wardrobe'], ['media', 'screenshots'], ['media', 'replays'], ['settings', 'customization'], ['settings', 'game'], ['settings', 'launcher'], ['settings', 'saved']]) { app.go(...p); await wait(700); const t = document.getElementById('page').textContent; ok('page ' + p.join('/'), t.length > 30 && !/undefined|\[object|NaN/.test(t), t.slice(0, 300)) }

		app.go('cosmetics', 'themes'); await wait(600)
		const gone = await I('inst_delete', { id }); await store.loadInstances(); ok('deleted', gone && !store.instance(id))
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
