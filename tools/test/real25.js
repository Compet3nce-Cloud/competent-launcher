// real versions out of jars: needs the sites of Mojang and Fabric. Then real25.py <name> plays one.
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	try {
		const store = await import('/js/store.js'), J = (c, a) => store.job(I(c, a)), D = '/home/user/uitest/jars/'
		await wait(1500); await store.set({ welcomed: true })
		for (const [name, jar, base, loader] of [['edited', '1.16.2-edited.jar', '', 'fabric'], ['combat', 'combat.zip', '', 'fabric'], ['beta', 'b1.7.4.jar', '', 'vanilla'], ['newer', 'newer.jar', '1.19.2', 'vanilla']]) {
			const x = await I('version_look', { path: D + jar, base }); await say(name + ' ' + JSON.stringify({ ...x, loaders: Object.entries(x.loaders || {}).filter(l => l[1].ok).map(l => l[0]).join() }))
			await J('inst_create', { plan: { name, mc: 'x', take: [], jar: D + jar, base, loader } }).then(i => say('ok   ' + name + ' ' + i), e => say('FAIL ' + name + ' ' + e))
		}
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
