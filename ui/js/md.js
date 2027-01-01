// The text of Modrinth pages: Markdown with a little HTML, drawn without ever using it as HTML.
import { h, call } from './ui.js'

const PICTURE = /^https:\/\/(cdn|cdn-raw)\.modrinth\.com\//
const link = (href, ...kids) => /^https?:\/\//.test(href) ? h('a', { onclick: e => { e.preventDefault(); call('open_url', { url: href }) }, hint: href }, ...kids) : h('span', ...kids)
const img = (url, alt) => PICTURE.test(url) ? h('img', { src: url, alt, loading: 'lazy' }) : alt ? h('span', alt) : null

/** **bold**, *italic*, `code`, [text](link), ![alt](picture) */
function inline(s) {
	const out = []
	const re = /(!?)\[((?:[^[\]]|!?\[[^\]]*\](?:\([^)]*\))?)*)\]\(\s*<?([^\s)>]+)>?[^)]*\)|(\*\*|__)(.+?)\4|(?<![\w*])([*_])(?=\S)(.+?)(?<=\S)\6(?![\w*])|`([^`]+)`|~~(.+?)~~|(https?:\/\/[^\s<>)\]]+)/g
	let at = 0, m
	while (m = re.exec(s)) {
		if (m.index > at) out.push(text(s.slice(at, m.index)))
		if (m[3]) out.push(m[1] ? img(m[3], m[2]) : link(m[3], ...inline(m[2])))
		else if (m[5]) out.push(h('b', ...inline(m[5])))
		else if (m[7]) out.push(h('i', ...inline(m[7])))
		else if (m[8]) out.push(h('code', m[8]))
		else if (m[9]) out.push(h('s', ...inline(m[9])))
		else out.push(link(m[10], m[10]))
		at = re.lastIndex
	}
	if (at < s.length) out.push(text(s.slice(at)))
	return out.filter(Boolean)
}
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', apos: "'", ndash: '–', mdash: '—', hellip: '…', copy: '©' }
const text = s => s.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (x, n) => n[0] === '#' ? String.fromCodePoint(Math.min(0x10FFFF, +(n[1].toLowerCase() === 'x' ? '0' + n.slice(1) : n.slice(1))) || 32) : NAMES[n.toLowerCase()] ?? x).replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1')

/** The HTML that pages use becomes Markdown first; other tags are left out. */
const plain = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
	.replace(/<img\b[^>]*?src\s*=\s*["']([^"']+)["'][^>]*>/gi, (x, u) => `![${/alt\s*=\s*["']([^"']*)/i.exec(x)?.[1] || ''}](${u})`)
	.replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (x, u, t) => `[${t.trim().replace(/\s*\n\s*/g, ' ')}](${u})`)
	.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (x, n, t) => `\n${'#'.repeat(n)} ${t.trim()}\n`).replace(/<li\b[^>]*>/gi, '\n- ').replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, '\n**$1**\n').replace(/<(b|strong)>([\s\S]*?)<\/\1>/gi, '**$2**').replace(/<(i|em)>([\s\S]*?)<\/\1>/gi, '*$2*').replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`').replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(p|div|center|ul|ol|li|details|table|tr|blockquote)\b[^>]*>/gi, '\n').replace(/<\/?[a-z][^>\n]*>/gi, '')

export function markdown(s) {
	const lines = plain(String(s || '').slice(0, 200000)).split(/\r?\n/), out = []
	let para = [], list = null
	const end = () => { if (para.length) { out.push(h('p', ...para.flatMap((l, i) => i ? [h('br'), ...inline(l)] : inline(l)))); para = [] } list = null }
	for (let i = 0; i < lines.length; i++) {
		const l = lines[i], t = l.trim()
		if (/^(```|~~~)/.test(t)) { end(); const code = []; while (++i < lines.length && !lines[i].trim().startsWith(t.slice(0, 3))) code.push(lines[i]); out.push(h('pre', code.join('\n'))); continue }
		if (!t) { end(); continue }
		const head = /^(#{1,6})\s+(.*?)#*$/.exec(t), item = /^([-*+]|\d+[.)])\s+(.*)/.exec(t)
		if (head) { end(); out.push(h('h3', ...inline(head[2]))) }
		else if (/^([-*_])(\s*\1){2,}$/.test(t)) end()
		else if (item) {
			if (para.length) end()
			if (!list) { list = h(/\d/.test(item[1]) ? 'ol' : 'ul'); out.push(list) }
			const li = h('li', ...inline(item[2]))
			if (/^(\s{2,}|\t)/.test(l)) li.style.marginLeft = '1.2em'
			list.append(li)
		}
		else if (t.startsWith('>')) { end(); out.push(h('blockquote', ...inline(t.replace(/^>\s?/, '')))) }
		else if (/^\|?[\s:|-]+\|[\s:|-]*$/.test(t)) continue
		else if (t.startsWith('|')) { end(); out.push(h('p', ...inline(t.replace(/^\||\|$/g, '').split('|').map(x => x.trim()).filter(Boolean).join('  ·  ')))) }
		else if (list && /^\s/.test(l)) list.lastChild.append(' ', ...inline(t))
		else { list = null; para.push(t) }
	}
	end()
	return h('div.body', ...out)
}
