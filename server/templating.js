// Template themes: picks the template file for each kind of page (a WordPress-like hierarchy), builds the values
// a template may print, and renders it with the logic-less engine in lib/template.js.
import { esc } from './lib/util.js';
import { render, safe, TemplateError } from './lib/template.js';
import { commentsHtml, lockHtml } from './lib/ui-blocks.js';
import { makeThemeApi } from './theme-api.js';
import { publicPosts, postPath, postsOfPage } from './content.js';

/**
 * Only allow safe link schemes in url fields.
 * @param {string} v Value from a field.
 * @returns {string} The url, or an empty string.
 */
function okUrl(v) {
  const s = String(v || '').trim();
  return /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(s) ? s : '';
}

/** Builds template data and renders pages for template themes. */
export class Templating {
  /** @param {import('./site.js').Site} site The public site. */
  constructor(site) { this.site = site; }

  /** @returns {string} Id of the active theme. */
  get themeId() { return this.site.previewTheme || this.site.store.setting('theme', 'classic'); }

  /** @returns {boolean} True when the active theme uses template files. */
  active() { return this.site.app.themes.isTemplateTheme(this.themeId); }

  /**
   * Custom field values of a post or page, with images turned into urls and urls checked.
   * @param {object} post The stored post.
   * @returns {Record<string,string>} Values by key (plain text, escaped when printed).
   */
  fields(post) {
    const info = this.site.app.themes.editorInfo(this.themeId);
    const out = {};
    for (const [k, v] of Object.entries(post.fields || {})) {
      const def = info.fields.find((f) => f.key === k);
      let val = String(v ?? '');
      if (def?.type === 'image') { const m = this.site.store.get('media', val); val = m ? `/uploads/${m.file}` : ''; }
      else if (def?.type === 'url') val = okUrl(val);
      out[k] = val;
    }
    for (const f of info.fields) if (!(f.key in out)) out[f.key] = '';
    return out;
  }

  /**
   * The object a template sees for one post or page.
   * @param {object} post The stored post.
   * @param {object} site Site info.
   * @param {{full?:boolean, unlocked?:boolean}} [opt] full = include the body html.
   * @returns {object} Values for the template.
   */
  postObject(post, site, opt = {}) {
    const s = this.site.store;
    const unlocked = opt.unlocked !== false && !post.passwordHash ? true : !!opt.unlocked;
    const d = this.site.postData(post, site, unlocked);
    /** Turn term ids into name, slug and url objects. */
    const termList = (ids) => (ids || []).map((id) => s.get('terms', id)).filter(Boolean).map((t) => ({ name: t.name, slug: t.slug, url: `/${t.kind}/${encodeURIComponent(t.slug)}` }));
    const parent = post.parentId ? s.get('posts', post.parentId) : null;
    const attached = post.pageId ? s.get('posts', post.pageId) : null;
    return {
      id: post.id, type: post.type, title: post.title, slug: post.slug, url: d.url, date: d.date, date_text: d.dateText, author: d.author,
      excerpt: d.excerpt, html: opt.full ? safe(d.html) : safe(''), locked: !unlocked, image: d.image || '', image_alt: d.imageAlt || '',
      categories: termList(post.categoryIds), tags: termList(post.tagIds), minutes: d.minutes, template: post.template || '',
      field: this.fields(post), parent: parent ? { title: parent.title, url: postPath(s, parent) } : null,
      on_page: attached ? { title: attached.title, url: postPath(s, attached) } : null,
      has_image: !!d.image, is_page: post.type === 'page',
    };
  }

  /**
   * Forms the CMS draws itself (they post to CMS routes and carry the bot trap), so themes cannot get them wrong.
   * @param {object} post Template post object.
   * @param {string} lang Site language.
   * @returns {{lock_form:object}} Safe HTML pieces.
   */
  forms(post, lang) {
    return { lock_form: safe(lockHtml(post, lang)) };
  }

  /**
   * HTML of the comment list and form.
   * @param {object} d Post object, comments, commentsOpen, sent, lang.
   * @returns {object} Safe HTML.
   */
  commentsBlock(d) {
    return safe(commentsHtml(d));
  }

  /**
   * Menus by location. The primary menu gets automatic dropdowns from child pages.
   * @param {string} path The current request path (marks the current item).
   * @returns {Record<string,object[]>} Menus.
   */
  menus(path) {
    const s = this.site.store;
    const info = this.site.app.themes.editorInfo(this.themeId);
    const out = {};
    for (const name of Object.keys(info.menus)) {
      const items = name === 'primary' ? this.site.navTree() : (s.data.menus[name] || []).map((i) => ({ ...i }));
      out[name] = items.map((i) => ({ label: i.label, url: i.url, current: i.url === path, children: (i.children || []).map((c) => ({ label: c.label, url: c.url, current: c.url === path })), has_children: !!(i.children || []).length }));
    }
    return out;
  }

