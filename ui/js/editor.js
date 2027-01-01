// Making a theme, cape, shield, wallpaper or a picture of the look: picture, video or YouTube, which part of it, how long, with sound.
import { h, icon, btn, field, segments, toggle, slider, dialog, fill, call, toast, oops, src, wait, row, ask } from './ui.js'
import * as store from './store.js'
import * as theme from './theme.js'

/** Width : height of what a kind is on. */
export const RATIO = { capes: 10 / 16, shields: 10 / 20, wallpapers: 30 / 56, themes: 16 / 9 }
export const ONE = { capes: 'cape', shields: 'shield', skins: 'skin', themes: 'theme', wallpapers: 'wallpaper' }
const clock = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

/** ffmpeg and yt-dlp, when they are not on the computer yet. Resolves false when nobody wants them. */
export async function needTools(youtube) {
	const t = await call('tools')
	if (youtube ? t.youtube : t.video) return true
	const missing = [t.missing, youtube && t.missingYoutube].filter(Boolean)
	if (!t.canDownload) { toast('Missing on this computer: ' + missing.join(', '), { bad: true }); return false }
	if (!await ask('Download the video tools?', `Videos are converted with free programs: ${missing.join(' and ')}. They are downloaded once and checked.`, 'Download')) return false
	await store.job(call('tools_get', { youtube }))
	return true
}

