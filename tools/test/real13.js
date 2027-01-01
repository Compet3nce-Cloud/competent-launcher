(async () => {
	// a theme in 4K, and what is picked here in an instance that shares nothing; real.sh leaves the files in w13 to look at
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), J = (c, a) => store.job(I(c, a))
		for (let i = 0; i < 40 && !document.querySelector('.scene h1, .scene .which'); i++) await wait(100)
		await store.set({ welcomed: true }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		ok('shares nothing', store.instances.every(i => !i.share || !Object.values(i.share).some(Boolean)), store.instances.map(i => i.share))
		const v = await J('video_open', { path: '/home/user/uitest/pics/big.mp4' }); ok('4K video read', v.width === 3840 && v.height === 2160, v)
		const base = { start: .5, end: 1.5, sound: true, crop: null, offset: 0, piece: false, image: null, video: null, id: null }
		const save = x => J('lib_save', { item: { ...base, ...x } })
		const theme = await save({ kind: 'themes', name: 'Big', video: v }), it = (await I('lib_list', { kind: 'themes' })).find(t => t.id === theme)
		ok('its video is ready', !!it.preview, it); ok('same one later', await J('lib_preview', { kind: 'themes', id: theme }) === it.preview)
		const cape = await save({ kind: 'capes', name: 'Blue', image: '/home/user/uitest/pics/blue.png' })
		await store.setClient({ menuTheme: theme, capeChoice: 'custom/' + cape, themeVolume: '35' }); await wait(6000)
		say('PICKED ' + theme + ' ' + cape); say('PREVIEW ' + it.preview)
		await save({ kind: 'themes', id: theme, name: 'Big 2', video: v, start: 1, end: 1.8 }); await wait(5000)
		const two = (await I('lib_list', { kind: 'themes' })).find(t => t.id === theme); ok('changed one has a new video', two.preview && two.preview !== it.preview, two); say('PREVIEW ' + two.preview)
		app.go('cosmetics', 'themes'); await wait(1500)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
