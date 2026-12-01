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

## Part C. Generated reference (every class, function and method)

This part is generated from the comments in the source code by `npm run docs`. It lists 406 items. If you change the code, change its comment and run the command again.

### HTTP routes

| Method | Path | Permission needed | Defined in |
|---|---|---|---|
| GET | `/api/auth/me` | any logged-in user | `server/api.js` |
| POST | `/api/auth/mfa/setup` | any logged-in user | `server/api.js` |
| POST | `/api/auth/mfa/enable` | any logged-in user | `server/api.js` |
| POST | `/api/auth/mfa/disable` | any logged-in user | `server/api.js` |
| POST | `/api/auth/password` | any logged-in user | `server/api.js` |
| GET | `/api/posts` | edit_posts | `server/api.js` |
| GET | `/api/page-options` | edit_posts | `server/api.js` |
| POST | `/api/posts` | edit_posts | `server/api.js` |
| GET | `/api/posts/:id` | edit_posts | `server/api.js` |
| PUT | `/api/posts/:id` | edit_posts | `server/api.js` |
| DELETE | `/api/posts/:id` | edit_posts | `server/api.js` |
| POST | `/api/posts/:id/restore` | edit_posts | `server/api.js` |
| POST | `/api/posts/:id/revisions/:n/restore` | edit_posts | `server/api.js` |
| POST | `/api/terms` | manage_terms | `server/api.js` |
| PUT | `/api/terms/:id` | manage_terms | `server/api.js` |
| DELETE | `/api/terms/:id` | manage_terms | `server/api.js` |
| GET | `/api/media` | upload_files | `server/api.js` |
| POST | `/api/media/upload` | upload_files | `server/api.js` |
| PUT | `/api/media/:id` | upload_files | `server/api.js` |
| DELETE | `/api/media/:id` | upload_files | `server/api.js` |
| GET | `/api/comments` | moderate_comments | `server/api.js` |
| PUT | `/api/comments/:id` | moderate_comments | `server/api.js` |
| DELETE | `/api/comments/:id` | moderate_comments | `server/api.js` |
| GET | `/api/menu` | edit_posts | `server/api.js` |
| PUT | `/api/menu` | manage_options | `server/api.js` |
| GET | `/api/users` | manage_users | `server/api.js` |
| POST | `/api/users` | manage_users | `server/api.js` |
| PUT | `/api/users/:id` | manage_users | `server/api.js` |
| DELETE | `/api/users/:id` | manage_users | `server/api.js` |
| GET | `/api/settings` | read | `server/api.js` |
| PUT | `/api/settings` | manage_options | `server/api.js` |
| GET | `/api/themes` | manage_themes | `server/api.js` |
| GET | `/api/theme-editor` | edit_posts | `server/api.js` |
| POST | `/api/themes/advanced` | manage_themes | `server/api.js` |
| POST | `/api/themes/csp` | manage_themes | `server/api.js` |
| POST | `/api/themes/activate` | manage_themes | `server/api.js` |
| PUT | `/api/themes/settings` | manage_themes | `server/api.js` |
| GET | `/api/plugins` | manage_plugins | `server/api.js` |
| POST | `/api/plugins/:id/toggle` | manage_plugins | `server/api.js` |
| GET | `/api/dashboard` | read | `server/api.js` |
| GET | `/api/tools/health` | manage_options | `server/api.js` |
| GET | `/api/tools/export` | manage_options | `server/api.js` |
| POST | `/api/tools/import` | manage_options | `server/api.js` |
| POST | `/api/auth/login` | public | `server/api.js` |
| POST | `/api/auth/logout` | public | `server/api.js` |
| GET | `/api/terms` | any logged-in user | `server/api.js` |
| GET | `/api/public/posts` | public | `server/api.js` |
| GET | `/api/public/posts/:slug` | public | `server/api.js` |
| GET | `/` | public | `server/site.js` |
| GET | `/post/:slug` | public | `server/site.js` |
| GET | `/category/:slug` | public | `server/site.js` |
| GET | `/tag/:slug` | public | `server/site.js` |
| GET | `/search` | public | `server/site.js` |
| POST | `/comment` | public | `server/site.js` |
| POST | `/unlock/:id` | public | `server/site.js` |
| GET | `/feed.xml` | public | `server/site.js` |
| GET | `/sitemap.xml` | public | `server/site.js` |
| GET | `/robots.txt` | public | `server/site.js` |
| GET | `/:parent/:slug` | public | `server/site.js` |
| GET | `/:slug` | public | `server/site.js` |
| GET | `/api/install/status` | install token (only before installation) | `server/install.js` |
| POST | `/api/install/check-db` | install token (only before installation) | `server/install.js` |
| POST | `/api/install/run` | install token (only before installation) | `server/install.js` |

## Source files

### `admin/js/api.js`

_Talks to the server. Every change carries the X-Requested-With header the server requires._

#### `request`  <sub>line 11</sub>

`export async function request(method, url, body, headers = {})`

Send a request to /api and return the parsed JSON. Throws an Error with the server message on failure.

**Parameters**

- `method` (`string`): HTTP method.
- `url` (`string`): Path starting with /api.
- `[body]` (`object|File|null`): A JSON object, or a File for uploads.
- `[headers]` (`Record<string,string>`): Extra headers.

**Returns:** `Promise<any>`. Parsed JSON response.

#### `get`  <sub>line 32</sub>

`get: (u) => request('GET', u),`

GET helper. @param {string} u Url. @returns {Promise<any>} Data.

#### `post`  <sub>line 34</sub>

`post: (u, b = {}) => request('POST', u, b),`

POST helper. @param {string} u Url. @param {object} b Body. @returns {Promise<any>} Data.

#### `put`  <sub>line 36</sub>

`put: (u, b = {}) => request('PUT', u, b),`

PUT helper. @param {string} u Url. @param {object} b Body. @returns {Promise<any>} Data.

#### `del`  <sub>line 38</sub>

`del: (u) => request('DELETE', u),`

DELETE helper. @param {string} u Url. @returns {Promise<any>} Data.

#### `upload`  <sub>line 40</sub>

`upload: (file) => request('POST', '/api/media/upload', file, { 'X-Filename': encodeURIComponent(file.name), 'Content-Type': 'application/octet-stream' }),`

Upload one file to the media library. @param {File} file The file. @returns {Promise<object>} The new media item.

### `admin/js/editor.js`

_The post/page editor: a list of simple blocks plus a settings sidebar._

#### `newBlock`  <sub>line 14</sub>

`export function newBlock(type)`

A new empty block of the given type.

**Parameters**

- `type` (`string`): One of BLOCK_TYPES.

**Returns:** `object`. The block.

#### `BlockBody`  <sub>line 34</sub>

`function BlockBody({ b, set, pick, mediaById })`

Editor for one block, depending on its type.

**Returns:** `object`. React element.

#### `up`  <sub>line 36</sub>

`const up = (patch) => set({ ...b, ...patch });`

Change some fields of this block.

#### `preview`  <sub>line 38</sub>

`const preview = (id) => (mediaById[id] ? h('img', { src: mediaById[id].url, className: 'thumb', alt: '' }) : null);`

Small image preview for a media id (nothing when unknown).

#### `PostEditor`  <sub>line 62</sub>

`export function PostEditor({ id, type, user, nav })`

The editor screen for one post or page (id "new" creates one).

**Returns:** `object`. React element.

#### `warn`  <sub>line 80</sub>

`const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };`

Ask the browser to warn before the page is closed with unsaved changes.

#### `set`  <sub>line 87</sub>

`const set = (patch) => { setPost({ ...post, ...patch }); setDirty(true); };`

Change fields of the post and mark the editor as having unsaved changes.

#### `setBlock`  <sub>line 90</sub>

`const setBlock = (i, b) => set({ blocks: post.blocks.map((x, j) => (j === i ? b : x)) });`

Replace the block at position i.

#### `move`  <sub>line 92</sub>

`const move = (i, d) => { const a = [...post.blocks]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set({ blocks: a }); };`

Move block i up (d = -1) or down (d = 1).

#### `toggleTerm`  <sub>line 94</sub>

`const toggleTerm = (key, tid) => set({ [key]: post[key].includes(tid) ? post[key].filter((x) => x !== tid) : [...post[key], tid] });`

Add a category or tag id to the post, or remove it when already there.

#### `save`  <sub>line 97</sub>

`const save = async (status) =>`

Save the post (create or update), optionally with a new status, then show a message.

#### `restoreRev`  <sub>line 108</sub>

`const restoreRev = async (n) => { try { setPost(await api.post(`/api/posts/${id}/revisions/${n}/restore`)); flash(t('saved')); } catch (e) { flash(e.message, true); } };`

Restore an older revision (n is its index) and reload the post.

#### `pickFn`  <sub>line 111</sub>

`const pickFn = (kind, multiple, cb) => setPicker({ kind, multiple, cb });`

Open the media picker for one kind of file and remember what to do with the choice.

#### `setField`  <sub>line 116</sub>

`const setField = (key, v) => set({ fields: { ...(post.fields || {}), [key]: v } });`

Change one custom field value.

### `admin/js/i18n.js`

_Interface texts in Arabic and English. t("key") returns the text in the current language._

#### `t`  <sub>line 78</sub>

`export function t(key)`

Translate a key into the current interface language (falls back to the key itself).

**Parameters**

- `key` (`string`): Text key.

**Returns:** `string`. The text.

#### `getLang`  <sub>line 86</sub>

`export function getLang()`

Current interface language.

**Returns:** `string`. "ar" or "en".

#### `setLang`  <sub>line 94</sub>

`export function setLang(l)`

Switch the interface language, remember it, and set the page direction.

**Parameters**

- `l` (`string`): "ar" or "en".

#### `applyDir`  <sub>line 101</sub>

`export function applyDir()`

Set the html lang and dir attributes from the current language.

### `admin/js/main.js`

_App shell: checks the login, shows the sidebar, and switches screens by the #/hash in the address bar._

#### `useRoute`  <sub>line 19</sub>

`function useRoute()`

Hook: the current route, from the part of the url after "#".

**Returns:** `[string[], (hash:string)=>void]`. Route segments and a function to go to another hash.

#### `parse`  <sub>line 21</sub>

`const parse = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);`

Read the route segments from the url hash, for example "#/posts/abc" gives ["posts","abc"].

#### `on`  <sub>line 25</sub>

`const on = () => setRoute(parse());`

Update the route state when the hash changes.

#### `Screen`  <sub>line 37</sub>

`function Screen({ route, user, caps, nav })`

Pick the screen for a route.

**Returns:** `object`. React element.

#### `ok`  <sub>line 40</sub>

`const ok = (c) => !c || caps.includes(c);`

True when the user has the capability, or when no capability is needed.

#### `App`  <sub>line 62</sub>

`function App()`

The root component.

**Returns:** `object`. React element.

#### `load`  <sub>line 68</sub>

`const load = async () =>`

Ask the server who is logged in. Shows the login screen when nobody is.

#### `logout`  <sub>line 79</sub>

`const logout = async () => { await api.post('/api/auth/logout'); setAuth({ state: 'out' }); };`

Log out on the server and show the login screen.

### `admin/js/media.js`

_Media library screen and the picker used inside the editor._

#### `Thumb`  <sub>line 11</sub>

`function Thumb({ m })`

Thumbnail for one media item (image preview, or an icon for other kinds).

**Returns:** `object`. React element.

#### `Uploader`  <sub>line 21</sub>

`function Uploader({ onDone, flash })`

Upload button that sends several files one by one.

**Returns:** `object`. React element.

#### `go`  <sub>line 25</sub>

`const go = async (files) =>`

Upload the chosen files one by one and show an error for each failure.

#### `MediaPicker`  <sub>line 43</sub>

`export function MediaPicker({ kind, multiple, onPick, onClose })`

Dialog to pick one (or several) media items, with upload built in.

**Returns:** `object`. React element.

#### `toggle`  <sub>line 49</sub>

`const toggle = (m) => (multiple ? setSel((s) => (s.some((x) => x.id === m.id) ? s.filter((x) => x.id !== m.id) : [...s, m])) : onPick([m]));`

Select a tile (when many files can be picked) or pick it right away.

#### `MediaScreen`  <sub>line 62</sub>

`export function MediaScreen()`

The Media screen: grid of files, edit name and alt text, copy link, delete.

**Returns:** `object`. React element.

