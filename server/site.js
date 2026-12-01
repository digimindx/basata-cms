// The public website: home, posts, pages, categories, tags, search, comments, feed, sitemap.
import crypto from 'node:crypto';
import { esc, paginate, excerpt, formatDate, safeEqual, isEmail, okString, nowIso, readingMinutes } from './lib/util.js';
import { renderBlocks, blocksToText } from './lib/markup.js';
import { verifyPassword, RateLimiter } from './lib/auth.js';
import { Templating } from './templating.js';
import { publicPosts, isPublic, postDate, postPath, postsOfPage, RESERVED_SLUGS } from './content.js';

const RESERVED = RESERVED_SLUGS;

/** Builds public pages by collecting data and handing it to the active theme's render functions. */
export class Site {
  /**
   * @param {object} app The CmsApp instance (gives access to store, themes, plugins, secret).
   */
  constructor(app) {
    this.app = app;
    this.commentLimiter = new RateLimiter(5, 10 * 60 * 1000);
    this.tpl = new Templating(this);
  }

  /** @returns {import('./lib/store.js').Store} The database. */
  get store() { return this.app.store; }

  /**
   * Basic facts about the site, for themes and feeds.
   * @param {object} ctx Request context (used to build the absolute base url).
   * @returns {{title:string,tagline:string,lang:string,dir:string,url:string,postsPerPage:number}} Site info.
   */
  siteInfo(ctx) {
    const s = this.store;
    const lang = s.setting('language', 'ar');
    return {
      title: s.setting('siteTitle', 'My Site'), tagline: s.setting('tagline', ''), lang, dir: lang === 'ar' ? 'rtl' : 'ltr',
      url: s.setting('siteUrl', '') || this.app.siteUrl || `http://localhost:${this.app.port || 3000}`, postsPerPage: Number(s.setting('postsPerPage', 10)) || 10,
    };
  }

  /**
   * Make the HTML of a post's body: blocks, then plugin filters and shortcodes.
   * @param {object} post The post.
   * @returns {string} Safe HTML.
   */
  bodyHtml(post) {
    const plugins = this.app.plugins;
    const html = renderBlocks(post.blocks, {
      media: (id) => this.store.get('media', id),
      filter: (h, b) => (b.type === 'paragraph' ? plugins.applyShortcodes(h) : h),
    });
    return plugins.hooks.applyFilters('post.html', html, post);
  }

  /**
   * The tags for <head>: description, Open Graph, canonical, feed, then plugin changes (filter head.html).
   * @param {object} page Page facts: title, description, canonical, image, type.
   * @param {object} site Site info.
   * @returns {string} HTML.
   */
  headHtml(page, site) {
    let head = `<meta name="description" content="${esc(page.description || site.tagline)}">` +
      `<meta property="og:title" content="${esc(page.title || site.title)}"><meta property="og:description" content="${esc(page.description || site.tagline)}">` +
      `<meta property="og:type" content="${page.type || 'website'}">` +
      (page.image ? `<meta property="og:image" content="${esc(site.url + page.image)}">` : '') +
      (page.canonical ? `<link rel="canonical" href="${esc(site.url + page.canonical)}">` : '') +
      `<link rel="alternate" type="application/rss+xml" title="${esc(site.title)}" href="/feed.xml"><link rel="stylesheet" href="/cms.css">`;
    head = this.app.plugins.hooks.applyFilters('head.html', head, page);
    return head;
  }

  /**
   * Wrap inner HTML in the active theme layout and send the page.
   * @param {object} ctx Request context.
   * @param {string} body Inner HTML.
   * @param {object} page Page facts: title, description, canonical, status, image, type.
   * @returns {void}
   */
  sendPage(ctx, body, page = {}) {
    const site = this.siteInfo(ctx);
    const themeId = this.previewTheme || this.store.setting('theme', 'classic');
    const tm = this.app.themes;
    const { vars, values } = tm.resolveSettings(themeId, this.store.setting('themeSettings', {})[themeId] || {});
    const layout = tm.fn(themeId, 'layout') || ((c) => c.body);
    const head = this.headHtml(page, site);
    const html = layout({
      site, title: page.title ? `${page.title} | ${site.title}` : site.title, pageTitle: page.title || '', body, head,
      nav: this.navTree(), cssHrefs: tm.cssIds(themeId).map((id) => `/theme/${id}/style.css`), cssVars: vars,
      settings: values, query: ctx.query.q || '', footerText: this.store.setting('footerText', ''), h: { esc, formatDate },
    });
    ctx.html(html, page.status || 200);
  }

