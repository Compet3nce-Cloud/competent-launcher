(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js')
		const J = (c, a) => store.job(I(c, a)); await store.set({ whilePlaying: 'keep', welcomed: true }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		const id = await J('inst_create', { plan: { name: 'Real', mc: '1.21.11', loader: 'fabric', client: false, faster: false, take: [] } }); const L = async () => (await I('content_list', { id, kind: 'mod', world: null }))
		const put = async (p, n) => { const v = await I('project_versions', { id: p, mc: '1.21.11', loaders: ['fabric'] }); await J('content_install', { id, kind: 'mod', world: null, version: v.at(n).id, title: p }) }
		for (const [p, n] of [['iris', -1], ['modmenu', 0], ['lithium', -1], ['fabric-api', -1]]) await put(p, n)
		for (const p of ['sodium']) { for (const m of (await L()).filter(m => /^sodium/.test(m.file))) await I('content_remove', { id, kind: 'mod', world: null, file: m.file }).catch(e => say(String(e))); await put(p, 0) }
		const show = async () => say('     ' + (await L()).map(m => m.file + (m.on ? '' : ' (off)')).join(', ')); await show()
		const why = await I('mods_check', { id }); say('     ' + why.join(' | ')); ok('something does not fit', why.length > 0)
		let t = Date.now(); let p = await J('mods_plan', { id, bad: [], update: false }); say('     ' + ((Date.now() - t) / 1000).toFixed(1) + ' s ' + JSON.stringify(p)); await J('mods_apply', { id }); ok('fits', !(await I('mods_check', { id })).length && !p.left.length && !p.changes.some(c => c.what === 'off'), p); await show()
		t = Date.now(); p = await J('mods_plan', { id, bad: [], update: true }); say('     ' + ((Date.now() - t) / 1000).toFixed(1) + ' s ' + JSON.stringify(p)); if (p.changes.length) await J('mods_apply', { id }); ok('all new and fits', !(await I('mods_check', { id })).length && !p.left.length, p); await show()
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