#### `save`  <sub>line 68</sub>

`const save = async () => { try { await api.put('/api/media/' + open.id, { title: open.title, alt: open.alt }); flash(t('saved')); setOpen(null); reload(); } catch (e) { flash(e.message, true); } };`

Save the name and description of the open media item.

#### `del`  <sub>line 70</sub>

`const del = async () => { if (!confirm(t('confirmDelete'))) return; try { await api.del('/api/media/' + open.id); setOpen(null); reload(); } catch (e) { flash(e.message, true); } };`

Delete the open media item after the user confirms.

### `admin/js/screens.js`

_All admin screens except the editor and media library._

#### `AuthScreen`  <sub>line 11</sub>

`export function AuthScreen({ onDone })`

Login form. (First-time setup is done by the install wizard at /install.)

**Returns:** `object`. React element.

#### `u`  <sub>line 16</sub>

`const u = (k) => (v) => setF({ ...f, [k]: v });`

Make a setter for one field of the form.

#### `submit`  <sub>line 18</sub>

`const submit = async (e) =>`

Send the login form to the server.

#### `Dashboard`  <sub>line 37</sub>

`export function Dashboard({ user })`

Dashboard: counters, recently edited items and activity.

**Returns:** `object`. React element.

#### `box`  <sub>line 42</sub>

`const box = (label, n, href) => h('a', { className: 'stat', href }, h('b', null, n), h('span', null, label));`

One counter box on the dashboard, linking to its screen.

#### `PostList`  <sub>line 55</sub>

`export function PostList({ type, nav })`

List of posts or pages with status tabs, search, paging and delete.

**Returns:** `object`. React element.

#### `act`  <sub>line 63</sub>

`const act = async (fn) => { try { await fn(); reload(); } catch (e) { flash(e.message, true); } };`

Run an action, then reload the list; show the error when it fails.

#### `Terms`  <sub>line 84</sub>

`export function Terms()`

Categories and tags management.

**Returns:** `object`. React element.

#### `add`  <sub>line 89</sub>

`const add = async () => { try { await api.post('/api/terms', form); setForm({ ...form, name: '' }); reload(); } catch (e) { flash(e.message, true); } };`

Create the item from the form fields.

#### `del`  <sub>line 91</sub>

`const del = async (id) => { if (confirm(t('confirmDelete'))) { await api.del('/api/terms/' + id); reload(); } };`

Delete the item after the user confirms.

#### `Comments`  <sub>line 105</sub>

`export function Comments()`

Comment moderation.

**Returns:** `object`. React element.

#### `set`  <sub>line 109</sub>

`const set = async (id, s) => { await api.put('/api/comments/' + id, { status: s }); reload(); };`

Change one field of an item in the list.

#### `del`  <sub>line 111</sub>

`const del = async (id) => { if (confirm(t('confirmDelete'))) { await api.del('/api/comments/' + id); reload(); } };`

Delete the item after the user confirms.

#### `MenuScreen`  <sub>line 124</sub>

`export function MenuScreen()`

Edit the main navigation menu.

**Returns:** `object`. React element.

#### `set`  <sub>line 135</sub>

`const set = (i, patch) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));`

Change one field of an item in the list.

#### `move`  <sub>line 137</sub>

`const move = (i, d) => { const a = [...items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setItems(a); };`

Move item i up (d = -1) or down (d = 1).

#### `save`  <sub>line 139</sub>

`const save = async () => { try { setItems(await api.put('/api/menu?name=' + encodeURIComponent(name), items)); flash(t('saved')); } catch (e) { flash(e.message, true); } };`

Send the form values to the server and show a message.

#### `Appearance`  <sub>line 154</sub>

`export function Appearance()`

Pick the active theme and customize its colors and fonts.

**Returns:** `object`. React element.

#### `setAdvanced`  <sub>line 163</sub>

`const setAdvanced = async (enabled) =>`

Turn the advanced (server code) mode of the active theme on or off; needs the password.

#### `setCsp`  <sub>line 168</sub>

`const setCsp = async (mode) => { try { await api.post('/api/themes/csp', { id: active.id, mode }); flash(t('saved')); reload(); } catch (e) { flash(e.message, true); } };`

Choose the content security policy of the active theme.

#### `activate`  <sub>line 170</sub>

`const activate = async (id) => { await api.post('/api/themes/activate', { id }); reload(); };`

Switch the site to this theme.

#### `save`  <sub>line 172</sub>

`const save = async () => { try { await api.put('/api/themes/settings', { id: data.active, values: vals }); flash(t('saved')); reload(); } catch (e) { flash(e.message, true); } };`

Send the form values to the server and show a message.

#### `Plugins`  <sub>line 195</sub>

`export function Plugins()`

Turn plugins on and off.

**Returns:** `object`. React element.

#### `toggle`  <sub>line 199</sub>

`const toggle = async (p) => { try { await api.post(`/api/plugins/${p.id}/toggle`, { active: !p.active }); reload(); } catch (e) { flash(e.message, true); } };`

Turn the plugin on or off.

#### `Users`  <sub>line 210</sub>

`export function Users({ user })`

User management (add users, change role or password, delete).

**Returns:** `object`. React element.

#### `roleLabel`  <sub>line 216</sub>

`const roleLabel = (r) => t(r === 'author' ? 'authorRole' : r);`

The translated name of a role.

#### `add`  <sub>line 218</sub>

`const add = async () => { try { await api.post('/api/users', form); setForm({ name: '', email: '', password: '', role: 'author' }); reload(); flash(t('createdOk')); } catch (e) { flash(e.message, true); } };`

Create the item from the form fields.

#### `setRole`  <sub>line 220</sub>

`const setRole = async (u, role) => { try { await api.put('/api/users/' + u.id, { role }); reload(); } catch (e) { flash(e.message, true); } };`

Change the role of a user.

#### `setPass`  <sub>line 222</sub>

`const setPass = async (u) => { const p = prompt(t('newPassword')); if (p) try { await api.put('/api/users/' + u.id, { password: p }); flash(t('saved')); } catch (e) { flash(e.message, true); } };`

Ask for a new password and set it for the user (this logs the user out everywhere).

#### `del`  <sub>line 224</sub>

`const del = async (u) => { if (confirm(t('confirmDelete'))) try { await api.del('/api/users/' + u.id); reload(); } catch (e) { flash(e.message, true); } };`

Delete the item after the user confirms.

#### `Settings`  <sub>line 240</sub>

`export function Settings({ user })`

Site settings and the password change form for the current user.

**Returns:** `object`. React element.

#### `u`  <sub>line 252</sub>

`const u = (k) => (v) => setS({ ...s, [k]: v });`

Make a setter for one field of the form.

#### `save`  <sub>line 254</sub>

`const save = async () => { try { await api.put('/api/settings', s); flash(t('saved')); } catch (e) { flash(e.message, true); } };`

Send the form values to the server and show a message.

#### `changePw`  <sub>line 256</sub>

`const changePw = async () => { try { await api.post('/api/auth/password', pw); setPw({ current: '', next: '' }); flash(t('saved')); } catch (e) { flash(e.message, true); } };`

Change the password of the current user.

#### `mfaStart`  <sub>line 258</sub>

`const mfaStart = async () => { try { const r = await api.post('/api/auth/mfa/setup', { password: mfa.password }); setMfa({ ...mfa, setup: r, password: '' }); } catch (e) { flash(e.message, true); } };`

Start two-step login setup (needs the password).

#### `mfaConfirm`  <sub>line 260</sub>

`const mfaConfirm = async () => { try { const r = await api.post('/api/auth/mfa/enable', { code: mfa.code }); setMfaOn(true); setMfa({ password: '', code: '', setup: null, codes: r.recoveryCodes }); } catch (e) { flash(e.message, true); } };`

Confirm the setup with a code from the app.

#### `mfaOff`  <sub>line 262</sub>

`const mfaOff = async () => { try { await api.post('/api/auth/mfa/disable', { password: mfa.password, code: mfa.code }); setMfaOn(false); setMfa({ password: '', code: '', setup: null, codes: null }); flash(t('saved')); } catch (e) { flash(e.message, true); } };`

Turn two-step login off (needs password and a code).

#### `Tools`  <sub>line 288</sub>

`export function Tools()`

Tools: system health, export and import.

**Returns:** `object`. React element.

#### `imp`  <sub>line 292</sub>

`const imp = async (e) =>`

Read the chosen export file and import it.

### `admin/js/ui.js`

_Small shared interface pieces built with React.createElement (no JSX, so no build step)._

#### `Field`  <sub>line 12</sub>

`export function Field({ label, hint, children })`

A labeled form field wrapper.

**Returns:** `object`. React element.

#### `Input`  <sub>line 21</sub>

`export function Input({ label, value, onChange, type = 'text', hint, multiline, rows = 3, ...rest })`

A text input bound to a value.

**Returns:** `object`. React element.

#### `Check`  <sub>line 33</sub>

`export function Check({ label, checked, onChange })`

A checkbox with a label.

**Returns:** `object`. React element.

#### `Button`  <sub>line 42</sub>

`export function Button({ variant = 'default', children, ...rest })`

A button. Variants: primary, danger, ghost.

**Returns:** `object`. React element.

#### `Modal`  <sub>line 51</sub>

`export function Modal({ title, onClose, children })`

A modal dialog over the page.

**Returns:** `object`. React element.

#### `Toast`  <sub>line 62</sub>

`export function Toast({ msg })`

Shows a short message at the bottom (success or error) and hides it after a few seconds.

**Returns:** `object|null`. React element.

#### `useToast`  <sub>line 70</sub>

`export function useToast()`

Hook: a toast state with a flash(text, error) function.

**Returns:** `[object|null, (text:string, error?:boolean)=>void]`. The message and the function that shows one.

#### `useLoad`  <sub>line 85</sub>

`export function useLoad(loader, deps = [])`

Hook: load data from the API and reload on demand.

**Parameters**

- `loader` (`()=>Promise<any>`): Function that returns the data.
- `deps` (`any[]`): When these change the data is loaded again.

**Returns:** {{data:any, error:string|null, reload:()=>void, loading:boolean}} The state.

#### `fmtDate`  <sub>line 102</sub>

`export function fmtDate(iso)`

Format an ISO date for the interface.

**Parameters**

- `iso` (`string|null`): ISO date string.

**Returns:** `string`. Local date and time text.

#### `toLocalInput`  <sub>line 111</sub>

`export function toLocalInput(iso)`

Convert an ISO date to the value format of a datetime-local input.

**Parameters**

- `iso` (`string|null`): ISO date string.

**Returns:** `string`. Local "YYYY-MM-DDTHH:mm" text, or empty.

#### `p`  <sub>line 115</sub>

`const p = (n) => String(n).padStart(2, '0');`

Pad a number to two digits.

#### `Badge`  <sub>line 124</sub>

`export function Badge({ status })`

Status badge for a post.

**Returns:** `object`. React element.

### `plugins/contact-form/index.js`

_Example plugin: a shortcode, a public route that receives the form, and a private page for admins._

#### `activate`  <sub>line 11</sub>

`export function activate(api)`

Called once when the plugin is switched on.

**Parameters**

- `api` (`object`): The plugin api (hooks, addShortcode, addRoute, db, getSetting).

**Returns:** {void}

#### `ar`  <sub>line 14</sub>

`const ar = () => api.getSetting('language', 'ar') === 'ar';`

True when the site language is Arabic.

#### `page`  <sub>line 26</sub>

