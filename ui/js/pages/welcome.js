// The first start: a few choices, and it is over.
import { h, icon, btn, dialog, call, toast, oops, toggle, row, rows, choose, many } from '../ui.js'
import * as store from '../store.js'
import * as look from '../look.js'
import { create } from '../play.js'

export async function welcome() {
	const withClient = store.instances.filter(i => i.client && !i.waiting && !i.missing)
	let from = withClient[0]?.id || '', settings = true, cosmetics = true
	const done = () => store.set({ welcomed: true })
	const bring = async () => {
		const i = store.instance(from)
		if (!i) return
		if (cosmetics) { const n = await call('import_cosmetics', { path: i.path }); if (n) toast(`${many(n, 'theme or item', 'themes and items')} of the wardrobe came over`) }
		// from now on the two belong together: what the instance has is what counts
		if (settings) { await call('inst_edit', { id: i.id, change: { share: { ...i.share, client: true, cosmetics }, savedFirst: false } }); await call('sync_now'); store.info.client = await call('client_get'); await look.fromClient(store.info.client); const t = store.client('menuTheme'); await store.items('themes', true); if (t && t !== 'vanilla') store.set({ theme: t }) }
	}
	dialog({
		title: 'Welcome to Competent Launcher', icon: 'sparkle', stay: true,
		body: [h('p.dim', { style: { 'margin-bottom': '1em' } }, store.info.modrinth || store.info.test ? 'Your instances of the Modrinth App are here already. New ones can have Competent Client from the start.' : 'Instances are made and managed here. The Modrinth App signs you in and starts the game, so it has to be installed.'),
			withClient.length ? rows(row('Your client', 'The instance your settings come from.', choose(withClient.map(i => [i.id, i.name, i.mc]), from, v => { from = v }, { label: 'Your client' })), row('Share its settings', 'The look comes to the launcher, and changes go both ways from now on.', toggle(true, v => { settings = v }, { label: 'Share settings' })), row('Themes and wardrobe', 'Capes, shields, skins, themes and wallpapers.', toggle(true, v => { cosmetics = v }, { label: 'Themes and wardrobe' }))) : null],
		buttons: [withClient.length ? { text: 'Not now', kind: 'bare' } : { text: 'Look around', kind: 'bare' }, withClient.length ? { text: 'Bring it over', kind: 'accent', icon: 'download', do: () => bring().catch(oops) } : { text: 'New instance', kind: 'accent', icon: 'plus', do: () => { setTimeout(() => create()) } }],
		onclose: done,
	})
}
