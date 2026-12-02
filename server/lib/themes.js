// Theme loader. A theme is a folder with theme.json, theme.js (render functions) and style.css.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse, TemplateError } from './template.js';

const NAME_OK = /^[\p{L}\p{N}_-]+(\/[\p{L}\p{N}_-]+)*(\.[\p{L}\p{N}_-]+)*\.[a-z0-9]+$/u;
const ASSET_EXT = new Set(['css', 'js', 'mjs', 'json', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'mp4', 'webm', 'mp3', 'ogg', 'txt', 'map']);

/** Finds themes on disk, resolves parent/child themes and returns the render functions to use. */
export class ThemeManager {
  /**
   * @param {string} dir The themes folder.
   */
  constructor(dir, advanced = () => false) {
    this.dir = dir;
    this.advanced = advanced;
    this.themes = new Map();
    this.compiled = new Map();
  }

  /** Read every theme folder (theme.json and theme.js). Call once at startup. @returns {Promise<void>} */
  async load() {
    this.themes.clear();
    if (!fs.existsSync(this.dir)) return;
    for (const id of fs.readdirSync(this.dir)) {
      const base = path.join(this.dir, id);
      const metaFile = path.join(base, 'theme.json');
      if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(metaFile)) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
        const jsFile = path.join(base, 'theme.js');
        // A template theme's theme.js runs server-side code, so it is loaded only when the site owner turned on
        // "advanced theme" for it. Classic JS themes (no templates folder) are code themes by nature.
        const isTpl = fs.existsSync(path.join(base, 'templates'));
        const mod = fs.existsSync(jsFile) && (!isTpl || this.advanced(id)) ? (await import(pathToFileURL(jsFile).href)).default || {} : {};
        this.themes.set(id, { id, base, meta, mod, hasJs: fs.existsSync(jsFile), isTpl });
      } catch (e) {
        console.error(`theme ${id} failed to load:`, e.message);
      }
    }
  }

  /**
   * Public list of themes for the admin panel.
   * @returns {Array<{id:string,name:string,description:string,parent:string|null,settings:Array}>} Theme summaries.
   */
  list() {
    return [...this.themes.values()].map((t) => ({
      id: t.id, name: t.meta.name || t.id, description: t.meta.description || '', parent: t.meta.parent || null,
      settings: this.settingsSchema(t.id), kind: this.isTemplateTheme(t.id) ? 'templates' : 'js', hasServerCode: !!t.hasJs, advanced: !!(t.isTpl && this.advanced(t.id)), csp: this.csp ? this.csp(t.id) : 'strict',
    }));
  }

  /**
   * Load or unload the server-side theme.js of a template theme after the owner changed the advanced switch.
   * @param {string} id Theme id.
   * @returns {Promise<void>} Resolves when done.
   */
  async refreshAdvanced(id) {
    const t = this.themes.get(id);
    if (!t || !t.isTpl) return;
    t.mod = t.hasJs && this.advanced(id) ? (await import(pathToFileURL(path.join(t.base, 'theme.js')).href + '?v=' + Date.now())).default || {} : {};
  }

  /**
   * The server-side hooks of the active template theme, only when the owner enabled advanced mode for it.
   * @param {string} id Theme id.
   * @returns {object|null} Hooks (data, afterRender) or null.
   */
  advancedModule(id) {
    const t = this.themes.get(id);
    return t && t.isTpl && this.advanced(id) && t.hasJs ? t.mod : null;
  }

  /**
   * Does this theme (or a parent) use template files (a templates/ folder)?
   * @param {string} id Theme id.
   * @returns {boolean} True for template themes.
   */
  isTemplateTheme(id) {
    return this.chain(id).some((t) => fs.existsSync(path.join(t.base, 'templates')));
  }

  /**
   * The first template file that exists, looking through the candidate names in order, child theme before parent.
   * @param {string} id Theme id.
   * @param {string[]} names Candidate names without extension, best first (for example ["page-products", "page"]).
   * @returns {{name:string, theme:object}|null} The match.
   */
  findTemplate(id, names) {
    for (const name of names) {
      if (!/^[\p{L}\p{N}_-]+$/u.test(name)) continue;
      for (const t of this.chain(id)) if (fs.existsSync(path.join(t.base, 'templates', name + '.html'))) return { name, theme: t };
    }
    return null;
  }

  /**
   * Compile (and cache) a template file. The cache notices file changes.
   * @param {string} id Theme id.
   * @param {string} file File name inside templates/, such as "page.html" or "partials/header.html".
   * @returns {object[]} Parsed template.
   * @throws {TemplateError} When the name is not allowed or the file is missing or broken.
   */
  loadTemplate(id, file) {
    if (!NAME_OK.test(file) || !file.endsWith('.html') || file.includes('..')) throw new TemplateError(`include name not allowed: ${String(file).slice(0, 60)}`);
    for (const t of this.chain(id)) {
      const dir = path.resolve(t.base, 'templates');
      const full = path.resolve(dir, file);
      if (!full.startsWith(dir + path.sep)) continue;
      // Resolve links too: a symlink inside a theme folder must not reach a file outside it.
      let real;
      let realDir;
      try { realDir = fs.realpathSync(dir); real = fs.realpathSync(full); } catch { continue; }
      if (!real.startsWith(realDir + path.sep)) continue;
      let st; try { st = fs.statSync(real); } catch { continue; }
      if (!st.isFile()) continue;
      const hit = this.compiled.get(real);
      if (hit && hit.mtime === st.mtimeMs) return hit.nodes;
      const nodes = parse(fs.readFileSync(real, 'utf8'), `${t.id}/templates/${file}`);
      this.compiled.set(real, { mtime: st.mtimeMs, nodes });
      return nodes;
    }
    throw new TemplateError(`template file not found: ${file}`);
  }

  /**
   * Public url of a file in a theme's assets folder (child theme first).
   * @param {string} id Theme id.
   * @param {string} file Path inside assets/, such as "css/main.css".
   * @returns {string} Url with a version number so browsers reload changed files.
   * @throws {TemplateError} When the file is missing or the name is not allowed.
   */
  assetUrl(id, file) {
    if (!NAME_OK.test(file) || file.includes('..') || !ASSET_EXT.has(file.split('.').pop().toLowerCase())) throw new TemplateError(`asset name not allowed: ${String(file).slice(0, 60)}`);
    for (const t of this.chain(id)) {
      try { return `/theme/${t.id}/assets/${file}?v=${Math.floor(fs.statSync(path.join(t.base, 'assets', file)).mtimeMs / 1000)}`; } catch { /* try the parent */ }
    }
    throw new TemplateError(`asset not found: ${file}`);
  }

  /**
   * Which file of a theme may be served to visitors: style.css and the assets folder, with an extension allow-list.
   * @param {string} id Theme id.
   * @param {string} rel Path after /theme/<id>/.
   * @returns {boolean} True when it may be served.
   */
  servable(id, rel) {
    if (rel === 'style.css') return true;
    return /^assets\//.test(rel) && NAME_OK.test(rel.slice(7)) && !rel.includes('..') && ASSET_EXT.has(rel.split('.').pop().toLowerCase());
  }

  /**
   * Editor information of a theme: selectable templates, custom fields and menu locations (parents merged in).
   * @param {string} id Theme id.
   * @returns {{kind:string, templates:object[], fields:object[], menus:Record<string,string>}} Info for the admin.
   */
  editorInfo(id) {
    const templates = new Map(); const fields = new Map(); let menus = {};
    for (const t of this.chain(id).reverse()) {
      for (const x of t.meta.templates || []) if (x && /^[a-z0-9-]{1,40}$/.test(x.id)) templates.set(x.id, { id: x.id, label: String(x.label || x.id).slice(0, 80), for: x.for === 'post' ? 'post' : 'page' });
      for (const f of t.meta.fields || []) if (f && /^[a-z0-9_]{1,40}$/.test(f.key)) fields.set(f.key, { key: f.key, label: String(f.label || f.key).slice(0, 80), type: ['text', 'textarea', 'image', 'url', 'number'].includes(f.type) ? f.type : 'text', for: f.for === 'post' ? 'post' : 'page', templates: Array.isArray(f.templates) ? f.templates.map(String) : [], group: String(f.group || '').slice(0, 60) });
      if (t.meta.menus && typeof t.meta.menus === 'object') menus = { ...menus, ...t.meta.menus };
    }
    if (!Object.keys(menus).length) menus = { primary: 'Primary' };
    return { kind: this.isTemplateTheme(id) ? 'templates' : 'js', templates: [...templates.values()], fields: [...fields.values()], menus };
  }

  /**
   * The chain from the theme up to its parents, child first. Loops are cut.
   * @param {string} id Theme id.
   * @returns {Array<object>} Theme records.
   */
  chain(id) {
    const out = [];
    let cur = this.themes.get(id);
    while (cur && !out.includes(cur)) {
      out.push(cur);
      cur = cur.meta.parent ? this.themes.get(cur.meta.parent) : null;
    }
    return out;
  }

  /**
   * Settings the theme offers (colors, fonts...), merged from parents; the child wins.
   * @param {string} id Theme id.
   * @returns {Array<{key:string,label:string,type:string,default:string}>} Setting definitions.
   */
  settingsSchema(id) {
    const map = new Map();
    for (const t of this.chain(id).reverse()) for (const s of t.meta.settings || []) map.set(s.key, s);
    return [...map.values()];
  }

  /**
   * Resolve one render function (layout, home, post...), looking in the child first, then parents.
   * @param {string} id Theme id.
   * @param {string} name Function name.
   * @returns {Function|null} The function or null.
   */
  fn(id, name) {
    for (const t of this.chain(id)) if (typeof t.mod[name] === 'function') return t.mod[name];
    return null;
  }

  /**
   * Stylesheet files of the theme chain, parent first.
   * @param {string} id Theme id.
   * @returns {string[]} Theme ids whose style.css exists.
   */
  cssIds(id) {
    return this.chain(id).reverse().filter((t) => fs.existsSync(path.join(t.base, 'style.css'))).map((t) => t.id);
  }

  /**
   * Build the :root CSS variables from the schema defaults plus the user's saved values.
   * Values are validated, so nothing but colors/fonts/sizes can be injected.
   * @param {string} id Theme id.
   * @param {Record<string,string>} saved Values saved from the admin panel.
   * @returns {{vars:string, values:Record<string,string>}} CSS text and the final value map.
   */
  resolveSettings(id, saved = {}) {
    const values = {};
    let vars = '';
    for (const s of this.settingsSchema(id)) {
      let v = saved[s.key] ?? s.default;
      if (s.type === 'color' && !/^#[0-9a-fA-F]{3,8}$/.test(v)) v = s.default;
      if (s.type === 'select' && !(s.options || []).includes(v)) v = s.default;
      if (s.type === 'text' && /[;{}<>]/.test(String(v))) v = s.default;
      values[s.key] = v;
      if (s.css) vars += `${s.css}:${v};`;
    }
    return { vars: `:root{${vars}}`, values };
  }
}
