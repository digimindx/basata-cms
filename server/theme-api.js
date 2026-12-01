// The Basata theme API: one object ("basata") that theme code calls. Templates get the same data as tags,
// and an advanced theme.js receives this object in its hooks. It only reads public data.
import { esc } from './lib/util.js';
import { safe } from './lib/template.js';
import { isPublic, postPath } from './content.js';

/**
 * Build the theme API for one request.
 * @param {import('./templating.js').Templating} tpl The templating helper.
 * @param {object} info Site info of this request.
 * @param {object} data The data the template will see (site, theme settings, menus...).
 * @param {object} env Request facts: path.
 * @returns {object} A frozen object with read-only methods.
 */
export function makeThemeApi(tpl, info, data, env) {
  const store = tpl.site.store;
  const themes = tpl.site.app.themes;
  const themeId = tpl.themeId;
  /** Clamp a limit to 1..100 (default 10). */
  const lim = (n) => Math.min(100, Math.max(1, Number(n) || 10));
  /** Find a public post or page by id or slug. */
  const find = (ref, type) => store.find('posts', (x) => (!type || x.type === type) && (x.id === ref || x.slug === ref) && isPublic(x) && !x.passwordHash);
  /** Turn a menu item list into HTML with the classes the theme asks for. */
  const html = (items, o) => `<ul${o.ulClass ? ` class="${esc(o.ulClass)}"` : ''}>${items.map((i) => {
    const kids = i.children && i.children.length ? `<ul${o.subClass ? ` class="${esc(o.subClass)}"` : ''}>${i.children.map((c) => `<li${o.liClass ? ` class="${esc(o.liClass)}"` : ''}><a${o.aClass ? ` class="${esc(o.aClass)}"` : ''} href="${esc(c.url)}">${esc(c.label)}</a></li>`).join('')}</ul>` : '';
    const cls = [o.liClass, i.current ? o.currentClass : ''].filter(Boolean).join(' ');
    return `<li${cls ? ` class="${esc(cls)}"` : ''}><a${o.aClass ? ` class="${esc(o.aClass)}"` : ''} href="${esc(i.url)}"${i.current ? ' aria-current="page"' : ''}>${esc(i.label)}</a>${kids}</li>`;
  }).join('')}</ul>`;
  const api = {
    /** Site facts: title, tagline, url, lang, dir, year, footer_text. */
    site: Object.freeze({ ...data.site }),
    /** Values of the theme settings (colors, fonts). */
    settings: Object.freeze({ ...data.theme }),
    /** The current request path. */
    path: env.path,
    /** The page or post being shown, or null on lists. */
    get page() { return data.post || data.page || null; },
    /** Title for the browser tab. */
    get pageTitle() { return data.page_title; },
    /** Menu items of a location (primary, footer...). */
    menu: (name = 'primary') => (data.menu[String(name)] || []).map((i) => ({ ...i })),
    /** Menu as safe HTML. Options: ulClass, liClass, aClass, currentClass, subClass. */
    renderMenu: (name = 'primary', o = {}) => safe(html(data.menu[String(name)] || [], o || {})),
    /** One public post or page by id or slug (null when missing or protected). */
    getPost: (ref) => { const p = find(String(ref)); return p ? tpl.postObject(p, info, { full: true }) : null; },
    /** Public posts: { limit, category, tag, page, exclude }. */
    posts: (p = {}) => tpl.query('posts', { ...p, limit: lim(p.limit) }, info),
    /** Public pages: { parent, limit }. */
    pages: (p = {}) => tpl.query('pages', { ...p, limit: lim(p.limit) }, info),
    /** A custom field of a post object ("" when it has none). */
    field: (post, key) => (post && post.field && Object.hasOwn(post.field, key) ? post.field[key] : ''),
    /** Url of a file in the theme assets folder. */
    asset: (file) => themes.assetUrl(themeId, String(file)),
    /** HTML-escape text. */
    escape: (s) => esc(String(s ?? '')),
    /** Mark HTML you built yourself as safe to print (use only for markup you control). */
    html: (s) => safe(String(s ?? '')),
    /** Url of a post by id or slug ("" when missing). */
    url: (ref) => { const p = find(String(ref)); return p ? postPath(store, p) : ''; },
  };
  return Object.freeze(api);
}
