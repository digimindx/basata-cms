// The web install wizard: checks the server, connects the database, creates the tables, the site and the first admin.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from './lib/store.js';
import { makeDriver } from './lib/db/drivers.js';
import { HttpError } from './lib/http.js';
import { RateLimiter, hashPassword, checkPassword, MIN_PASSWORD as MIN_PW } from './lib/auth.js';
import { saveConfig } from './config.js';
import { seedSite } from './seed.js';
import { okString, isEmail, safeEqual } from './lib/util.js';

export const MIN_PASSWORD = MIN_PW;

/**
 * Build a postgres:// url from the separate fields the wizard shows.
 * @param {{host?:string, port?:number|string, database?:string, user?:string, password?:string, sslmode?:string}} f The fields.
 * @returns {string} The url, with every part safely encoded.
 */
export function pgUrlFromFields(f) {
  const host = String(f.host || '').trim();
  const database = String(f.database || '').trim();
  const port = Number(f.port) || 5432;
  if (!host || !/^[A-Za-z0-9.:_-]+$/.test(host)) throw new HttpError(400, 'Enter a valid database host');
  if (!database) throw new HttpError(400, 'Enter the database name');
  const mode = ['disable', 'prefer', 'require', 'verify-full'].includes(f.sslmode) ? f.sslmode : 'prefer';
  const h = host.includes(':') ? `[${host}]` : host;
  return `postgres://${encodeURIComponent(String(f.user || 'postgres'))}:${encodeURIComponent(String(f.password || ''))}@${h}:${port}/${encodeURIComponent(database)}?sslmode=${mode}`;
}

/** Install wizard endpoints under /api/install. Everything needs the install token, which is printed in the server console. */
export class Installer {
  /** @param {import('./app.js').CmsApp} app The application. */
  constructor(app) {
    this.app = app;
    this.token = process.env.BASATA_INSTALL_TOKEN || crypto.randomBytes(5).toString('hex');
    this.limiter = new RateLimiter(30, 15 * 60 * 1000);
    this.busy = false;
  }

  /**
   * Check the token sent by the wizard.
   * @param {object} ctx Request context.
   * @param {object} b The request body.
   */
  guard(ctx, b) {
    if (this.app.installed) throw new HttpError(403, 'Already installed');
    if (!this.limiter.hit(ctx.ip)) throw new HttpError(429, 'Too many attempts. Wait a few minutes.');
    if (!safeEqual(String(b.token || ''), this.token)) throw new HttpError(403, 'Wrong install token');
  }

  /**
   * Look at the server: is Node new enough, is SQLite there, can we write to the data folder.
   * @returns {Promise<object>} The facts shown on the first wizard step.
   */
  async requirements() {
    const major = Number(process.versions.node.split('.')[0]);
    const minor = Number(process.versions.node.split('.')[1]);
    let sqlite = false;
    try { await import('node:sqlite'); sqlite = true; } catch { /* not available */ }
    let writable = false;
    try { fs.mkdirSync(this.app.dataDir, { recursive: true }); const f = path.join(this.app.dataDir, '.write-test'); fs.writeFileSync(f, 'x'); fs.unlinkSync(f); writable = true; } catch { /* read-only */ }
    return { node: process.version, nodeOk: major > 22 || (major === 22 && minor >= 13), sqlite, dataDir: this.app.dataDir, writable };
  }

  /**
   * Turn the database part of a request into settings for makeDriver, or use the one the environment gave.
   * @param {object} db What the wizard sent: {driver:'sqlite', file} or {driver:'postgres', host, port, database, user, password, sslmode}.
   * @returns {{driver:string, file?:string, url?:string}} Settings.
   */
  dbSettings(db) {
    if (this.app.pending) return this.app.pendingCfg.db;
    if (!db || typeof db !== 'object') throw new HttpError(400, 'Choose a database');
    if (db.driver === 'sqlite') {
      const file = String(db.file || 'basata.sqlite').trim();
      if (!/^[A-Za-z0-9._-]{1,60}$/.test(file) || file.startsWith('.')) throw new HttpError(400, 'The file name may use letters, digits, dot, dash and underscore only');
      return { driver: 'sqlite', file };
    }
    if (db.driver === 'postgres') return { driver: 'postgres', url: pgUrlFromFields(db) };
    throw new HttpError(400, 'Choose SQLite or PostgreSQL');
  }

  /**
   * Add the wizard routes.
   * @param {import('./lib/http.js').Router} r The router.
   */
  register(r) {
    r.add('GET', '/api/install/status', async (ctx) => {
      if (this.app.installed) return ctx.json({ installed: true });
      ctx.json({ installed: false, requirements: await this.requirements(), envDb: this.app.pending ? this.app.pendingCfg.db.driver : null, minPassword: MIN_PASSWORD });
    });
    r.add('POST', '/api/install/check-db', async (ctx) => {
      const b = await ctx.body();
      this.guard(ctx, b);
      if (this.app.pending) return ctx.json({ ok: true, version: await this.app.pending.driver.version?.() || this.app.pending.driver.describe(), existing: false });
      const driver = makeDriver(this.dbSettings(b.db), this.app.dataDir);
      try {
        const store = await Store.open(driver);
        const existing = store.all('users').length > 0;
        const version = await driver.version();
        await store.close();
        ctx.json({ ok: true, version, existing });
      } catch (e) {
        try { await driver.close(); } catch { /* already closed */ }
        throw new HttpError(400, 'Could not use this database: ' + e.message);
      }
    });
    r.add('POST', '/api/install/run', async (ctx) => {
      const b = await ctx.body();
      this.guard(ctx, b);
      const site = b.site || {};
      const admin = b.admin || {};
      if (!okString(site.title, 200)) throw new HttpError(400, 'Enter the site title');
      let siteUrl = String(site.url || '').trim().replace(/\/+$/, '');
      if (siteUrl && !/^https?:\/\/[^\s/]+(\/[^\s]*)?$/.test(siteUrl)) throw new HttpError(400, 'The site address must look like https://example.com');
      if (!okString(admin.name, 80) || !isEmail(admin.email)) throw new HttpError(400, 'Enter the admin name and a valid email');
      { const bad = checkPassword(admin.password, admin); if (bad) throw new HttpError(400, bad); }
      if (this.busy) throw new HttpError(409, 'An installation is already running');
      this.busy = true;
      let store = null;
      try {
        const dbSet = this.dbSettings(b.db);
        try { store = this.app.pending || await Store.open(makeDriver(dbSet, this.app.dataDir)); } catch (e) { throw new HttpError(400, 'Could not use this database: ' + e.message); }
        if (store.all('users').length) { if (!this.app.pending) await store.close(); throw new HttpError(409, 'This database already contains a Basata site. Choose an empty database or another file name.'); }
        seedSite(store, { title: site.title.trim(), tagline: String(site.tagline || '').slice(0, 300), language: site.language === 'en' ? 'en' : 'ar', siteUrl, sample: site.sample !== false });
        const user = store.insert('users', { name: admin.name.trim(), email: admin.email.trim().toLowerCase(), role: 'admin', passwordHash: hashPassword(admin.password), sv: 1 });
        await store.flush();
        if (store.lastError) throw new HttpError(500, 'Could not write to the database: ' + store.lastError.message);
        saveConfig(this.app.dataDir, { db: this.app.pending ? { driver: dbSet.driver } : dbSet, installedAt: new Date().toISOString(), version: 2 });
        await this.app.finishInstall(store);
        this.app.api.startSession(ctx, user);
        ctx.json({ ok: true, admin: '/admin/', site: '/' }, 201);
      } finally { this.busy = false; }
    });
  }
}
