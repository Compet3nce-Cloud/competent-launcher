// the editors, the fonts and the settings on Windows, with the real instances: nothing is started or changed there
(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	addEventListener('error', e => say('FAIL page error ' + e.message)); addEventListener('unhandledrejection', e => say('FAIL rejected ' + (e.reason?.stack || e.reason)))
	const ok = (n, c, x = '') => say(`${c ? 'ok  ' : 'FAIL'} ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x))?.slice(0, 1200)}`), shot = async n => { await say('SHOT ' + n); await wait(1500) }
	document.hasFocus = () => true // nobody looks at this window, and it should play all the same
	const press = (t, in_ = document) => { const b = [...in_.querySelectorAll('button')].find(b => b.textContent.trim() === t); if (!b) throw new Error('no button ' + t); b.click() }, box = () => document.querySelector('.veil:not(.ghost) .dialog')
	try {
		const store = await import('/js/store.js'), app = await import('/js/app.js'), look = await import('/js/look.js'), editor = await import('/js/editor.js'), J = (c, a) => store.job(I(c, a)), P = '@DIR@pics/'
		await store.set({ welcomed: true, launcherUpdates: false }); await wait(1500); document.querySelectorAll('.veil').forEach(v => v.remove()); ok(`${store.instances.length} real instances`, store.instances.length > 0)
		for (const p of ['buttons', 'looks', 'motion', 'launcher', 'sharing']) { app.go('settings', p); await wait(900); ok('settings ' + p, document.querySelectorAll('.gearpage > *').length > 0 && document.querySelector('.gearlist .on')?.dataset.to === p) } app.go('settings', 'buttons'); await wait(900); await shot('buttons')
		const f = await I('fonts'); ok(`${f.length} fonts`, f.length > 30 && f.includes('Arial') && f.includes('Segoe UI'), f.slice(0, 30))
		app.go('settings', 'text'); await wait(800); document.querySelector('.btn.font').click(); await wait(800); press('This device', box()); await wait(1200); await shot('fonts'); [...box().querySelectorAll('.font')].find(b => b.textContent.startsWith('Georgia'))?.click(); await wait(400); press('Done', box()); await wait(900); ok('font of the computer', /Georgia/.test(look.value('font')) && document.fonts.size > 0, look.value('font')); await shot('font'); look.change({ font: null })
		const t = await I('tools'); await say('     video programs: ' + JSON.stringify(t)); if (!t.video) await J('tools_get', { youtube: false })
		app.go('settings', 'window'); await wait(900)
		for (const [part, name] of [['panel', 'Window'], ['button', 'Buttons']]) {
			let saved; editor.edit({ look: part, file: P + 'clip.mp4', title: name, done: n => { saved = n } }); for (let i = 0; i < 40 && !(box()?.querySelector('.stage video')?.videoWidth); i++) await wait(250); await wait(700)
			ok(part + ': video opens', !!box()?.querySelector('.stage video')?.videoWidth, box()?.innerText); await shot('edit-' + part); press('Preview', box()); await wait(900); const v = box().querySelector('.stage video'), a = v.currentTime; await wait(500); ok(part + ': preview plays', v.currentTime !== a, [a, v.paused, v.error?.message]); await shot('preview-' + part)
			press('Save', box()); for (let i = 0; i < 120 && !saved; i++) await wait(500); ok(part + ': saved', !!saved, box()?.innerText); if (saved) look.change({ [`style.${part}.picture`]: saved }); await wait(500)
		}
		let pf; for (let i = 0; i < 60 && !(pf = document.querySelector('#main > .partfilm')); i++) await wait(500); await wait(1200); const a = pf?.currentTime; await wait(600); ok('plays behind the window', pf && !pf.paused && pf.currentTime !== a, pf ? [pf.paused, pf.error?.message] : 'none')
		for (let i = 0; i < 60 && !/webp/.test(getComputedStyle(document.documentElement).getPropertyValue('--button-pic')); i++) await wait(500); ok('moves on the buttons', /webp/.test(getComputedStyle(document.documentElement).getPropertyValue('--button-pic'))); await shot('moving')
		look.change({ 'style.panel.picture': null, 'style.button.picture': null }); app.go('instance', store.instances[0].id); await wait(2000); await shot('instance'); app.go('instances'); await wait(1500); await say('MEASURE start page'); await wait(7000)
	} catch (e) { await say('FAIL ' + (e.stack || e)) }
	say('DONE')
})()