  /**
   * The top menu with dropdowns: every menu item that points to a page with public child pages gets a `children` list.
   * Child pages are added automatically, in title order.
   * @returns {{label:string,url:string,children?:{label:string,url:string}[]}[]} Menu items.
   */
  navTree() {
    const s = this.store;
    const pages = s.all('posts').filter((p) => p.type === 'page' && isPublic(p));
    return (s.data.menus.primary || []).map((it) => {
      const parent = pages.find((p) => !p.parentId && postPath(s, p) === it.url);
      const kids = parent ? pages.filter((c) => c.parentId === parent.id).sort((a, b) => a.title.localeCompare(b.title)).map((c) => ({ label: c.title, url: postPath(s, c) })) : [];
      return kids.length ? { ...it, children: kids } : { ...it };
    });
  }

  /**
   * Prepare a post for a theme template.
   * @param {object} post The stored post.
   * @param {object} site Site info.
   * @param {boolean} unlocked False hides the body of password-protected posts.
   * @returns {object} Data for theme.post/page/archive.
   */
  postData(post, site, unlocked = true) {
    const s = this.store;
    const media = post.featuredMediaId ? s.get('media', post.featuredMediaId) : null;
    /** Turn a list of term ids into {name, slug, kind} objects. */
    const terms = (ids) => (ids || []).map((id) => s.get('terms', id)).filter(Boolean).map((t) => ({ name: t.name, slug: t.slug, kind: t.kind }));
    const text = blocksToText(post.blocks);
    return {
      id: post.id, type: post.type, title: post.title, slug: post.slug, url: postPath(s, post), parentId: post.parentId || null, pageId: post.pageId || null,
      date: postDate(post), dateText: formatDate(postDate(post), site.lang), author: s.get('users', post.authorId)?.name || '',
      excerpt: !unlocked ? '' : (post.excerpt || excerpt(text, 180)), html: unlocked ? this.bodyHtml(post) : '', locked: !unlocked,
      image: media ? `/uploads/${media.file}` : null, imageAlt: media?.alt || '', categories: terms(post.categoryIds), tags: terms(post.tagIds),
      minutes: readingMinutes(text),
    };
  }

  /**
   * Has the visitor unlocked this password-protected post (cookie signed with the site secret)?
   * @param {object} ctx Request context.
   * @param {object} post The post.
   * @returns {boolean} True when open to this visitor.
   */
  unlocked(ctx, post) {
    if (!post.passwordHash) return true;
    const want = crypto.createHmac('sha256', this.app.secret).update('unlock:' + post.id + post.passwordHash).digest('hex');
    return safeEqual(ctx.cookies['pp_' + post.id] || '', want);
  }

  /**
   * Call a theme render function or fall back to a plain message.
   * @param {string} name Function name such as "home".
   * @param {object} data Data for the function.
   * @returns {string} HTML.
   */
  themed(name, data) {
    const fn = this.app.themes.fn(this.previewTheme || this.store.setting('theme', 'classic'), name);
    return fn ? fn(data) : `<p>${esc(data.title || '')}</p>`;
  }

  /**
   * List page used for home, category, tag and search.
   * @param {object} ctx Request context.
   * @param {object} opt {heading, posts, basePath, description, query}.
   */
  archive(ctx, opt) {
    const site = this.siteInfo(ctx);
    const pg = paginate(opt.posts, ctx.query.page, site.postsPerPage);
    if (this.tpl.active()) {
      const view = { heading: opt.heading || '', posts: pg.items.map((p) => this.tpl.postObject(p, site, { unlocked: !p.passwordHash })), pager: this.tpl.pager(pg, opt.basePath), term: opt.term || null, is_home: !!opt.isHome, is_search: !!opt.isSearch, total: opt.posts.length };
      return this.tpl.send(ctx, opt.tpl || ['archive'], view, { title: opt.isHome ? '' : opt.heading, description: opt.description || site.tagline, canonical: opt.basePath });
    }
    const items = pg.items.map((p) => this.postData(p, site, !p.passwordHash)).map((p) => ({ ...p, html: '' }));
    const body = this.themed('archive', { site, heading: opt.heading, posts: items, pager: { page: pg.page, pages: pg.pages, base: opt.basePath }, query: opt.query || '', isHome: !!opt.isHome, h: { esc } });
    this.sendPage(ctx, body, { title: opt.isHome ? '' : opt.heading, description: opt.description || site.tagline, canonical: opt.basePath });
  }

