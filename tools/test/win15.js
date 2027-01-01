// a theme in 4K on Windows and what is picked in the wardrobe, with the made-up Modrinth folder
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('FAIL page error ' + e.message)); addEventListener('unhandledrejection', e => say('FAIL rejected ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x))?.slice(0, 1200)}`), shot = async n => { await say('SHOT ' + n); await wait(1500) }
	document.hasFocus = () => true
	// nothing may be heard
	const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this) }
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), J = (c, a) => store.job(I(c, a)), P = '@DIR@pics/'
		await store.set({ welcomed: true, launcherUpdates: false }); await wait(1000); document.querySelectorAll('.veil').forEach(v => v.remove())
		const made = store.instances.length === 2 && store.instances.every(i => /[\\/]modrinth[\\/]profiles[\\/]/.test(i.path) && !/AppData/i.test(i.path)); ok('only the made-up instances', made, store.instances.map(i => i.path)); if (!made) throw new Error('stopped')
		const t = await I('tools'); await say('     video programs: ' + JSON.stringify(t)); if (!t.video) await J('tools_get', { youtube: false })
		const v = await J('video_open', { path: P + 'big.mp4' }); ok('4K video read', v.width === 3840, v)
		const base = { start: 0, end: 2, sound: false, crop: null, offset: 0, piece: false, image: null, video: null, id: null }
		const theme = await J('lib_save', { item: { ...base, kind: 'themes', name: 'Big', video: v } }), cape = await J('lib_save', { item: { ...base, kind: 'capes', name: 'Blue', image: P + 'blue.png' } })
		await store.set({ theme }); await store.setClient({ menuTheme: theme, capeChoice: 'custom/' + cape, themeVolume: '35' })
		let f; for (let i = 0; i < 40 && !(f = [...document.querySelectorAll('video')].find(x => x.videoWidth)); i++) await wait(250); await wait(1000); const a = f?.currentTime; await wait(500); ok('plays in 4K', f && f.videoWidth === 3840 && f.currentTime !== a, f ? [f.videoWidth, f.paused, f.error?.message] : 'none')
		const q = f?.getVideoPlaybackQuality(); await say('     pictures shown and left out: ' + [q?.totalVideoFrames, q?.droppedVideoFrames]); await shot('theme4k'); await say('MEASURE 4K theme'); await wait(7000)
		app.go('cosmetics', 'wardrobe'); await wait(2500); await shot('wardrobe4k'); app.go('cosmetics', 'themes'); await wait(1500); await shot('themes4k')
	} catch (e) { await say('FAIL ' + (e.stack || e)) }
	say('DONE')
})()
