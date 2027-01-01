(async () => {
	// capes that are videos: on the tile and on the figure, and the one click that brings mods up to date
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('FAIL page error ' + e.message)); addEventListener('unhandledrejection', e => say('FAIL rejected ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x))?.slice(0, 1500)}`), shot = async n => { await say('SHOT ' + n); await wait(1600) }
	document.hasFocus = () => true // nobody looks at this window, and it should play all the same
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), J = (c, a) => store.job(I(c, a)), P = '@DIR@pics/'
		await store.set({ welcomed: true, launcherUpdates: false }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		if (!(await I('tools')).ffmpeg) await J('tools_get', { youtube: false })
		const v = await J('video_open', { path: P + 'clip.mp4' }), cape = await J('lib_save', { item: { kind: 'capes', name: 'Moving', video: v, start: 1, end: 5, sound: false, crop: null, offset: 0, piece: false, image: null, id: null } })
		await store.setClient({ capeChoice: 'custom/' + cape }); app.go('cosmetics', 'wardrobe')
		let e; for (let i = 0; i < 40 && !(e = document.querySelector('#page video')); i++) await wait(500)
		ok('video on the tile', e && !e.paused && !e.error, e?.error?.message || 'none'); const a = e?.currentTime; await wait(500); ok('it moves', e && e.currentTime !== a, e?.currentTime)
		const c = document.querySelector('#page canvas'); ok('figure', !!c); await shot('cape1'); await wait(700); await shot('cape2')
	} catch (e) { await say('FAIL ' + (e.stack || e)) }
	say('DONE')
})()