  /**
   * Show the 404 page.
   * @param {object} ctx Request context.
   */
  notFound(ctx) {
    if (this.tpl.active()) return this.tpl.send(ctx, ['404'], { is_404: true, heading: '404' }, { title: '404', status: 404 });
    this.sendPage(ctx, this.themed('notFound', { site: this.siteInfo(ctx), h: { esc } }), { title: '404', status: 404 });
  }

  /**
   * Show a post or page through the template hierarchy (template themes only).
   * @param {object} ctx Request context.
   * @param {object} post The stored post or page.
   * @param {{home?:boolean}} [opt] home = this page is the front page, so front-page.html wins.
   */
  tplSingle(ctx, post, opt = {}) {
    const s = this.store;
    const site = this.siteInfo(ctx);
    const unlocked = this.unlocked(ctx, post);
    const obj = this.tpl.postObject(post, site, { full: true, unlocked });
    const info = this.app.themes.editorInfo(this.tpl.themeId);
    const tplId = info.templates.some((t) => t.id === post.template && t.for === post.type) ? post.template : '';
    const view = { post: obj, page: obj, ...this.tpl.forms(obj, site.lang), posts: [], children: [], pager: { show: false }, is_front: !!opt.home };
    let names;
    if (post.type === 'page') {
      if (unlocked) {
        const pg = paginate(postsOfPage(s, post.id), ctx.query.page, site.postsPerPage);
        view.posts = pg.items.map((p) => this.tpl.postObject(p, site, { unlocked: !p.passwordHash }));
        view.pager = this.tpl.pager(pg, postPath(s, post));
        view.children = s.all('posts').filter((c) => c.type === 'page' && c.parentId === post.id && isPublic(c)).map((c) => this.tpl.postObject(c, site, { unlocked: !c.passwordHash }));
      }
      names = [...(tplId ? [`page-template-${tplId}`] : []), `page-${post.slug}`, 'page', 'singular'];
      if (opt.home) names.unshift('front-page');
    } else {
      const comments = s.all('comments').filter((c) => c.postId === post.id && c.status === 'approved').sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .map((c) => ({ name: c.name, text: c.text, date_text: formatDate(c.createdAt, site.lang), dateText: formatDate(c.createdAt, site.lang) }));
      const commentsOpen = post.commentsOpen !== false && s.setting('commentsEnabled', true) && unlocked;
      view.comments = comments;
      view.comments_open = commentsOpen;
      view.comments_block = this.tpl.commentsBlock({ lang: site.lang, postId: post.id, comments, commentsOpen, sent: ctx.query.comment || '' });
      const on = post.pageId ? s.get('posts', post.pageId) : null;
      names = [...(tplId ? [`single-template-${tplId}`] : []), ...(on ? [`single-${on.slug}`] : []), 'single', 'singular'];
    }
    this.tpl.send(ctx, names, view, { title: unlocked ? post.seoTitle || post.title : post.title, description: unlocked ? post.seoDescription || obj.excerpt : '', canonical: obj.url, image: unlocked ? obj.image : null, type: post.type === 'post' ? 'article' : 'website' });
  }

  /**
   * Show the front page with a template theme: front-page.html, else the chosen home page, else home.html, else the post list.
   * @param {object} ctx Request context.
   * @returns {void}
   */
  tplHome(ctx) {
    const s = this.store;
    const home = s.setting('homePageId');
    const page = home && s.get('posts', home);
    if (page && page.type === 'page' && isPublic(page)) return this.tplSingle(ctx, page, { home: true });
    this.archive(ctx, { heading: '', posts: publicPosts(s), basePath: '/', isHome: true, tpl: ['front-page', 'home', 'archive'] });
  }

