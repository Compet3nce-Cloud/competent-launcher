// Sounds of buttons, made by the computer itself: nothing to load, nothing of Minecraft's.
// [kind of wave, Hz at the start, Hz at the end, seconds, loudness] per tone; 'noise' is a short rustle.
export const SOUNDS = {
	bell: { name: 'Bell', tones: [['sine', 1175, 1175, .35, .3], ['sine', 2350, 2350, .2, .1]] },
	bubble: { name: 'Bubble', tones: [['sine', 320, 760, .09, .5]] },
	chime: { name: 'Chime', tones: [['sine', 784, 784, .16, .3], ['triangle', 1568, 1568, .3, .12], ['sine', 1175, 1175, .4, .14]] },
	click: { name: 'Click', tones: [['triangle', 1900, 900, .025, .5], ['noise', 3200, 0, .012, .35]] },
	coin: { name: 'Coin', tones: [['square', 988, 1319, .07, .12], ['square', 1319, 1319, .22, .08]] },
	deep: { name: 'Deep', tones: [['sine', 170, 90, .1, .8]] },
	drop: { name: 'Drop', tones: [['sine', 900, 380, .1, .45]] },
	drum: { name: 'Drum', tones: [['sine', 220, 55, .14, .9], ['noise', 500, 0, .04, .3]] },
	glass: { name: 'Glass', tones: [['sine', 2093, 2093, .22, .22], ['sine', 3136, 3136, .14, .12]] },
	laser: { name: 'Laser', tones: [['sawtooth', 1500, 180, .12, .14]] },
	none: { name: 'None', tones: [] },
	pop: { name: 'Pop', tones: [['sine', 240, 90, .045, .9], ['noise', 1800, 0, .01, .4]] },
	retro: { name: 'Retro', tones: [['square', 440, 660, .06, .16]] },
	soft: { name: 'Soft', tones: [['sine', 560, 480, .05, .4]] },
	swish: { name: 'Swish', tones: [['noise', 1400, 0, .09, .4]] },
	tick: { name: 'Tick', tones: [['square', 2600, 2200, .008, .22]] },
	typewriter: { name: 'Typewriter', tones: [['noise', 4200, 0, .018, .7], ['square', 260, 150, .012, .25]] },
	up: { name: 'Up', tones: [['triangle', 520, 780, .08, .45]] },
	whistle: { name: 'Whistle', tones: [['sine', 1400, 2100, .13, .2]] },
	wood: { name: 'Wood', tones: [['triangle', 420, 260, .05, .8], ['noise', 900, 0, .02, .5]] },
}
export const USES = { click: 'Click', hover: 'Under the mouse', message: 'Message', off: 'Switch off', on: 'Switch on', page: 'Opening a page', slider: 'Slider', start: 'Starting a game' }
const STANDARD = { click: 'click', hover: 'none', on: 'up', off: 'drop', slider: 'none', message: 'none', page: 'none', start: 'none' }

let now = { ...STANDARD }, volume = 1, pitch = 1, ctx, noise, last = {}

export const standard = use => STANDARD[use]
export function setup(look) {
	for (const k in STANDARD) now[k] = look['sound.' + k] || STANDARD[k]
	volume = (look['sound.volume'] ?? 60) / 100
	pitch = (look['sound.pitch'] ?? 100) / 100
}

export function play(use, sound) {
	const s = SOUNDS[sound || now[use]]
	if (!s || !s.tones.length || !volume) return
	const t0 = performance.now()
	// moving a slider or the mouse quickly must not become a buzz
	if (t0 - (last[use] || 0) < (use === 'slider' ? 55 : 35)) return
	last[use] = t0
	try {
		ctx ||= new AudioContext({ latencyHint: 'interactive' })
		if (ctx.state === 'suspended') ctx.resume()
		clearTimeout(ctx.rest)
		// the sound card sleeps again when nothing was heard for a while
		ctx.rest = setTimeout(() => ctx.suspend(), 4000)
		for (const [kind, from, to, len, loud] of s.tones) {
			const g = ctx.createGain(), t = ctx.currentTime + .002
			g.gain.setValueAtTime(loud * volume * .5, t)
			g.gain.exponentialRampToValueAtTime(.0008, t + len)
			let o
			if (kind === 'noise') {
				if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate / 5, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
				o = ctx.createBufferSource()
				o.buffer = noise
				const f = ctx.createBiquadFilter()
				f.type = 'bandpass'
				f.frequency.value = from * pitch
				o.connect(f).connect(g)
			} else {
				o = ctx.createOscillator()
				o.type = kind
				o.frequency.setValueAtTime(from * pitch, t)
				o.frequency.exponentialRampToValueAtTime(to * pitch, t + len)
				o.connect(g)
			}
			g.connect(ctx.destination)
			o.start(t)
			o.stop(t + len + .01)
		}
	} catch { /* a computer without sound */ }
}
