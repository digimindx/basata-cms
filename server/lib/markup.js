// Turns stored content (blocks) into safe HTML. Everything is escaped first, so content cannot inject scripts.
import { esc, safeUrl } from './util.js';

/**
 * Render inline text: **bold**, *italic*, `code`, [link](url) and line breaks. Input is escaped first.
 * @param {string} text Raw text typed by the author.
 * @returns {string} Safe HTML.
 */
export function inline(text) {
  let s = esc(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const raw = url.replace(/&amp;/g, '&');
    const ext = /^https?:/i.test(raw) ? ' rel="noopener noreferrer" target="_blank"' : '';
    return `<a href="${esc(safeUrl(raw))}"${ext}>${label}</a>`;
  });
  return s.replace(/\n/g, '<br>');
}

/**
 * Extract a YouTube video id from a url, or null. Only YouTube is allowed for embeds.
 * @param {string} url The video link.
 * @returns {string|null} The 11-character id.
 */
export function youtubeId(url) {
  const m = String(url || '').match(/^https:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

/**
 * Render a list of blocks to HTML.
 * @param {Array<object>} blocks Blocks such as {type:"paragraph",text:"..."}.
 * @param {{media:(id:string)=>object|undefined, filter?:(html:string, block:object)=>string}} ctx Lookup for media and an optional per-block filter (used by plugins).
 * @returns {string} Safe HTML.
 */
export function renderBlocks(blocks, ctx) {
  return (blocks || []).map((b) => {
    const html = renderBlock(b, ctx);
    return ctx.filter ? ctx.filter(html, b) : html;
  }).join('\n');
}

/**
 * Render one block.
 * @param {object} b The block.
 * @param {object} ctx Same context as renderBlocks.
 * @returns {string} Safe HTML for the block (empty for unknown types).
 */
export function renderBlock(b, ctx) {
  switch (b.type) {
    case 'paragraph':
      return `<p>${inline(b.text)}</p>`;
    case 'heading': {
      const lvl = [2, 3, 4].includes(Number(b.level)) ? Number(b.level) : 2;
      return `<h${lvl}>${inline(b.text)}</h${lvl}>`;
    }
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<${tag}>${(b.items || []).map((i) => `<li>${inline(i)}</li>`).join('')}</${tag}>`;
    }
    case 'quote':
      return `<blockquote><p>${inline(b.text)}</p>${b.cite ? `<cite>${esc(b.cite)}</cite>` : ''}</blockquote>`;
    case 'code':
      return `<pre><code>${esc(b.text)}</code></pre>`;
    case 'divider':
      return '<hr>';
    case 'button':
      return `<p class="block-button"><a class="button" href="${esc(safeUrl(b.url))}">${esc(b.text)}</a></p>`;
    case 'image': {
      const m = ctx.media(b.mediaId);
      if (!m) return '';
      const cap = b.caption ? `<figcaption>${inline(b.caption)}</figcaption>` : '';
      return `<figure class="block-image"><img src="/uploads/${esc(m.file)}" alt="${esc(b.alt ?? m.alt ?? '')}" loading="lazy">${cap}</figure>`;
    }
    case 'gallery': {
      const items = (b.mediaIds || []).map((id) => ctx.media(id)).filter(Boolean);
      return `<div class="block-gallery">${items.map((m) => `<a href="/uploads/${esc(m.file)}"><img src="/uploads/${esc(m.file)}" alt="${esc(m.alt || '')}" loading="lazy"></a>`).join('')}</div>`;
    }
    case 'video': {
      const yt = youtubeId(b.url);
      if (yt) return `<div class="block-video"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" allowfullscreen loading="lazy" title="video"></iframe></div>`;
      const m = ctx.media(b.mediaId);
      return m ? `<div class="block-video"><video controls preload="metadata" src="/uploads/${esc(m.file)}"></video></div>` : '';
    }
    case 'audio': {
      const m = ctx.media(b.mediaId);
      return m ? `<p><audio controls preload="metadata" src="/uploads/${esc(m.file)}"></audio></p>` : '';
    }
    default:
      return '';
  }
}

/**
 * Get the plain text of blocks (for search, excerpts and reading time).
 * @param {Array<object>} blocks The blocks.
 * @returns {string} Text only.
 */
export function blocksToText(blocks) {
  return (blocks || []).map((b) => [b.text, b.caption, b.cite, ...(b.items || [])].filter(Boolean).join(' ')).join('\n');
}

/**
 * Check and clean blocks coming from the browser: keep only known types and known fields, cap sizes.
 * @param {*} blocks Untrusted input.
 * @returns {Array<object>} Clean blocks.
 */
export function sanitizeBlocks(blocks) {
  if (!Array.isArray(blocks)) return [];
  /** Turn any value into a string cut to n characters. */
  const str = (v, n = 20000) => String(v ?? '').slice(0, n);
  const out = [];
  for (const b of blocks.slice(0, 500)) {
    if (!b || typeof b !== 'object') continue;
    switch (b.type) {
      case 'paragraph': case 'code': out.push({ type: b.type, text: str(b.text) }); break;
      case 'heading': out.push({ type: 'heading', text: str(b.text, 500), level: [2, 3, 4].includes(Number(b.level)) ? Number(b.level) : 2 }); break;
      case 'quote': out.push({ type: 'quote', text: str(b.text), cite: str(b.cite, 200) }); break;
      case 'list': out.push({ type: 'list', ordered: !!b.ordered, items: (Array.isArray(b.items) ? b.items : []).slice(0, 200).map((i) => str(i, 1000)) }); break;
      case 'divider': out.push({ type: 'divider' }); break;
      case 'button': out.push({ type: 'button', text: str(b.text, 100), url: str(b.url, 2000) }); break;
      case 'image': out.push({ type: 'image', mediaId: str(b.mediaId, 40), alt: b.alt == null ? undefined : str(b.alt, 300), caption: str(b.caption, 500) }); break;
      case 'gallery': out.push({ type: 'gallery', mediaIds: (Array.isArray(b.mediaIds) ? b.mediaIds : []).slice(0, 60).map((i) => str(i, 40)) }); break;
      case 'video': out.push({ type: 'video', mediaId: str(b.mediaId, 40), url: str(b.url, 500) }); break;
      case 'audio': out.push({ type: 'audio', mediaId: str(b.mediaId, 40) }); break;
      default: break;
    }
  }
  return out;
}
