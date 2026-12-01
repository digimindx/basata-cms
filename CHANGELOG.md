# Changelog

## 2.4.0

Page builder: images from the media library
- The image element has a "Choose from the media library" button. It opens the normal media picker, so you can upload a file or reuse one, and the picture shows on the canvas immediately. The address field stays for an external link.
- The model now keeps the media id beside the address, and fills the alt text from the media file when it is empty.
- Image addresses are restricted to web addresses and files the CMS serves (`/uploads/...`). `javascript:`, `data:` and anything else is dropped before the theme is written.
- Docs: the builder tutorial (Arabic and English) explains the picker.
- Tests: image address rules and the picked file reaching the generated template.

## 2.3.0

Page builder
- New screen: Admin, Theme builder. A component library on the left, the page in the middle, the outline and settings on the right.
- 25 ready components in 8 groups: navbars, heroes, columns, product and post grids, media, contact and search, CMS blocks (post content, page content, menu, post list), footers. Light and dark variants.
- One model per theme: sections, each with up to four columns of elements. Elements: heading, text, badge, image, button, divider, spacer, list, site title, menu, search box, and the CMS elements post title, details, image, content, categories, comments and post grid.
- The generator writes a real theme folder: templates in the logic-less language, partials, one stylesheet from three colors and a font, and theme.json. It never writes theme.js, so a built theme cannot run code.
- Safe writer: fixed folder, file allow-list, no traversal, size caps, atomic writes, a copy of the previous version before every overwrite, and it refuses to touch a theme it did not build.
- Preview without publishing: `/theme-preview/<id>/` for admins and editors only.
- API: GET /api/builder, GET /api/builder/model, POST /api/builder/save, POST /api/builder/delete, POST /api/builder/restore. All need the admin password again and are logged.
- `node scripts/builder-demo.js` generates a theme from a fixed model, without the UI.
- Docs: new Arabic and English builder tutorial.

## 2.2.1

Fix
- The comments section (list, form and notice) and the password form now carry their own layout, served at `/cms.css` and linked from every page. Before, they only looked right in themes that happened to style `.comment-form`, so on the landing and Bootstrap themes the labels, inputs and the Send button overlapped and the list showed bullets. Now every theme, including right-to-left and phone widths, gets a clean form. Theme CSS can still override the `cms-` classes.
- The contact form shortcode uses the same markup, so it looks right in every theme.
- The hidden anti-bot field no longer widens the page (it caused a horizontal scrollbar on some themes).
- Tests: a unit test for the comment and password forms in classic, midnight, landing and bootstrap-starter, and browser checks for phone layout and horizontal scroll.

## 2.2.0

Template themes
- New logic-less template engine: `{{ value }}` (always escaped), `include`, `asset`, `for/else`, `if/elif/else`, `query`. No code runs in templates. Limits on depth, steps, output size and query size. Errors show file and line (details only to admins and editors).
- WordPress-style template hierarchy: `front-page`, `page-template-<id>`, `page-<slug>`, `page`, `single-template-<id>`, `single`, `category-<slug>`, `tag-<slug>`, `archive`, `search`, `404`, `index`.
- Themes declare templates, custom fields (text, textarea, url, number, image) and menu locations in `theme.json`. The editor gets a Template box and a custom fields panel. The menu screen picks the menu location.
- Assets: `assets/` served with correct types, a type allow-list, year-long cache for versioned URLs. `templates/`, `theme.json` and `theme.js` are never served. No CSS framework is assumed by the core.
- One documented theme API: the same names as template values and as the `basata` object in advanced themes (`site`, `menu`, `renderMenu`, `posts`, `pages`, `getPost`, `field`, `asset`, `url`).
- Advanced mode: optional server-side `theme.js` hooks (`data`, `afterRender`). Off by default, admin only, needs password and confirmation, logged. Optional relaxed CSP per theme. Not a sandbox, documented honestly.
- Sample themes: `landing` (hero, columns, circles, products grid; plain CSS) and `bootstrap-starter` (Bootstrap 5.3.3 bundled as static files, MIT). `examples/theme-advanced` shows advanced mode.
- Old JS themes (classic, midnight, ocean) work unchanged.

Docs: new Arabic and English guides: Themes, Theme API, landing walkthrough, Bootstrap and exports, Tailwind. The old theme guide is now THEMES-JS.

## 2.1.0

Features
- Pages can have a parent page (two levels). A child page lives at `/parent/child`; the short `/child` address redirects (301).
- A post can be attached to a page ("Show on page" in the post editor). The page shows its posts as cards, with paging.
- The top menu builds dropdowns automatically for pages that have published child pages. Old themes keep working.
- Editor, menu screen, sitemap, canonical links and password unlock use the new addresses.
- New API: `GET /api/page-options`. New post fields `pageId`, `parentId`, and `url` in post views.

Security
- Password policy: 12+ characters, common passwords and patterns refused, no email name or name inside.
- Two-step login (TOTP) with recovery codes, replay protection, encrypted secret. `scripts/reset-password.js` also turns it off.
- Idle session timeout (default 2 hours, setting `sessionIdleMinutes`) with a sliding cookie; hard limit 7 days.
- Comment caps (pending queue, per post, per IP per day).
- Import skips bad items instead of failing with a server error and no longer trusts ids from the file.
- Regression tests: broken cookies, malformed paths, traversal.

Docs: Arabic and English guides updated; GitHub placeholders set to `digimindx`.

## 2.0.0

Database layer (SQLite default, PostgreSQL, JSON), install wizard, security fixes from the v1 report, Nginx and Apache guides, full AR and EN docs, plugin and theme examples.
