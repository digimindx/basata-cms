# Template themes: the complete guide

A template theme is a folder of plain HTML files. You put tags such as `{{ post.title }}` where the content should appear. Basata fills them in. No PHP, no build step, no framework needed.

You can bring any design: Bootstrap, Tailwind (built CSS), plain CSS, a static export from any design tool, any JavaScript library. The Basata core makes no assumption about CSS frameworks.

Older themes written as JavaScript render functions still work. See [JS themes](THEMES-JS.md).

Related guides: [Theme API reference](THEME-API.md), [Landing theme walkthrough](LANDING-WALKTHROUGH.md), [Bootstrap](BOOTSTRAP-THEME.md), [Tailwind](TAILWIND-THEME.md).

## 1) The folder

```
themes/mytheme/
  theme.json            name, menus, templates, custom fields, settings
  templates/
    index.html          required: the fallback for everything
    front-page.html     the home page
    single.html         one post
    page.html           one static page
    archive.html        lists (categories, tags, home)
    search.html         search results
    404.html            not found
    partials/
      header.html       pieces you include from other templates
      footer.html
  assets/               css, js, images, fonts (served to visitors)
  theme.js              optional, Advanced mode only (section 10)
```

A theme becomes a template theme when it has a `templates/` folder.

## 2) Start in two minutes

```
mkdir -p themes/mytheme/templates themes/mytheme/assets
```

`themes/mytheme/theme.json`:

```
{ "name": "My theme", "version": "1.0.0" }
```

`themes/mytheme/templates/index.html`:

```
<!doctype html>
<html lang="{{ site.lang }}" dir="{{ site.dir }}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{ page_title }}</title>
  {{ head }}
</head>
<body>
  <h1>{{ site.title }}</h1>
  {% if post %}
    <h2>{{ post.title }}</h2>
    {{ post.html }}
  {% else %}
    {% for p in posts %}<h2><a href="{{ p.url }}">{{ p.title }}</a></h2>{% endfor %}
  {% endif %}
</body>
</html>
```

Restart Basata, open Admin, Appearance, and activate "My theme".

Always print `{{ head }}` inside `<head>`. It carries the SEO tags, the canonical link and the theme settings CSS variables.

## 3) Template tags: every one

Tags are logic-less on purpose. They show data. They do not run code.

| Tag | What it does |
|---|---|
| `{{ path }}` | Prints a value, always HTML-escaped. `{{ post.title }}` |
| `{% include "partials/header.html" %}` | Inserts another template file (max depth 8) |
| `{% asset "css/main.css" %}` | Prints the URL of a file in `assets/` with a version number |
| `{% for item in list %}...{% else %}...{% endfor %}` | Loops. The `else` part shows when the list is empty |
| `{% if cond %}...{% elif cond %}...{% else %}...{% endif %}` | Conditions |
| `{% query posts limit=8 as items %}` | Fetches posts, then you loop over `items` |

### Printing values

`{{ post.title }}` prints the title. Any value is escaped: `<` becomes `&lt;`. The only values printed as real HTML are the ones the CMS marks as safe: `post.html`, `head`, `comments_block`, `lock_form`, `menu_html.<name>`. A custom field can never inject HTML.

Missing values print nothing. Paths read only the object's own properties; `__proto__`, `constructor` and `prototype` are blocked.

### Loops

```
{% for p in posts %}
  {{ loop.index }}. <a href="{{ p.url }}">{{ p.title }}</a>
{% else %}
  Nothing yet.
{% endfor %}
```

Inside a loop: `loop.index` (starts at 1), `loop.first`, `loop.last`, `loop.length`.

### Conditions

Operators: `not`, `==`, `!=`, `and`, `or`. A value is true when it is not empty.

```
{% if post.has_image and not post.locked %}<img src="{{ post.image }}" alt="{{ post.image_alt }}">{% endif %}
{% if site.lang == "ar" %}...{% elif site.lang == "en" %}...{% else %}...{% endif %}
```

### Query

```
{% query posts category=news limit=3 exclude=post.id as latest %}
{% for p in latest %}{{ p.title }}{% endfor %}
```

| `kind` | Parameters |
|---|---|
| `posts` | `limit` (max 100, default 10), `category`, `tag` (slug), `page` (posts attached to that page), `exclude` (post id) |
| `pages` | `limit`, `parent` (slug or id of the parent page) |