`const page = (m) => ctx.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;text-align:center;padding:3em" dir="${ar() ? 'rtl' : 'ltr'}"><p>${esc(m)}</p><p><a href="/">${ar() ? 'الرئيسية' : 'Home'}</a></p>`);`

Send a small thank-you or error page.

### `plugins/reading-time/index.js`

_Example plugin: a filter that changes the HTML of every post._

#### `activate`  <sub>line 10</sub>

`export function activate(api)`

Called once when the plugin is switched on.

**Parameters**

- `api` (`object`): The plugin api (hooks, addShortcode, addRoute, db, getSetting).

**Returns:** {void}

### `scripts/gen-docs.js`

_Builds docs/TECHNICAL-REFERENCE.md from the JSDoc comments in the source, so the reference always matches the code._

#### `sourceFiles`  <sub>line 16</sub>

`export function sourceFiles()`

List all .js source files in the documented folders (vendor code is skipped).

**Returns:** `string[]`. Paths relative to the project root, sorted.

#### `walk`  <sub>line 19</sub>

`const walk = (dir) =>`

Walk a folder recursively and collect .js files.

#### `declaredName`  <sub>line 35</sub>

`export function declaredName(line)`

Does this source line declare a function, class or method?

**Parameters**

- `line` (`string`): One line of code.

**Returns:** `string|null`. The declared name, or null when the line is not a declaration.

#### `parseFile`  <sub>line 54</sub>

`export function parseFile(rel)`

Parse one file into documented items and a list of declarations that have no comment.

**Parameters**

- `rel` (`string`): File path relative to the root.

**Returns:** {{items:Array<{name:string,line:number,sig:string,doc:string}>, missing:Array<{name:string,line:number}>, header:string}} Parsed file.

#### `docToMarkdown`  <sub>line 84</sub>

`export function docToMarkdown(doc)`

Turn the JSDoc text of one item into markdown (description, parameter list, return value).

**Parameters**

- `doc` (`string`): Raw comment text without the stars.

**Returns:** `string`. Markdown.

#### `routeTable`  <sub>line 102</sub>

`export function routeTable()`

Find every HTTP route in the source (API, public site) with the permission it needs.

**Returns:** {Array<{method:string,path:string,needs:string,file:string}>} Routes.

#### `build`  <sub>line 116</sub>

`export function build()`

Build the whole reference document.

**Returns:** {{markdown:string, missing:Array<{file:string,name:string,line:number}>, count:number}} The text, undocumented items and the number of documented items.

### `scripts/make-installer.js`

_Packs the whole project into ONE self-extracting file: node basata-installer.mjs [folder]_

#### `collect`  <sub>line 17</sub>

`function collect(dir, out = {})`

Collect every project file (except data, node_modules and .git) as {path: base64 content}.

**Parameters**

- `dir` (`string`): Folder to walk.
- `out` (`Record<string,string>`): Result map, filled in place.

**Returns:** `Record<string,string>`. The same map.

### `scripts/migrate-db.js`

_Copy all data from one storage to another, for example from the old db.json to SQLite, or from SQLite to PostgreSQL._

#### `parseArgs`  <sub>line 21</sub>

`export function parseArgs(argv)`

Read command line options like --from json into an object.

**Parameters**

- `argv` (`string[]`): The arguments.

**Returns:** `Record<string,string|boolean>`. The options.

#### `migrate`  <sub>line 34</sub>

`export async function migrate(from, to, dataDir)`

Copy everything from the source database into an empty target database.

**Parameters**

- `from` (`object`): Source settings {driver, file|url}.
- `to` (`object`): Target settings.
- `dataDir` (`string`): The data folder.

**Returns:** `Promise<Record<string,number>>`. How many documents were copied per collection.

#### `main`  <sub>line 50</sub>

`async function main()`

Command line entry. @returns {Promise<void>}

#### `side`  <sub>line 54</sub>

`const side = (p, def) => ({ driver: o[p], file: o[p + '-file'] || def, url: o[p + '-url'] || process.env.BASATA_DB_URL });`

Build the settings of one side (from or to) out of the options.

### `scripts/reset-password.js`

_Reset a user's password from the command line (when nobody can log in). Stop Basata first._

#### `main`  <sub>line 15</sub>

`async function main()`

Command line entry. @returns {Promise<void>}

### `server/api.js`

_The admin REST API (/api/...). Every route checks login, role and (for changes) the CSRF header._

#### `safeMenuUrl`  <sub>line 21</sub>

`function safeMenuUrl(u)`

A menu link: only http(s), mailto, tel, relative and anchor links are kept.

**Parameters**

- `u` (`any`): The url from the request.

**Returns:** `string`. The url, or "/" when it is not allowed.

#### `class Api`  <sub>line 27</sub>

`export class Api`

Registers all /api routes on the router.

#### `constructor`  <sub>line 31</sub>

`constructor(app)`


**Parameters**

- `app` (`object`): The CmsApp instance.

#### `store`  <sub>line 38</sub>

`get store() { return this.app.store; }`


**Returns:** `import('./lib/store.js').Store`. The database. 

#### `route`  <sub>line 48</sub>

`route(r, method, p, cap, fn)`

Add a route that requires a login and (optionally) a capability.

**Parameters**

- `r` (`import('./lib/http.js').Router`): The router.
- `method` (`string`): HTTP method.
- `p` (`string`): Path pattern.
- `cap` (`string|null`): Capability needed, or null for any logged-in user.
- `fn` (`Function`): Handler(ctx).

#### `log`  <sub>line 61</sub>

`log(ctx, text)`

Log a line to the activity feed shown on the dashboard (last 200 kept).

**Parameters**

- `ctx` (`object`): Request context (for the user).
- `text` (`string`): What happened.

#### `canEdit`  <sub>line 72</sub>

`canEdit(ctx, post)`

Make sure the user may change this post: own posts need edit_posts, others need edit_others_posts.

**Parameters**

- `ctx` (`object`): Request context.
- `post` (`object`): The post.

#### `userView`  <sub>line 85</sub>

`userView(u)`

Public view of a user (never includes the password hash).

**Parameters**

- `u` (`object`): Stored user.

**Returns:** {{id:string,name:string,email:string,role:string,createdAt:string}} Safe user.

#### `register`  <sub>line 93</sub>

`register(r)`

Register every route.

**Parameters**

- `r` (`import('./lib/http.js').Router`): The router.

#### `menuName`  <sub>line 345</sub>

`const menuName = (ctx) =>`

Menu name from the query: a location the theme declares (default primary).

#### `findPost`  <sub>line 537</sub>

`findPost(ctx)`

Find a post by the :id in the url or fail with 404.

**Parameters**

- `ctx` (`object`): Request context.

**Returns:** `object`. The stored post.

#### `csrf`  <sub>line 547</sub>

`csrf(ctx)`

Block cross-site requests: changes must carry the X-Requested-With header, which browsers do not add to cross-site form posts.

**Parameters**

- `ctx` (`object`): Request context.

#### `termsWithCounts`  <sub>line 555</sub>

`termsWithCounts()`

Categories and tags with the number of public posts for each.

**Returns:** `object[]`. Terms with a count field.

#### `startSession`  <sub>line 565</sub>

`startSession(ctx, user)`

Create the login cookie for a user (7 days).

**Parameters**

- `ctx` (`object`): Request context.
- `user` (`object`): The stored user.

### `server/app.js`

_The application: wires the database, themes, plugins, API, public site and static files into one HTTP server._

#### `class CmsApp`  <sub>line 21</sub>

`export class CmsApp`

The whole CMS. Create it, call init(), then listen(). Tests create it with an in-memory database.

#### `constructor`  <sub>line 28</sub>

`constructor(opt = {})`

dataDir is the folder for config, uploads and the secret key (null = in memory, uploads in a temp folder). secureCookies true forces the Secure flag; by default it is set whenever the request arrived over HTTPS. trustProxy is the number of reverse proxies in front (see TRUST_PROXY in the docs); siteUrl is the public address.

#### `init`  <sub>line 55</sub>

`async init()`

Open the database and start the CMS. When there is no database yet, only the install wizard is served.

**Returns:** `Promise<CmsApp>`. This app.

#### `finishInstall`  <sub>line 72</sub>

`async finishInstall(store)`

Called by the wizard when everything is saved: switch from install mode to the normal site. @param {Store} store The ready store. @returns {Promise<void>}

#### `boot`  <sub>line 79</sub>

`async boot()`

Load themes and plugins and register the API and public site routes. @returns {Promise<void>}

#### `userFrom`  <sub>line 95</sub>

`userFrom(ctx)`

Find the logged-in user from the session cookie.

**Parameters**

- `ctx` (`object`): Request context.

**Returns:** `object|null`. The user, or null when not logged in or the session was cancelled.

#### `issueSession`  <sub>line 114</sub>

`issueSession(ctx, user, exp)`

Set the login cookie. It carries the user, the session version, the hard expiry and the last activity time.

**Parameters**

- `ctx` (`object`): Request context.
- `user` (`object`): The stored user.
- `exp` (`number`): Hard expiry in ms (the session never lasts longer, even if active).

#### `handle`  <sub>line 125</sub>

`async handle(req, res)`

Handle one HTTP request. Order: install wizard, static files, API, plugin routes, public site.

**Parameters**

- `req` (`import('node:http').IncomingMessage`): The request.
- `res` (`import('node:http').ServerResponse`): The response.

**Returns:** `Promise<void>`. Resolves when the response was sent.

#### `notFoundText`  <sub>line 190</sub>

`notFoundText(ctx) { ctx.text('Not found', 'text/plain; charset=utf-8', 404); }`

Plain 404 used before the site exists. @param {object} ctx Request context.

#### `listen`  <sub>line 198</sub>

`listen(port, host = '127.0.0.1')`

Start listening.

**Parameters**

- `port` (`number`): Port number (0 picks a free one).
- `[host]` (`string`): Address to bind, default 127.0.0.1 (this machine only).

**Returns:** `Promise<number>`. The port actually used.

#### `close`  <sub>line 204</sub>

`async close()`

Stop the server and save everything to the database. @returns {Promise<void>}

### `server/config.js`

_Where the site is configured: data/config.json (written by the install wizard) or environment variables._

#### `dbFromEnv`  <sub>line 11</sub>

`export function dbFromEnv(env = process.env)`

Read the database choice from environment variables, if any. BASATA_DB=sqlite|postgres, BASATA_DB_FILE (sqlite file name), BASATA_DB_URL (postgres url). DATABASE_URL also works for postgres.

**Parameters**

- `env` (`NodeJS.ProcessEnv`): The environment.

**Returns:** {{driver:string, file?:string, url?:string}|null} The database settings, or null when the environment does not set them.

#### `resolveConfig`  <sub>line 27</sub>

`export function resolveConfig(dataDir, env = process.env)`

Find out which database this installation uses. Order: environment variables, then data/config.json, then an old data/db.json from Basata 1.x.

**Parameters**

- `dataDir` (`string`): The data folder.
- `[env]` (`NodeJS.ProcessEnv`): The environment.

**Returns:** {{db:{driver:string,file?:string,url?:string}, fromEnv?:boolean, legacy?:boolean}|null} The configuration, or null when Basata is not installed yet.

#### `saveConfig`  <sub>line 43</sub>

`export function saveConfig(dataDir, cfg)`

Save the configuration. The file is private (mode 600) because it can hold a database password.

**Parameters**

- `dataDir` (`string`): The data folder.
- `cfg` (`object`): What to save.

#### `parseTrustProxy`  <sub>line 56</sub>

`export function parseTrustProxy(v)`

Read how many reverse proxies stand in front of Basata.

**Parameters**

- `v` (`string|number|boolean|undefined`): The TRUST_PROXY value: 0 or empty = none, 1 or true = one proxy, 2 = two, and so on.

**Returns:** `number`. Number of trusted proxies.

### `server/content.js`

_Content rules: publishing state, revisions, cleaning post input and building API views._

#### `isPublic`  <sub>line 16</sub>

`export function isPublic(post, now = Date.now())`

Is this post visible to the public right now? Scheduled posts become visible when their time passes.

**Parameters**

- `post` (`object`): The post or page.
- `[now]` (`number`): Time in ms (for tests).

**Returns:** `boolean`. True when public.

#### `postDate`  <sub>line 26</sub>

`export function postDate(post)`

The date a post shows publicly (publish date, else creation date).

**Parameters**

- `post` (`object`): The post.

**Returns:** `string`. ISO date.

#### `publicPosts`  <sub>line 36</sub>

`export function publicPosts(store, opt = {})`

Public posts or pages, newest first.

**Parameters**

- `store` (`import('./lib/store.js').Store`): The database.

**Returns:** `object[]`. Matching posts.

#### `postPath`  <sub>line 52</sub>

`export function postPath(store, post)`

Public url path of a post or page. A child page lives under its parent: /parent/child.

**Parameters**

- `store` (`import('./lib/store.js').Store`): The database.
- `post` (`object`): The post or page.

**Returns:** `string`. Path starting with a slash.

#### `postsOfPage`  <sub>line 64</sub>

`export function postsOfPage(store, pageId)`

Public posts attached to a page, newest first.

**Parameters**

- `store` (`import('./lib/store.js').Store`): The database.
- `pageId` (`string`): The page id.

**Returns:** `object[]`. Posts.

#### `pushRevision`  <sub>line 73</sub>

`export function pushRevision(post, userId)`

Copy the current content of a post into its revision list (keeps the last 20).

**Parameters**

- `post` (`object`): The post before it is changed.
- `userId` (`string`): Who is changing it.

#### `cleanPostInput`  <sub>line 88</sub>

`export function cleanPostInput(input, store, user, existing)`

Validate and clean the data sent from the editor. Returns only fields that may be stored.

**Parameters**

- `input` (`object`): Untrusted request body.
- `store` (`import('./lib/store.js').Store`): The database (used to check terms and media ids).
- `existing` (`object|null`): The post being edited, or null for a new one.

**Returns:** `object`. Clean fields (title, blocks, status, slug...).
  Throws: When the title is missing or the status is invalid.

#### `ids`  <sub>line 102</sub>

`const ids = (list, kind) => (Array.isArray(list) ? list : []).filter((id) => store.find('terms', (t) => t.id === id && t.kind === kind));`

Keep only the ids that exist as terms of the given kind.

#### `postView`  <sub>line 161</sub>

`export function postView(store, post, full = false)`

Build the JSON shape the admin panel and public REST API receive for a post.

**Parameters**

- `store` (`import('./lib/store.js').Store`): The database.
- `post` (`object`): The stored post.
- `[full]` (`boolean`): Include blocks and revisions (editor) or not (lists).

**Returns:** `object`. The view.

### `server/install.js`

_The web install wizard: checks the server, connects the database, creates the tables, the site and the first admin._

#### `pgUrlFromFields`  <sub>line 20</sub>

`export function pgUrlFromFields(f)`

Build a postgres:// url from the separate fields the wizard shows.

**Returns:** `string`. The url, with every part safely encoded.

#### `class Installer`  <sub>line 32</sub>

`export class Installer`

Install wizard endpoints under /api/install. Everything needs the install token, which is printed in the server console.

#### `constructor`  <sub>line 34</sub>

`constructor(app)`


**Parameters**

- `app` (`import('./app.js').CmsApp`): The application. 

#### `guard`  <sub>line 46</sub>

`guard(ctx, b)`

Check the token sent by the wizard.

**Parameters**

- `ctx` (`object`): Request context.
- `b` (`object`): The request body.

#### `requirements`  <sub>line 56</sub>

`async requirements()`

Look at the server: is Node new enough, is SQLite there, can we write to the data folder.

**Returns:** `Promise<object>`. The facts shown on the first wizard step.

#### `dbSettings`  <sub>line 71</sub>

`dbSettings(db)`

Turn the database part of a request into settings for makeDriver, or use the one the environment gave.

**Parameters**

- `db` (`object`): What the wizard sent: {driver:'sqlite', file} or {driver:'postgres', host, port, database, user, password, sslmode}.

**Returns:** {{driver:string, file?:string, url?:string}} Settings.

#### `register`  <sub>line 87</sub>

`register(r)`

Add the wizard routes.

**Parameters**

- `r` (`import('./lib/http.js').Router`): The router.

### `server/lib/auth.js`

_Passwords, signed login cookies, roles and login rate limiting. Uses only node:crypto._

#### `can`  <sub>line 22</sub>

`export function can(user, cap)`

Check if a user may do something.

**Parameters**

- `cap` (`string`): Capability name from ROLES.

**Returns:** `boolean`. True when allowed.

#### `hashPassword`  <sub>line 31</sub>

`export function hashPassword(password)`

Hash a password with scrypt and a random salt.

**Parameters**

- `password` (`string`): The plain password.

**Returns:** `string`. A string "scrypt$salt$hash" safe to store.

#### `verifyPassword`  <sub>line 43</sub>

`export function verifyPassword(password, stored)`

Check a password against a stored hash.

**Parameters**

- `password` (`string`): The plain password typed by the user.
- `stored` (`string`): The value made by hashPassword.

**Returns:** `boolean`. True when it matches.

#### `loadSecret`  <sub>line 55</sub>

`export function loadSecret(dir)`

Load the secret key used to sign cookies, creating the key file on first run.

**Parameters**

- `dir` (`string|null`): Data folder, or null to make a throwaway key (tests).

**Returns:** `string`. The secret as hex text.

#### `signToken`  <sub>line 71</sub>

`export function signToken(payload, secret)`

Sign a small object into a token "payload.signature".

**Parameters**

- `payload` (`object`): Data to put in the token.
- `secret` (`string`): The signing secret.

**Returns:** `string`. The token.

#### `verifyToken`  <sub>line 83</sub>

`export function verifyToken(token, secret)`

Check a token and return its payload.

**Parameters**

- `token` (`string`): The token from signToken.
- `secret` (`string`): The signing secret.

**Returns:** `object|null`. The payload, or null when forged, broken or expired (payload.exp in ms).

#### `class RateLimiter`  <sub>line 98</sub>

`export class RateLimiter`

Remembers failed attempts per key (for example per IP) and blocks after too many.

#### `constructor`  <sub>line 103</sub>

`constructor(max, windowMs)`


**Parameters**

- `max` (`number`): Allowed attempts inside the window.
- `windowMs` (`number`): Window length in milliseconds.

#### `sweep`  <sub>line 112</sub>

`sweep()`

Drop keys whose attempts are all older than the window, so memory does not grow.

#### `hit`  <sub>line 122</sub>

`hit(key)`

Count one attempt.

**Parameters**

- `key` (`string`): Who is trying (IP address or email).

**Returns:** `boolean`. True when the attempt is still allowed, false when blocked.

#### `reset`  <sub>line 134</sub>

`reset(key)`

Forget a key, for example after a successful login.

**Parameters**

- `key` (`string`): Who to forget.

#### `checkPassword`  <sub>line 148</sub>

`export function checkPassword(pw, who = {})`

Check a new password against the policy: 12+ characters, not a common password, not built from the email or name.

**Parameters**

- `pw` (`string`): The new password.

**Returns:** `string|null`. A message when the password is refused, otherwise null.

#### `base32Encode`  <sub>line 173</sub>

`export function base32Encode(buf)`

Encode bytes as base32 (the format authenticator apps expect).

**Parameters**

- `buf` (`Buffer`): Bytes.

**Returns:** `string`. Base32 text.

#### `base32Decode`  <sub>line 185</sub>

`export function base32Decode(text)`

Decode base32 text to bytes.

**Parameters**

- `text` (`string`): Base32 text.

**Returns:** `Buffer`. Bytes.

#### `totpCode`  <sub>line 197</sub>

`export function totpCode(secret, step)`

The 6-digit one-time code for a secret and a 30-second step (RFC 6238, SHA-1).

**Parameters**

- `secret` (`string`): Base32 secret.
- `step` (`number`): Time step number (seconds since 1970 divided by 30).

**Returns:** `string`. Six digits.

#### `verifyTotp`  <sub>line 213</sub>

`export function verifyTotp(secret, code, lastStep = 0, now = Date.now())`

Check a code from the authenticator app. Accepts the previous, current and next step (clock drift).

**Parameters**

- `secret` (`string`): Base32 secret.
- `code` (`string`): What the user typed.
- `[lastStep]` (`number`): The last step already used; it and older steps are refused (no code reuse).
- `[now]` (`number`): Time in ms (for tests).

**Returns:** `number|null`. The accepted step, or null when the code is wrong or was already used.

#### `newTotpSecret`  <sub>line 228</sub>

`export function newTotpSecret()`

A new random base32 secret for an authenticator app.

**Returns:** `string`. 32 characters of base32.

#### `sealText`  <sub>line 238</sub>

`export function sealText(text, key)`

Encrypt a short secret with the site key (AES-256-GCM), so a copy of the database alone does not reveal it.

**Parameters**

- `text` (`string`): Plain text.
- `key` (`string`): The site secret.

**Returns:** `string`. iv.tag.data in base64url.

#### `openText`  <sub>line 251</sub>

`export function openText(sealed, key)`

Decrypt text made by sealText.

**Parameters**

- `sealed` (`string`): The sealed text.
- `key` (`string`): The site secret.

**Returns:** `string|null`. Plain text, or null when it was changed or the key is wrong.

### `server/lib/db/columns.js`

_Which collection lives in which SQL table, and which document fields are copied into real columns._

#### `upsertFor`  <sub>line 21</sub>

`export function upsertFor(col, doc, ph)`

The SQL text for one document upsert, and its parameter list.

**Parameters**

- `col` (`string`): Collection name.
- `doc` (`object`): The document.
- `ph` (`(i:number)=>string`): Placeholder maker: (i) => "?" for SQLite or "$i" for PostgreSQL.

**Returns:** {{sql:string, params:Array}} Statement and parameters.

### `server/lib/db/drivers.js`

_Storage drivers. A driver saves and loads the CMS data; the Store (store.js) keeps working copies in memory._

#### `emptyData`  <sub>line 14</sub>

`export function emptyData()`

An empty data set in the shape loadAll() returns. @returns {{collections:Record<string,object[]>, settings:object, menus:object}} Empty data.

#### `class MemoryDriver`  <sub>line 19</sub>

`export class MemoryDriver`

Keeps nothing on disk. Used by the tests.

#### `init`  <sub>line 21</sub>

`async init() {}`

Nothing to prepare. @returns {Promise<void>}

#### `loadAll`  <sub>line 23</sub>

`async loadAll() { return emptyData(); }`


**Returns:** `Promise<object>`. Always empty data. 

#### `write`  <sub>line 25</sub>

`async write() {}`

Ignore the writes. @returns {Promise<void>}

#### `close`  <sub>line 27</sub>

`async close() {}`

Nothing to close. @returns {Promise<void>}

#### `describe`  <sub>line 29</sub>

`describe() { return 'memory'; }`


**Returns:** `string`. Short name for logs. 

#### `class JsonDriver`  <sub>line 33</sub>

`export class JsonDriver`

The version 1 storage: one db.json file, rewritten completely on every save. Kept so old sites keep working.

#### `constructor`  <sub>line 35</sub>

`constructor(opt) { this.file = opt.file; this.store = null; }`



#### `attach`  <sub>line 38</sub>

`attach(store) { this.store = store; }`

Remember the store whose data is written. @param {object} store The Store.

#### `init`  <sub>line 41</sub>

`async init() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); }`

Create the folder. @returns {Promise<void>}

#### `loadAll`  <sub>line 44</sub>

`async loadAll()`

Read db.json when it exists. @returns {Promise<object>} The data.

#### `_backup`  <sub>line 56</sub>

`_backup()`

Keep one copy of the file from each start in backups/ (last 10 kept).

#### `write`  <sub>line 67</sub>

`async write()`

Write the whole database atomically (temp file, then rename). @returns {Promise<void>}

#### `close`  <sub>line 77</sub>

`async close() {}`

Nothing to close. @returns {Promise<void>}

#### `describe`  <sub>line 79</sub>

`describe() { return 'json file ' + this.file; }`


**Returns:** `string`. Short name for logs. 

#### `class SqliteDriver`  <sub>line 83</sub>

`export class SqliteDriver`

SQLite through the sqlite module that ships inside Node (no npm package). One file, no server to install.

#### `constructor`  <sub>line 85</sub>

`constructor(opt) { this.file = opt.file; this.db = null; }`



#### `init`  <sub>line 88</sub>

`async init()`

Open the file and create the tables when they are missing. @returns {Promise<void>}

#### `loadAll`  <sub>line 100</sub>

`async loadAll()`

Read every table. @returns {Promise<object>} The data.

#### `write`  <sub>line 109</sub>

`async write(ops)`

Apply a list of changes in one transaction. @param {object[]} ops The changes. @returns {Promise<void>}

#### `close`  <sub>line 124</sub>

`async close() { if (this.db) { this.db.close(); this.db = null; } }`

Close the file. @returns {Promise<void>}

#### `describe`  <sub>line 126</sub>

`describe() { return 'sqlite ' + this.file; }`


**Returns:** `string`. Short name for logs. 

#### `version`  <sub>line 128</sub>

`async version() { return 'SQLite ' + this.db.prepare('select sqlite_version() v').get().v; }`


**Returns:** `Promise<string>`. SQLite version text. 

#### `class PostgresDriver`  <sub>line 132</sub>

`export class PostgresDriver`

PostgreSQL through our own small client (pgclient.js). For bigger sites, or when a database server already exists.

#### `constructor`  <sub>line 134</sub>

`constructor(opt) { this.url = opt.url; this.client = new PgClient(opt.url); }`



#### `init`  <sub>line 137</sub>

`async init()`

Connect and create the tables when they are missing. @returns {Promise<void>}

#### `loadAll`  <sub>line 144</sub>

`async loadAll()`

Read every table. @returns {Promise<object>} The data.

#### `write`  <sub>line 153</sub>

`async write(ops)`

Apply a list of changes in one transaction. @param {object[]} ops The changes. @returns {Promise<void>}

#### `close`  <sub>line 168</sub>

`async close() { await this.client.close(); }`

Close the connection. @returns {Promise<void>}

#### `describe`  <sub>line 170</sub>

`describe() { const c = this.client.cfg; return `postgres ${c.user}@${c.host}:${c.port}/${c.database}`; }`


**Returns:** `string`. Short name for logs, without the password. 

#### `version`  <sub>line 172</sub>

`async version() { return 'PostgreSQL ' + this.client.serverVersion; }`


**Returns:** `Promise<string>`. PostgreSQL version text. 

#### `makeDriver`  <sub>line 181</sub>

`export function makeDriver(db, dataDir)`

Create a driver from a saved or typed configuration.

**Parameters**

- `dataDir` (`string`): The data folder (relative sqlite files are placed inside it).

**Returns:** `object`. A driver (not yet initialised).

### `server/lib/db/pgclient.js`

_A small PostgreSQL client written from scratch on node:net and node:tls (no npm packages)._

#### `parsePgUrl`  <sub>line 12</sub>

`export function parsePgUrl(url)`

Split a postgres:// url into connection settings.

**Parameters**

- `url` (`string`): For example postgres://user:pass@host:5432/dbname?sslmode=require

**Returns:** {{host:string, port:number, user:string, password:string, database:string, sslmode:string}} Settings.

#### `msg`  <sub>line 24</sub>

`function msg(type, body)`

Build one protocol message: a type byte, a 4-byte length (including itself), then the body.

#### `cstrings`  <sub>line 35</sub>

`function cstrings(...parts)`

Join a list of strings into a buffer of NUL-terminated C strings.

#### `hmac`  <sub>line 40</sub>

`const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();`

HMAC-SHA-256 helper.

#### `class PgClient`  <sub>line 43</sub>

`export class PgClient`

A single PostgreSQL connection. Queries run one at a time, in the order they were asked.

#### `constructor`  <sub>line 47</sub>

`constructor(url)`


**Parameters**

- `url` (`string`): The connection url (see parsePgUrl).

#### `connect`  <sub>line 58</sub>

`async connect()`

Open the socket, upgrade to TLS when wanted, and log in. @returns {Promise<void>}

#### `_wake`  <sub>line 91</sub>

`_wake()`

Wake the reader that waits for more bytes.

#### `_next`  <sub>line 99</sub>

`async _next()`

Read the next complete message from the server.

**Returns:** {Promise<{type:string, body:Buffer}>} Message type letter and body.

#### `_error`  <sub>line 115</sub>

`_error(body)`

Turn an ErrorResponse body into an Error. @param {Buffer} body The message body. @returns {Error} The error.

#### `_login`  <sub>line 131</sub>

`async _login()`

Run the authentication exchange until the server is ready for queries. @returns {Promise<void>}

#### `query`  <sub>line 181</sub>

`query(sql, params)`

Run one query. Without params the simple protocol is used (several statements allowed, no rows returned). With params the extended protocol is used and rows are returned as objects of strings.

**Parameters**

- `sql` (`string`): The statement.
- `[params]` (`Array`): Values for $1, $2, ... (null stays NULL).

**Returns:** `Promise<Array<Record<string,string|null>>>`. Result rows.

#### `run`  <sub>line 183</sub>

`const run = () => this._query(sql, params);`

Run this query after the previous one finished.

#### `_query`  <sub>line 190</sub>

`async _query(sql, params)`

Do the work of query(). @param {string} sql Statement. @param {Array} [params] Values. @returns {Promise<Array<object>>} Rows.

#### `close`  <sub>line 234</sub>

`async close()`

Close the connection politely. @returns {Promise<void>}

### `server/lib/hooks.js`

_WordPress-style hooks: actions run code at a moment, filters change a value._

#### `class Hooks`  <sub>line 4</sub>

`export class Hooks`

Registry of actions and filters. Plugins receive one instance through their api.

#### `constructor`  <sub>line 6</sub>

`constructor()`

Create an empty registry.

#### `addAction`  <sub>line 17</sub>

`addAction(name, fn, priority = 10)`

Register a function to run when an action fires.

**Parameters**

- `name` (`string`): Action name, for example "post.saved".
- `fn` (`Function`): Called with the action arguments.
- `[priority]` (`number`): Lower runs first (default 10).

#### `addFilter`  <sub>line 27</sub>

`addFilter(name, fn, priority = 10)`

Register a function that can change a value.

**Parameters**

- `name` (`string`): Filter name, for example "post.html".
- `fn` (`Function`): Receives (value, ...args) and returns the new value.
- `[priority]` (`number`): Lower runs first (default 10).

#### `doAction`  <sub>line 37</sub>

`async doAction(name, ...args)`

Fire an action. A failing handler is logged and skipped so one plugin cannot break the site.

**Parameters**

- `name` (`string`): Action name.
- `args` (`...*`): Arguments passed to every handler.

**Returns:** `Promise<void>`. Resolves when all handlers finished.

#### `applyFilters`  <sub>line 54</sub>

`applyFilters(name, value, ...args)`

Run a value through all filters of that name (synchronous handlers only).

**Parameters**

- `name` (`string`): Filter name.
- `value` (`*`): The starting value.
- `args` (`...*`): Extra arguments for the handlers.

**Returns:** `*`. The filtered value.

#### `_add`  <sub>line 73</sub>

`_add(map, name, fn, priority)`

Insert a handler keeping the list sorted by priority.

**Parameters**

- `map` (`Map`): Either the actions or the filters map.
- `name` (`string`): Hook name.
- `fn` (`Function`): Handler.
- `priority` (`number`): Sort priority.

### `server/lib/http.js`

_Minimal HTTP toolkit: router, body readers, cookies, static files and security headers._

#### `mimeFor`  <sub>line 20</sub>

`export function mimeFor(file)`

Look up a content type by file extension.

**Parameters**

- `file` (`string`): File name or path.

**Returns:** `string`. The MIME type (octet-stream when unknown).

#### `class HttpError`  <sub>line 25</sub>

`export class HttpError extends Error`

An error that carries an HTTP status; thrown by handlers and turned into a response by the app.

#### `constructor`  <sub>line 30</sub>

`constructor(status, message)`


**Parameters**

- `status` (`number`): HTTP status code.
- `message` (`string`): Message shown to the client.

#### `readRaw`  <sub>line 42</sub>

`export function readRaw(req, limit)`

Read the whole request body into a Buffer, refusing bodies above a limit.

**Parameters**

- `req` (`import('node:http').IncomingMessage`): The request.
- `limit` (`number`): Maximum bytes.

**Returns:** `Promise<Buffer>`. The body.

#### `class Router`  <sub>line 61</sub>

`export class Router`

Routes requests by method and path pattern such as "/api/posts/:id".

#### `constructor`  <sub>line 63</sub>

`constructor()`

Create an empty router.

#### `add`  <sub>line 73</sub>

`add(method, pattern, handler)`

Add a route.

**Parameters**

- `method` (`string`): HTTP method, or "*" for any.
- `pattern` (`string`): Path with optional :params.
- `handler` (`Function`): Async function(ctx).

#### `match`  <sub>line 85</sub>

`match(method, pathname)`

Find the handler for a request.

**Parameters**

- `method` (`string`): HTTP method.
- `pathname` (`string`): Request path.

**Returns:** {{handler:Function, params:Record<string,string>}|null} The match or null.

#### `makeCtx`  <sub>line 106</sub>

`export function makeCtx(req, res, url, opt = {})`

Build the context object handlers receive: request data and reply helpers.

**Parameters**

- `req` (`import('node:http').IncomingMessage`): The request.
- `res` (`import('node:http').ServerResponse`): The response.
- `url` (`URL`): The parsed url.

**Returns:** `object`. ctx with req, res, url, query, cookies, ip, https, json(), html(), text(), redirect(), setCookie(), body().

#### `hop`  <sub>line 111</sub>

`const hop = (name) => { const l = String(req.headers[name] || '').split(',').map((x) => x.trim()).filter(Boolean); return l.length >= n ? l[l.length - n] : ''; };`

The header value written by the nearest trusted proxy (the n-th entry from the right).

#### `header`  <sub>line 121</sub>

`header(k, v) { headers[k] = v; },`

Set a response header. @param {string} k Name. @param {string} v Value.

#### `setCookie`  <sub>line 123</sub>

`setCookie(name, value, opt = {})`

Queue a Set-Cookie header. @param {string} name Cookie name. @param {string} value Value. @param {object} [opt] {maxAge, httpOnly, path}.

#### `send`  <sub>line 131</sub>

`send(status, type, body)`

Send raw data. @param {number} status Status code. @param {string} type Content type. @param {string|Buffer} body The body.

#### `json`  <sub>line 138</sub>

`json(data, status = 200) { ctx.send(status, 'application/json; charset=utf-8', JSON.stringify(data)); },`

Send JSON. @param {*} data Any JSON value. @param {number} [status] Status code.

#### `html`  <sub>line 140</sub>

`html(body, status = 200) { ctx.send(status, 'text/html; charset=utf-8', body); },`

Send HTML. @param {string} body The page. @param {number} [status] Status code.

#### `text`  <sub>line 142</sub>

`text(body, type = 'text/plain; charset=utf-8', status = 200) { ctx.send(status, type, body); },`

Send plain text or XML. @param {string} body The text. @param {string} [type] Content type. @param {number} [status] Status.

#### `redirect`  <sub>line 144</sub>

`redirect(to, status = 303) { ctx.header('Location', to); ctx.send(status, 'text/plain', ''); },`

Redirect. @param {string} to Target path. @param {number} [status] 302 or 303.

#### `body`  <sub>line 146</sub>

`async body()`

Read and parse a JSON body (max 2 MB). @returns {Promise<object>} The parsed object.

#### `form`  <sub>line 152</sub>

`async form()`

Read a small HTML form body (application/x-www-form-urlencoded). @returns {Promise<Record<string,string>>} Fields.

#### `serveFile`  <sub>line 168</sub>

`export function serveFile(ctx, root, rel, opt = {})`

Serve a file from a folder, blocking any path that escapes the folder. Supports Range requests (video seeking).

**Parameters**

- `ctx` (`object`): The request context.
- `root` (`string`): The folder to serve from.
- `rel` (`string`): Path inside the folder.

**Returns:** `boolean`. True when a file was sent, false when not found.

#### `securityHeaders`  <sub>line 196</sub>

`export function securityHeaders(res, isAdmin, https = false)`

Security headers applied to every response.

**Parameters**

- `res` (`import('node:http').ServerResponse`): The response.
- `isAdmin` (`boolean`): True for admin pages, which get a stricter policy.
- `[https]` (`boolean`): True when the visitor is on HTTPS, which adds the Strict-Transport-Security header.

### `server/lib/markup.js`

_Turns stored content (blocks) into safe HTML. Everything is escaped first, so content cannot inject scripts._

#### `inline`  <sub>line 9</sub>

`export function inline(text)`

Render inline text: **bold**, *italic*, `code`, [link](url) and line breaks. Input is escaped first.

**Parameters**

- `text` (`string`): Raw text typed by the author.

**Returns:** `string`. Safe HTML.

#### `youtubeId`  <sub>line 27</sub>

`export function youtubeId(url)`

Extract a YouTube video id from a url, or null. Only YouTube is allowed for embeds.

**Parameters**

- `url` (`string`): The video link.

**Returns:** `string|null`. The 11-character id.

#### `renderBlocks`  <sub>line 38</sub>

`export function renderBlocks(blocks, ctx)`

Render a list of blocks to HTML.

**Parameters**

- `blocks` (`Array<object>`): Blocks such as {type:"paragraph",text:"..."}.

**Returns:** `string`. Safe HTML.

#### `renderBlock`  <sub>line 51</sub>

`export function renderBlock(b, ctx)`

Render one block.

**Parameters**

- `b` (`object`): The block.
- `ctx` (`object`): Same context as renderBlocks.

**Returns:** `string`. Safe HTML for the block (empty for unknown types).

#### `blocksToText`  <sub>line 101</sub>

`export function blocksToText(blocks)`

Get the plain text of blocks (for search, excerpts and reading time).

**Parameters**

- `blocks` (`Array<object>`): The blocks.

**Returns:** `string`. Text only.

#### `sanitizeBlocks`  <sub>line 110</sub>

`export function sanitizeBlocks(blocks)`

Check and clean blocks coming from the browser: keep only known types and known fields, cap sizes.

**Parameters**

- `blocks` (`*`): Untrusted input.

**Returns:** `Array<object>`. Clean blocks.

#### `str`  <sub>line 113</sub>

`const str = (v, n = 20000) => String(v ?? '').slice(0, n);`

Turn any value into a string cut to n characters.

### `server/lib/media.js`

_Upload checks: allowed file types, magic-byte verification, safe storage names._

#### `starts`  <sub>line 7</sub>

`const starts = (buf, hex, offset = 0) => buf.length >= offset + hex.length / 2 && buf.subarray(offset, offset + hex.length / 2).toString('hex') === hex;`

True when the buffer has these bytes (hex text) at the offset.

#### `saveUpload`  <sub>line 32</sub>

`export function saveUpload(buffer, originalName, dir)`

Validate an uploaded file and store it under a random name.

**Parameters**

- `buffer` (`Buffer`): The file bytes.
- `originalName` (`string`): The name sent by the browser (only used for the extension and the title).
- `dir` (`string`): Uploads folder.

**Returns:** {{file:string, mime:string, kind:string, size:number, title:string}} Info to save in the media library.
  Throws: With a message when the type is not allowed or the bytes do not match the extension.

#### `deleteUpload`  <sub>line 50</sub>

`export function deleteUpload(dir, file)`

Delete a stored upload file; a missing file is ignored.

**Parameters**

- `dir` (`string`): Uploads folder.
- `file` (`string`): Stored file name.

### `server/lib/plugins.js`

_Plugin loader. A plugin is a folder with plugin.json and index.js exporting activate(api)._

#### `class PluginManager`  <sub>line 8</sub>

`export class PluginManager`

Loads the enabled plugins, gives each one an api, and keeps their shortcodes, routes and hooks.

#### `constructor`  <sub>line 13</sub>

`constructor(dir, store)`


**Parameters**

- `dir` (`string`): Plugins folder.
- `store` (`import('./store.js').Store`): The database (enabled list and plugin data live there).

#### `reset`  <sub>line 21</sub>

`reset()`

Throw away hooks, shortcodes and routes (before re-activating plugins).

#### `load`  <sub>line 29</sub>

`async load()`

Read plugin.json of every plugin folder and activate the enabled ones. @returns {Promise<void>}

#### `list`  <sub>line 54</sub>

`list()`

List plugins for the admin panel.

**Returns:** {Array<{id:string,name:string,description:string,version:string,active:boolean}>} Plugin summaries.

#### `toggle`  <sub>line 64</sub>

`async toggle(id, on)`

Enable or disable a plugin and reload.

**Parameters**

- `id` (`string`): Plugin id.
- `on` (`boolean`): True to enable.

**Returns:** `Promise<boolean>`. False when the plugin does not exist.

#### `apiFor`  <sub>line 78</sub>

`apiFor(id)`

Build the object a plugin receives in activate(api).

**Parameters**

- `id` (`string`): Plugin id.

**Returns:** `object`. api with hooks, addShortcode, addRoute, db, getSetting.

#### `addShortcode`  <sub>line 83</sub>

`addShortcode: (name, fn) => this.shortcodes.set(name, fn),`

Add a [name] shortcode. @param {string} name Shortcode name. @param {(attrs:object)=>string} fn Returns HTML.

#### `addRoute`  <sub>line 85</sub>

`addRoute: (method, p, handler) => this.routes.push({ method, path: `/p/${id}${p}`, handler }),`

Add a public route at /p/<plugin id><path>. @param {string} method HTTP method. @param {string} p Path. @param {Function} handler Async function(ctx).

#### `all`  <sub>line 88</sub>

`all: () => store.all('pluginData').filter((d) => d.plugin === id),`

All documents this plugin stored. @returns {object[]} Documents.

#### `insert`  <sub>line 90</sub>

`insert: (doc) => store.insert('pluginData', { ...doc, plugin: id }),`

Store a document. @param {object} doc Data. @returns {object} Stored doc.

#### `remove`  <sub>line 92</sub>

`remove: (docId) => { const d = store.get('pluginData', docId); return d && d.plugin === id ? store.remove('pluginData', docId) : false; },`

Delete a document of this plugin. @param {string} docId Document id. @returns {boolean} Deleted.

#### `getSetting`  <sub>line 95</sub>

`getSetting: (k, fb) => store.setting(k, fb),`

Read a site setting. @param {string} k Key. @param {*} fb Fallback. @returns {*} Value.

#### `applyShortcodes`  <sub>line 104</sub>

`applyShortcodes(html)`

Replace [shortcode a="b"] markers in HTML with plugin output.

**Parameters**

- `html` (`string`): Rendered HTML.

**Returns:** `string`. HTML with shortcodes replaced.

#### `matchRoute`  <sub>line 120</sub>

`matchRoute(method, pathname)`

Find a plugin route for a request.

**Parameters**

- `method` (`string`): HTTP method.
- `pathname` (`string`): Request path.

**Returns:** `object|null`. The route or null.

### `server/lib/store.js`

_The database used by the app. All content lives in memory for fast reads; every change is also saved_

#### `class Store`  <sub>line 10</sub>

`export class Store`

Collections of documents that each have an `id`, plus settings and menus.

#### `constructor`  <sub>line 16</sub>

`constructor(driver, loaded)`

Create a store around loaded data. Use Store.open() or Store.memory() instead of calling this directly.

**Parameters**

- `driver` (`object`): Where changes are saved.

#### `open`  <sub>line 34</sub>

`static async open(driver)`

Open a driver, create its tables if needed and load everything.

**Parameters**

- `driver` (`object`): A driver from makeDriver().

**Returns:** `Promise<Store>`. The ready store.

#### `memory`  <sub>line 40</sub>

`static memory()`


**Returns:** `Store`. A store that keeps nothing on disk (tests). 

#### `all`  <sub>line 49</sub>

`all(col)`

All documents of a collection (the live array, do not mutate directly).

**Parameters**

- `col` (`string`): Collection name.

**Returns:** `Array<object>`. The documents.

#### `get`  <sub>line 59</sub>

`get(col, id)`

Find one document by id.

**Parameters**

- `col` (`string`): Collection name.
- `id` (`string`): Document id.

**Returns:** `object|undefined`. The document or undefined.

#### `find`  <sub>line 69</sub>

`find(col, fn)`

Find the first document matching a test.

**Parameters**

- `col` (`string`): Collection name.
- `fn` (`(doc:object)=>boolean`): The test.

**Returns:** `object|undefined`. The document or undefined.

#### `insert`  <sub>line 79</sub>

`insert(col, doc)`

Add a document. An id and createdAt are added when missing.

**Parameters**

- `col` (`string`): Collection name.
- `doc` (`object`): The document.

**Returns:** `object`. The stored document.

#### `update`  <sub>line 93</sub>

`update(col, id, patch)`

Change fields of a document.

**Parameters**

- `col` (`string`): Collection name.
- `id` (`string`): Document id.
- `patch` (`object`): Fields to set.

**Returns:** `object|undefined`. The updated document, or undefined when not found.

#### `remove`  <sub>line 107</sub>

`remove(col, id)`

Delete a document.

**Parameters**

- `col` (`string`): Collection name.
- `id` (`string`): Document id.

**Returns:** `boolean`. True when something was deleted.

#### `removeWhere`  <sub>line 122</sub>

`removeWhere(col, fn)`

Delete every document of a collection that passes a test.

**Parameters**

- `col` (`string`): Collection name.
- `fn` (`(doc:object)=>boolean`): The test.

**Returns:** `number`. How many were deleted.

#### `touch`  <sub>line 133</sub>

`touch(col, doc)`

Tell the store that a document was changed in place, so it is saved.

**Parameters**

- `col` (`string`): Collection name.
- `doc` (`object`): The changed document.

#### `setting`  <sub>line 144</sub>

`setting(key, fallback)`

Read a site setting.

**Parameters**

- `key` (`string`): Setting name.
- `[fallback]` (`*`): Value when not set.

**Returns:** `*`. The setting value.

#### `setSettings`  <sub>line 152</sub>

`setSettings(patch)`

Change several settings at once.

**Parameters**

- `patch` (`object`): Settings to set.

#### `setMenu`  <sub>line 163</sub>

`setMenu(name, items)`

Replace a menu.

**Parameters**

- `name` (`string`): Menu name, for example "primary".
- `items` (`object[]`): The menu items.

#### `save`  <sub>line 170</sub>

`save()`

Ask for a save soon (changes within 50 ms are written together).

#### `flush`  <sub>line 180</sub>

`flush()`

Save the pending changes now.

**Returns:** `Promise<void>`. Resolves when the driver has written them. A failed write is kept and retried on the next flush.

#### `close`  <sub>line 206</sub>

`async close()`

Save everything pending, then close the driver. @returns {Promise<void>}

### `server/lib/template.js`

_A small logic-less template language. Templates cannot run code: they can only print values the CMS passes in_

#### `class Safe`  <sub>line 14</sub>

`export class Safe`

HTML that the CMS has already made safe (post bodies, forms). Only the CMS creates these.

#### `constructor`  <sub>line 16</sub>

`constructor(html) { this.html = String(html); }`


**Parameters**

- `html` (`string`): Trusted HTML. 

#### `toString`  <sub>line 19</sub>

`toString() { return this.html; }`


**Returns:** `string`. The HTML. 

#### `safe`  <sub>line 27</sub>

`export const safe = (html) => new Safe(html);`

Mark trusted HTML as safe.

**Parameters**

- `html` (`string`): HTML made by the CMS.

**Returns:** `Safe`. Wrapped value.

#### `class TemplateError`  <sub>line 30</sub>

`export class TemplateError extends Error {}`

Error with the template name and line, shown to the site owner.

#### `parse`  <sub>line 42</sub>

`export function parse(src, name = 'template')`

Turn template text into a tree.

**Parameters**

- `src` (`string`): Template source.
- `name` (`string`): File name, for error messages.

**Returns:** `object[]`. Nodes.

#### `lineAt`  <sub>line 45</sub>

`const lineAt = (i) => src.slice(0, i).split('\n').length;`

Line number of a character position.

#### `fail`  <sub>line 47</sub>

`const fail = (msg, i) => { throw new TemplateError(`${name}:${lineAt(i)}: ${msg}`); };`

Stop with an error that names the file and line.

#### `top`  <sub>line 49</sub>

`const top = () => stack[stack.length - 1];`

The innermost open block.

#### `class Scope`  <sub>line 101</sub>

`class Scope`

Variable scopes: a small chain, so a loop variable never leaks out of its loop.

#### `constructor`  <sub>line 106</sub>

`constructor(data, parent = null) { this.data = data; this.parent = parent; this.vars = Object.create(null); }`


**Parameters**

- `data` (`object`): Root data.
- `parent` (`Scope|null`): Outer scope.

#### `get`  <sub>line 113</sub>

`get(key)`

Find the first part of a path.

**Parameters**

- `key` (`string`): Name.

**Returns:** `any`. Value.

#### `lookup`  <sub>line 128</sub>

`function lookup(scope, path)`

Read a dotted path from the scope. Only own properties and array positions are readable.

**Parameters**

- `scope` (`Scope`): Where to look.
- `path` (`string`): Like "post.field.price".

**Returns:** `any`. Value or undefined.

#### `operand`  <sub>line 146</sub>

`function operand(s, scope)`

Value of an operand: a quoted string, a number, or a path.

**Parameters**

- `s` (`string`): Operand text.
- `scope` (`Scope`): Scope.

**Returns:** `any`. Value.

#### `truthy`  <sub>line 162</sub>

`function truthy(v)`

Is a value "true" for if tests? Empty strings, empty lists, 0, null are false.

**Parameters**

- `v` (`any`): Value.

**Returns:** `boolean`. Truthiness.

#### `evalCond`  <sub>line 174</sub>

`function evalCond(cond, scope)`

Evaluate an if condition: atoms joined by `or` / `and`, each atom `x`, `not x`, `a == b`, `a != b`.

**Parameters**

- `cond` (`string`): Condition text.
- `scope` (`Scope`): Scope.

**Returns:** `boolean`. Result.

#### `printValue`  <sub>line 192</sub>

`function printValue(v)`

Print a value as text. HTML-escaped unless the CMS marked it safe.

**Parameters**

- `v` (`any`): Value.

**Returns:** `string`. Text for the page.

#### `render`  <sub>line 206</sub>

`export function render(nodes, data, env)`

Render a parsed template.

**Parameters**

- `nodes` (`object[]`): Parsed tree.
- `data` (`object`): Values the template may read.

**Returns:** `string`. HTML.

#### `run`  <sub>line 209</sub>

`const run = (list, scope, depth) =>`

Render a node list in a scope.

### `server/lib/themes.js`

_Theme loader. A theme is a folder with theme.json, theme.js (render functions) and style.css._

#### `class ThemeManager`  <sub>line 11</sub>

`export class ThemeManager`

Finds themes on disk, resolves parent/child themes and returns the render functions to use.

#### `load`  <sub>line 23</sub>

`async load()`

Read every theme folder (theme.json and theme.js). Call once at startup. @returns {Promise<void>}

#### `list`  <sub>line 48</sub>

`list()`

Public list of themes for the admin panel.

**Returns:** {Array<{id:string,name:string,description:string,parent:string|null,settings:Array}>} Theme summaries.

#### `refreshAdvanced`  <sub>line 60</sub>

`async refreshAdvanced(id)`

Load or unload the server-side theme.js of a template theme after the owner changed the advanced switch.

**Parameters**

- `id` (`string`): Theme id.

**Returns:** `Promise<void>`. Resolves when done.

#### `advancedModule`  <sub>line 71</sub>

`advancedModule(id)`

The server-side hooks of the active template theme, only when the owner enabled advanced mode for it.

**Parameters**

- `id` (`string`): Theme id.

**Returns:** `object|null`. Hooks (data, afterRender) or null.

#### `isTemplateTheme`  <sub>line 81</sub>

`isTemplateTheme(id)`

Does this theme (or a parent) use template files (a templates/ folder)?

**Parameters**

- `id` (`string`): Theme id.

**Returns:** `boolean`. True for template themes.

#### `findTemplate`  <sub>line 91</sub>

`findTemplate(id, names)`

The first template file that exists, looking through the candidate names in order, child theme before parent.

**Parameters**

- `id` (`string`): Theme id.
- `names` (`string[]`): Candidate names without extension, best first (for example ["page-products", "page"]).

**Returns:** {{name:string, theme:object}|null} The match.

#### `loadTemplate`  <sub>line 106</sub>

`loadTemplate(id, file)`

Compile (and cache) a template file. The cache notices file changes.

**Parameters**

- `id` (`string`): Theme id.
- `file` (`string`): File name inside templates/, such as "page.html" or "partials/header.html".

**Returns:** `object[]`. Parsed template.
  Throws: When the name is not allowed or the file is missing or broken.

#### `assetUrl`  <sub>line 129</sub>

`assetUrl(id, file)`

Public url of a file in a theme's assets folder (child theme first).

**Parameters**

- `id` (`string`): Theme id.
- `file` (`string`): Path inside assets/, such as "css/main.css".

**Returns:** `string`. Url with a version number so browsers reload changed files.
  Throws: When the file is missing or the name is not allowed.

#### `servable`  <sub>line 143</sub>

`servable(id, rel)`

Which file of a theme may be served to visitors: style.css and the assets folder, with an extension allow-list.

**Parameters**

- `id` (`string`): Theme id.
- `rel` (`string`): Path after /theme/<id>/.

**Returns:** `boolean`. True when it may be served.

#### `editorInfo`  <sub>line 153</sub>

`editorInfo(id)`

Editor information of a theme: selectable templates, custom fields and menu locations (parents merged in).

**Parameters**

- `id` (`string`): Theme id.

**Returns:** {{kind:string, templates:object[], fields:object[], menus:Record<string,string>}} Info for the admin.

#### `chain`  <sub>line 169</sub>

`chain(id)`

The chain from the theme up to its parents, child first. Loops are cut.

**Parameters**

- `id` (`string`): Theme id.

**Returns:** `Array<object>`. Theme records.

#### `settingsSchema`  <sub>line 184</sub>

`settingsSchema(id)`

Settings the theme offers (colors, fonts...), merged from parents; the child wins.

**Parameters**

- `id` (`string`): Theme id.

**Returns:** {Array<{key:string,label:string,type:string,default:string}>} Setting definitions.

#### `fn`  <sub>line 196</sub>

`fn(id, name)`

Resolve one render function (layout, home, post...), looking in the child first, then parents.

**Parameters**

- `id` (`string`): Theme id.
- `name` (`string`): Function name.

**Returns:** `Function|null`. The function or null.

#### `cssIds`  <sub>line 206</sub>

`cssIds(id)`

Stylesheet files of the theme chain, parent first.

**Parameters**

- `id` (`string`): Theme id.

**Returns:** `string[]`. Theme ids whose style.css exists.

#### `resolveSettings`  <sub>line 217</sub>

`resolveSettings(id, saved = {})`

Build the :root CSS variables from the schema defaults plus the user's saved values. Values are validated, so nothing but colors/fonts/sizes can be injected.

**Parameters**

- `id` (`string`): Theme id.
- `saved` (`Record<string,string>`): Values saved from the admin panel.

**Returns:** {{vars:string, values:Record<string,string>}} CSS text and the final value map.

### `server/lib/util.js`

_Small helpers shared across the server. No third-party code._

#### `newId`  <sub>line 9</sub>

`export function newId(prefix = '')`

Create a short random id (url-safe) with an optional prefix.

**Parameters**

- `[prefix]` (`string`): Text put in front of the id, for example "p_".

**Returns:** `string`. A random id such as "p_k3j9x0abcd".

#### `nowIso`  <sub>line 17</sub>

`export function nowIso()`

Current time as an ISO 8601 string.

**Returns:** `string`. The current UTC time.

#### `slugify`  <sub>line 27</sub>

`export function slugify(text)`

Turn any title (Arabic or English) into a url-safe slug. Letters and digits of any language are kept, everything else becomes a dash.

**Parameters**

- `text` (`string`): The title to convert.

**Returns:** `string`. The slug, never empty ("item" if nothing is left).

#### `uniqueSlug`  <sub>line 44</sub>

`export function uniqueSlug(base, exists)`

Make a slug unique among existing slugs by adding -2, -3 and so on.

**Parameters**

- `base` (`string`): The wanted slug.
- `exists` (`(slug:string)=>boolean`): Returns true when the slug is taken.

**Returns:** `string`. A free slug.

#### `esc`  <sub>line 56</sub>

`export function esc(value)`

Escape text for safe placement inside HTML text or attribute values.

**Parameters**

- `value` (`*`): Any value; it is turned into a string.

**Returns:** `string`. The escaped string.

#### `safeUrl`  <sub>line 71</sub>

`export function safeUrl(url)`

Accept only safe link targets: http, https, mailto, tel, or a relative path. Anything else (javascript:, data:) is replaced by "#".

**Parameters**

- `url` (`string`): The url to check.

**Returns:** `string`. The same url when safe, otherwise "#".

#### `safeEqual`  <sub>line 84</sub>

`export function safeEqual(a, b)`

Constant-time string comparison, to avoid timing leaks on secrets.

**Parameters**

- `a` (`string`): First string.
- `b` (`string`): Second string.

**Returns:** `boolean`. True when both strings are equal.

#### `parseCookies`  <sub>line 95</sub>

`export function parseCookies(header)`

Parse a Cookie header into an object.

**Parameters**

- `header` (`string`): The raw Cookie header.

**Returns:** `Record<string,string>`. Cookie names and values.

#### `paginate`  <sub>line 114</sub>

`export function paginate(items, page, perPage)`

Cut a list into one page.

**Parameters**

- `items` (`Array`): The full list.
- `page` (`number`): 1-based page number.
- `perPage` (`number`): Items per page.

**Returns:** {{items:Array,page:number,pages:number,total:number}} The page and paging info.

#### `excerpt`  <sub>line 127</sub>

`export function excerpt(text, max = 160)`

Remove inline markup characters and cut text to a length, for excerpts and meta descriptions.

**Parameters**

- `text` (`string`): Source text.
- `[max]` (`number`): Maximum characters.

**Returns:** `string`. Plain short text, with an ellipsis when cut.

#### `readingMinutes`  <sub>line 141</sub>

`export function readingMinutes(text)`

Estimate reading time in minutes (200 words per minute, minimum 1).

**Parameters**

- `text` (`string`): Plain text.

**Returns:** `number`. Minutes.

#### `formatDate`  <sub>line 152</sub>

`export function formatDate(iso, lang = 'en')`

Format a date for display in the site language.

**Parameters**

- `iso` (`string`): ISO date string.
- `[lang]` (`string`): "ar" or "en".

**Returns:** `string`. A human date such as "30 November 2026".

#### `okString`  <sub>line 166</sub>

`export function okString(v, max)`

Check that a value is a plain non-empty string within a length limit.

**Parameters**

- `v` (`*`): The value.
- `max` (`number`): Maximum length.

**Returns:** `boolean`. True when valid.

#### `isEmail`  <sub>line 175</sub>

`export function isEmail(v)`

Basic email format check.

**Parameters**

- `v` (`string`): Candidate email.

**Returns:** `boolean`. True when it looks like an email.

### `server/seed.js`

_First-run content: default settings, a menu and (optionally) a welcome post and a contact page._

#### `seedSite`  <sub>line 9</sub>

`export function seedSite(s, o = {})`

Fill an empty store with the default settings and menu.

**Parameters**

- `s` (`import('./lib/store.js').Store`): The store.

### `server/site.js`

_The public website: home, posts, pages, categories, tags, search, comments, feed, sitemap._

#### `class Site`  <sub>line 12</sub>

`export class Site`

Builds public pages by collecting data and handing it to the active theme's render functions.

#### `constructor`  <sub>line 16</sub>

`constructor(app)`


**Parameters**

- `app` (`object`): The CmsApp instance (gives access to store, themes, plugins, secret).

#### `store`  <sub>line 23</sub>

`get store() { return this.app.store; }`


**Returns:** `import('./lib/store.js').Store`. The database. 

#### `siteInfo`  <sub>line 30</sub>

`siteInfo(ctx)`

Basic facts about the site, for themes and feeds.

**Parameters**

- `ctx` (`object`): Request context (used to build the absolute base url).

**Returns:** {{title:string,tagline:string,lang:string,dir:string,url:string,postsPerPage:number}} Site info.

#### `bodyHtml`  <sub>line 44</sub>

`bodyHtml(post)`

Make the HTML of a post's body: blocks, then plugin filters and shortcodes.

**Parameters**

- `post` (`object`): The post.

**Returns:** `string`. Safe HTML.

#### `headHtml`  <sub>line 59</sub>

`headHtml(page, site)`

The tags for <head>: description, Open Graph, canonical, feed, then plugin changes (filter head.html).

**Parameters**

- `page` (`object`): Page facts: title, description, canonical, image, type.
- `site` (`object`): Site info.

**Returns:** `string`. HTML.

#### `sendPage`  <sub>line 77</sub>

`sendPage(ctx, body, page = {})`

Wrap inner HTML in the active theme layout and send the page.

**Parameters**

- `ctx` (`object`): Request context.
- `body` (`string`): Inner HTML.
- `page` (`object`): Page facts: title, description, canonical, status, image, type.

**Returns:** {void}

#### `navTree`  <sub>line 97</sub>

`navTree()`

The top menu with dropdowns: every menu item that points to a page with public child pages gets a `children` list. Child pages are added automatically, in title order.

**Returns:** {{label:string,url:string,children?:{label:string,url:string}[]}[]} Menu items.

#### `postData`  <sub>line 114</sub>

`postData(post, site, unlocked = true)`

Prepare a post for a theme template.

**Parameters**

- `post` (`object`): The stored post.
- `site` (`object`): Site info.
- `unlocked` (`boolean`): False hides the body of password-protected posts.

**Returns:** `object`. Data for theme.post/page/archive.

#### `terms`  <sub>line 118</sub>

`const terms = (ids) => (ids || []).map((id) => s.get('terms', id)).filter(Boolean).map((t) => ({ name: t.name, slug: t.slug, kind: t.kind }));`

Turn a list of term ids into {name, slug, kind} objects.

#### `unlocked`  <sub>line 135</sub>

`unlocked(ctx, post)`

Has the visitor unlocked this password-protected post (cookie signed with the site secret)?

**Parameters**

- `ctx` (`object`): Request context.
- `post` (`object`): The post.

**Returns:** `boolean`. True when open to this visitor.

#### `themed`  <sub>line 147</sub>

`themed(name, data)`

Call a theme render function or fall back to a plain message.

**Parameters**

- `name` (`string`): Function name such as "home".
- `data` (`object`): Data for the function.

**Returns:** `string`. HTML.

#### `archive`  <sub>line 157</sub>

`archive(ctx, opt)`

List page used for home, category, tag and search.

**Parameters**

- `ctx` (`object`): Request context.
- `opt` (`object`): {heading, posts, basePath, description, query}.

#### `notFound`  <sub>line 173</sub>

`notFound(ctx)`

Show the 404 page.

**Parameters**

- `ctx` (`object`): Request context.

#### `tplSingle`  <sub>line 184</sub>

`tplSingle(ctx, post, opt = {})`

Show a post or page through the template hierarchy (template themes only).

**Parameters**

- `ctx` (`object`): Request context.
- `post` (`object`): The stored post or page.

#### `tplHome`  <sub>line 220</sub>

`tplHome(ctx)`

Show the front page with a template theme: front-page.html, else the chosen home page, else home.html, else the post list.

**Parameters**

- `ctx` (`object`): Request context.

**Returns:** {void}

#### `single`  <sub>line 235</sub>

`single(ctx, type, slug, parentSlug = null)`

Show one post or page (with comments for posts).

**Parameters**

- `ctx` (`object`): Request context.
- `type` (`string`): "post" or "page".
- `slug` (`string`): The slug from the url.

#### `register`  <sub>line 268</sub>

`register(r)`

Register the public routes.

**Parameters**

- `r` (`import('./lib/http.js').Router`): The router.

#### `termArchive`  <sub>line 298</sub>

`termArchive(ctx, kind)`

Category or tag archive.

**Parameters**

- `ctx` (`object`): Request context.
- `kind` (`string`): "category" or "tag".

#### `postComment`  <sub>line 308</sub>

`async postComment(ctx)`

Handle the comment form. Comments wait for approval unless the setting says otherwise.

**Parameters**

- `ctx` (`object`): Request context.

#### `unlock`  <sub>line 331</sub>

`async unlock(ctx)`

Check the password of a protected post and set the unlock cookie.

**Parameters**

- `ctx` (`object`): Request context.

#### `feed`  <sub>line 345</sub>

`feed(ctx)`

RSS feed of the latest 20 public posts.

**Parameters**

- `ctx` (`object`): Request context.

#### `sitemap`  <sub>line 358</sub>

`sitemap(ctx)`

sitemap.xml with all public posts and pages.

**Parameters**

- `ctx` (`object`): Request context.

### `server/templating.js`

_Template themes: picks the template file for each kind of page (a WordPress-like hierarchy), builds the values_

#### `okUrl`  <sub>line 13</sub>

`function okUrl(v)`

Only allow safe link schemes in url fields.

**Parameters**

- `v` (`string`): Value from a field.

**Returns:** `string`. The url, or an empty string.

#### `class Templating`  <sub>line 19</sub>

`export class Templating`

Builds template data and renders pages for template themes.

#### `constructor`  <sub>line 21</sub>

`constructor(site) { this.site = site; }`


**Parameters**

- `site` (`import('./site.js').Site`): The public site. 

#### `themeId`  <sub>line 24</sub>

`get themeId() { return this.site.store.setting('theme', 'classic'); }`


**Returns:** `string`. Id of the active theme. 

#### `active`  <sub>line 27</sub>

`active() { return this.site.app.themes.isTemplateTheme(this.themeId); }`


**Returns:** `boolean`. True when the active theme uses template files. 

#### `fields`  <sub>line 34</sub>

`fields(post)`

Custom field values of a post or page, with images turned into urls and urls checked.

**Parameters**

- `post` (`object`): The stored post.

**Returns:** `Record<string,string>`. Values by key (plain text, escaped when printed).

#### `postObject`  <sub>line 55</sub>

`postObject(post, site, opt = {})`

The object a template sees for one post or page.

**Parameters**

- `post` (`object`): The stored post.
- `site` (`object`): Site info.

**Returns:** `object`. Values for the template.

#### `termList`  <sub>line 60</sub>

`const termList = (ids) => (ids || []).map((id) => s.get('terms', id)).filter(Boolean).map((t) => ({ name: t.name, slug: t.slug, url: `/${t.kind}/${encodeURIComponent(t.slug)}` }));`

Turn term ids into name, slug and url objects.

#### `forms`  <sub>line 79</sub>

`forms(post, lang)`

Forms the CMS draws itself (they post to CMS routes and carry the bot trap), so themes cannot get them wrong.

**Parameters**

- `post` (`object`): Template post object.
- `lang` (`string`): Site language.

**Returns:** {{lock_form:object}} Safe HTML pieces.

#### `commentsBlock`  <sub>line 89</sub>

`commentsBlock(d)`

HTML of the comment list and form.

**Parameters**

- `d` (`object`): Post object, comments, commentsOpen, sent, lang.

**Returns:** `object`. Safe HTML.

#### `menus`  <sub>line 105</sub>

`menus(path)`

Menus by location. The primary menu gets automatic dropdowns from child pages.

**Parameters**

- `path` (`string`): The current request path (marks the current item).

**Returns:** `Record<string,object[]>`. Menus.

#### `query`  <sub>line 123</sub>

`query(kind, p, site)`

Fetch posts for a {% query %} tag.

**Parameters**

- `kind` (`string`): "posts" or "pages".
- `p` (`object`): Parameters: page, category, tag, parent, exclude, limit.
- `site` (`object`): Site info.

**Returns:** `object[]`. Template post objects.

#### `pageRef`  <sub>line 126</sub>

`const pageRef = (ref) => s.find('posts', (x) => x.type === 'page' && (x.id === ref || x.slug === ref));`

Find a page by id or slug.

#### `pager`  <sub>line 150</sub>

`pager(pg, base)`

Paging links for a list.

**Parameters**

- `base` (`string`): Base path.

**Returns:** `object`. Pager values.

#### `send`  <sub>line 162</sub>

`send(ctx, candidates, view, meta = {})`

Render a page through the template hierarchy and send it.

**Parameters**

- `ctx` (`object`): Request context.
- `candidates` (`string[]`): Template names, best first.
- `view` (`object`): Values specific to this page.
- `meta` (`object`): Page facts for the head: title, description, canonical, image, type, status.

### `server/theme-api.js`

_The Basata theme API: one object ("basata") that theme code calls. Templates get the same data as tags,_

#### `makeThemeApi`  <sub>line 15</sub>

`export function makeThemeApi(tpl, info, data, env)`

Build the theme API for one request.

**Parameters**

- `tpl` (`import('./templating.js').Templating`): The templating helper.
- `info` (`object`): Site info of this request.
- `data` (`object`): The data the template will see (site, theme settings, menus...).
- `env` (`object`): Request facts: path.

**Returns:** `object`. A frozen object with read-only methods.

#### `lim`  <sub>line 20</sub>

`const lim = (n) => Math.min(100, Math.max(1, Number(n) || 10));`

Clamp a limit to 1..100 (default 10).

#### `find`  <sub>line 22</sub>

`const find = (ref, type) => store.find('posts', (x) => (!type || x.type === type) && (x.id === ref || x.slug === ref) && isPublic(x) && !x.passwordHash);`

Find a public post or page by id or slug.

#### `html`  <sub>line 24</sub>

`const html = (items, o) => `<ul${o.ulClass ? ` class="${esc(o.ulClass)}"` : ''}>${items.map((i) =>`

