# Basata CMS: Technical Documentation

Language: English. (ملخص بالعربي في أول كل جزء. الكود نفسه والتعليقات بالإنجليزية عشان يبقى مفهوم لأي مبرمج.)

This is the one technical document for Basata. It has three parts:

- **Part A**: how the system is built (read this first).
- **Part B**: recipes for changing it (add a block, a screen, an API route, a theme, a plugin).
- **Part C**: the generated reference. It explains every class, function and method, one by one, with parameters and return values. It is built from the comments in the code, so it cannot drift from the code.

> ملخص: الجزء A يشرح الهيكل العام. الجزء B خطوات لتعديل النظام (عنصر جديد في المحرر، شاشة جديدة، قالب، إضافة). الجزء C مرجع كامل لكل دالة وكلاس، ويتولد تلقائياً من التعليقات داخل الكود بالأمر `npm run docs`.

## Part A. Architecture

### A1. The rules this project follows

- **Pure JavaScript.** No TypeScript, no Next.js, no Nest, no Express. Backend: Node.js. Frontend: React.
- **Zero npm packages for the server.** Everything uses what ships inside Node (`node:http`, `node:fs`, `node:crypto`, `node:test`). There is no `node_modules` folder and no `npm install` step.
- **React is the only library, and it is vendored.** The two React files live in `admin/vendor/` (React 18.3.1, MIT license). There is no bundler and no JSX: components call `React.createElement` (named `h`). The browser loads the files as native ES modules.
- **Safe by default.** All content is escaped before it becomes HTML. Passwords use scrypt. Cookies are HttpOnly and SameSite=Strict. See A7.

### A2. Folder map

```
server/
  index.js        start script (reads PORT/HOST; prints the install token until installed)
  app.js          CmsApp: wires everything and handles each HTTP request
  api.js          Api: the admin REST API under /api
  site.js         Site: the public website (home, posts, pages, search, feed...)
  content.js      rules for posts: publish state, revisions, input cleaning
  lib/
    util.js       small helpers (slugify, escape, paginate...)
    hooks.js      Hooks: actions and filters for plugins
    store.js      Store: in-memory cache with write-through to a DB driver
    lib/db/       drivers (sqlite via node:sqlite, postgres via pgclient.js, json, memory)
  install.js      the web install wizard API (token gated)
  config.js       data/config.json and BASATA_* environment settings
  seed.js         first-run content
  ../installer/   wizard UI, ../sql/ plain schemas, ../deploy/ nginx, apache, systemd, ../examples/ plugin and theme
    auth.js       passwords, signed cookies, roles, RateLimiter
    http.js       Router, request context, static files, security headers
    markup.js     blocks to safe HTML, input cleaning for blocks
    media.js      upload checks (type + real bytes)
    themes.js     ThemeManager
    plugins.js    PluginManager
admin/            the React admin panel (served at /admin/)
  index.html, style.css, vendor/, js/{main,screens,editor,media,ui,api,i18n}.js
themes/           classic (base theme) and midnight (child theme)
plugins/          reading-time and contact-form (examples)
tests/            unit, API, docs and browser tests
scripts/gen-docs.js  builds Part C of this document
data/             created at run time: config.json, basata.sqlite (default), uploads/, secret.key
```

### A3. How a request flows

`CmsApp.handle()` in `server/app.js` is the single entry point. In order:

1. Decode the path (bad encoding gives 400) and add security headers.
2. Find the logged-in user from the `cms_session` cookie (`userFrom`).
3. `/admin/...` serves files from `admin/`. `/uploads/...` serves uploads with a sandbox CSP. `/theme/<id>/...` serves theme files.
4. Any `POST/PUT/DELETE` under `/api/` must carry the header `X-Requested-With: basata` (CSRF protection, see A7).
5. Plugin routes (`/p/<plugin>/...`) are checked, then the main `Router` (API routes, then public site routes).
6. Errors thrown as `HttpError` become JSON (for `/api`) or plain text, with the right status. Any other error is logged and answered with a generic 500.

### A4. The database

`Store` keeps every document in memory and writes each change through to a driver: SQLite (`node:sqlite`, default), PostgreSQL (our own wire client in `server/lib/db/pgclient.js`, no packages), or JSON file. Tables are `basata_*` (see `sql/*.sql`). Reads never hit the database. A failed write is retried. Use `scripts/migrate-db.js` to move between drivers.

Collections (each document has `id`, `createdAt`, `updatedAt`):

