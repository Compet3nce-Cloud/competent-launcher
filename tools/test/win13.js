// the Spotify overlay with the real Spotify app. It only reads: nothing is paused, skipped or opened, and no name of a song is written down
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('FAIL page error ' + e.message)); addEventListener('unhandledrejection', e => say('FAIL rejected ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : JSON.stringify(x)?.slice(0, 600)}`), shot = async n => { await say('SHOT ' + n); await wait(1500) }
	document.hasFocus = () => true
	const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this) }
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), sp = await import('/js/spotify.js')
		await store.set({ welcomed: true, launcherUpdates: false }); await wait(1000); document.querySelectorAll('.veil').forEach(v => v.remove())
		const t = performance.now(), n = await I('spotify_now', { cover: true }); await say(`     asked in ${Math.round(performance.now() - t)} ms`)
		if (!n) await say('SKIP Spotify is not open on this computer')
		else {
			await say('     ' + JSON.stringify({ ...n, title: n.title.length, artist: n.artist.length, album: n.album.length, cover: n.cover?.length }))
			ok('a song', !!n.title); ok('its length and place', n.length > 0 && n.at >= 0 && n.at <= n.length, [n.at, n.length]); ok('its cover', /^data:image/.test(n.cover || '') && /^[0-9A-F]{6}$/.test(n.colour), n.colour)
			if (n.cover) { const i = new Image(); i.src = n.cover; await i.decode(); ok('the cover is square', Math.abs(i.width - i.height) < 3, [i.width, i.height]) }
			sp.change({ on: true }); await wait(2500); const b = document.getElementById('spotify'); ok('the overlay is there', !!b); ok('with the song', b?.querySelector('.s-text span').textContent === n.title || (await I('spotify_now', { cover: false }))?.title !== n.title); ok('and its picture', !!b?.querySelector('.s-art img')?.naturalWidth)
			if (n.playing) { const a = (await I('spotify_now', { cover: false })).at; await wait(2000); const c = (await I('spotify_now', { cover: false })).at; ok('it goes on', Math.abs(c - a - 2000) < 900 || c < a, [a, c]) }
			// (the song itself is nobody's business in a test)
			b.querySelectorAll('.s-text > *').forEach(e => { e.style.filter = 'blur(5px)' }); await shot('spotify')
			// twice each, in turn and after it has come to rest: what is left of the start would count for the first one
			for (let i = 1; i < 3; i++) { sp.change({ on: true }); await wait(9000); await say('MEASURE with the overlay, ' + i); await wait(7000); sp.change({ on: false }); await wait(400); ok('gone when it is off', !document.getElementById('spotify')); await wait(8600); await say('MEASURE without it, ' + i); await wait(7000) }
		}
		await app.go('settings', 'spotify'); await wait(600); ok('its page', !!document.querySelector('.gearpage .row[data-name="Spotify overlay"]')); ok('no arrows, no pointer', !document.querySelector('.arrows, [data-to=pointer]')); await shot('page')
	} catch (e) { await say('FAIL ' + (e.stack || e)) }
	await say('DONE')
})()