  /**
   * Fetch posts for a {% query %} tag.
   * @param {string} kind "posts" or "pages".
   * @param {object} p Parameters: page, category, tag, parent, exclude, limit.
   * @param {object} site Site info.
   * @returns {object[]} Template post objects.
   */
  query(kind, p, site) {
    const s = this.site.store;
    /** Find a page by id or slug. */
    const pageRef = (ref) => s.find('posts', (x) => x.type === 'page' && (x.id === ref || x.slug === ref));
    let list;
    if (kind === 'pages') {
      const parent = p.parent ? pageRef(String(p.parent)) : null;
      list = publicPosts(s, { type: 'page' }).filter((x) => (p.parent ? parent && x.parentId === parent.id : true));
    } else {
      list = publicPosts(s);
      if (p.page) { const pg = pageRef(String(p.page)); list = pg ? postsOfPage(s, pg.id).filter((x) => list.includes(x)) : []; }
      for (const [key, kindName] of [['category', 'category'], ['tag', 'tag']]) {
        if (!p[key]) continue;
        const term = s.find('terms', (t) => t.kind === kindName && (t.slug === p[key] || t.id === p[key]));
        list = term ? list.filter((x) => (x.categoryIds || []).includes(term.id) || (x.tagIds || []).includes(term.id)) : [];
      }
    }
    if (p.exclude) list = list.filter((x) => x.id !== p.exclude);
    return list.slice(0, p.limit).map((x) => this.postObject(x, site, { unlocked: !x.passwordHash }));
  }

  /**
   * Paging links for a list.
   * @param {{page:number,pages:number}} pg Paging numbers.
   * @param {string} base Base path.
   * @returns {object} Pager values.
   */
  pager(pg, base) {
    const join = base.includes('?') ? '&' : '?';
    return { page: pg.page, pages: pg.pages, has_prev: pg.page > 1, has_next: pg.page < pg.pages, prev: pg.page > 1 ? `${base}${join}page=${pg.page - 1}` : '', next: pg.page < pg.pages ? `${base}${join}page=${pg.page + 1}` : '', show: pg.pages > 1 };
  }

  /**
   * Render a page through the template hierarchy and send it.
   * @param {object} ctx Request context.
   * @param {string[]} candidates Template names, best first.
   * @param {object} view Values specific to this page.
   * @param {object} meta Page facts for the head: title, description, canonical, image, type, status.
   */
  send(ctx, candidates, view, meta = {}) {
    const site = this.site;
    const tm = site.app.themes;
    const themeId = this.themeId;
    const info = this.site.siteInfo(ctx);
    const { vars, values } = tm.resolveSettings(themeId, site.store.setting('themeSettings', {})[themeId] || {});
    const found = tm.findTemplate(themeId, [...candidates, 'index']);
    const head = site.headHtml(meta, info) + `<style>${vars}</style>`;
    const data = {
      site: { title: info.title, tagline: info.tagline, url: info.url, lang: info.lang, dir: info.dir, year: new Date().getFullYear(), footer_text: site.store.setting('footerText', '') },
      page_title: meta.title ? `${meta.title} | ${info.title}` : info.title, head: safe(head), menu: this.menus(ctx.url.pathname), theme: values,
      query: String(ctx.query.q || ''), request: { path: ctx.url.pathname }, user: { logged_in: !!ctx.user }, ...view,
    };
    const env = { load: (n) => tm.loadTemplate(themeId, n), asset: (n) => tm.assetUrl(themeId, n), query: (k, p) => this.query(k, p, info) };
    let html;
    try {
      if (!found) throw new TemplateError('This theme has no index.html template');
      const mod = tm.advancedModule(themeId);
      const basata = makeThemeApi(this, info, data, { path: ctx.url.pathname });
      // Ready-made menu markup for templates: {{ menu_html.primary }}. Plain ul/li/a, easy to style.
      data.menu_html = Object.fromEntries(Object.keys(data.menu).map((k) => [k, basata.renderMenu(k, { ulClass: 'menu', currentClass: 'current' })]));
      if (mod && typeof mod.data === 'function') Object.assign(data, mod.data(ctx, data, basata) || {});
      html = render(tm.loadTemplate(themeId, found.name + '.html'), data, env);
      if (mod && typeof mod.afterRender === 'function') html = String(mod.afterRender(html, ctx, basata) ?? html);
    } catch (e) {
      console.error('template error:', e.message);
      const showDetail = ctx.user && ['admin', 'editor'].includes(ctx.user.role);
      ctx.html(`<!doctype html><meta charset="utf-8"><title>Template error</title><body style="font-family:sans-serif;max-width:640px;margin:40px auto"><h1>Template error</h1><p>${showDetail ? esc(e.message) : 'This page could not be drawn. The site owner can see details when logged in.'}</p></body>`, 500);
      return;
    }
    if (site.store.setting('themeCsp', {})[themeId] === 'inline') {
      ctx.res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; media-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'");
    }
    ctx.html(html, meta.status || 200);
  }
}
