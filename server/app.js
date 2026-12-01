// The application: wires the database, themes, plugins, API, public site and static files into one HTTP server.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.js';
import { Router, HttpError, makeCtx, serveFile, securityHeaders } from './lib/http.js';
import { loadSecret, verifyToken, signToken } from './lib/auth.js';
import { ThemeManager } from './lib/themes.js';
import { PluginManager } from './lib/plugins.js';
import { makeDriver } from './lib/db/drivers.js';
import { Api } from './api.js';
import { Site } from './site.js';
import { Installer } from './install.js';
import { resolveConfig, parseTrustProxy } from './config.js';
import { seedSite } from './seed.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The whole CMS. Create it, call init(), then listen(). Tests create it with an in-memory database. */
export class CmsApp {
  /**
   * @param {{dataDir?:string|null, rootDir?:string, secureCookies?:boolean, trustProxy?:number|string, siteUrl?:string}} [opt]
   * dataDir is the folder for config, uploads and the secret key (null = in memory, uploads in a temp folder).
   * secureCookies true forces the Secure flag; by default it is set whenever the request arrived over HTTPS.
   * trustProxy is the number of reverse proxies in front (see TRUST_PROXY in the docs); siteUrl is the public address.
   */
  constructor(opt = {}) {
    this.rootDir = opt.rootDir || ROOT;
    this.dataDir = opt.dataDir === undefined ? path.join(this.rootDir, 'data') : opt.dataDir;
    this.memory = this.dataDir === null;
    if (this.memory) this.dataDir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'basata-'));
    this.uploadsDir = path.join(this.dataDir, 'uploads');
    this.secureCookies = opt.secureCookies ?? process.env.SECURE_COOKIES === '1';
    this.trustProxy = parseTrustProxy(opt.trustProxy ?? process.env.TRUST_PROXY);
    this.siteUrl = String(opt.siteUrl ?? process.env.BASATA_SITE_URL ?? '').replace(/\/+$/, '');
    this.port = 0;
    this.store = null;
    this.installed = false;
    this.pending = null;
    this.pendingCfg = null;
    this.secret = loadSecret(this.memory ? null : this.dataDir);
    this.themes = new ThemeManager(path.join(this.rootDir, 'themes'), (id) => !!(this.store?.setting('advancedThemes', {}) || {})[id]);
    this.themes.csp = (id) => (this.store?.setting('themeCsp', {}) || {})[id] || 'strict';
    this.plugins = null;
    this.router = new Router();
    this.installer = new Installer(this);
    this.server = null;
  }

  /**
   * Open the database and start the CMS. When there is no database yet, only the install wizard is served.
   * @returns {Promise<CmsApp>} This app.
   */
  async init() {
    this.installer.register(this.router);
    if (this.memory) {
      this.store = Store.memory();
      seedSite(this.store, { title: 'موقعي' });
      await this.boot();
      return this;
    }
    const cfg = resolveConfig(this.dataDir);
    if (cfg) {
      const store = await Store.open(makeDriver(cfg.db, this.dataDir));
      if (store.all('users').length || cfg.legacy) { this.store = store; await this.boot(); } else { this.pending = store; this.pendingCfg = cfg; }
    }
    return this;
  }

  /** Called by the wizard when everything is saved: switch from install mode to the normal site. @param {Store} store The ready store. @returns {Promise<void>} */
  async finishInstall(store) {
    this.store = store;
    this.pending = null;
    await this.boot();
  }

  /** Load themes and plugins and register the API and public site routes. @returns {Promise<void>} */
  async boot() {
    this.plugins = new PluginManager(path.join(this.rootDir, 'plugins'), this.store);
    await this.themes.load();
    await this.plugins.load();
    this.api = new Api(this);
    this.site = new Site(this);
    this.api.register(this.router);
    this.site.register(this.router);
    this.installed = true;
  }

  /**
   * Find the logged-in user from the session cookie.
   * @param {object} ctx Request context.
   * @returns {object|null} The user, or null when not logged in or the session was cancelled.
   */
  userFrom(ctx) {
    const p = verifyToken(ctx.cookies.cms_session, this.secret);
    if (!p) return null;
    const u = this.store.get('users', p.uid);
    if (!u || (u.sv || 1) !== p.sv) return null;
    // Idle timeout: no activity for the set time ends the session. Activity renews the cookie (at most every 5 minutes).
    const idleMs = Math.max(5, Number(this.store.setting('sessionIdleMinutes', 120)) || 120) * 60000;
    const now = Date.now();
    if (p.la && now - p.la > idleMs) return null;
    if (!p.la || now - p.la > 300000) this.issueSession(ctx, u, p.exp);
    return u;
  }

  /**
   * Set the login cookie. It carries the user, the session version, the hard expiry and the last activity time.
   * @param {object} ctx Request context.
   * @param {object} user The stored user.
   * @param {number} exp Hard expiry in ms (the session never lasts longer, even if active).
   */
  issueSession(ctx, user, exp) {
    const token = signToken({ uid: user.id, sv: user.sv || 1, exp, la: Date.now() }, this.secret);
    ctx.setCookie('cms_session', token, { maxAge: Math.max(60, Math.floor((exp - Date.now()) / 1000)), secure: this.secureCookies });
  }

  /**
   * Handle one HTTP request. Order: install wizard, static files, API, plugin routes, public site.
   * @param {import('node:http').IncomingMessage} req The request.
   * @param {import('node:http').ServerResponse} res The response.
   * @returns {Promise<void>} Resolves when the response was sent.
   */
  async handle(req, res) {
    let url;
    let p;
    let ctx;
    try {
      url = new URL(req.url, 'http://localhost');
      p = decodeURIComponent(url.pathname);
      ctx = makeCtx(req, res, url, { trustProxy: this.trustProxy });
    } catch { res.writeHead(400); res.end('Bad request'); return; }
    securityHeaders(res, p.startsWith('/admin') || p.startsWith('/install'), ctx.https);
    if (p.startsWith('/api/') && !p.startsWith('/api/public/')) res.setHeader('Cache-Control', 'no-store');
    try {
      if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(req.method)) throw new HttpError(405, 'Method not allowed');
      if (p === '/install' || p.startsWith('/install/')) {
        if (this.installed) return ctx.redirect('/', 302);
        return serveFile(ctx, path.join(this.rootDir, 'installer'), p.slice('/install/'.length) || 'index.html', { cache: 'no-cache' }) || this.notFoundText(ctx);
      }
      if (!this.installed) {
        if (p.startsWith('/api/install/')) {
          if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'basata') throw new HttpError(403, 'Missing request header');
          const m = this.router.match(req.method, p);
          if (m) { ctx.params = m.params; return await m.handler(ctx); }
        }
        if (req.method === 'GET' || req.method === 'HEAD') return ctx.redirect('/install', 302);
        throw new HttpError(503, 'Basata is not installed yet. Open /install in your browser.');
      }
      ctx.user = this.userFrom(ctx);
      const pv = /^\/theme-preview\/([a-z0-9-]+)(\/.*)?$/.exec(p);
      if (pv) {
        // Render any theme (even one that is not active) for a signed-in admin or editor, without publishing it.
        if (!ctx.user || !['admin', 'editor'].includes(ctx.user.role)) return this.site.notFound(ctx);
        const th = this.themes.themes.get(pv[1]);
        if (!th) return this.site.notFound(ctx);
        const m = this.router.match('GET', pv[2] || '/');
        if (!m) return this.site.notFound(ctx);
        ctx.params = m.params;
        this.site.previewTheme = pv[1];
        try { await m.handler(ctx); } finally { this.site.previewTheme = null; }
        return;
      }
      if (p === '/cms.css') return serveFile(ctx, path.join(this.rootDir, 'server/public'), 'site.css', { cache: 'public, max-age=86400' }) || this.notFoundText(ctx);
      if (p === '/admin') return ctx.redirect('/admin/', 302);
      if (p.startsWith('/admin/')) {
        const rel = p.slice('/admin/'.length) || 'index.html';
        return serveFile(ctx, path.join(this.rootDir, 'admin'), rel, { cache: 'no-cache' }) || this.site.notFound(ctx);
      }
      if (p.startsWith('/uploads/')) {
        // Uploads are served with a sandbox policy, so even a tricky file cannot run scripts.
        return serveFile(ctx, this.uploadsDir, p.slice(9), { cache: 'public, max-age=86400', extraHeaders: { 'Content-Security-Policy': "default-src 'none'; sandbox" } }) || this.site.notFound(ctx);
      }
      const t = /^\/theme\/([a-z0-9-]+)\/(.+)$/.exec(p);
      if (t) {
        const th = this.themes.themes.get(t[1]);
        if (!th || !this.themes.servable(t[1], t[2])) return this.site.notFound(ctx);
        // Only style.css and assets/ are public, never templates or theme.js. SVG and other files get a sandbox policy.
        const owner = this.themes.chain(t[1]).find((x) => fs.existsSync(path.join(x.base, t[2]))) || th;
        return serveFile(ctx, owner.base, t[2], { cache: ctx.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300', extraHeaders: { 'Content-Security-Policy': "default-src 'none'; sandbox" } }) || this.site.notFound(ctx);
      }
      if (p.startsWith('/api/') && req.method !== 'GET' && req.headers['x-requested-with'] !== 'basata') throw new HttpError(403, 'Missing request header');
      const pr = this.plugins.matchRoute(req.method, p);
      if (pr) { await pr.handler(ctx); return; }
      const m = this.router.match(req.method === 'HEAD' ? 'GET' : req.method, p);
      if (!m) {
        if (p.startsWith('/api/')) throw new HttpError(404, 'Not found');
        return this.site.notFound(ctx);
      }
      ctx.params = m.params;
      await m.handler(ctx);
    } catch (e) {
      if (res.headersSent) { res.end(); return; }
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      const message = status === 500 ? 'Server error' : e.message;
      if (p.startsWith('/api/')) ctx.json({ error: message }, status);
      else ctx.text(message, 'text/plain; charset=utf-8', status);
    }
  }

  /** Plain 404 used before the site exists. @param {object} ctx Request context. */
  notFoundText(ctx) { ctx.text('Not found', 'text/plain; charset=utf-8', 404); }

  /**
   * Start listening.
   * @param {number} port Port number (0 picks a free one).
   * @param {string} [host] Address to bind, default 127.0.0.1 (this machine only).
   * @returns {Promise<number>} The port actually used.
   */
  listen(port, host = '127.0.0.1') {
    this.server = http.createServer((req, res) => { this.handle(req, res).catch((e) => { console.error('unhandled', e); try { res.writeHead(500); res.end(); } catch { /* already closed */ } }); });
    return new Promise((resolve) => this.server.listen(port, host, () => { this.port = this.server.address().port; resolve(this.port); }));
  }

  /** Stop the server and save everything to the database. @returns {Promise<void>} */
  async close() {
    if (this.store) await this.store.close();
    if (this.pending) await this.pending.close();
    if (this.server) await new Promise((r) => { this.server.close(r); this.server.closeAllConnections?.(); });
  }
}
