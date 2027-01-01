(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('PAGE ERROR ' + e.message)); addEventListener('unhandledrejection', e => say('REJECTED ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : typeof x === 'string' ? x : JSON.stringify(x)}`)
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js')
		const J = (c, a) => store.job(I(c, a)), box = () => document.querySelector('.dialog'), press = t => { const b = [...document.querySelectorAll('.dialog button')].find(b => b.textContent.trim() === t); b ? b.click() : ok('button ' + t, false, box()?.textContent || 'no window') }
		const until = async (f, ms = 9000) => { for (const e = Date.now() + ms; Date.now() < e; await wait(100)) { const x = await f(); if (x) return x } return null }
		await store.set({ whilePlaying: 'keep', welcomed: true }); document.querySelectorAll('#layers > *').forEach(x => x.remove())
		const i = store.instances.find(i => i.name === 'Broken'), id = i.id, files = async () => (await I('content_list', { id, kind: 'mod', world: null })).map(m => m.file + (m.on ? '' : ' (off)')).sort()
		const why = await I('mods_check', { id }); say('     ' + why.join(' | ')); ok('says what is wrong', why.length === 3, why)
		const { startGame } = await import('/js/play.js')
		startGame(id); await until(() => /fit together/.test(box()?.textContent)); ok('not started, told why', /Shady needs Engine/.test(box()?.textContent) && !/running|starting/.test((await I('inst_state', { id })).state), box()?.textContent)
		say('SHOT 10a'); await wait(900); press('Fix it'); await until(() => /makes them fit/.test(box()?.textContent), 20000); say('     ' + box()?.textContent); say('SHOT 10b'); await wait(900)
		press('Only change them'); await until(async () => !(await I('mods_check', { id })).length); let f = await files(); say('     ' + f.join(', '))
		ok('fits now', !(await I('mods_check', { id })).length); ok('right versions', f.includes('helper-1.0+26.2.jar') && f.some(x => x.startsWith('shady-1') && !x.includes('off')) && f.some(x => x.startsWith('hopeless') && x.includes('off')) && f.some(x => x.startsWith('lithium') && x.includes('off')), f)
		document.querySelectorAll('#layers > *').forEach(x => x.remove())
		// all up to date
		const { updateAll } = await import('/js/fix.js'); const g = store.instances.find(i => i.name === 'My Client').id
		updateAll(g); await until(() => /up to date/.test(document.body.textContent), 15000); const m = (await I('content_list', { id: g, kind: 'mod', world: null })).map(m => m.file); say('     ' + m.join(', ')); ok('all updated', m.includes('sodium-1.1+26.2.jar') && !m.includes('sodium-1.0+26.2.jar') && m.includes('mine.jar') && m.some(x => x.includes('1.14.13')) && !m.some(x => x.includes('1.14.12')), m); say('SHOT 10c'); await wait(900)
		document.querySelectorAll('#layers > *').forEach(x => x.remove())
		await J('mods_plan', { id, bad: [], update: true }); await J('mods_apply', { id }); f = await files(); say('     ' + f.join(', ')); ok('update keeps it fitting, off stays off', !(await I('mods_check', { id })).length && f.includes('lithium-1.1+26.2.jar.disabled (off)') && f.some(x => x.startsWith('shady') && !x.includes('off')), f)
		// the loader refuses although nothing was seen before
		await I('test_refuse', {}).catch(() => {}); say('REFUSE'); await wait(1500)
		startGame(id); ok('starts now', await until(async () => (await I('inst_state', { id })).state !== 'stopped' && (await I('inst_state', { id })).state, 6000)); ok('told while the loader’s window is open', await until(() => /fit together|didn.t start|crash/i.test(box()?.textContent || ''), 14000), document.body.textContent.slice(0, 200)); say('     ' + box()?.textContent); say('SHOT 10d'); await wait(900)
	} catch (e) { say('FAIL script ' + (e.stack || e) + ' ' + e) }
	say('DONE')
})()