Turn a menu item list into HTML with the classes the theme asks for.

#### `page`  <sub>line 37</sub>

`get page() { return data.post || data.page || null; },`

The page or post being shown, or null on lists.

#### `pageTitle`  <sub>line 39</sub>

`get pageTitle() { return data.page_title; },`

Title for the browser tab.

#### `menu`  <sub>line 41</sub>

`menu: (name = 'primary') => (data.menu[String(name)] || []).map((i) => ({ ...i })),`

Menu items of a location (primary, footer...).

#### `renderMenu`  <sub>line 43</sub>

`renderMenu: (name = 'primary', o = {}) => safe(html(data.menu[String(name)] || [], o || {})),`

Menu as safe HTML. Options: ulClass, liClass, aClass, currentClass, subClass.

#### `getPost`  <sub>line 45</sub>

`getPost: (ref) => { const p = find(String(ref)); return p ? tpl.postObject(p, info, { full: true }) : null; },`

One public post or page by id or slug (null when missing or protected).

#### `posts`  <sub>line 47</sub>

`posts: (p = {}) => tpl.query('posts', { ...p, limit: lim(p.limit) }, info),`

Public posts: { limit, category, tag, page, exclude }.

#### `pages`  <sub>line 49</sub>

`pages: (p = {}) => tpl.query('pages', { ...p, limit: lim(p.limit) }, info),`

