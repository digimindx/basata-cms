// Turn a page-builder model into theme files. The output is plain templates in the logic-less language,
// one stylesheet, and theme.json. It never writes theme.js, so a built theme cannot run code.
import { esc } from '../util.js';

/** Escape text for a template literal (the tag language never re-escapes static text we write). */
const h = (v) => esc(String(v ?? ''));

/** Class names for one element. */
const cls = (...names) => names.filter(Boolean).join(' ');

/**
 * Render the card grid of a post loop.
 * @param {object} p Element props.
 * @param {'posts'|'items'} list Variable that holds the posts.
 * @returns {string} Template HTML.
 */
function loop(p, list) {
  const cards = `<div class="b-grid b-grid-${p.columns}">{% for p in ${list} %}<article class="b-card">{% if p.has_image %}<a class="b-card-media" href="{{ p.url }}"><img src="{{ p.image }}" alt="{{ p.image_alt }}" loading="lazy"></a>{% endif %}<div class="b-card-body"><h3 class="b-card-title"><a href="{{ p.url }}">{{ p.title }}</a></h3>{% if p.excerpt %}<p class="b-card-text">{{ p.excerpt }}</p>{% endif %}<p class="b-card-meta">{{ p.date_text }}</p></div></article>{% else %}<p class="b-empty">Nothing here yet.</p>{% endfor %}</div>`;
  return p.query === 'page' || list === 'items' ? cards : cards + `\n{% if pager.show %}<nav class="b-pager">{% if pager.has_prev %}<a href="{{ pager.prev }}">&larr;</a>{% endif %}<span>{{ pager.page }} / {{ pager.pages }}</span>{% if pager.has_next %}<a href="{{ pager.next }}">&rarr;</a>{% endif %}</nav>{% endif %}`;
}

/**
 * Render one element.
 * @param {object} el Element.
 * @param {{list?:boolean}} ctx list = the page is a list page (archive, search, front page).
 * @returns {string} Template HTML.
 */
function element(el, ctx) {
  const p = el.props;
  const align = `b-align-${p.align}`;
  switch (el.type) {
    case 'heading': return `<h${p.level} class="${cls('b-heading', 'b-heading-' + p.size, align)}">${h(p.text)}</h${p.level}>`;
    case 'text': return `<p class="${cls('b-text', 'b-text-' + p.size, align)}">${h(p.text)}</p>`;
    case 'badge': return `<p class="${align}"><span class="b-badge">${h(p.text)}</span></p>`;
    case 'image': return `<figure class="${cls('b-figure', align)}">${p.src ? `<img class="b-image" src="${h(p.src)}" alt="${h(p.alt)}" loading="lazy">` : ''}${p.text ? `<figcaption>${h(p.text)}</figcaption>` : ''}</figure>`;
    case 'button': return `<p class="${align}"><a class="${cls('b-btn', 'b-btn-' + p.size)}" href="${h(p.href || '#')}">${h(p.label || 'Button')}</a></p>`;
    case 'divider': return '<hr class="b-divider">';
    case 'spacer': return `<div class="b-spacer b-spacer-${p.size}"></div>`;
    case 'list': return `<ul class="b-list ${align}">${p.items.map((i) => `<li>${h(i)}</li>`).join('')}</ul>`;
    case 'html_text': return `<div class="b-text ${align}">${h(p.text)}</div>`;
    case 'site_title': return `<p class="b-brand-line"><a class="b-brand" href="/">{{ site.title }}</a></p>`;
    case 'menu': return `<nav class="b-menu">{% for item in menu.primary %}<a href="{{ item.url }}"{% if item.current %} class="current" aria-current="page"{% endif %}>{{ item.label }}</a>{% endfor %}</nav>`;
    case 'search_form': return `<form class="b-search" action="/search" role="search"><input name="q" value="{{ query }}" aria-label="Search"><button class="b-btn b-btn-sm" type="submit">Search</button></form>`;
    case 'post_title': return `{% if post %}<h1 class="${cls('b-heading', 'b-heading-lg', align)}">{{ post.title }}</h1>{% endif %}`;
    case 'post_meta': return `{% if post %}<p class="b-meta ${align}">{{ post.date_text }}{% if post.author %} &middot; {{ post.author }}{% endif %}</p>{% endif %}`;
    case 'post_image': return `{% if post.has_image %}<figure class="b-figure"><img class="b-image b-cover" src="{{ post.image }}" alt="{{ post.image_alt }}"></figure>{% endif %}`;
    case 'post_content': return `{% if post %}<div class="b-content">{% if post.locked %}{{ lock_form }}{% else %}{{ post.html }}{% endif %}</div>{% endif %}`;
    case 'post_terms': return `{% if post %}<p class="b-terms">{% for t in post.categories %}<a class="b-term" href="{{ t.url }}">{{ t.name }}</a>{% endfor %}</p>{% endif %}`;
    case 'comments': return `{% if post %}{{ comments_block }}{% endif %}`;
    case 'post_loop': return ctx.list ? loop({ ...p, query: 'page' }, 'posts') : `{% query posts limit=${p.limit} as items %}${loop(p, 'items')}`;
    default: return '';
  }
}