Only public content is returned. Password-protected posts show title only.

### Limits and errors

Depth 8 for includes, 200,000 steps, 5 MB output, 100 items per query. A mistake shows a clear message with the file and line (`partials/header.html:12: ...`). Admins and editors see the detail on the page. Visitors see a short generic message.

## 4) Values every template has

| Name | Meaning |
|---|---|
| `site.title`, `site.tagline`, `site.url`, `site.lang`, `site.dir`, `site.year`, `site.footer_text` | Site facts. `dir` is `rtl` or `ltr` |
| `page_title` | Text for `<title>` |
| `head` | SEO and settings block. Print inside `<head>` |
| `menu.<name>` | Menu items. Each: `label`, `url`, `current`, `has_children`, `children` |
| `menu_html.<name>` | The same menu as ready HTML (`ul.menu > li > a`, current item has class `current`) |
| `theme.<key>` | Values of the theme settings |
| `query` | The search text |
| `request.path` | Current path |
| `user.logged_in` | True when the visitor is signed in |

### A post or a page (`post` / `page`, same object)

`id`, `title`, `slug`, `url`, `date`, `date_text`, `author`, `excerpt`, `html`, `image`, `image_alt`, `has_image`, `categories`, `tags` (each with `name`, `slug`, `url`), `minutes`, `template`, `field.<key>`, `parent` (`title`, `url`), `on_page`, `locked`, `is_page`.

In `single.html` also: `comments_block` (comment list and form, drawn by the CMS), `comments`, `comments_open`.
In `page.html` also: `posts` (posts attached to the page), `children` (child pages), `pager`.
Locked content: when `post.locked` is true, print `{{ lock_form }}` instead of `post.html`.

### Lists (`archive`, `front-page`, `search`)

`heading`, `posts` (each is a post object), `pager`, `term` (on category and tag pages), `is_home`, `is_search`.

`pager`: `show`, `page`, `pages`, `has_prev`, `has_next`, `prev`, `next`.

## 5) Which template is used: the hierarchy

Basata picks the first file that exists, top to bottom. `index.html` is always the last fallback.

| Request | Order |
|---|---|
| Home | `front-page`, `home`, `archive`, `index` |
| Home set to a page | `front-page`, `page-template-<id>`, `page-<slug>`, `page`, `singular`, `index` |
| Static page | `page-template-<id>`, `page-<slug>`, `page`, `singular`, `index` |
| Post | `single-template-<id>`, `single-<slug of attached page>`, `single`, `singular`, `index` |
| Category | `category-<slug>`, `category`, `archive`, `index` |
| Tag | `tag-<slug>`, `tag`, `archive`, `index` |
| Search | `search`, `archive`, `index` |
| 404 | `404`, `index` |

`<id>` is the template the editor chose in the "Template" box (section 6). A child theme (`"parent": "other"`) can override any file; missing files come from the parent.

## 6) theme.json: templates, fields, menus, settings

```
{
  "name": "My theme",
  "version": "1.0.0",
  "parent": "classic",
  "menus": { "primary": "Main menu", "footer": "Footer menu" },
  "templates": [
    { "id": "landing", "label": "Landing page", "for": "page" }
  ],
  "fields": [
    { "key": "hero_title", "label": "Hero title", "type": "text", "for": "page", "templates": ["landing"] },
    { "key": "price", "label": "Price", "type": "text", "for": "post" }
  ],
  "settings": [
    { "key": "accent", "label": "Accent", "type": "color", "default": "#0b7a5b", "css": "--accent" }
  ]
}
```

### Templates

Each entry adds a choice to the "Template" box in the editor. `for` is `page` or `post`. Choosing `landing` for a page uses `templates/page-template-landing.html`. For a post, `templates/single-template-landing.html`.

### Custom fields

They add input boxes to the editor sidebar. Types: `text`, `textarea`, `url`, `number`, `image`.

- `image` stores the media library item. In templates `{{ page.field.hero_image }}` is already the image URL.
- `url` accepts only `http(s):`, `mailto:`, `tel:`, `/path` and `#anchor`. Anything else (such as `javascript:`) becomes empty.
- `templates` (optional) shows the field only when one of those templates is chosen.
- Keys use `a-z 0-9 _`, up to 40 characters. Values are plain text up to 2000 characters, 80 fields per item.