| Collection | Main fields |
|---|---|
| `users` | `name, email, role, passwordHash, sv` (`sv` = session version; raising it logs the user out everywhere) |
| `posts` | `type` (post or page), `title, slug, blocks[], excerpt, status, publishAt, publishedAt, authorId, categoryIds[], tagIds[], featuredMediaId, commentsOpen, passwordHash, seoTitle, seoDescription, revisions[]` |
| `terms` | `kind` (category or tag), `name, slug, description` |
| `media` | `file` (random stored name), `title, alt, mime, kind, size, uploadedBy` |
| `comments` | `postId, name, email, text, status` (pending, approved, spam) |
| `activity` | `userName, text` (last 200 kept) |
| `pluginData` | `plugin` + whatever the plugin stores |
| `settings` (object) | `siteTitle, tagline, language, theme, themeSettings, activePlugins, postsPerPage, ...` |
| `menus` (object) | `primary: [{label, url}]` |

Good to know: all data must fit in RAM, and only one Basata process may use a database at a time. The `Store` methods are `all, get, find, insert, update, remove, removeWhere, touch, setting, setSettings, setMenu, save, flush`. Cookie parsing, proxy IP (`TRUST_PROXY`), Host header (`siteUrl`) and Secure cookies were hardened in v2.

### A4b. Pages, parents and the menu

A page can have `parentId` (one level only). `postPath(store, post)` in `content.js` gives the public path (`/slug` or `/parent/child`). The router has `/:parent/:slug` before `/:slug`; a child requested at `/child` is redirected (301). `Site.navTree()` adds `children` to every menu item that points to a page with published child pages. A post with `pageId` is listed under that page by `postsOfPage()`. All of this lives in the post JSON, so no SQL change was needed.

### A5. Content model: blocks

A post body is an array of blocks, not HTML. Block types: `paragraph, heading, image, gallery, video, audio, quote, list, button, divider, code`. Each is a small object, for example `{type:"heading", level:2, text:"Prices"}`.

- The editor (`admin/js/editor.js`) edits the array.
- `sanitizeBlocks()` (server) throws away unknown types and unknown fields on every save.
- `renderBlocks()` / `renderBlock()` turn blocks into HTML. Text goes through `inline()` which escapes first and then allows only `**bold**`, `*italic*`, `` `code` `` and `[text](url)` (urls checked by `safeUrl`).
- Plugins can change the final HTML with the `post.html` filter, and add `[shortcodes]` that work inside paragraphs.

### A6. Themes and plugins

**Theme** = folder in `themes/` with `theme.json` (name, parent, settings), `theme.js` (functions that return HTML strings) and `style.css`.
Functions a theme can export: `layout, archive, post, page, notFound`. A child theme (`"parent": "classic"` in theme.json) only needs the parts it changes; anything missing is taken from the parent, and the parent's CSS loads first. Settings of type `color`, `select` and `text` become CSS variables (validated in `ThemeManager.resolveSettings`, so a setting cannot inject CSS).

