# Write a theme

> Old style (JavaScript render functions). For the new template themes see THEMES.md.

A theme decides how the public site looks. A working example is in `examples/theme-ocean/`, tested by `npm test`.

## 1) The folder

```
themes/ocean/
  theme.json     name, description, parent, color and font settings
  style.css      styles (optional)
  theme.js       functions that return HTML (optional)
```

The folder name is the theme id (lowercase letters, digits, dashes). A theme needs only `theme.json`.

## 2) Child themes (the easy way)

A theme can name a `parent`. It then inherits everything from the parent and changes only what it wants. Midnight and Ocean are children of Classic.

```
cp -r examples/theme-ocean themes/ocean
```

Restart Basata, open Admin, Appearance and choose Ocean. The site now uses Classic's HTML, Ocean's colors and Ocean's extra CSS, and Ocean's own 404 page.

`theme.json`:

```
{
  "name": "Ocean",
  "description": "Short text.",
  "version": "1.0.0",
  "parent": "classic",
  "settings": [
    { "key": "accent", "label": "Accent color", "type": "color", "default": "#0b6fa4", "css": "--accent" }
  ]
}
```

## 3) Settings (the Customize box)

Each setting appears in Admin, Appearance, Customize theme. Basata turns the value into a CSS variable on `:root`, named by `css`. Types:

| `type` | Extra fields | Notes |
|---|---|---|
| `color` | | Must be a hex color like `#1a7f64` |
| `select` | `options: [...]` | Value must be one of the options |
| `text` | | Must not contain `; { } < >` |

Use the variables in `style.css`: `color: var(--accent);`. The Classic theme defines `--accent`, `--bg`, `--text` and `--font`.

## 4) CSS

`style.css` of the whole chain is loaded, parent first, then child. Override only what you need. Test right-to-left too: the site language Arabic sets `dir="rtl"` on the page, so prefer `margin-inline-start` over `margin-left`.

## 5) Render functions (`theme.js`)

`theme.js` exports a default object of functions. Each receives a data object and returns an HTML string. Basata looks in the child first, then in the parent, for each name.

| Function | Receives (`d`) | Draws |
|---|---|---|
| `layout(c)` | `site, title, body, head, nav, cssHrefs, cssVars, footerText, query` | The whole page: head, header, menu, footer |
| `archive(d)` | `site, heading, posts, pager, query, isHome` | Home, category, tag and search lists |
| `post(d)` | `site, post, comments, commentsOpen, sent` | One post |
| `page(d)` | `site, post, posts, pager, children` | One static page. `posts` are the posts attached to the page (cards, with `pager`), `children` are its child pages (`{title,url}`) |
| `notFound(d)` | `site` | 404 |

`d.site` has `title`, `tagline`, `lang`, `dir`, `url`, `postsPerPage`. A post (`d.post`) has `title`, `url`, `html`, `excerpt`, `image`, `imageAlt`, `dateText`, `author`, `categories`, `tags`, `locked`.

Example, a child theme that only changes the 404 page:

```
import { esc } from '../../server/lib/util.js';

function notFound(d) {
  return `<h1>404</h1><p>${esc(d.site.title)}: this page sailed away.</p>`;
}

export default { notFound };
```

### The menu and dropdowns

`c.nav` in `layout` is a list of `{label, url, children?}`. When a menu item points to a page that has published child pages, `children` is a list of `{label, url}`. A theme that ignores `children` still works (it just shows the parent link). Classic shows a dropdown with the CSS classes `.has-sub` and `.sub`. Post data (`post.url`) is already the right address, including `/parent/child` for child pages, so always use `url` and never build links from `slug`.

## 6) Rules

1. Always pass text through `esc()` before it goes into HTML, unless it is the ready `post.html` (already safe).
2. Do not load scripts from other sites. The site's Content Security Policy only allows scripts from your own server, so such scripts would be blocked.
3. Images from `https:` addresses are allowed. Fonts and CSS from other sites are not, by default. Put files in your theme folder instead. Files in the theme folder are served at `/theme/<id>/<file>`.
4. Keep `layout` accessible: `lang` and `dir` on `<html>`, a `<main>` element, a visible focus outline.

## 7) A full theme without a parent

Copy `themes/classic/` to `themes/mytheme`, remove `"parent"`, and edit `theme.js` and `style.css` freely. It must export all five functions.
