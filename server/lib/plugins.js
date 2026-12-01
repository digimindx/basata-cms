// Plugin loader. A plugin is a folder with plugin.json and index.js exporting activate(api).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Hooks } from './hooks.js';

/** Loads the enabled plugins, gives each one an api, and keeps their shortcodes, routes and hooks. */
export class PluginManager {
  /**
   * @param {string} dir Plugins folder.
   * @param {import('./store.js').Store} store The database (enabled list and plugin data live there).
   */
  constructor(dir, store) {
    this.dir = dir;
    this.store = store;
    this.available = new Map();
    this.reset();
  }

  /** Throw away hooks, shortcodes and routes (before re-activating plugins). */
  reset() {
    this.hooks = new Hooks();
    this.shortcodes = new Map();
    this.routes = [];
    this.loaded = [];
  }

  /** Read plugin.json of every plugin folder and activate the enabled ones. @returns {Promise<void>} */
  async load() {
    this.reset();
    this.available.clear();
    if (!fs.existsSync(this.dir)) return;
    const enabled = this.store.setting('activePlugins', []);
    for (const id of fs.readdirSync(this.dir)) {
      const meta = path.join(this.dir, id, 'plugin.json');
      if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(meta)) continue;
      const info = JSON.parse(fs.readFileSync(meta, 'utf8'));
      this.available.set(id, { id, ...info });
      if (!enabled.includes(id)) continue;
      try {
        const mod = await import(pathToFileURL(path.join(this.dir, id, 'index.js')).href + `?v=${Date.now()}`);
        await mod.activate(this.apiFor(id));
        this.loaded.push(id);
      } catch (e) {
        console.error(`plugin ${id} failed to activate:`, e.message);
      }
    }
  }

  /**
   * List plugins for the admin panel.
   * @returns {Array<{id:string,name:string,description:string,version:string,active:boolean}>} Plugin summaries.
   */
  list() {
    return [...this.available.values()].map((p) => ({ id: p.id, adminUrl: p.adminUrl || null, name: p.name || p.id, description: p.description || '', version: p.version || '1.0.0', active: this.loaded.includes(p.id) }));
  }

  /**
   * Enable or disable a plugin and reload.
   * @param {string} id Plugin id.
   * @param {boolean} on True to enable.
   * @returns {Promise<boolean>} False when the plugin does not exist.
   */
  async toggle(id, on) {
    if (!this.available.has(id)) return false;
    const set = new Set(this.store.setting('activePlugins', []));
    if (on) set.add(id); else set.delete(id);
    this.store.setSettings({ activePlugins: [...set] });
    await this.load();
    return true;
  }

  /**
   * Build the object a plugin receives in activate(api).
   * @param {string} id Plugin id.
   * @returns {object} api with hooks, addShortcode, addRoute, db, getSetting.
   */
  apiFor(id) {
    const store = this.store;
    return {
      hooks: this.hooks,
      /** Add a [name] shortcode. @param {string} name Shortcode name. @param {(attrs:object)=>string} fn Returns HTML. */
      addShortcode: (name, fn) => this.shortcodes.set(name, fn),
      /** Add a public route at /p/<plugin id><path>. @param {string} method HTTP method. @param {string} p Path. @param {Function} handler Async function(ctx). */
      addRoute: (method, p, handler) => this.routes.push({ method, path: `/p/${id}${p}`, handler }),
      db: {
        /** All documents this plugin stored. @returns {object[]} Documents. */
        all: () => store.all('pluginData').filter((d) => d.plugin === id),
        /** Store a document. @param {object} doc Data. @returns {object} Stored doc. */
        insert: (doc) => store.insert('pluginData', { ...doc, plugin: id }),
        /** Delete a document of this plugin. @param {string} docId Document id. @returns {boolean} Deleted. */
        remove: (docId) => { const d = store.get('pluginData', docId); return d && d.plugin === id ? store.remove('pluginData', docId) : false; },
      },
      /** Read a site setting. @param {string} k Key. @param {*} fb Fallback. @returns {*} Value. */
      getSetting: (k, fb) => store.setting(k, fb),
    };
  }

  /**
   * Replace [shortcode a="b"] markers in HTML with plugin output.
   * @param {string} html Rendered HTML.
   * @returns {string} HTML with shortcodes replaced.
   */
  applyShortcodes(html) {
    return html.replace(/\[(\w+)((?:\s+\w+=(?:"[^"]*"|&quot;.*?&quot;))*)\s*\]/g, (m, name, rawAttrs) => {
      const fn = this.shortcodes.get(name);
      if (!fn) return m;
      const attrs = {};
      for (const a of rawAttrs.matchAll(/(\w+)=(?:"([^"]*)"|&quot;(.*?)&quot;)/g)) attrs[a[1]] = a[2] ?? a[3];
      try { return fn(attrs); } catch (e) { return ''; }
    });
  }

  /**
   * Find a plugin route for a request.
   * @param {string} method HTTP method.
   * @param {string} pathname Request path.
   * @returns {object|null} The route or null.
   */
  matchRoute(method, pathname) {
    return this.routes.find((r) => r.method === method && r.path === pathname) || null;
  }
}