**Plugin** = folder in `plugins/` with `plugin.json` and `index.js` exporting `activate(api)`. The `api` gives: `hooks` (`addAction`, `addFilter`), `addShortcode`, `addRoute` (public route at `/p/<plugin>/...`), `db` (the plugin's own storage), `getSetting`. Hooks available now:

| Hook | Type | Arguments |
|---|---|---|
| `post.html` | filter | `(html, post)` returns html |
| `head.html` | filter | `(html, page)` returns html for `<head>` |
| `post.saved` | action | `(post)` |
| `comment.created` | action | `(post)` |

A plugin is server code with full Node access. Only install plugins you trust. Only admins can switch plugins on or off.

### A7. Security measures (and where they live)

| Risk | Defense | Where |
|---|---|---|
| Stored XSS in content | everything escaped; unknown block types dropped; urls limited to http, https, mailto, tel and relative | `markup.js`, `util.js` |
| Malicious uploads | allow-list of types; real file bytes must match the extension; SVG and HTML refused; random file names; served with `Content-Security-Policy: sandbox`; size limit | `media.js`, `app.js` |
| Path traversal | `serveFile` resolves the path and refuses anything outside its folder | `http.js` |
| Password theft | scrypt with random salt; constant-time compare; same work done for unknown emails | `auth.js`, `api.js` |
| Brute force | 10 login tries per 15 minutes per IP+email; comments and contact form are rate limited; honeypot field | `auth.js`, `site.js` |
| CSRF | SameSite=Strict cookie plus required `X-Requested-With` header on changes | `app.js` |
| Session theft | HttpOnly cookie, HMAC signature, 7 days, session version invalidates old logins on password change | `auth.js`, `api.js` |
| Privilege errors | every API route names the capability it needs; contributors cannot publish; authors cannot touch others' posts | `api.js`, `auth.js` |
| CSS injection via theme settings | values validated per type | `themes.js` |
| Weak passwords | 12+ characters, common-password and pattern check, no email name or name inside | `lib/auth.js` (`checkPassword`) |
| Stolen password | optional TOTP two-step login (RFC 6238), recovery codes, replay protection, secret sealed with AES-256-GCM | `lib/auth.js`, `api.js` |
| Abandoned sessions | idle timeout (`sessionIdleMinutes`) with a sliding signed cookie, 7 day hard limit | `app.js` (`userFrom`, `issueSession`) |
| Comment floods | caps on pending, per post and per IP per day, plus rate limit | `site.js` |
| Install takeover | the wizard needs a one-time install token printed on the server console, and closes after install | `install.js` |
| Info leaks | password-protected posts hide body, excerpt and search text; exports never contain password hashes | `site.js`, `content.js`, `api.js` |

Known limits (be honest about them): there is no HTTPS inside the app (put it behind a reverse proxy or use a host that gives HTTPS, and set `SECURE_COOKIES=1`); no email sending (so no password reset by email; an admin resets passwords in Users); the JSON store is not for heavy traffic with many writers.

### A8. Running and testing

```
node server/index.js            # start (PORT=3000 HOST=127.0.0.1 by default)
npm test                        # 40+ unit and API tests (node:test, no packages)
node tests/e2e/browser.mjs      # real Chrome test (needs google-chrome)
npm run docs                    # rebuild this document
```

## Part B. Recipes

### B1. Add a new block type (example: "callout")

1. `server/lib/markup.js`: add a `case 'callout'` in `renderBlock` (return escaped HTML) and in `sanitizeBlocks` (keep only the fields you want).
2. `admin/js/editor.js`: add `'callout'` to `BLOCK_TYPES`, a default in `newBlock`, and a `case 'callout'` in `BlockBody` (the inputs).
3. `admin/js/i18n.js`: add the label `callout` in both languages.
4. `themes/classic/style.css`: style `.block-callout` if you used that class.
5. Add a line to `tests/unit.test.js` that renders the block.

### B2. Add an admin screen

1. Write a component in `admin/js/screens.js` (use `useLoad` to fetch, `Input`, `Button`, `useToast`).
2. `admin/js/main.js`: add one entry to `NAV` (key, hash, icon, capability) and one `case` in `Screen`.
3. `admin/js/i18n.js`: add the texts.

### B3. Add an API route

In `Api.register` (`server/api.js`) add one line, for example:

```js
this.route(r, 'GET', '/api/hello', 'edit_posts', (ctx) => ctx.json({ hi: ctx.user.name }));
```

The third argument is the capability needed (`null` = any logged-in user). For changes (`POST/PUT/DELETE`) read the body with `await ctx.body()` and validate it. Add a test in `tests/api.test.js`. Run `npm run docs` and the route appears in the table in Part C.

### B4. Make a theme

Copy `themes/midnight` (child theme) or `themes/classic` (full theme). Rename the folder (lowercase letters, digits, dashes). Edit `theme.json`. To change only colors, a child theme with new `settings` defaults and a short `style.css` is enough. To change the HTML, export your own `layout`, `archive`, `post`, `page` or `notFound`. Restart the server: the theme appears in Appearance.

### B5. Make a plugin

```js
// plugins/hello/plugin.json
{ "name": "Hello", "description": "Adds [hello] shortcode", "version": "1.0.0" }

// plugins/hello/index.js
export function activate(api) {
  api.addShortcode('hello', (attrs) => `<b>Hello ${attrs.name || 'world'}</b>`);
  api.hooks.addFilter('post.html', (html) => html + '<hr>');
}
```

Restart, open Plugins, switch it on. Write `[hello name="Ali"]` in a paragraph. Remember: a shortcode returns HTML, so escape anything that came from a user (`esc()` from `server/lib/util.js`).

### B6. Ideas for later (not built, on purpose)

Custom post types, nested categories, image cropping on the server, multiple menus, email notifications, two-factor login, a database adapter. Each can be added with the recipes above; the hooks and the `Store` interface were kept small to make that easy.
