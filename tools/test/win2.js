(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	try {
		const store = await import('/js/store.js'), l = store.instances; await wait(1500)
		await say(`${l.length > 0 && l.every(i => i.mc && i.loader) ? 'ok  ' : 'FAIL'} ${l.length} real instances, with the client: ${l.filter(i => i.client).length}`)
		await say(`${l.every(i => !Object.values(i.share).some(Boolean)) ? 'ok  ' : 'FAIL'} none of them shares anything by itself`)
		for (const i of l.slice(0, 6)) { const a = performance.now(), m = await I('content_list', { id: i.id, kind: 'mod', world: null }), w = await I('worlds', { id: i.id }); await say(`     ${m.length} mods, ${m.filter(x => x.mod).length} understood, ${w.length} worlds, ${Math.round(performance.now() - a)} ms`) }
		await say(`     other launchers and folders to import from: ${(await I('import_sources')).length}; videos possible: ${(await I('tools')).youtube}`)
		for (const i of l) { const a = performance.now(), w = await I('mods_check', { id: i.id }); await say(`     fits: ${w.length ? w.join(' | ') : 'yes'} (${i.loader} ${i.mc}, ${Math.round(performance.now() - a)} ms)`) }
		const c = l.find(i => i.client); if (c) { const s = await I('import_look', { path: c.path }); await say(`${s ? 'ok  ' : 'FAIL'} look of the client read, ${Object.keys(s?.settings || s || {}).length} values`) }
	} catch (e) { await say('FAIL ' + (e.stack || e)) }
	say('DONE')
})()
