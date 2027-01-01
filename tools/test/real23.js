(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	// well-known modpacks start as they are: nothing in them may count as a misfit
	try {
		const store = await import('/js/store.js'), J = (c, a) => store.job(I(c, a)); await store.set({ whilePlaying: 'keep', welcomed: true }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		for (const [slug, loader] of [["better-mc-fabric-bmc2", "fabric"], ["the-pixelmon-modpack", "neoforge"], ["slimes-adventure", "forge"], ["fom", "neoforge"], ["optimizationn", "neoforge"], ["blockfront-mod-pack", "neoforge"]]) {
			try {
				const v = (await I('project_versions', { id: slug, mc: '', loaders: [loader] }))[0], id = await J('inst_create', { plan: { name: slug + ' ' + loader, packVersion: v.id, client: false, take: [] } }); await store.loadInstances(); const n = store.instance(id)
				const m = (await I('content_list', { id, kind: 'mod', world: null })).filter(m => m.on).length, t = performance.now(), w = await I('mods_check', { id }); ok(`${slug} ${v.version_number}, ${n.loader} ${n.mc}, ${m} mods, ${Math.round(performance.now() - t)} ms`, m && !w.length, w.join(' | '))
			} catch (e) { say('FAIL ' + slug + loader + ' ' + e) }
		}
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