Every declared field exists in templates, empty when unset, so `{% if page.field.hero_title %}` is safe.

### Menus

`menus` lists the menu locations. Admin, Menu has a location selector. Print one with `{% for item in menu.footer %}` or `{{ menu_html.footer }}`. The `primary` menu gets automatic dropdowns from child pages.

### Settings

Same as before: `color`, `select` and `text`. Each becomes a CSS variable named by `css`, defined on `:root`, available as `var(--accent)`. Also readable as `{{ theme.accent }}`.

## 6b) Forms the CMS draws itself

The comment list, the comment form and the password form are built by Basata, not by your theme. They come with their own classes (`cms-comments`, `cms-comment-list`, `cms-form`, `cms-field`, `cms-input`, `cms-button`, `cms-notice`) and a small stylesheet at `/cms.css` that every page links in `{{ head }}`. They inherit your font and color and need no work from the theme. Override the `cms-` classes in your CSS when you want a different look. Print them with `{{ comments_block }}` (in `single.html`) and `{{ lock_form }}` (for protected content).

## 7) Assets and any design framework

Everything in `assets/` is served at `/theme/<theme-id>/assets/...`. Use `{% asset "css/main.css" %}` to get the right URL.

- Allowed types: css, js, mjs, json, png, jpg, gif, webp, avif, svg, ico, woff, woff2, ttf, otf, mp4, webm, mp3, ogg, txt, map.
- Correct `Content-Type` for each. Files with `?v=` in the URL are cached for a year (`immutable`), so change a file and the version number changes by itself.
- `templates/`, `theme.json` and `theme.js` are never served.
- Scripts and styles must come from your own server (the strict policy), so put libraries in `assets/` instead of linking to a CDN. See section 9 for other options.

Guides: [Bootstrap](BOOTSTRAP-THEME.md), [Tailwind](TAILWIND-THEME.md). Plain CSS: link your file with `{% asset %}`. A design-tool export: copy its CSS, JS, images and fonts into `assets/`, rename the HTML to a template, then replace the text with tags (see the Bootstrap guide, step "Export to template"; the steps are the same for any export).

## 8) Multiple menus

Declare them in `theme.json` (`menus`). The site owner fills each one in Admin, Menu, choosing the location at the top. In a template use `menu.<name>`.

## 9) Security model

1. Templates are logic-less. They cannot read files, run code or reach the network.
2. Every printed value is escaped. Only CMS-made HTML is raw.
3. Strict Content Security Policy by default: scripts only from your server, no inline scripts. Inline `<script>` blocks do not run.
4. Optional per theme: Admin, Appearance, "Content security policy", choose "Allow inline scripts". This weakens protection against XSS, because an injected script could run too. Use it only when needed.
5. Theme files are served from `assets/` only, with a type allow-list and no path tricks.

## 10) Advanced mode: server-side `theme.js`

Some themes need real code on the server (custom data, API calls, post-processing). Basata allows it as an option for the site owner.

- Off by default. A `theme.js` in a template theme is not even loaded until the admin turns it on.
- Admin, Appearance shows "Advanced mode (runs code)" with a warning that the theme runs code on your server. Turning it on needs the admin password and a confirmation checkbox. It is logged.
- Only admins can turn it on, per theme.

`theme.js` exports two optional hooks:

```
export default {
  data(ctx, data, basata) { return { latest: basata.posts({ limit: 3 }) }; },
  afterRender(html, ctx, basata) { return html; },
};
```

`data` adds values to the template. `afterRender` can change the final HTML. Both receive the [`basata` object](THEME-API.md).

Honest limits: this is NOT a sandbox. The code runs with the same rights as the Basata server and can read files and the network. `node:vm` is not a security boundary, so Basata does not pretend it is. Turn it on only for themes you wrote or fully reviewed. A working example is in `examples/theme-advanced/`.

## 11) Troubleshooting

| Problem | Fix |
|---|---|
| "Template error" page | Open it signed in as admin: it shows file and line |
| Tag prints literally | Check spelling of the tag and the closing `{% endif %}` / `{% endfor %}` |
| Style file not loading | Use `{% asset %}`; check the file is inside `assets/` and has an allowed extension |
| Inline script does nothing | Strict policy. Move it to a file in `assets/` or switch the policy (section 9) |
| Field box missing in the editor | The field must be declared in `theme.json`; the theme must be active; check `for` and `templates` |