  /**
   * Show one post or page (with comments for posts).

   * @param {object} ctx Request context.
   * @param {string} type "post" or "page".
   * @param {string} slug The slug from the url.
   */
  single(ctx, type, slug, parentSlug = null) {
    const preview = ctx.user && ['admin', 'editor', 'author', 'contributor'].includes(ctx.user.role) && ctx.query.preview === '1';
    const post = this.store.find('posts', (p) => p.type === type && p.slug === slug && (isPublic(p) || (preview && p.status !== 'trash' && (ctx.user.id === p.authorId || ['admin', 'editor'].includes(ctx.user.role)))));
    if (!post) return this.notFound(ctx);
    if (type === 'page') {
      // A child page only lives at /parent/child; the short url redirects there.
      const want = postPath(this.store, post);
      const here = parentSlug ? `/${parentSlug}/${slug}` : `/${slug}`;
      if (want !== here) return want.split('/').length === 3 || !parentSlug ? ctx.redirect(want, 301) : this.notFound(ctx);
    }
    if (this.tpl.active()) return this.tplSingle(ctx, post);
    const site = this.siteInfo(ctx);
    const unlocked = this.unlocked(ctx, post);
    const data = this.postData(post, site, unlocked);
    const comments = this.store.all('comments').filter((c) => c.postId === post.id && c.status === 'approved').sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .map((c) => ({ name: c.name, text: c.text, dateText: formatDate(c.createdAt, site.lang) }));
    const commentsOpen = type === 'post' && post.commentsOpen !== false && this.store.setting('commentsEnabled', true) && unlocked;
    let attached = [];
    let pager = null;
    if (type === 'page' && unlocked) {
      const pg = paginate(postsOfPage(this.store, post.id), ctx.query.page, site.postsPerPage);
      attached = pg.items.map((p) => this.postData(p, site, !p.passwordHash)).map((p) => ({ ...p, html: '' }));
      pager = { page: pg.page, pages: pg.pages, base: data.url };
    }
    const children = type === 'page' ? this.store.all('posts').filter((c) => c.type === 'page' && c.parentId === post.id && isPublic(c)).map((c) => ({ title: c.title, url: postPath(this.store, c) })) : [];
    const body = this.themed(type, { site, post: data, posts: attached, pager, children, comments, commentsOpen, sent: ctx.query.comment || '', h: { esc } });
    this.sendPage(ctx, body, { title: unlocked ? post.seoTitle || post.title : post.title, description: unlocked ? post.seoDescription || data.excerpt : '', canonical: data.url, image: unlocked ? data.image : null, type: type === 'post' ? 'article' : 'website' });
  }

  /**
   * Register the public routes.
   * @param {import('./lib/http.js').Router} r The router.
   */
  register(r) {
    const s = this.store;
    r.add('GET', '/', (ctx) => {
      if (this.tpl.active()) return this.tplHome(ctx);
      const home = s.setting('homePageId');
      const page = home && s.get('posts', home);
      if (page && page.type === 'page' && isPublic(page)) return this.single(ctx, 'page', page.slug);
      this.archive(ctx, { heading: '', posts: publicPosts(s), basePath: '/', isHome: true, tpl: ['front-page', 'home', 'archive'] });
    });
    r.add('GET', '/post/:slug', (ctx) => this.single(ctx, 'post', ctx.params.slug));
    r.add('GET', '/category/:slug', (ctx) => this.termArchive(ctx, 'category'));
    r.add('GET', '/tag/:slug', (ctx) => this.termArchive(ctx, 'tag'));
    r.add('GET', '/search', (ctx) => {
      const q = String(ctx.query.q || '').slice(0, 100);
      this.archive(ctx, { heading: q ? `“${q}”` : '', posts: q ? publicPosts(s, { q }) : [], basePath: `/search?q=${encodeURIComponent(q)}`, query: q, isSearch: true, tpl: ['search', 'archive'] });
    });
    r.add('POST', '/comment', (ctx) => this.postComment(ctx));
    r.add('POST', '/unlock/:id', (ctx) => this.unlock(ctx));
    r.add('GET', '/feed.xml', (ctx) => this.feed(ctx));
    r.add('GET', '/sitemap.xml', (ctx) => this.sitemap(ctx));
    r.add('GET', '/robots.txt', (ctx) => ctx.text(`User-agent: *\nDisallow: /api\nSitemap: ${this.siteInfo(ctx).url}/sitemap.xml\n`));
    r.add('GET', '/:parent/:slug', (ctx) => (RESERVED.includes(ctx.params.parent) ? this.notFound(ctx) : this.single(ctx, 'page', ctx.params.slug, ctx.params.parent)));
    r.add('GET', '/:slug', (ctx) => (RESERVED.includes(ctx.params.slug) ? this.notFound(ctx) : this.single(ctx, 'page', ctx.params.slug)));
  }

  /**
   * Category or tag archive.
   * @param {object} ctx Request context.
   * @param {string} kind "category" or "tag".
   */
  termArchive(ctx, kind) {
    const term = this.store.find('terms', (t) => t.kind === kind && t.slug === ctx.params.slug);
    if (!term) return this.notFound(ctx);
    this.archive(ctx, { heading: term.name, posts: publicPosts(this.store, { termId: term.id }), basePath: `/${kind}/${encodeURIComponent(term.slug)}`, description: term.description, term: { name: term.name, slug: term.slug, kind, description: term.description || '' }, tpl: [`${kind}-${term.slug}`, kind, 'archive'] });
  }

