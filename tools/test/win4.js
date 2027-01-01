(async () => {
	const I = window.__TAURI__.core.invoke, say = t => I('test_say', { text: String(t) }), wait = ms => new Promise(r => setTimeout(r, ms))
	try { await wait(500); [...document.querySelectorAll('.dialog button')].find(b => b.textContent === 'Bring it over').click(); for (let i = 0; i < 20; i++) { await wait(1000); await say('     ' + (i + 1) + ' s') } await say('ok   still there after 20 s') } catch (e) { await say('FAIL ' + e) }
	say('DONE')
})()
