# Write a plugin

A plugin adds features without touching Basata's own code. It can add shortcodes, change the HTML of posts, react to events, add public pages and save its own data.

A working example is in `examples/plugin-hello-box/`. It is tested by `npm test`, so it always matches the code.

## 1) The folder

A plugin is a folder inside `plugins/`. The folder name is the plugin id: lowercase letters, digits and dashes.

```
plugins/hello-box/
  plugin.json
  index.js
```

`plugin.json`:

```
{ "name": "Hello box", "description": "What it does.", "version": "1.0.0", "adminUrl": "/p/hello-box/report" }
```

`adminUrl` is optional. When set, the Plugins screen shows an "Open plugin page" link.

`index.js` must export a function `activate(api)`. Basata calls it once when the plugin is on (at start, and when you switch it on).

## 2) Try the example

```
cp -r examples/plugin-hello-box plugins/hello-box
```

Restart Basata (or switch it on in Admin, Plugins). Put `[hello name="Sara"]` in a paragraph of a post. The page shows `Hello, Sara!`.

## 3) The `api` object

| Member | What it does |
|---|---|
| `api.addShortcode(name, fn)` | `[name a="b"]` in a paragraph is replaced by the HTML `fn(attrs)` returns. `attrs` is `{ a: "b" }` |
| `api.hooks.addFilter(name, fn, priority?)` | Change a value. `fn(value, ...extra)` returns the new value. Lower priority runs first (default 10) |
| `api.hooks.addAction(name, fn, priority?)` | Run code when something happens. May be `async`. A failing action is logged and skipped |
| `api.addRoute(method, path, handler)` | Public route at `/p/<plugin id><path>`. `handler(ctx)` |
| `api.db.all()` | Your saved documents (only yours) |
| `api.db.insert(doc)` | Save a document. `id` and `createdAt` are added |
| `api.db.remove(id)` | Delete one of your documents |
| `api.getSetting(key, fallback)` | Read a site setting, for example `language` |

## 4) Hooks

| Hook | Kind | Arguments | Use |
|---|---|---|---|
| `post.html` | filter | `html, post` | Change the rendered body of a post or page. Must be synchronous |
| `head.html` | filter | `html, page` | Add tags to `<head>`. Must be synchronous |
| `post.saved` | action | `post` | A post was created or updated in the admin |
| `comment.created` | action | `post` | A visitor posted a comment |

Posts have `pageId` (the page they are shown on) and pages have `parentId` (their parent page). The public address of any post or page is `postPath(store, post)` from `server/content.js`; do not build it from `slug`.

## 5) The request object (`ctx`)

Route handlers receive `ctx`:

| Member | Meaning |
|---|---|
| `ctx.user` | The logged-in user, or `null` |
| `ctx.ip` | Visitor IP (correct behind a proxy when `TRUST_PROXY` is set) |
| `ctx.query` | Query string as an object |
| `ctx.cookies` | Cookies as an object |
| `ctx.body()` | Read a JSON body (max 2 MB) |
| `ctx.form()` | Read an HTML form body (max 64 KB) |
| `ctx.json(data, status?)` | Send JSON |
| `ctx.html(text, status?)` | Send HTML |
| `ctx.text(text, type?, status?)` | Send text or XML |
| `ctx.redirect(to)` | Redirect |

## 6) Rules for safe plugins

1. **Escape everything.** Any value that came from a visitor goes through `esc()` from `server/lib/util.js` before it is put in HTML. The example does this.
2. **Check the user** in routes that show private data: `if (!ctx.user || ctx.user.role !== 'admin') return ctx.text('Forbidden', 'text/plain', 403);`
3. **Limit public forms.** Use `RateLimiter` from `server/lib/auth.js` (see `plugins/contact-form/index.js`) and a hidden honeypot field.
4. **Limit sizes.** Read bodies with `ctx.form()` or `readRaw(req, maxBytes)`.
5. **Keep small data.** Everything a plugin stores lives in memory with the rest of the site. Do not store files or huge lists in `api.db`.
6. **Plugins run with full server rights.** Install only plugins whose code you have read.

## 7) Step by step: a "visit counter" plugin

1. `mkdir plugins/visits` and create `plugin.json` with a name and version.
2. Create `plugins/visits/index.js`:

```
export function activate(api) {
  api.addRoute('GET', '/count', (ctx) => {
    const row = api.db.all()[0];
    const next = (row ? row.count : 0) + 1;
    if (row) api.db.remove(row.id);
    api.db.insert({ count: next });
    ctx.json({ visits: next });
  });
}
```

3. Restart, switch it on in Admin, Plugins.
4. Open `http://localhost:3000/p/visits/count` twice. The number goes up and survives restarts, because `api.db` saves into the database.

## 8) Example: look at the existing plugins

- `plugins/reading-time/` is a filter plugin (about 15 lines).
- `plugins/contact-form/` has a shortcode, a public route with a limiter, and a private admin page.
