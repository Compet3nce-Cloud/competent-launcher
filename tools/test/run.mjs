import http from 'http'; import fs from 'fs'; import path from 'path'; import pup from 'puppeteer-core'
const UI = '/home/user/launcher/ui', T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.webp': 'image/webp' }
const csp = JSON.parse(fs.readFileSync('/home/user/launcher/src-tauri/tauri.conf.json')).app.security.csp
const srv = http.createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]); let f = path.join(p.startsWith('/pics/') ? '/home/user/uitest' : UI, p === '/' ? 'index.html' : p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end() } const size = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, z = m && m[2] ? +m[2] : size - 1; r.writeHead(m ? 206 : 200, { 'accept-ranges': 'bytes', 'content-length': z - a + 1, ...(m && { 'content-range': `bytes ${a}-${z}/${size}` }), 'content-type': T[path.extname(f)] || 'application/octet-stream', 'content-security-policy': csp }); fs.createReadStream(f, { start: a, end: z }).pipe(r) }).listen(0)
const url = `http://127.0.0.1:${srv.address().port}/`
const b = await pup.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const page = await b.newPage()
await page.setViewport({ width: +(process.env.W || 1180), height: +(process.env.HH || 740), deviceScaleFactor: +(process.env.D || 1) })
const bad = []
page.on('pageerror', e => bad.push('error: ' + e.message)); page.on('console', m => { if (['error', 'warn'].includes(m.type())) bad.push(m.type() + ': ' + m.text()) })
await page.evaluateOnNewDocument(fs.readFileSync('/home/user/uitest/mock.js', 'utf8'))
if (process.env.JS) await page.evaluateOnNewDocument(process.env.JS)
if (process.env.SET) await page.evaluateOnNewDocument(`Object.assign(MOCK.settings, ${process.env.SET})`)
await page.bringToFront()
await page.goto(url)
const wait = ms => new Promise(r => setTimeout(r, ms))
await wait(900)
const go = async (...a) => { await page.evaluate(async a => { (await import('/js/app.js')).go(...a) }, a); await wait(450) }
const shot = n => page.screenshot({ path: `/home/user/uitest/out/${n}.png` })
const click = async t => { const ok = await page.evaluate(t => { const top = [...document.querySelectorAll('.veil, .menu')].pop() || document; const e = [...top.querySelectorAll('button, a')].find(x => x.textContent.trim() === t || x.dataset.hint === t || x.getAttribute('aria-label') === t); e?.click(); return !!e }, t); if (!ok) bad.push('no button: ' + t); await wait(350) }
fs.mkdirSync('/home/user/uitest/out', { recursive: true })
try { await (await import(path.resolve(process.argv[2]))).default({ page, go, shot, click, wait, bad }) } catch (e) { bad.push('script: ' + e.stack) }
console.log(bad.length ? [...new Set(bad)].join('\n') : 'no errors')
await b.close(); srv.close()