  /**
   * Handle the comment form. Comments wait for approval unless the setting says otherwise.
   * @param {object} ctx Request context.
   */
  async postComment(ctx) {
    const f = await ctx.form();
    const post = this.store.get('posts', f.postId);
    if (!post || post.type !== 'post' || !isPublic(post) || post.commentsOpen === false || !this.store.setting('commentsEnabled', true)) return this.notFound(ctx);
    const back = `/post/${encodeURIComponent(post.slug)}`;
    if (f.website) return ctx.redirect(back + '?comment=ok'); // honeypot field filled by bots: pretend success
    if (!this.commentLimiter.hit(ctx.ip)) return ctx.redirect(back + '?comment=slow');
    if (!okString(f.name, 80) || !okString(f.text, 3000) || (f.email && !isEmail(f.email))) return ctx.redirect(back + '?comment=invalid');
    // Caps so a flood cannot fill the database: pending queue, comments per post, and comments per IP per day.
    const all = this.store.all('comments');
    const dayAgo = Date.now() - 86400000;
    if (all.filter((c) => c.status === 'pending').length >= 500 || all.filter((c) => c.postId === post.id).length >= 2000
      || all.filter((c) => c.ip === ctx.ip && new Date(c.createdAt).getTime() > dayAgo).length >= 30) return ctx.redirect(back + '?comment=slow');
    const auto = this.store.setting('commentsAutoApprove', false);
    this.store.insert('comments', { postId: post.id, name: f.name.trim(), email: (f.email || '').trim(), text: f.text.trim(), status: auto ? 'approved' : 'pending', ip: ctx.ip });
    await this.app.plugins.hooks.doAction('comment.created', post);
    ctx.redirect(back + (auto ? '?comment=ok#comments' : '?comment=pending#comments'));
  }

  /**
   * Check the password of a protected post and set the unlock cookie.
   * @param {object} ctx Request context.
   */
  async unlock(ctx) {
    const post = this.store.get('posts', ctx.params.id);
    const f = await ctx.form();
    if (!post || !post.passwordHash || !this.commentLimiter.hit('u' + ctx.ip)) return this.notFound(ctx);
    const to = postPath(this.store, post);
    if (!verifyPassword(f.password || '', post.passwordHash)) return ctx.redirect(to + '?wrong=1');
    ctx.setCookie('pp_' + post.id, crypto.createHmac('sha256', this.app.secret).update('unlock:' + post.id + post.passwordHash).digest('hex'), { maxAge: 86400 * 7 });
    ctx.redirect(to);
  }

  /**
   * RSS feed of the latest 20 public posts.
   * @param {object} ctx Request context.
   */
  feed(ctx) {
    const site = this.siteInfo(ctx);
    const items = publicPosts(this.store).filter((p) => !p.passwordHash).slice(0, 20).map((p) => {
      const d = this.postData(p, site, !p.passwordHash);
      return `<item><title>${esc(d.title)}</title><link>${esc(site.url + d.url)}</link><guid>${esc(site.url + d.url)}</guid><pubDate>${new Date(d.date).toUTCString()}</pubDate><description>${esc(d.excerpt)}</description></item>`;
    }).join('');
    ctx.text(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(site.title)}</title><link>${esc(site.url)}</link><description>${esc(site.tagline)}</description>${items}</channel></rss>`, 'application/rss+xml; charset=utf-8');
  }

  /**
   * sitemap.xml with all public posts and pages.
   * @param {object} ctx Request context.
   */
  sitemap(ctx) {
    const site = this.siteInfo(ctx);
    const urls = [...publicPosts(this.store), ...publicPosts(this.store, { type: 'page' })].filter((p) => !p.passwordHash)
      .map((p) => `<url><loc>${esc(site.url + (p.type === 'page' ? postPath(this.store, p).split('/').map(encodeURIComponent).join('/') : '/post/' + encodeURIComponent(p.slug)))}</loc><lastmod>${esc((p.updatedAt || postDate(p)).slice(0, 10))}</lastmod></url>`).join('');
    ctx.text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(site.url)}/</loc></url>${urls}</urlset>`, 'application/xml; charset=utf-8');
  }
}