Public pages: { parent, limit }.

#### `field`  <sub>line 51</sub>

`field: (post, key) => (post && post.field && Object.hasOwn(post.field, key) ? post.field[key] : ''),`

A custom field of a post object ("" when it has none).

#### `asset`  <sub>line 53</sub>

`asset: (file) => themes.assetUrl(themeId, String(file)),`

Url of a file in the theme assets folder.

#### `escape`  <sub>line 55</sub>

`escape: (s) => esc(String(s ?? '')),`

HTML-escape text.

#### `html`  <sub>line 57</sub>

`html: (s) => safe(String(s ?? '')),`

Mark HTML you built yourself as safe to print (use only for markup you control).

#### `url`  <sub>line 59</sub>

`url: (ref) => { const p = find(String(ref)); return p ? postPath(store, p) : ''; },`

Url of a post by id or slug ("" when missing).

### `themes/classic/theme.js`

_Classic theme. Every function receives a data object and returns an HTML string._

#### `layout`  <sub>line 10</sub>

`function layout(c)`

Page frame: head, header with menu and search, footer.

**Parameters**

- `c` (`object`): Layout data: site, title, body, head, nav, cssHrefs, cssVars, footerText, query.

**Returns:** `string`. Full HTML document.

#### `card`  <sub>line 28</sub>

