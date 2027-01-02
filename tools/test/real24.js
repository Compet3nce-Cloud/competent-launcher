// versions out of jars of one's own, with the real lists of Modrinth: what the Modrinth App gets told, and what is ready in the folder (then real24.py starts them)
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), J = (c, a) => store.job(I(c, a)), D = '/home/user/uitest/jars/'
		await wait(1500); await store.set({ welcomed: true })
		let x = await I('version_look', { path: D + '1_16_combat-3.jar', base: '' }); ok('known to Fabric', x.id === '1.16_combat-3' && x.loaders.fabric.ok && !x.loaders.forge.ok && !x.problem, x); await say('based on ' + x.base)
		const u = await I('version_look', { path: D + 'unknown.jar', base: '' }); ok('unknown to Fabric', !u.loaders.fabric.ok && u.loaders.vanilla.ok, u)
		x = await I('version_look', { path: D + 'unknown.jar', base: 'b1.7.3' }); ok('too old a base', /another way/.test(x.problem), x)
		const plan = o => ({ mc: 'x', take: [], jar: D + '1_16_combat-3.jar', base: '', client: true, faster: true, ...o })
		const a = await J('inst_create', { plan: plan({ name: 'Own vanilla', loader: 'vanilla', jar: D + 'unknown.jar' }) }), b = await J('inst_create', { plan: plan({ name: 'Own fabric', loader: 'fabric' }) })
		await store.loadInstances(); let n = store.instance(a); ok('vanilla', n.mc === '1.16_combat-99x' && n.loader === 'vanilla' && n.base && !n.client && !n.waiting, n)
		n = store.instance(b); ok('fabric', n.mc === '1.16_combat-3' && n.loader === 'fabric' && n.loaderVersion && !n.client, n)
		const why = await J('inst_create', { plan: plan({ name: 'No', loader: 'fabric', jar: D + 'unknown.jar' }) }).then(() => '', String); ok('refused, nothing stays', /Fabric/.test(why) && !store.instances.some(i => i.name === 'No'), why)
		const c = await J('inst_duplicate', { id: b, name: 'Own copy', mc: n.mc, loader: 'fabric' }); await store.loadInstances(); n = store.instance(c); ok('a copy of it', n.mc === '1.16_combat-3' && n.loader === 'fabric' && n.base, n)
		ok('no modpack of it', /one of your own/.test(await J('inst_export', { id: b, to: '/tmp/x.mrpack', take: [] }).then(() => '', String)))
		await J('inst_play', { id: c, world: null, server: null, anyway: true }); ok('asked to start', true)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
