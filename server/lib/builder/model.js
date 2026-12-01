// The page-builder model: one JSON document per theme. It is the source of truth; the theme files are generated
// from it. This module only validates and normalizes; it never writes files.

/** Element types the builder can place on a page. */
export const ELEMENT_TYPES = [
  'heading', 'text', 'image', 'button', 'divider', 'spacer', 'list', 'html_text', 'badge',
  'site_title', 'menu', 'post_title', 'post_meta', 'post_content', 'post_image', 'post_loop', 'post_terms', 'comments', 'search_form',
];

/** Dynamic types that print content from the CMS. */
export const DYNAMIC_TYPES = ['site_title', 'menu', 'post_title', 'post_meta', 'post_content', 'post_image', 'post_loop', 'post_terms', 'comments', 'search_form'];

/** Section background variants. */
export const VARIANTS = ['light', 'dark', 'accent', 'muted', 'none'];

/** Page templates a model can describe. */
export const PAGES = ['front-page', 'page', 'single', 'archive', 'search', '404'];

/** Largest model we accept, in sections and in elements overall. */
export const LIMITS = { sections: 60, elements: 600, depth: 4, text: 5000 };

/** Keep a string, trimmed, at most n characters. */
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n).trim();

/** Only http(s), mailto, tel, site paths and anchors. */
/**
 * Only a web address or a file the CMS serves (uploads). Anything else is dropped.
 * @param {string} v Image address from the editor.
 * @returns {string} A safe address, or an empty string.
 */
export const mediaSrc = (v) => { const s = str(v, 500); return /^(https?:\/\/|\/(uploads|theme)\/[\w./-]+$)/i.test(s) ? s : ''; };

/** Only http(s), mailto, tel, site paths and anchors. */
export const safeUrl = (v) => { const s = str(v, 500); return /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(s) ? s : ''; };

/** A slug for theme ids and class names. */
export const slugify = (v) => str(v, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'theme';

/**
 * Normalize one element.
 * @param {object} el Raw element.
 * @returns {object|null} Clean element, or null when the type is unknown.
 */
function element(el) {
  if (!el || typeof el !== 'object' || !ELEMENT_TYPES.includes(el.type)) return null;
  const p = el.props && typeof el.props === 'object' ? el.props : {};
  const props = {
    text: str(p.text, LIMITS.text),
    level: [1, 2, 3].includes(Number(p.level)) ? Number(p.level) : 2,
    src: mediaSrc(p.src),
    mediaId: /^[a-z0-9-]{1,40}$/i.test(String(p.mediaId || '')) ? String(p.mediaId) : '',
    alt: str(p.alt, 200),
    href: safeUrl(p.href),
    url: safeUrl(p.url),
    label: str(p.label, 80),
    items: Array.isArray(p.items) ? p.items.slice(0, 30).map((x) => str(x, 200)).filter(Boolean) : [],
    query: ['latest', 'category', 'page'].includes(p.query) ? p.query : 'latest',
    slug: str(p.slug, 80),
    limit: Math.min(24, Math.max(1, Number(p.limit) || 3)),
    columns: [2, 3, 4].includes(Number(p.columns)) ? Number(p.columns) : 3,
    align: ['start', 'center', 'end'].includes(p.align) ? p.align : 'start',
    size: ['sm', 'md', 'lg'].includes(p.size) ? p.size : 'md',
    show_image: p.show_image !== false,
    show_excerpt: p.show_excerpt !== false,
  };
  return { type: el.type, props };
}

/**
 * Normalize a column: a list of elements.
 * @param {object} col Raw column.
 * @returns {{elements:object[]}} Clean column.
 */
function column(col) {
  const list = Array.isArray(col) ? col.slice(0, 30) : Array.isArray(col?.elements) ? col.elements.slice(0, 30) : [];
  return { elements: list.map(element).filter(Boolean) };
}

/**
 * Normalize one section: a row of columns with a variant and padding.
 * @param {object} sec Raw section.
 * @returns {object} Clean section.
 */
function section(sec) {
  const cols = Array.isArray(sec?.cols) && sec.cols.length ? sec.cols.slice(0, 4) : [{ elements: [] }];
  return {
    id: slugify(sec?.id || 'section'),
    label: str(sec?.label, 60),
    variant: VARIANTS.includes(sec?.variant) ? sec.variant : 'light',
    pad: ['none', 'sm', 'md', 'lg'].includes(sec?.pad) ? sec.pad : 'md',
    cols: cols.map(column),
  };
}

/**
 * Normalize a whole model. Unknown or broken parts are dropped, never trusted.
 * @param {object} raw Model from the editor.
 * @returns {object} Clean model ready for the generator.
 */
export function normalize(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const tokens = m.tokens && typeof m.tokens === 'object' ? m.tokens : {};
    /** Keep only a hex color. */
  const color = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(String(v || '')) ? String(v) : d);
    /** A hex color, or the default. */
  const font = (v, d) => ['system-ui, sans-serif', 'Georgia, serif', 'Tahoma, sans-serif'].includes(v) ? v : d;
  const pages = {};
  let count = 0;
  for (const key of PAGES) {
    const list = Array.isArray(m.pages?.[key]) ? m.pages[key] : [];
    pages[key] = list.slice(0, LIMITS.sections).map(section).filter((s) => { const n = s.cols.reduce((a, c) => a + c.elements.length, 0); count += n; return count <= LIMITS.elements; });
  }
  const menus = { primary: 'Main menu', footer: 'Footer menu' };
  return {
    version: 1,
    name: str(m.name, 60) || 'My theme',
    slug: slugify(m.slug || m.name || 'theme'),
    description: str(m.description, 200) || 'Theme built with the Basata page builder.',
    tokens: {
      accent: color(tokens.accent, '#0b7a5b'),
      dark: color(tokens.dark, '#12222b'),
      light: color(tokens.light, '#ffffff'),
      text: color(tokens.text, '#222222'),
      muted: color(tokens.muted, '#6b7780'),
      radius: ['none', 'sm', 'md', 'lg'].includes(tokens.radius) ? tokens.radius : 'md',
      font: font(tokens.font, 'system-ui, sans-serif'),
    },
    menus,
    fields: Array.isArray(m.fields) ? m.fields.slice(0, 20).map((f) => ({ key: slugify(f?.key).replace(/-/g, '_'), label: str(f?.label, 60), type: ['text', 'textarea', 'image', 'url'].includes(f?.type) ? f.type : 'text' })).filter((f) => f.key) : [],
    pages,
    header: Array.isArray(m.header) ? m.header.slice(0, 4).map(section) : [],
    footer: Array.isArray(m.footer) ? m.footer.slice(0, 4).map(section) : [],
  };
}