`function card(p)`

One post card used in lists.

**Parameters**

- `p` (`object`): Post data from the site.

**Returns:** `string`. HTML.

#### `pager`  <sub>line 39</sub>

`function pager(pg, lang)`

Previous/next page links.

**Parameters**

- `lang` (`string`): Site language.

**Returns:** `string`. HTML (empty for one page).

#### `link`  <sub>line 43</sub>

`const link = (n, label) => `<a href="${esc(pg.base + join + 'page=' + n)}">${label}</a>`;`

One pager link to page n.

#### `archive`  <sub>line 53</sub>

`function archive(d)`

List of posts: home, category, tag and search results.

**Parameters**

- `d` (`object`): Data: site, heading, posts, pager, query, isHome.

**Returns:** `string`. HTML.

#### `lockForm`  <sub>line 66</sub>

`function lockForm(p, lang)`

Password form shown instead of the body of a protected post.

**Parameters**

- `p` (`object`): Post data.
- `lang` (`string`): Site language.

**Returns:** `string`. HTML.

#### `commentsBlock`  <sub>line 76</sub>

`function commentsBlock(d)`

Comments list and the comment form.

**Parameters**

- `d` (`object`): Data with post, comments, commentsOpen, sent.

**Returns:** `string`. HTML.

#### `post`  <sub>line 93</sub>

`function post(d)`

One post page.

**Parameters**

- `d` (`object`): Data: site, post, comments, commentsOpen, sent.

**Returns:** `string`. HTML.

#### `page`  <sub>line 105</sub>

`function page(d)`

A static page (no comments, no date).

**Parameters**

- `d` (`object`): Data: site, post.

**Returns:** `string`. HTML.

#### `notFound`  <sub>line 118</sub>

`function notFound(d)`

The "page not found" content.

**Parameters**

- `d` (`object`): Data: site.

**Returns:** `string`. HTML.
