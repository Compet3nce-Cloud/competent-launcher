(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('FAIL page error ' + e.message)); addEventListener('unhandledrejection', e => say('FAIL rejected ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x))?.slice(0, 1500)}`)
	const at = Date.now(), t = n => say('     ' + n + ' ' + ((Date.now() - at) / 1000).toFixed(1) + ' s'), shot = async n => { await say('SHOT ' + n); await wait(1600) }, measure = async n => { await say('MEASURE ' + n); await wait(7000) }
	const part = async (n, f) => { try { await f() } catch (e) { ok(n, false, String(e?.stack || '') + ' ' + e) } }
	const store = await import('/js/store.js'), app = await import('/js/app.js')
	const J = (c, a) => store.job(I(c, a)), P = '@DIR@pics/'
	const frames = ms => new Promise(r => { const l = []; let p = performance.now(); const s = p; const f = n => { l.push(n - p); p = n; n - s < ms ? requestAnimationFrame(f) : (l.sort((a, b) => a - b), r(`${(l.length / ms * 1000).toFixed(0)} fps, 99%: ${l[Math.floor(l.length * .99)].toFixed(0)} ms`)) }; requestAnimationFrame(f) })
	let id, theme
	await part('start', async () => {
		const s = await I('start_info'); ok('Modrinth App found', s.modrinth && s.modrinthUsed && s.windows); ok('two instances', store.instances.length === 2)
		await shot('welcome'); [...document.querySelectorAll('.dialog button')].find(b => b.textContent === 'Bring it over').click(); await wait(3000); ok('theme came', store.get('theme') === 'dusk'); await shot('instances')
		await measure('picture theme')
	})
	await part('create', async () => {
		id = await J('inst_create', { plan: { name: 'Real', mc: '26.2', loader: 'fabric', client: true, faster: true, take: [] } }); t('made'); await store.loadInstances(); const n = store.instance(id), m = await I('content_list', { id, kind: 'mod', world: null }); ok('client and ' + m.length + ' mods', n.client?.version && m.length > 4, n)
		const id2 = await J('inst_duplicate', { id, name: 'Real older', mc: '1.21.11', loader: 'fabric' }); t('duplicate'); ok('older one', (await I('content_list', { id: id2, kind: 'mod', world: null })).some(x => /mc1\.21\.11\.jar/.test(x.file)))
	})
	await part('tools', async () => { const s = await I('tools'); say('     ' + JSON.stringify(s)); if (!s.youtube) { await J('tools_get', { youtube: true }); t('tools downloaded') } ok('tools', (await I('tools')).youtube) })
	const base = { start: 1, end: 5, sound: true, crop: null, offset: 0, piece: false, image: null, video: null, id: null }, save = x => J('lib_save', { item: { ...base, ...x } })
	await part('video', async () => {
		const v = await J('video_open', { path: P + 'clip.mp4' }); ok('video read', v.width === 1920 && v.sound, v)
		theme = await save({ kind: 'themes', name: 'Clip', video: v }); t('theme made'); const cape = await save({ kind: 'capes', name: 'Moving', video: v }), shield = await save({ kind: 'shields', name: 'Blue', image: P + 'blue.png' })
		const skin = await I('skin_save', { id: null, name: 'Me', slim: false, png: P + 'skin.png' }); await store.setClient({ menuTheme: theme, capeChoice: 'custom/' + cape, 'shields.shield': 'custom/' + shield, 'wardrobe.skin': skin })
		await store.set({ theme, themePause: false }); app.go('instances'); let el; for (let i = 0; i < 60 && !(el = document.querySelector('#bg video'))?.currentTime; i++) await wait(500); t('theme shows'); ok('video theme is there', !!el); const a = el?.currentTime; await wait(1000); ok('and plays', el && !el.paused && el.currentTime !== a && el.videoWidth > 0, { p: el?.paused, a, b: el?.currentTime, w: el?.videoWidth, e: el?.error?.message })
		say('     ' + await frames(3000)); await shot('video theme'); await measure('video theme')
		const bgsound = document.querySelector('audio') || el; ok('sound is ready', bgsound && !bgsound.error)
	})
	await part('youtube', async () => { const v = await J('video_youtube', { url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' }); t('from YouTube: ' + v.width + 'x' + v.height); const y = await save({ kind: 'themes', name: 'Tube', video: v, start: 0, end: 4 }); ok('YouTube theme', (await I('lib_list', { kind: 'themes' })).some(x => x.id === y && x.audio)) })
	await part('pages', async () => {
		const loaded = async () => { for (let i = 0; i < 16; i++) { const l = [...document.querySelectorAll('#page img')]; if (l.length && l.every(x => x.complete)) return l.filter(x => x.naturalWidth).length + ' of ' + l.length; await wait(300) } return 'not all' }
		app.go('cosmetics', 'wardrobe'); await wait(1500); await shot('wardrobe'); say('     wardrobe ' + await frames(2000))
		app.go('cosmetics', 'themes'); await wait(1200); await shot('themes')
		app.go('discover', 'mod'); await wait(2000); say('     pictures ' + await loaded()); await shot('discover'); app.go('project', 'sodium'); await wait(2000); say('     pictures ' + await loaded()); await shot('project')
		app.go('instance', id, 'mod'); await wait(1200); await shot('mods'); app.go('settings', 'customization'); await wait(800); await shot('customization'); app.go('instances'); await wait(600); [...document.querySelectorAll('#bar .btn')].find(b => b.textContent === 'New instance').click(); await wait(900); await shot('new instance'); document.querySelectorAll('#layers > *').forEach(x => x.remove())
	})
	await part('play', async () => {
		await store.set({ whilePlaying: 'keep' }); await store.flush(); await J('inst_play', { id, world: null, server: null }); let s, seen = false; for (let i = 0; i < 60; i++) { await wait(500); s = (await I('inst_state', { id })).state; if (s === 'running') seen = true; else if (seen) break } ok('ran and ended', seen && !s); await wait(2500); ok('changes in the game are saved', (await I('client_get'))['zoom.enabled'] === 'true')
		ok('token hidden', !/secret123/.test(await I('log_read', { id, file: 'logs/latest.log' })))
	})
	await part('delete', async () => { const o = store.instances.find(i => i.name === 'Old Vanilla').id; await I('inst_delete', { id: o }); await store.loadInstances(); ok('deleted', !store.instance(o)) })
	await part('idle', async () => { await store.set({ theme: null }); await wait(1500); await measure('no theme') })
	await part('tray', async () => { await store.set({ whilePlaying: 'tray', theme }); await store.flush(); await say('TRAY'); await J('inst_play', { id, world: null, server: null }); await wait(60000); ok('the window went to the tray', false) })
})()
