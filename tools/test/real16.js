// new instances without the Modrinth App: in its list the way it writes them itself, nothing handed to it, and nothing left of one that failed
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), J = (c, a) => store.job(I(c, a)), mods = async id => (await I('content_list', { id, kind: 'mod', world: null })).map(m => m.file).sort()
		await wait(1500); await store.set({ welcomed: true })
		const a = await J('inst_create', { plan: { name: 'Direct: one?', mc: '26.2', loader: 'fabric', client: true, faster: true, take: [] } }); await store.loadInstances(); let n = store.instance(a)
		ok('made', n && !n.waiting && n.client && n.stage === 'installed' && n.name === 'Direct: one?' && /Direct_ one_$/.test(n.path), n); ok('its mods', (await mods(a)).length >= 4, await mods(a))
		const b = await J('inst_create', { plan: { name: 'Direct: one?', mc: '26.2', loader: 'vanilla', take: [] } }); await store.loadInstances(); n = store.instance(b); ok('the same name again', /Direct_ one_ \(1\)$/.test(n?.path), n)
		const v = await I('project_versions', { id: 'tiny-pack', mc: '', loaders: [] }), pack = v.find(x => x.game_versions[0] === '26.2')
		const c = await J('inst_create', { plan: { name: '', packVersion: pack.id, take: [] } }); await store.loadInstances(); n = store.instance(c); ok('modpack', n?.project === pack.project_id && n.packVersion === pack.id && (await mods(c)).length === 1, n)
		await say('DIRECT-DONE'); await wait(600)
		const before = store.instances.length
		const bad = await J('inst_create', { plan: { name: 'Old Java', mc: '1.21.11', loader: 'fabric', take: [] } }); await store.loadInstances(); ok('without its Java the app makes it', store.instance(bad)?.mc === '1.21.11' && store.instances.length === before + 1)
		const dir = store.instance(a).path.replace(/[^/]+$/, ''), root = dir.replace(/modrinth\/profiles\/$/, ''), why = await J('inst_create', { plan: { name: '', packFile: root + 'bad.mrpack', take: [] } }).then(() => '', e => String(e)); await store.loadInstances(); ok('a damaged download is refused, nothing stays', /damaged/.test(why) && !store.instances.some(i => i.name === 'Bad Pack'), why)
		await J('inst_play', { id: a, world: null, server: null }); for (let t = 0; t < 30 && (await I('inst_state', { id: a })).state !== 'running'; t++) await wait(500); ok('it starts', (await I('inst_state', { id: a })).state === 'running')
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