/**
 * Render one section: a row of columns.
 * @param {object} sec Section.
 * @param {{list?:boolean}} ctx Page context.
 * @returns {string} Template HTML.
 */
function section(sec, ctx) {
  const n = sec.cols.length;
  const inner = sec.cols.map((c) => `<div class="b-col">${c.elements.map((e) => element(e, ctx)).join('')}</div>`).join('');
  return `<section class="b-section b-bg-${sec.variant} b-pad-${sec.pad}"><div class="b-wrap"><div class="b-cols b-cols-${n}">${inner}</div></div></section>`;
}

/**
 * Render a whole page body.
 * @param {object[]} sections Sections of this page.
 * @param {{list?:boolean, wrap?:boolean}} ctx Page context.
 * @returns {string} Template HTML.
 */
function body(sections, ctx) {
  const inner = sections.map((s) => section(s, ctx)).join('\n');
  return ctx.wrap === false ? inner : `<main class="b-main">\n${inner}\n</main>`;
}

/** The stylesheet built from the model tokens. */
function stylesheet(t) {
  const radius = { none: '0', sm: '4px', md: '10px', lg: '18px' }[t.radius];
  return `:root{--accent:${t.accent};--dark:${t.dark};--light:${t.light};--text:${t.text};--muted:${t.muted};--radius:${radius};--font:${t.font}}
*{box-sizing:border-box}
body{margin:0;font-family:var(--font);color:var(--text);line-height:1.7;background:var(--light)}
img{max-width:100%;height:auto;display:block}
a{color:var(--accent)}
.b-wrap{max-width:1100px;margin:0 auto;padding:0 20px}
.b-section{padding:48px 0}
.b-pad-none{padding:0}.b-pad-sm{padding:24px 0}.b-pad-lg{padding:80px 0}
.b-bg-light{background:var(--light);color:var(--text)}
.b-bg-muted{background:rgba(127,127,127,.08)}
.b-bg-dark{background:var(--dark);color:#fff}.b-bg-dark a{color:#fff}
.b-bg-accent{background:var(--accent);color:#fff}.b-bg-accent a{color:#fff}
.b-bg-none{background:transparent}
.b-cols{display:grid;gap:28px}
.b-cols-1{grid-template-columns:1fr}
.b-cols-2{grid-template-columns:repeat(2,1fr)}
.b-cols-3{grid-template-columns:repeat(3,1fr)}
.b-cols-4{grid-template-columns:repeat(4,1fr)}
.b-col{min-width:0}
.b-heading{margin:0 0 12px;line-height:1.25}
.b-heading-sm{font-size:1.25rem}.b-heading-md{font-size:1.9rem}.b-heading-lg{font-size:2.6rem}
.b-text{margin:0 0 12px}
.b-text-sm{font-size:.95rem}.b-text-lg{font-size:1.15rem}
.b-align-start{text-align:start}.b-align-center{text-align:center}.b-align-end{text-align:end}
.b-badge{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(127,127,127,.15);font-size:.85rem}
.b-btn{display:inline-block;padding:10px 22px;border-radius:var(--radius);background:var(--accent);color:#fff;text-decoration:none;border:1px solid transparent;font:inherit;cursor:pointer}
.b-btn-sm{padding:6px 14px;font-size:.9rem}
.b-btn-lg{padding:14px 30px;font-size:1.05rem}
.b-bg-dark .b-btn,.b-bg-accent .b-btn{background:#fff;color:var(--dark)}
.b-divider{border:0;border-top:1px solid rgba(127,127,127,.3);margin:24px 0}
.b-spacer-sm{height:12px}.b-spacer-md{height:32px}.b-spacer-lg{height:64px}
.b-list{margin:0 0 12px;padding-inline-start:1.2em}
.b-figure{margin:0 0 12px}.b-figure figcaption{font-size:.9rem;color:var(--muted);margin-top:6px}
.b-image{border-radius:var(--radius);width:100%;object-fit:cover}
.b-cover{max-height:420px}
.b-menu{display:flex;gap:18px;flex-wrap:wrap}
.b-menu a{text-decoration:none}
.b-menu a.current{font-weight:700;text-decoration:underline}
.b-search{display:flex;gap:8px;margin:12px 0}
.b-search input{flex:1;padding:9px 12px;border:1px solid rgba(127,127,127,.45);border-radius:var(--radius);font:inherit;background:transparent;color:inherit}
.b-grid{display:grid;gap:24px}
.b-grid-2{grid-template-columns:repeat(2,1fr)}
.b-grid-3{grid-template-columns:repeat(3,1fr)}
.b-grid-4{grid-template-columns:repeat(4,1fr)}
.b-card{border:1px solid rgba(127,127,127,.25);border-radius:var(--radius);overflow:hidden;background:var(--light);display:flex;flex-direction:column}
.b-card-media img{width:100%;aspect-ratio:4/3;object-fit:cover}
.b-card-body{padding:16px}
.b-card-title{margin:0 0 6px;font-size:1.1rem}.b-card-title a{text-decoration:none;color:inherit}
.b-card-text{margin:0 0 8px;color:var(--muted);font-size:.95rem}
.b-card-meta{margin:0;font-size:.85rem;color:var(--muted)}
.b-meta{color:var(--muted);font-size:.9rem}
.b-terms{display:flex;gap:8px;flex-wrap:wrap}
.b-term{padding:2px 10px;border-radius:999px;background:rgba(127,127,127,.15);text-decoration:none;font-size:.85rem}
.b-content{max-width:760px}
.b-pager{display:flex;gap:16px;justify-content:center;margin:24px 0}
.b-site-header{background:var(--dark);color:#fff}
.b-site-header .b-wrap{display:flex;align-items:center;gap:20px;min-height:64px;flex-wrap:wrap}
.b-site-header a{color:#fff}
.b-brand{font-weight:700;font-size:1.2rem;text-decoration:none}
.b-site-footer{background:var(--dark);color:#cfdad5;padding:28px 0;text-align:center}
.b-site-footer a{color:#fff}
@media (max-width:820px){.b-cols-2,.b-cols-3,.b-cols-4,.b-grid-2,.b-grid-3,.b-grid-4{grid-template-columns:1fr}.b-heading-lg{font-size:1.9rem}.b-section{padding:32px 0}}
`;
}

