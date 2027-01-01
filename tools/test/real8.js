(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js')
		const J = (c, a) => store.job(I(c, a))
		for (let i = 0; i < 40 && !document.querySelector('.scene h1, .scene .which'); i++) await wait(100)
		ok('window', store.instances.length === 2 && !!document.querySelector('.scene h1, .scene .which'), document.getElementById('page').textContent.slice(0, 200))
		await store.set({ whilePlaying: 'keep', welcomed: true }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		const at = Date.now(), t = n => say('     ' + n + ' ' + ((Date.now() - at) / 1000).toFixed(1) + ' s')
		const s = await I('search', { query: { kind: 'modpack', text: 'fabulously optimized', mc: '26.2', loader: 'fabric', categories: [], sort: 'relevance', offset: 0, limit: 10 } }); ok('search', s.hits.length > 0, s); const p = s.hits.find(h => h.slug === 'fabulously-optimized') || s.hits[0]
		const v = (await I('project_versions', { id: p.project_id, mc: '26.2', loaders: ['fabric'] })); ok('versions', v.length > 0); t('found ' + p.title)
		const mk = J('inst_create', { plan: { name: '', packVersion: v[0].id, client: true, take: [] } })
		for (const a of [['discover', 'modpack'], ['discover', 'mod'], ['discover', 'resourcepack'], ['discover', 'shader'], ['discover', 'datapack'], ['project', p.project_id], ['project', 'sodium']]) { app.go(...a); await wait(1800); const t = document.getElementById('page').textContent; ok('page ' + a.join('/'), t.length > 300 && !/undefined|\[object|NaN/.test(t), t.slice(0, 300)) }
		const id = await mk; t('pack made'); await store.loadInstances(); const n = store.instance(id), m = await I('content_list', { id, kind: 'mod', world: null }); ok('pack ' + n.name + ', ' + m.length + ' mods', n.client && m.length > 10, n)
		const tw = {}; m.forEach(x => x.on && x.mod && (tw[x.mod] = (tw[x.mod] || 0) + 1)); ok('nothing twice', !Object.values(tw).some(x => x > 1), Object.entries(tw).filter(x => x[1] > 1))
		app.go('instance', id, 'mod'); await wait(1500)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
