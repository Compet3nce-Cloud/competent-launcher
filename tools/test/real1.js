(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js')
		const J = (c, a) => store.job(I(c, a))
		for (let i = 0; i < 40 && !document.querySelector('.scene h1, .scene .which'); i++) await wait(100)
		ok('window', store.instances.length === 2 && !!document.querySelector('.scene h1, .scene .which'), document.getElementById('page').textContent.slice(0, 200))
		const w = document.querySelector('.dialog'); ok('welcome is there', /Welcome/.test(w?.textContent))
		;[...w.querySelectorAll('button')].find(b => b.textContent === 'Bring it over').click(); await wait(3500)
		ok('look of the client came', look.value('menuButtonStyle') === 'outline' && look.value('style.panel') === 'solid;100;181020' && look.value('motion.hover') === 'lift' && look.value('style.panel.corner') === 3, store.get('look'))
		ok('theme came', store.get('theme') === 'dusk' && store.known('themes').some(t => t.id === 'dusk'), store.info.settings)
		ok('cape in the library', (await I('lib_list', { kind: 'capes' })).some(c => c.id === 'ruby'))
		const mine = store.instances.find(i => i.name === 'My Client'); ok('shares now', mine.share.client && mine.share.cosmetics, mine)
		// a new instance with the client, and data of the other one
		const id = await J('inst_create', { plan: { name: 'Fresh', mc: '26.2', loader: 'fabric', loaderVersion: '', client: true, faster: true, from: mine.path, take: ['mods', 'saves', 'servers', 'vanilla'], share: null, icon: null } })
		await store.loadInstances(); let n = store.instance(id); ok('made', n?.client?.version === '1.14.13' && !n.waiting, n)
		let mods = (await I('content_list', { id, kind: 'mod', world: null })).map(m => m.file).sort(); say('     ' + mods.join(', ')); ok('its mods', ['fabric-api-1.1+26.2.jar', 'lithium-1.1+26.2.jar', 'mine.jar', 'competent-client-1.14.13.jar'].every(f => mods.includes(f)), mods)
		ok('world came', (await I('worlds', { id })).some(x => x.name === 'Old world' && x.mode === 'Creative'))
		ok('standard: shares', n.share.client && n.share.vanilla && n.share.configs, n.share)
		// other version: mods are looked up
		const id2 = await J('inst_duplicate', { id: mine.id, name: 'Older one', mc: '1.21.11', loader: 'fabric' }); await store.loadInstances(); n = store.instance(id2)
		mods = (await I('content_list', { id: id2, kind: 'mod', world: null })).map(m => m.file).sort(); ok('duplicate for 1.21.11', n.mc === '1.21.11' && mods.includes('sodium-1.0+1.21.11.jar') && mods.includes('competent-client-1.14.13-mc1.21.11.jar') && !mods.includes('mine.jar'), mods)
		// a modpack of Modrinth
		const v = await I('project_versions', { id: 'tiny-pack', mc: '', loaders: [] }); const id3 = await J('inst_create', { plan: { name: '', packVersion: v.find(x => x.game_versions[0] === '26.2').id, client: true, take: [] } })
		await store.loadInstances(); n = store.instance(id3); ok('modpack with the client', n.name === 'Tiny Pack' && n.client && n.mc === '26.2' && n.share.client && !n.share.configs, n)
		// installing, updating, turning off
		await J('content_install', { id, kind: 'mod', world: null, version: (await I('project_versions', { id: 'iris', mc: '26.2', loaders: ['fabric'] }))[0].id, title: 'Iris' }); mods = (await I('content_list', { id, kind: 'mod', world: null })); ok('iris and what it needs', mods.some(m => m.name === 'Iris') && mods.filter(m => m.name === 'Sodium').length === 1, mods.map(m => m.file))
		const up = await I('content_updates', { id: mine.id, kind: 'mod', world: null }); ok('update of sodium known', up.some(x => x.to === '1.1'), up)
		const off = await I('content_toggle', { id, kind: 'mod', world: null, file: 'mine.jar', on: false }); ok('off', off === 'mine.jar.disabled', off)
		// settings go everywhere
		await store.setClient({ 'tps.enabled': 'true' }); await wait(2600)
		ok('clients are updated', (await I('client_get'))['tps.enabled'] === 'true')
		await say('SETTINGS-WRITTEN'); await wait(300)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
