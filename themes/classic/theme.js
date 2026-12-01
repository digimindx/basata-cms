// Classic theme. Every function receives a data object and returns an HTML string.
// Child themes can override any of these by exporting a function with the same name.
import { esc } from '../../server/lib/util.js';
import { commentsHtml, lockHtml } from '../../server/lib/ui-blocks.js';

/**
 * Page frame: head, header with menu and search, footer.
 * @param {object} c Layout data: site, title, body, head, nav, cssHrefs, cssVars, footerText, query.
 * @returns {string} Full HTML document.
 */
function layout(c) {
  const nav = c.nav.map((i) => (i.children && i.children.length
    ? `<div class="has-sub"><a href="${esc(i.url)}" aria-haspopup="true">${esc(i.label)} ▾</a><div class="sub">${i.children.map((k) => `<a href="${esc(k.url)}">${esc(k.label)}</a>`).join('')}</div></div>`
    : `<a href="${esc(i.url)}">${esc(i.label)}</a>`)).join('');
  const ar = c.site.lang === 'ar';
  return `<!doctype html><html lang="${c.site.lang}" dir="${c.site.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(c.title)}</title>${c.head}${c.cssHrefs.map((h) => `<link rel="stylesheet" href="${esc(h)}">`).join('')}<style>${c.cssVars}</style></head>
<body><header class="site-header"><div class="wrap"><a class="brand" href="/">${esc(c.site.title)}</a><nav>${nav}</nav>
<form class="search" action="/search" role="search"><input name="q" value="${esc(c.query)}" placeholder="${ar ? 'بحث' : 'Search'}" aria-label="${ar ? 'بحث' : 'Search'}"></form></div></header>
<main class="wrap">${c.body}</main>
<footer class="site-footer"><div class="wrap">${esc(c.footerText)} <span class="powered">${ar ? 'يعمل بنظام بساطة' : 'Powered by Basata'}</span></div></footer></body></html>`;
}

/**
 * One post card used in lists.
 * @param {object} p Post data from the site.
 * @returns {string} HTML.
 */
function card(p) {
  return `<article class="card">${p.image ? `<a href="${esc(p.url)}"><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy"></a>` : ''}
<h2><a href="${esc(p.url)}">${esc(p.title)}</a></h2><p class="meta">${esc(p.dateText)}${p.author ? ' · ' + esc(p.author) : ''}</p><p>${esc(p.excerpt)}</p></article>`;
}

/**
 * Previous/next page links.
 * @param {{page:number,pages:number,base:string}} pg Paging info.
 * @param {string} lang Site language.
 * @returns {string} HTML (empty for one page).
 */
function pager(pg, lang) {
  if (pg.pages <= 1) return '';
  const join = pg.base.includes('?') ? '&' : '?';
  /** One pager link to page n. */
  const link = (n, label) => `<a href="${esc(pg.base + join + 'page=' + n)}">${label}</a>`;
  const ar = lang === 'ar';
  return `<nav class="pager">${pg.page > 1 ? link(pg.page - 1, ar ? 'السابق' : 'Previous') : ''}<span>${pg.page} / ${pg.pages}</span>${pg.page < pg.pages ? link(pg.page + 1, ar ? 'التالي' : 'Next') : ''}</nav>`;
}

/**
 * List of posts: home, category, tag and search results.
 * @param {object} d Data: site, heading, posts, pager, query, isHome.
 * @returns {string} HTML.
 */
function archive(d) {
  const ar = d.site.lang === 'ar';
  const head = d.heading ? `<h1 class="page-title">${esc(d.heading)}</h1>` : '';
  const empty = d.posts.length ? '' : `<p class="empty">${ar ? 'لا يوجد محتوى هنا بعد.' : 'Nothing here yet.'}</p>`;
  return `${head}<div class="cards">${d.posts.map(card).join('')}</div>${empty}${pager(d.pager, d.site.lang)}`;
}

/**
 * Password form shown instead of the body of a protected post.
 * @param {object} p Post data.
 * @param {string} lang Site language.
 * @returns {string} HTML.
 */
function lockForm(p, lang) {
  return lockHtml(p, lang);
}

/**
 * Comments list and the comment form.
 * @param {object} d Data with post, comments, commentsOpen, sent.
 * @returns {string} HTML.
 */
function commentsBlock(d) {
  return commentsHtml({ lang: d.site.lang, postId: d.post.id, comments: d.comments, commentsOpen: d.commentsOpen, sent: d.sent });
}

/**
 * One post page.
 * @param {object} d Data: site, post, comments, commentsOpen, sent.
 * @returns {string} HTML.
 */
function post(d) {
  const p = d.post;
  const tags = [...p.categories.map((t) => `<a href="/category/${encodeURIComponent(t.slug)}">${esc(t.name)}</a>`), ...p.tags.map((t) => `<a href="/tag/${encodeURIComponent(t.slug)}">#${esc(t.name)}</a>`)].join(' ');
  return `<article class="single"><h1>${esc(p.title)}</h1><p class="meta">${esc(p.dateText)}${p.author ? ' · ' + esc(p.author) : ''}</p>${p.image ? `<img class="hero" src="${esc(p.image)}" alt="${esc(p.imageAlt)}">` : ''}
<div class="content">${p.locked ? lockForm(p, d.site.lang) : p.html}</div>${tags ? `<p class="terms">${tags}</p>` : ''}</article>${commentsBlock(d)}`;
}

/**
 * A static page (no comments, no date).
 * @param {object} d Data: site, post.
 * @returns {string} HTML.
 */
function page(d) {
  const p = d.post;
  const ar = d.site.lang === 'ar';
  const kids = (d.children || []).length ? `<ul class="child-pages">${d.children.map((c) => `<li><a href="${esc(c.url)}">${esc(c.title)}</a></li>`).join('')}</ul>` : '';
  const list = (kids ? `<h2>${ar ? 'الأقسام' : 'Sections'}</h2>${kids}` : '') + ((d.posts || []).length ? `<div class="cards">${d.posts.map(card).join('')}</div>${d.pager ? pager(d.pager, d.site.lang) : ''}` : '');
  return `<article class="single"><h1>${esc(p.title)}</h1>${p.image ? `<img class="hero" src="${esc(p.image)}" alt="${esc(p.imageAlt)}">` : ''}<div class="content">${p.locked ? lockForm(p, d.site.lang) : p.html}</div></article>${list}`;
}

/**
 * The "page not found" content.
 * @param {object} d Data: site.
 * @returns {string} HTML.
 */
function notFound(d) {
  const ar = d.site.lang === 'ar';
  return `<div class="notfound"><h1>404</h1><p>${ar ? 'الصفحة غير موجودة.' : 'Page not found.'}</p><p><a href="/">${ar ? 'العودة للرئيسية' : 'Back to home'}</a></p></div>`;
}

export default { layout, archive, post, page, notFound };