/** edit({kind, item, ratio, pictures: only pictures, save: f({image, crop}), file}) */
export async function edit(o) {
	const { kind, item } = o, ratio = o.ratio || RATIO[kind]
	let image = null, video = null, playing = null, start = 0, end = 0, offset = 0, piece = false, crop = null, whole = false, w = 0, hh = 0, was = null, dirty = false, media = null, over = false
	const stage = h('div.stage'), trim = h('div'), body = h('div'), name = field({ value: item?.name || '', placeholder: 'Name', max: 32, label: 'Name' })
	const fixed = () => piece && kind !== 'themes'
	let withSound = item ? !!item.sound : true

	// ---------- opening ----------

	const openPicture = async f => { [f] = f ? [f] : await call('pick', { kind: 'picture', title: 'Pick a picture' }); if (f) { video = null; image = f; fresh(f); show() } }
	const openVideo = async f => {
		if (!await needTools(false)) return
		[f] = f ? [f] : await call('pick', { kind: 'video', title: 'Pick a video' })
		if (!f) return
		busy('Opening the video')
		try { use(await store.job(call('video_open', { path: f }))); fresh(f) } catch (e) { oops(e) }
		show()
	}
	const openYoutube = async () => {
		if (!await needTools(true)) return
		const url = field({ icon: 'link', placeholder: 'https://www.youtube.com/watch?v=…', max: 300 })
		dialog({ title: 'YouTube video', icon: 'film', body: [h('label', 'Address'), url, h('p.dim', { style: { 'margin-top': '.8em' } }, 'Up to an hour long; you pick the part next. Only use videos you may use.')], buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Get it', kind: 'accent', do: async () => {
			try { const id = await call('video_youtube', { url: url.input.value.trim() }); busy('Downloading the video'); store.job(id, j => say(j)).then(v => { use(v); fresh(v.title); show() }).catch(e => { oops(e); show() }) } catch (e) { oops(e); return false }
		} }] })
	}
	const fresh = f => { dirty = true; crop = null; if (!name.input.value && f) name.input.value = String(f).split(/[\\/]/).pop().replace(/\.\w{2,4}$/, '').slice(0, 32) }
	const use = v => { image = null; video = v; start = 0; end = Math.min(v.seconds, 600); offset = 0; piece = false; playing = v.path }
	const info = h('p.dim')
	const say = j => { info.textContent = [j.status, j.progress !== null && j.progress !== undefined && Math.round(j.progress * 100) + '%'].filter(Boolean).join(', ') }
	const busy = t => { info.textContent = t; fill(stage, h('div.empty', h('div.spin'), info)); fill(trim) }

	// ---------- showing ----------

	const box = h('div.box', h('i'), h('i'), h('i'), h('i'))
	function show() {
		media?.pause?.()
		soundBox.hidden = !video?.sound
		if (!image && !video) { media = null; fill(trim); return fill(stage, h('div.empty', icon('image'), h('p', o.pictures ? 'Pick a picture.' : 'Pick a picture or a video.'))) }
		if (image) {
			media = h('img', { src: src(image, Date.now()), draggable: 'false' })
			media.onload = () => { w = media.naturalWidth; hh = media.naturalHeight; ready() }
			media.onerror = () => { fill(stage, h('div.empty', icon('warn'), h('p', 'This picture can’t be shown.'))) }
			fill(trim)
		} else {
			media = h('video', { playsinline: true })
			media.muted = !withSound
			media.volume = .6
			media.onloadedmetadata = () => { w = video.width; hh = video.height; media.currentTime = start; ready(); timeline(); media.play().catch(() => {}) }
			media.onerror = async () => {
				if (playing !== video.path) return fill(stage, h('div.empty', icon('warn'), h('p', 'This video can’t be shown, but it can be used.')))
				busy('Preparing the preview')
				try { playing = await store.job(call('video_playable', { video }), say); if (!over) show() } catch (e) { oops(e) }
			}
			media.src = src(playing)
		}
		fill(stage, media, box)
		box.hidden = true
	}
	function ready() {
		if (!crop) { const k = w / hh > ratio; const cw = k ? ratio * hh / w : 1, ch = k ? 1 : w / ratio / hh; crop = { x: (1 - cw) / 2, y: (1 - ch) / 2, width: cw, height: ch } }
		place()
	}
	function place() {
		box.hidden = whole || fixed()
		if (box.hidden || !media) return
		const m = media.getBoundingClientRect(), s = stage.getBoundingClientRect()
		Object.assign(box.style, { left: m.left - s.left + crop.x * m.width + 'px', top: m.top - s.top + crop.y * m.height + 'px', width: crop.width * m.width + 'px', height: crop.height * m.height + 'px' })
	}
	const ro = new ResizeObserver(place)
	ro.observe(stage)
	box.addEventListener('pointerdown', e => {
		e.preventDefault()
		box.setPointerCapture(e.pointerId)
		const m = media.getBoundingClientRect(), c = { ...crop }, n = [...box.children].indexOf(e.target), x0 = e.clientX, y0 = e.clientY, k = ratio * hh / w // width of the part for a height of 1
		box.onpointermove = e => {
			const dx = (e.clientX - x0) / m.width, dy = (e.clientY - y0) / m.height
			if (n < 0) { crop.x = Math.min(1 - c.width, Math.max(0, c.x + dx)); crop.y = Math.min(1 - c.height, Math.max(0, c.y + dy)) } else {
				const right = n % 2, low = n > 1, ax = right ? c.x : c.x + c.width, ay = low ? c.y : c.y + c.height // the corner that stays
				let nw = Math.max(c.width + (right ? dx : -dx), (c.height + (low ? dy : -dy)) * k, .04)
				nw = Math.min(nw, right ? 1 - ax : ax, (low ? 1 - ay : ay) * k)
				crop = { width: nw, height: nw / k, x: right ? ax : ax - nw, y: low ? ay : ay - nw / k }
			}
			place()
		}
		box.onpointerup = box.onpointercancel = () => { box.onpointermove = null }
	})

	// ---------- which part of the time ----------

	let frame
	function timeline() {
		const bar = h('div.trim', h('div.part'), h('div.h'), h('div.h'), h('div.at')), [part, a, b, at] = bar.children, text = h('span.dim'), play = btn({ icon: 'pause', hint: 'Play or stop', kind: 'small' }, () => { media.paused ? media.play() : media.pause() })
		const T = video.seconds, pos = x => x / T * 100 + '%'
		const draw = () => { part.style.left = pos(start); part.style.width = pos(end - start); a.style.left = pos(start); b.style.left = pos(end); text.textContent = `${clock(start)} to ${clock(end)}, ${clock(end - start)} long` }
		draw()
		fill(trim, h('div.bar', { style: { margin: '.7em 0 0', 'flex-wrap': 'nowrap' } }, play, h('div.grow', bar)), h('div', { style: { 'text-align': 'center' } }, text))
		bar.addEventListener('pointerdown', e => {
			bar.setPointerCapture(e.pointerId)
			const r = bar.getBoundingClientRect(), time = e => Math.min(T, Math.max(0, (e.clientX - r.left) / r.width * T)), t = time(e), near = Math.max(T * 12 / r.width, .05)
			const which = Math.abs(t - start) < near && Math.abs(t - start) <= Math.abs(t - end) ? 'a' : Math.abs(t - end) < near ? 'b' : 't'
			const mv = e => { const t = time(e); if (which === 'a') { start = Math.max(Math.min(t, end - .2), end - 600, 0); media.currentTime = start } else if (which === 'b') { end = Math.min(Math.max(t, start + .2), start + 600, T); media.currentTime = Math.max(start, end - .8) } else media.currentTime = t; if (which !== 't') dirty = true; draw() }
			mv(e)
			bar.onpointermove = mv
			bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null }
		})
		media.onplay = media.onpause = () => play.replaceChildren(icon(media.paused ? 'play' : 'pause'))
		cancelAnimationFrame(frame)
		const tick = () => { if (over || !bar.isConnected) return; at.style.left = pos(media.currentTime); if (!bar.onpointermove && !media.paused && (media.currentTime >= end || media.ended)) { media.currentTime = start; media.play().catch(() => {}) } frame = requestAnimationFrame(tick) }
		tick()
	}

	// ---------- the window ----------

	const sound = toggle(withSound, v => { withSound = v; if (media?.pause) media.muted = !v }, { label: 'Sound' })
	const soundBox = h('div.bar', { style: { margin: 0, 'flex-wrap': 'nowrap' }, hidden: true }, h('span.dim', 'Sound'), sound)
	const fit = segments([['fill', 'Fill'], ['whole', 'Whole picture']], 'fill', v => { whole = v === 'whole'; place() })
	fill(body, h('div.bar', btn({ text: 'Picture', icon: 'image' }, () => openPicture()), !o.pictures && btn({ text: 'Video', icon: 'film' }, () => openVideo()), !o.pictures && btn({ text: 'YouTube', icon: 'link' }, openYoutube), h('span.grow'), fit), stage, trim,
		!o.pictures && h('div.bar', { style: { 'margin-top': '.9em', 'flex-wrap': 'nowrap' } }, h('div.grow', name), soundBox))
	theme.quiet(true)
	const close = dialog({
		title: item ? `Change “${item.name}”` : o.title || 'New ' + ONE[kind], icon: 'image', wide: true, stay: true, body,
		buttons: [{ text: 'Cancel', kind: 'bare' }, { text: 'Save', kind: 'accent', icon: 'check', do: async () => {
			if (!image && !video) { toast('Pick a picture' + (o.pictures ? '' : ' or video') + ' first'); return false }
			const n = name.input.value.trim()
			if (!o.pictures && !n) { toast('Give it a name first'); name.input.focus(); return false }
			const c = whole ? { x: 0, y: 0, width: 1, height: 1, fit: true } : crop ? { ...crop, fit: false } : null
			if (o.save) { await o.save({ image, crop: c }); return }
			const moved = JSON.stringify(c) !== JSON.stringify(was)
			// the video is only made again when something about it is new
			const again = !item || dirty || video && (withSound && !item.audio && video.sound || moved && kind !== 'themes' && !fixed())
			const save = { kind, id: item?.id || null, name: n, sound: withSound, crop: c, offset, piece, start, end, image: again ? image : null, video: again ? video : null }
			media?.pause?.()
			store.job(call('lib_save', { item: save })).then(id => { toast(`${n} is saved`); o.done?.(id) }).catch(oops)
		} }],
		onclose: () => { over = true; media?.pause?.(); ro.disconnect(); cancelAnimationFrame(frame); theme.quiet(false) },
	})
	show()
	if (item) {
		if (item.video && !await needTools(false)) return close()
		busy('Opening it')
		try {
			const e = await store.job(call('lib_edit', { kind, id: item.id }), say)
			if (over) return
			const c = e.info.crop
			whole = !!c?.fit
			if (c && !c.fit) crop = { x: c.x, y: c.y, width: c.width, height: c.height }
			if (whole) { const f = segments([['fill', 'Fill'], ['whole', 'Whole picture']], 'whole', v => { whole = v === 'whole'; place() }); fit.replaceWith(f) }
			was = c ? { x: c.x, y: c.y, width: c.width, height: c.height, fit: !!c.fit } : null
			if (e.video) { video = e.video; playing = video.path; start = e.start; end = e.end; offset = e.offset; piece = e.piece } else image = e.image
		} catch (e) { oops(e) }
		show()
	} else if (o.file) /\.(png|jpe?g|bmp|webp|gif)$/i.test(o.file) ? openPicture(o.file) : openVideo(o.file)
}