/**
 * Generate every file of a theme from a normalized model.
 * @param {object} model Normalized model.
 * @returns {Record<string,string>} Files by path inside the theme folder.
 */
export function generate(model) {
  const files = {};
  const header = `<header class="b-site-header"><div class="b-wrap"><a class="b-brand" href="/">${h(model.name)}</a>{% for item in menu.primary %}<a href="{{ item.url }}"{% if item.current %} class="current" aria-current="page"{% endif %}>{{ item.label }}</a>{% endfor %}</div></header>`;
  files['templates/partials/header.html'] = `<!doctype html>
<html lang="{{ site.lang }}" dir="{{ site.dir }}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{ page_title }}</title>
{{ head }}
<link rel="stylesheet" href="{% asset "css/site.css" %}">
</head>
<body>
${model.header.length ? body(model.header, { wrap: false }) : header}
`;
  files['templates/partials/footer.html'] = `${model.footer.length ? body(model.footer, { wrap: false }) : '<footer class="b-site-footer"><div class="b-wrap">{{ site.footer_text }} &copy; {{ site.year }} {{ site.title }}</div></footer>'}
</body>
</html>
`;
    /** Build one page template from its sections. */
  const page = (name, list) => `{% include "partials/header.html" %}
${body(model.pages[name] || [], { list })}
{% include "partials/footer.html" %}
`;
  files['templates/front-page.html'] = page('front-page', false);
  files['templates/index.html'] = page('front-page', false);
  files['templates/page.html'] = page('page', false);
  files['templates/single.html'] = page('single', false);
  files['templates/archive.html'] = page('archive', true);
  files['templates/search.html'] = page('search', true);
  files['templates/404.html'] = `{% include "partials/header.html" %}
<main class="b-main"><section class="b-section b-bg-light"><div class="b-wrap b-align-center"><h1 class="b-heading b-heading-lg">404</h1><p class="b-text"><a class="b-btn" href="/">Home</a></p></div></section></main>
{% include "partials/footer.html" %}
`;
  const settings = [
    { key: 'accent', label: 'Accent color', type: 'color', default: model.tokens.accent, css: '--accent' },
    { key: 'dark', label: 'Dark color', type: 'color', default: model.tokens.dark, css: '--dark' },
    { key: 'text', label: 'Text color', type: 'color', default: model.tokens.text, css: '--text' },
    { key: 'font', label: 'Font', type: 'select', options: ['system-ui, sans-serif', 'Georgia, serif', 'Tahoma, sans-serif'], default: model.tokens.font, css: '--font' },
  ];
  files['theme.json'] = JSON.stringify({
    name: model.name, description: model.description, version: '1.0.0', builder: true,
    menus: model.menus, templates: [], fields: model.fields, settings,
  }, null, 2) + '\n';
  files['assets/css/site.css'] = stylesheet(model.tokens);
  return files;
}
