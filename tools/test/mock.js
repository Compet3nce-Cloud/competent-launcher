(() => {
const P = n => '/pics/' + n, now = Date.now(), H = 3600e3
const share = { client: true, configs: true, cosmetics: true, vanilla: true }
const inst = (id, name, mc, loader, o = {}) => ({ id, name, ownName: '', path: 'C:\\x\\' + id, made: true, mc, loader, loaderVersion: '0.18.4', icon: null, iconTime: 1, group: '', notes: '', favorite: false, share: { ...share }, vanillaLook: false, backup: false, created: now - 90 * H, lastPlayed: 0, played: 0, launches: 0, client: null, waiting: false, stage: 'installed', missing: false, project: null, packVersion: null, state: 'stopped', busy: false, ...o })
const S = window.MOCK = {
	instances: [
		inst('competent', 'Competent 26.2', '26.2', 'fabric', { client: { file: 'competent-client-1.14.13.jar', version: '1.14.13', on: true }, favorite: true, lastPlayed: now - 2 * H, played: 41 * H, icon: P('icon0.png') }),
		inst('pvp', 'PvP 1.21.11', '1.21.11', 'fabric', { client: { file: 'x', version: '1.14.13', on: true }, lastPlayed: now - 30 * H, played: 12 * H, icon: P('icon1.png'), state: 'running' }),
		inst('fab', 'Fabulously Optimized', '1.21.11', 'fabric', { lastPlayed: now - 200 * H, played: 3 * H, icon: P('icon2.png'), group: 'Modpacks' }),
		inst('create', 'Create: Astral', '1.20.1', 'forge', { group: 'Modpacks', icon: P('icon3.png') }), inst('van', 'Vanilla snapshots', '26.3-snapshot-2', 'vanilla', { lastPlayed: now - 900 * H }), inst('neo', 'New world', '26.2', 'neoforge', { waiting: true }),
	],
	settings: { welcomed: true, theme: 'dusk', themeVolume: 0 }, client: { menuTheme: 'dusk', capeChoice: 'custom/ruby', 'shields.shield': 'custom/moon', 'fps.enabled': 'true', 'zoom.enabled': 'true' },
	lib: {
		themes: [{ kind: 'themes', id: 'dusk', name: 'Dusk', video: false, source: P('dusk.png'), crop: null, time: 1 }, { kind: 'themes', id: 'sea', name: 'Deep sea', video: true, audio: 'x', sound: true, source: P('sea.png'), crop: null, time: 1 }],
		capes: [{ kind: 'capes', id: 'ruby', name: 'Ruby', video: false, source: P('red.png'), crop: null, time: 1 }], shields: [{ kind: 'shields', id: 'moon', name: 'Moon', video: false, source: P('blue.png'), crop: null, time: 1 }],
		skins: [{ kind: 'skins', id: 'me', name: 'Hoodie', slim: false, source: '/img/skin.png', time: 1 }], wallpapers: [{ kind: 'wallpapers', id: 'sea', name: 'Sea', video: false, source: P('sea.png'), crop: null, time: 1 }],
	},
	calls: [], next: 50,
	later: r => { const id = S.next++; setTimeout(() => S.emit('task', { id, kind: 'x', title: 'Mods', status: 'Trying Sodium 0.7.3', progress: null, done: false }), 20); setTimeout(() => S.emit('task', { id, done: true, result: r }), S.slow || 120); return id },
}
const hits = ['Sodium', 'Iris Shaders', 'Lithium', 'Mod Menu', 'Entity Culling', 'FerriteCore', 'Xaero’s Minimap', 'Simple Voice Chat', 'Fabulously Optimized', 'Continuity', 'Cobblemon', 'Distant Horizons'].map((t, i) => ({ project_id: 'p' + i, slug: 's' + i, title: t, author: 'author' + i, description: 'What it does in a line or two: the fastest and most compatible rendering optimization for the game, now with more words to see how they wrap.', icon_url: P(`icon${i % 6}.png`), downloads: 9 ** (9 - i % 6) + i, display_categories: ['fabric', 'optimization', 'utility'] }))
const body = `# Sodium\n\nSodium is a **powerful** rendering engine, which *greatly* improves frame rates. See [the wiki](https://example.org).\n\n## Features\n- Fast\n- Small \`code\`\n\n<details><summary>More</summary>Hidden <b>words</b></details>\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<script>alert(1)</script><img src="x" onerror="alert(1)">`
const mc = [['26.3-snapshot-2', 'snapshot'], ['26.2', 'release'], ['26.1', 'release'], ['1.21.11', 'release'], ['1.21.10', 'release'], ['1.20.1', 'release'], ['1.8.9', 'release']].map(([id, kind]) => ({ id, kind }))
const C = {
	start_info: () => ({ version: '1.0.0', settings: S.settings, client: S.client, modrinth: true, modrinthUsed: true, tasks: [], update: null, windows: true, folder: 'C:\\Users\\me\\AppData\\Roaming\\CompetentLauncher', test: true }),
	settings_patch: () => null, window_ready: () => null, tasks: () => [], inst_list: () => S.instances, client_get: () => S.client, client_set: () => null,
	lib_list: ({ kind }) => S.lib[kind], lib_thumb: ({ kind, id }) => S.lib[kind].find(x => x.id === id).source, lib_still: ({ kind, id }) => S.lib[kind].find(x => x.id === id).source, lib_preview: ({ kind }) => { if (kind === 'themes') throw 'no ffmpeg'; return S.later(P('cape.mp4')) },
	client_versions: () => ['26.2', '1.21.11'], client_release: () => ({ version: '1.14.13' }), minecraft_versions: () => mc, loader_versions: ({ loader }) => loader === 'forge' ? [] : [['0.18.4', true], ['0.18.3', true]],
	content_list: ({ kind }) => kind === 'mod' ? ['Competent Client', 'Fabric API', 'Iris', 'Lithium', 'Sodium'].map((n, i) => ({ file: n + '.jar', name: n, version: '1.' + i, description: 'A mod that does things', icon: i % 2 ? P(`icon${i}.png`) : null, on: i !== 3, size: 1.3e6 * (i + 1), time: 1, sha1: 'h' + i })) : [],
	content_updates: () => [{ file: 'Sodium.jar', name: 'Sodium', from: '1.4', to: '1.9', version: { id: 'v', version_number: '1.9' } }], mods_check: () => S.bad || [], mods_plan: ({ update }) => S.later({ changes: [{ what: 'off', name: 'Old Zoom', from: '1.0', to: '', file: 'z.jar' }, { what: 'add', name: 'Cloth Config', from: '', to: '21.11.0', file: null }, { what: 'version', name: 'Sodium', from: '0.8.1', to: '0.7.3', file: 's.jar' }].slice(update ? 1 : 0), left: [] }), mods_apply: () => S.later(2), update_install: () => null, task_stop: () => null, content_projects: () => ({ h4: { id: 'v', project_id: 'p0' } }), projects: () => [{ id: 'p0', slug: 's0', title: 'Sodium', description: 'x', icon_url: P('icon2.png') }],
	worlds: () => [{ folder: 'New World', name: 'New World', played: now - 5 * H, mode: 'Survival', version: '26.2', icon: null }, { folder: 'sky', name: 'Skyblock', played: now - 50 * H, mode: 'Hardcore', version: '26.2', icon: P('icon4.png') }],
	servers: () => [{ index: 0, name: 'Hypixel', address: 'mc.hypixel.net', icon: null }, { index: 1, name: 'Mine', address: 'localhost', icon: P('icon5.png') }], server_ping: ({ address }) => { if (address === 'localhost') throw 'x'; return { online: 41234, max: 200000, ms: 31, motd: '§aHypixel Network §c[1.8-26.2]' } },
	logs: () => [{ file: 'logs/latest.log', time: now, size: 1000 }], log_read: () => Array.from({ length: 80 }, (x, i) => `[12:00:${String(i % 60).padStart(2, 0)}] [Render thread/${i % 17 === 5 ? 'WARN' : i % 23 === 7 ? 'ERROR' : 'INFO'}]: Line number ${i} of the log`).join('\n'),
	import_sources: () => [{ kind: 'Prism Launcher', name: 'All the Mods', path: 'C:\\p\\atm', mc: '1.21.1', loader: 'neoforge' }, { kind: 'Modrinth App', name: 'Competent 26.2', path: 'C:\\x\\competent', mc: '26.2', loader: 'fabric', icon: P('icon0.png') }], import_look: ({ path }) => ({ path, name: 'x', mc: '1.21.1', loader: 'neoforge', sizes: { client: { files: 3, size: 4e6 }, mods: { files: 120, size: 3e8 }, saves: { files: 999, size: 2e9 }, vanilla: { files: 1, size: 4000 } } }),
	search: ({ query }) => ({ hits: query.text === 'zzz' ? [] : hits, total_hits: query.text === 'zzz' ? 0 : 12 }), categories: () => [{ name: 'optimization', project_type: 'mod' }, { name: 'adventure', project_type: 'modpack' }],
	project: ({ id }) => ({ id: 'p0', slug: 's0', title: 'Sodium', description: 'The fastest rendering engine', body, project_type: 'mod', loaders: ['fabric'], icon_url: P('icon2.png'), downloads: 9e7, followers: 31000, updated: new Date(now - 99 * H).toISOString(), categories: ['optimization'], gallery: [{ url: P('dusk.png'), title: 'Hills', ordering: 0 }], source_url: 'https://example.org' }),
	project_versions: () => [{ id: 'v1', name: 'Sodium 0.8', version_number: '0.8', version_type: 'release', loaders: ['fabric'], game_versions: ['26.1', '26.2'], date_published: new Date(now - 99 * H).toISOString(), downloads: 12345 }],
	media_list: ({ kind }) => kind === 'replays' ? [{ id: 'pvp', instance: 'PvP', file: 'a.ccreplay', name: 'Duel', path: 'a', time: now - H, seconds: 312, size: 1e7, where: 'Hypixel' }] : Array.from({ length: 9 }, (x, i) => ({ id: 'pvp', instance: 'PvP 1.21.11', file: `shot${i}.png`, path: P(i % 2 ? 'dusk.png' : 'sea.png'), time: now - i * 9 * H, size: 1e6 })), media_small: ({ path }) => path,
	saved_list: () => [{ part: 'client', title: 'Client settings', time: now - H, from: 'PvP 1.21.11', files: 14, size: 50000, copies: [now - 30 * H, now - 60 * H] }, { part: 'vanilla', title: 'Minecraft settings', time: now - H, from: 'the launcher', files: 1, size: 5000, copies: [] }],
	tools: () => ({ video: true, youtube: true }), pick: ({ kind }) => S.pick?.[kind] || [], inst_play: ({ anyway }) => S.later(S.bad && !anyway ? { misfit: S.bad } : null), skin_slim: () => false, lib_gather: () => null, account_look: () => ({ name: 'Tester', skin: P('myskin.png'), slim: true, cape: P('mycape.png') }), vanilla_apply: () => [], look_save: () => 'window-abc', look_picture: () => ({ file: P('sea.png'), width: 1600 }),
}
const ears = {}
S.emit = (e, p) => { for (const f of ears[e] || []) f({ payload: p }) }
window.__TAURI__ = {
	core: { invoke: async (cmd, args = {}) => { S.calls.push([cmd, JSON.parse(JSON.stringify(args))]); await new Promise(r => setTimeout(r, 2)); if (!C[cmd]) { console.warn('no mock: ' + cmd); return null } return structuredClone(C[cmd](args)) }, convertFileSrc: p => p },
	event: { listen: async (e, f) => { (ears[e] ||= []).push(f); return () => {} } },
	window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {} }) },
}
})()
