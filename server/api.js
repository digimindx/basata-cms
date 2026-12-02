// The admin REST API (/api/...). Every route checks login, role and (for changes) the CSRF header.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { HttpError, readRaw, receiveToFile } from './lib/http.js';
import { can, hashPassword, verifyPassword, signToken, RateLimiter, ROLES, checkPassword, newTotpSecret, verifyTotp, sealText, openText, needsRehash, dummyHash } from './lib/auth.js';
import crypto from 'node:crypto';
import { saveUpload, saveUploadFile, deleteUpload } from './lib/media.js';
import { slugify, uniqueSlug, isEmail, okString, nowIso } from './lib/util.js';
import { cleanPostInput, postPath, postView, pushRevision, isPublic } from './content.js';
import { normalize } from './lib/builder/model.js';
import { generate } from './lib/builder/generate.js';
import { library } from './lib/builder/library.js';
import { saveTheme, deleteTheme, readModel, isBuilt, versions, restore } from './lib/builder/writer.js';

const SETTING_KEYS = {
  siteTitle: 200, tagline: 300, language: 5, postsPerPage: 3, footerText: 300, siteUrl: 200, commentsEnabled: 0, commentsAutoApprove: 0, homePageId: 40, timezone: 60, maxUploadMB: 3, sessionIdleMinutes: 4,
};

/**
 * A menu link: only http(s), mailto, tel, relative and anchor links are kept.
 * @param {any} u The url from the request.
 * @returns {string} The url, or "/" when it is not allowed.
 */
function safeMenuUrl(u) {
  const v = String(u || '/').trim().slice(0, 500);
  return /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(v) ? v : '/';
}

/** Registers all /api routes on the router. */
export class Api {
  /**
   * @param {object} app The CmsApp instance.
   */
  constructor(app) {
    this.app = app;
    this.loginLimiter = new RateLimiter(10, 15 * 60 * 1000);
    this.ipLimiter = new RateLimiter(40, 15 * 60 * 1000);
    this.pwLimiter = new RateLimiter(5, 15 * 60 * 1000);
  }

  /** @returns {import('./lib/store.js').Store} The database. */
  get store() { return this.app.store; }

  /**
   * Add a route that requires a login and (optionally) a capability.
   * @param {import('./lib/http.js').Router} r The router.
   * @param {string} method HTTP method.
   * @param {string} p Path pattern.
   * @param {string|null} cap Capability needed, or null for any logged-in user.
   * @param {Function} fn Handler(ctx).
   */
  route(r, method, p, cap, fn) {
    r.add(method, p, async (ctx) => {
      if (!ctx.user) throw new HttpError(401, 'Please log in');
      if (cap && !can(ctx.user, cap)) throw new HttpError(403, 'You do not have permission');
      await fn(ctx);
    });
  }

  /**
   * Log a line to the activity feed shown on the dashboard (last 200 kept).
   * @param {object} ctx Request context (for the user).
   * @param {string} text What happened.
   */
  log(ctx, text) {
    const a = this.store.all('activity');
    this.store.insert('activity', { userId: ctx.user?.id, userName: ctx.user?.name, text });
    while (a.length > 200) this.store.remove('activity', a[0].id);
  }

  /**
   * Make sure the user may change this post: own posts need edit_posts, others need edit_others_posts.
   * @param {object} ctx Request context.
   * @param {object} post The post.
   */
  canEdit(ctx, post) {
    if (post.authorId === ctx.user.id) {
      if (post.status === 'published' && !can(ctx.user, 'publish_posts')) throw new HttpError(403, 'Published posts need an editor');
      return;
    }
    if (!can(ctx.user, 'edit_others_posts')) throw new HttpError(403, 'You cannot edit posts by others');
  }

  /**
   * Public view of a user (never includes the password hash).
   * @param {object} u Stored user.
   * @returns {{id:string,name:string,email:string,role:string,createdAt:string}} Safe user.
   */
  userView(u) {
    return { id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt, mfa: !!u.mfa?.enabled };
  }

  /**
   * Register every route.
   * @param {import('./lib/http.js').Router} r The router.
   */
  register(r) {
    const s = this.store;
    const app = this.app;

    // ---- setup and login ----
    r.add('POST', '/api/auth/login', async (ctx) => {
      const b = await ctx.body();
      const key = ctx.ip + '|' + String(b.email || '').toLowerCase();
      if (!this.ipLimiter.hit(ctx.ip) || !this.loginLimiter.hit(key)) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
      const u = s.find('users', (x) => x.email === String(b.email || '').trim().toLowerCase());
      // Always run a hash check so response time does not reveal whether the email exists.
      const ok = verifyPassword(b.password, u ? u.passwordHash : dummyHash());
      if (!u || !ok) throw new HttpError(401, 'Wrong email or password');
      if (u.mfa?.enabled) {
        // Second step: an authenticator code or one recovery code. Wrong codes count as login attempts.
        if (!b.code) return ctx.json({ mfaRequired: true, error: 'Enter the code from your authenticator app' }, 401);
        const secret = openText(u.mfa.secret, this.app.secret);
        const step = secret ? verifyTotp(secret, b.code, u.mfa.lastStep || 0) : null;
        if (step) s.update('users', u.id, { mfa: { ...u.mfa, lastStep: step } });
        else {
          const hash = crypto.createHash('sha256').update(String(b.code).trim().toLowerCase()).digest('hex');
          if (!(u.mfa.recovery || []).includes(hash)) return ctx.json({ mfaRequired: true, error: 'Wrong code' }, 401);
          s.update('users', u.id, { mfa: { ...u.mfa, recovery: u.mfa.recovery.filter((x) => x !== hash) } });
        }
      }
      this.loginLimiter.reset(key);
      // An old hash is replaced with the current cost at the next successful login.
      if (needsRehash(u.passwordHash)) s.update('users', u.id, { passwordHash: hashPassword(b.password) });
      this.startSession(ctx, u);
      ctx.json({ user: this.userView(u) });
    });
    r.add('POST', '/api/auth/logout', async (ctx) => {
      // Raising the session version cancels this login token everywhere (all devices), not only in this browser.
      if (ctx.user) s.update('users', ctx.user.id, { sv: (ctx.user.sv || 1) + 1 });
      ctx.setCookie('cms_session', '', { maxAge: 0 });
      ctx.json({ ok: true });
    });
    this.route(r, 'GET', '/api/auth/me', null, (ctx) => ctx.json({ user: this.userView(ctx.user), caps: ROLES[ctx.user.role] }));
    // ---- two-step login (authenticator app, TOTP) ----
    this.route(r, 'POST', '/api/auth/mfa/setup', null, async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!this.loginLimiter.hit('mfa|' + ctx.user.id) || !verifyPassword(b.password, ctx.user.passwordHash)) throw new HttpError(400, 'Wrong password');
      if (ctx.user.mfa?.enabled) throw new HttpError(400, 'Two-step login is already on');
      const secret = newTotpSecret();
      s.update('users', ctx.user.id, { mfa: { enabled: false, pending: sealText(secret, this.app.secret) } });
      const issuer = encodeURIComponent(s.setting('siteTitle', 'Basata'));
      ctx.json({ secret, uri: `otpauth://totp/${issuer}:${encodeURIComponent(ctx.user.email)}?secret=${secret}&issuer=${issuer}&digits=6&period=30` });
    });
    this.route(r, 'POST', '/api/auth/mfa/enable', null, async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      const pending = ctx.user.mfa?.pending && openText(ctx.user.mfa.pending, this.app.secret);
      if (!pending || !this.loginLimiter.hit('mfa|' + ctx.user.id)) throw new HttpError(400, 'Start the setup first');
      const step = verifyTotp(pending, b.code);
      if (!step) throw new HttpError(400, 'Wrong code');
      const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex'));
      s.update('users', ctx.user.id, { mfa: { enabled: true, secret: sealText(pending, this.app.secret), lastStep: step, recovery: codes.map((c) => crypto.createHash('sha256').update(c).digest('hex')) } });
      this.log(ctx, 'turned on two-step login');
      ctx.json({ ok: true, recoveryCodes: codes });
    });
    this.route(r, 'POST', '/api/auth/mfa/disable', null, async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      const m = ctx.user.mfa;
      if (!m?.enabled || !this.loginLimiter.hit('mfa|' + ctx.user.id) || !verifyPassword(b.password, ctx.user.passwordHash)) throw new HttpError(400, 'Wrong password');
      if (!verifyTotp(openText(m.secret, this.app.secret) || '', b.code, m.lastStep || 0)) throw new HttpError(400, 'Wrong code');
      s.update('users', ctx.user.id, { mfa: null });
      this.log(ctx, 'turned off two-step login');
      ctx.json({ ok: true });
    });
    this.route(r, 'POST', '/api/auth/password', null, async (ctx) => {
      const b = await ctx.body();
      // Changing a password checks the current one, so it is a guessing surface too: a few tries per quarter hour.
      if (!this.pwLimiter.hit('pw|' + ctx.user.id + '|' + ctx.ip)) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
      if (!verifyPassword(b.current, ctx.user.passwordHash)) throw new HttpError(400, 'Current password is wrong');
      const bad = checkPassword(b.next, ctx.user);
      if (bad) throw new HttpError(400, bad);
      s.update('users', ctx.user.id, { passwordHash: hashPassword(b.next), sv: (ctx.user.sv || 1) + 1 });
      this.startSession(ctx, s.get('users', ctx.user.id));
      ctx.json({ ok: true });
    });

    // ---- posts and pages ----
    this.route(r, 'GET', '/api/posts', 'edit_posts', (ctx) => {
      const { type = 'post', status, q = '', page = '1' } = ctx.query;
      let list = s.all('posts').filter((p) => p.type === type);
      list = status && status !== 'all' ? list.filter((p) => p.status === status) : list.filter((p) => p.status !== 'trash');
      if (!can(ctx.user, 'edit_others_posts')) list = list.filter((p) => p.authorId === ctx.user.id);
      if (q) list = list.filter((p) => p.title.toLowerCase().includes(q.toLowerCase()));
      list.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
      const per = 20; const total = list.length; const p = Math.max(1, parseInt(page, 10) || 1);
      const counts = {};
      for (const x of s.all('posts').filter((x) => x.type === type)) counts[x.status] = (counts[x.status] || 0) + 1;
      ctx.json({ items: list.slice((p - 1) * per, p * per).map((x) => postView(s, x)), total, page: p, pages: Math.max(1, Math.ceil(total / per)), counts });
    });
    this.route(r, 'GET', '/api/page-options', 'edit_posts', (ctx) => {
      const list = s.all('posts').filter((p) => p.type === 'page' && p.status !== 'trash').sort((a, b) => a.title.localeCompare(b.title));
      ctx.json(list.map((p) => ({ id: p.id, title: p.title, parentId: p.parentId || null, url: postPath(s, p) })));
    });
    this.route(r, 'POST', '/api/posts', 'edit_posts', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      let data;
      try { data = cleanPostInput({ status: 'draft', ...b }, s, ctx.user, null); } catch (e) { throw new HttpError(400, e.message); }
      if (data.type === 'page' && !can(ctx.user, 'edit_others_posts')) throw new HttpError(403, 'Only editors can create pages');
      const post = s.insert('posts', { blocks: [], commentsOpen: true, categoryIds: [], tagIds: [], ...data, authorId: ctx.user.id });
      this.log(ctx, `created ${post.type} "${post.title}"`);
      await app.plugins.hooks.doAction('post.saved', post);
      ctx.json(postView(s, post, true), 201);
    });
    this.route(r, 'GET', '/api/posts/:id', 'edit_posts', (ctx) => {
      const p = this.findPost(ctx);
      this.canEdit(ctx, p);
      ctx.json(postView(s, p, true));
    });
    this.route(r, 'PUT', '/api/posts/:id', 'edit_posts', async (ctx) => {
      this.csrf(ctx);
      const p = this.findPost(ctx);
      this.canEdit(ctx, p);
      const b = await ctx.body();
      let data;
      try { data = cleanPostInput(b, s, ctx.user, p); } catch (e) { throw new HttpError(400, e.message); }
      if (data.status && ['published', 'scheduled'].includes(data.status) && !can(ctx.user, 'publish_posts')) data.status = 'pending';
      pushRevision(p, ctx.user.id);
      s.update('posts', p.id, data);
      this.log(ctx, `updated ${p.type} "${p.title}"`);
      await app.plugins.hooks.doAction('post.saved', p);
      ctx.json(postView(s, p, true));
    });
    this.route(r, 'DELETE', '/api/posts/:id', 'edit_posts', async (ctx) => {
      this.csrf(ctx);
      const p = this.findPost(ctx);
      this.canEdit(ctx, p);
      if (p.type === 'page' && s.all('posts').some((c) => c.type === 'page' && c.parentId === p.id && c.status !== 'trash')) throw new HttpError(400, 'This page has child pages. Move or delete them first.');
      if (p.status === 'trash') {
        if (p.authorId !== ctx.user.id && !can(ctx.user, 'delete_others_posts')) throw new HttpError(403, 'No permission');
        s.remove('posts', p.id);
        s.removeWhere('comments', (c) => c.postId === p.id);
        for (const x of s.all('posts')) {
          if (x.pageId === p.id) s.update('posts', x.id, { pageId: null });
          if (x.parentId === p.id) s.update('posts', x.id, { parentId: null });
        }
      } else {
        s.update('posts', p.id, { status: 'trash', statusBeforeTrash: p.status });
      }
      this.log(ctx, `deleted ${p.type} "${p.title}"`);
      ctx.json({ ok: true });
    });
    this.route(r, 'POST', '/api/posts/:id/restore', 'edit_posts', async (ctx) => {
      this.csrf(ctx);
      const p = this.findPost(ctx);
      this.canEdit(ctx, p);
      s.update('posts', p.id, { status: p.statusBeforeTrash && p.statusBeforeTrash !== 'trash' ? (can(ctx.user, 'publish_posts') ? p.statusBeforeTrash : 'draft') : 'draft' });
      ctx.json(postView(s, p, true));
    });
    this.route(r, 'POST', '/api/posts/:id/revisions/:n/restore', 'edit_posts', async (ctx) => {
      this.csrf(ctx);
      const p = this.findPost(ctx);
      this.canEdit(ctx, p);
      const rev = (p.revisions || [])[Number(ctx.params.n)];
      if (!rev) throw new HttpError(404, 'Revision not found');
      pushRevision(p, ctx.user.id);
      s.update('posts', p.id, { title: rev.title, blocks: rev.blocks, excerpt: rev.excerpt });
      ctx.json(postView(s, p, true));
    });

    // ---- categories and tags ----
    r.add('GET', '/api/terms', (ctx) => { if (!ctx.user) throw new HttpError(401, 'Please log in'); ctx.json(this.termsWithCounts()); });
    this.route(r, 'POST', '/api/terms', 'manage_terms', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!okString(b.name, 100) || !['category', 'tag'].includes(b.kind)) throw new HttpError(400, 'Name and kind (category or tag) are required');
      const slug = uniqueSlug(slugify(b.slug || b.name), (x) => s.all('terms').some((t) => t.kind === b.kind && t.slug === x));
      ctx.json(s.insert('terms', { kind: b.kind, name: b.name.trim(), slug, description: String(b.description || '').slice(0, 300) }), 201);
    });
    this.route(r, 'PUT', '/api/terms/:id', 'manage_terms', async (ctx) => {
      this.csrf(ctx);
      const t = s.get('terms', ctx.params.id);
      if (!t) throw new HttpError(404, 'Not found');
      const b = await ctx.body();
      const patch = {};
      if (okString(b.name, 100)) patch.name = b.name.trim();
      if (typeof b.description === 'string') patch.description = b.description.slice(0, 300);
      ctx.json(s.update('terms', t.id, patch));
    });
    this.route(r, 'DELETE', '/api/terms/:id', 'manage_terms', async (ctx) => {
      this.csrf(ctx);
      if (!s.remove('terms', ctx.params.id)) throw new HttpError(404, 'Not found');
      for (const p of s.all('posts')) {
        if (!(p.categoryIds || []).includes(ctx.params.id) && !(p.tagIds || []).includes(ctx.params.id)) continue;
        p.categoryIds = (p.categoryIds || []).filter((x) => x !== ctx.params.id); p.tagIds = (p.tagIds || []).filter((x) => x !== ctx.params.id);
        s.touch('posts', p);
      }
      ctx.json({ ok: true });
    });

    // ---- media ----
    this.route(r, 'GET', '/api/media', 'upload_files', (ctx) => {
      const { kind, q = '' } = ctx.query;
      const list = s.all('media').filter((m) => (!kind || m.kind === kind) && (!q || m.title.toLowerCase().includes(q.toLowerCase()))).slice().reverse();
      ctx.json(list.map((m) => ({ ...m, url: `/uploads/${m.file}` })));
    });
    this.route(r, 'POST', '/api/media/upload', 'upload_files', async (ctx) => {
      this.csrf(ctx);
      // The file is streamed to a temporary file, never held in memory, and the size is capped hard.
      const max = Math.min(Math.max(Number(s.setting('maxUploadMB', 50)) || 50, 1), 100) * 1024 * 1024;
      const name = decodeURIComponent(String(ctx.req.headers['x-filename'] || ''));
      const tmp = await receiveToFile(ctx.req, max, app.uploadsDir);
      let info;
      try { info = saveUploadFile(tmp.path, name, app.uploadsDir); } catch (e) { fs.rm(tmp.path, { force: true }, () => {}); throw new HttpError(400, e.message); }
      const m = s.insert('media', { ...info, alt: '', uploadedBy: ctx.user.id });
      this.log(ctx, `uploaded ${m.title}`);
      ctx.json({ ...m, url: `/uploads/${m.file}` }, 201);
    });
    this.route(r, 'PUT', '/api/media/:id', 'upload_files', async (ctx) => {
      this.csrf(ctx);
      const m = s.get('media', ctx.params.id);
      if (!m) throw new HttpError(404, 'Not found');
      if (m.uploadedBy !== ctx.user.id && !can(ctx.user, 'manage_media')) throw new HttpError(403, 'No permission');
      const b = await ctx.body();
      const patch = {};
      if (typeof b.alt === 'string') patch.alt = b.alt.slice(0, 300);
      if (okString(b.title, 120)) patch.title = b.title.trim();
      ctx.json({ ...s.update('media', m.id, patch), url: `/uploads/${m.file}` });
    });
    this.route(r, 'DELETE', '/api/media/:id', 'upload_files', async (ctx) => {
      this.csrf(ctx);
      const m = s.get('media', ctx.params.id);
      if (!m) throw new HttpError(404, 'Not found');
      if (m.uploadedBy !== ctx.user.id && !can(ctx.user, 'manage_media')) throw new HttpError(403, 'No permission');
      deleteUpload(app.uploadsDir, m.file);
      s.remove('media', m.id);
      ctx.json({ ok: true });
    });

    // ---- comments ----
    this.route(r, 'GET', '/api/comments', 'moderate_comments', (ctx) => {
      const status = ctx.query.status || 'pending';
      const list = s.all('comments').filter((c) => status === 'all' || c.status === status).slice().reverse();
      ctx.json(list.map((c) => ({ id: c.id, name: c.name, email: c.email, text: c.text, status: c.status, createdAt: c.createdAt, postTitle: s.get('posts', c.postId)?.title || '(deleted)' })));
    });
    this.route(r, 'PUT', '/api/comments/:id', 'moderate_comments', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!['approved', 'pending', 'spam'].includes(b.status)) throw new HttpError(400, 'Invalid status');
      if (!s.update('comments', ctx.params.id, { status: b.status })) throw new HttpError(404, 'Not found');
      ctx.json({ ok: true });
    });
    this.route(r, 'DELETE', '/api/comments/:id', 'moderate_comments', async (ctx) => {
      this.csrf(ctx);
      if (!s.remove('comments', ctx.params.id)) throw new HttpError(404, 'Not found');
      ctx.json({ ok: true });
    });

    // ---- menu ----
    /** Menu name from the query: a location the theme declares (default primary). */
    const menuName = (ctx) => {
      const n = String(ctx.query.name || 'primary');
      if (!/^[a-z0-9_-]{1,30}$/.test(n)) throw new HttpError(400, 'Bad menu name');
      return n;
    };
    this.route(r, 'GET', '/api/menu', 'edit_posts', (ctx) => ctx.json(s.data.menus[menuName(ctx)] || []));
    this.route(r, 'PUT', '/api/menu', 'manage_options', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!Array.isArray(b)) throw new HttpError(400, 'A list of menu items is required');
      const name = menuName(ctx);
      s.setMenu(name, b.slice(0, 30).filter((i) => okString(i.label, 80)).map((i) => ({ label: i.label.trim(), url: safeMenuUrl(i.url) })));
      ctx.json(s.data.menus[name]);
    });

    // ---- users ----
    this.route(r, 'GET', '/api/users', 'manage_users', (ctx) => ctx.json(s.all('users').map((u) => this.userView(u))));
    this.route(r, 'POST', '/api/users', 'manage_users', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!okString(b.name, 80) || !isEmail(b.email) || typeof b.password !== 'string' || !ROLES[b.role]) throw new HttpError(400, 'Name, valid email, password and role are required');
      const email = b.email.trim().toLowerCase();
      const bad = checkPassword(b.password, { email, name: b.name });
      if (bad) throw new HttpError(400, bad);
      if (s.find('users', (u) => u.email === email)) throw new HttpError(409, 'Email already used');
      ctx.json(this.userView(s.insert('users', { name: b.name.trim(), email, role: b.role, passwordHash: hashPassword(b.password), sv: 1 })), 201);
    });
    this.route(r, 'PUT', '/api/users/:id', 'manage_users', async (ctx) => {
      this.csrf(ctx);
      const u = s.get('users', ctx.params.id);
      if (!u) throw new HttpError(404, 'Not found');
      const b = await ctx.body();
      const patch = {};
      if (okString(b.name, 80)) patch.name = b.name.trim();
      if (b.role) {
        if (!ROLES[b.role]) throw new HttpError(400, 'Invalid role');
        if (u.role === 'admin' && b.role !== 'admin' && s.all('users').filter((x) => x.role === 'admin').length < 2) throw new HttpError(400, 'Keep at least one admin');
        patch.role = b.role;
      }
      if (b.password) {
        const bad = checkPassword(b.password, u);
        if (bad) throw new HttpError(400, bad);
        patch.passwordHash = hashPassword(b.password);
        patch.sv = (u.sv || 1) + 1; // logs the user out everywhere
      }
      ctx.json(this.userView(s.update('users', u.id, patch)));
    });
    this.route(r, 'DELETE', '/api/users/:id', 'manage_users', async (ctx) => {
      this.csrf(ctx);
      const u = s.get('users', ctx.params.id);
      if (!u) throw new HttpError(404, 'Not found');
      if (u.id === ctx.user.id) throw new HttpError(400, 'You cannot delete yourself');
      for (const p of s.all('posts')) if (p.authorId === u.id) p.authorId = ctx.user.id; // posts move to the admin doing the delete
      s.remove('users', u.id);
      ctx.json({ ok: true });
    });

    // ---- settings, themes, plugins ----
    this.route(r, 'GET', '/api/settings', 'read', (ctx) => ctx.json({
      siteTitle: s.setting('siteTitle', 'My Site'), tagline: s.setting('tagline', ''), language: s.setting('language', 'ar'), postsPerPage: s.setting('postsPerPage', 10),
      footerText: s.setting('footerText', ''), siteUrl: s.setting('siteUrl', ''), commentsEnabled: s.setting('commentsEnabled', true), commentsAutoApprove: s.setting('commentsAutoApprove', false),
      homePageId: s.setting('homePageId', ''), maxUploadMB: s.setting('maxUploadMB', 50), sessionIdleMinutes: s.setting('sessionIdleMinutes', 120),
    }));
    this.route(r, 'PUT', '/api/settings', 'manage_options', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      const patch = {};
      for (const k of Object.keys(SETTING_KEYS)) {
        if (!(k in b)) continue;
        const v = b[k];
        if (['commentsEnabled', 'commentsAutoApprove'].includes(k)) patch[k] = !!v;
        else if (k === 'language') patch[k] = v === 'en' ? 'en' : 'ar';
        else if (k === 'sessionIdleMinutes') patch[k] = Math.min(Math.max(parseInt(v, 10) || 120, 5), 1440);
        else if (['postsPerPage', 'maxUploadMB'].includes(k)) patch[k] = Math.min(Math.max(parseInt(v, 10) || 10, 1), k === 'maxUploadMB' ? 100 : 50);
        else patch[k] = String(v ?? '').slice(0, SETTING_KEYS[k] || 200);
      }
      s.setSettings(patch);
      ctx.json({ ok: true });
    });
    this.route(r, 'GET', '/api/themes', 'manage_themes', (ctx) => ctx.json({
      active: s.setting('theme', 'classic'), themes: app.themes.list(), saved: s.setting('themeSettings', {}),
    }));
    // Editor information of the active theme: templates, custom fields, menu locations.
    this.route(r, 'GET', '/api/theme-editor', 'edit_posts', (ctx) => ctx.json(app.themes.editorInfo(s.setting('theme', 'classic'))));
    // Advanced theme: lets a template theme run its theme.js on the server. Off by default; needs the admin password.
    this.route(r, 'POST', '/api/themes/advanced', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      const t = app.themes.themes.get(b.id);
      if (!t || !t.isTpl || !t.hasJs) throw new HttpError(400, 'This theme has no server-side theme.js to turn on');
      if (ctx.user.role !== 'admin' || !this.loginLimiter.hit('adv|' + ctx.user.id) || !verifyPassword(b.password, ctx.user.passwordHash)) throw new HttpError(400, 'Wrong password');
      if (b.enabled && b.understand !== true) throw new HttpError(400, 'Confirm that you understand this theme will run code on your server');
      s.setSettings({ advancedThemes: { ...s.setting('advancedThemes', {}), [t.id]: !!b.enabled } });
      await app.themes.refreshAdvanced(t.id);
      this.log(ctx, `${b.enabled ? 'turned on' : 'turned off'} advanced mode for theme ${t.id}`);
      ctx.json({ ok: true, advanced: !!b.enabled });
    });
    // Content security policy of a theme: strict (default) or inline (allows inline scripts).
    this.route(r, 'POST', '/api/themes/csp', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!app.themes.themes.has(b.id) || !['strict', 'inline'].includes(b.mode)) throw new HttpError(400, 'Theme id and mode (strict or inline) are required');
      s.setSettings({ themeCsp: { ...s.setting('themeCsp', {}), [b.id]: b.mode } });
      this.log(ctx, `theme ${b.id} security policy: ${b.mode}`);
      ctx.json({ ok: true, mode: b.mode });
    });
    // ---- page builder ----
    /** Built themes, the active theme and the saved versions of each. */
    const builtThemes = () => {
      const dir = app.themes.dir;
      const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((id) => isBuilt(dir, id)) : [];
      return list.map((slug) => {
        const meta = app.themes.themes.get(slug)?.meta || {};
        return { slug, name: meta.name || slug, description: meta.description || '', active: s.setting('theme') === slug, versions: versions(app.dataDir, slug).length };
      });
    };
    /** Check the admin password again before anything is written to disk. */
    const confirmAdmin = (ctx, password) => {
      if (ctx.user.role !== 'admin') throw new HttpError(403, 'Only an administrator can change theme files');
      if (!this.loginLimiter.hit('bld|' + ctx.user.id) || !verifyPassword(password, ctx.user.passwordHash)) throw new HttpError(400, 'Wrong password');
    };
    this.route(r, 'GET', '/api/builder', 'manage_themes', (ctx) => ctx.json({ themes: builtThemes(), active: s.setting('theme', 'classic'), library: library() }));
    this.route(r, 'GET', '/api/builder/model', 'manage_themes', (ctx) => {
      const slug = String(ctx.query.slug || '');
      const model = readModel(app.dataDir, slug);
      if (!model) throw new HttpError(404, 'No saved model for this theme');
      ctx.json({ model });
    });
    // Save a model: writes a theme folder and reloads the theme list. Needs the admin password.
    this.route(r, 'POST', '/api/builder/save', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      confirmAdmin(ctx, b.password);
      const model = normalize(b.model);
      if (!/^[a-z0-9-]{1,40}$/.test(model.slug)) throw new HttpError(400, 'A theme name is required');
      let out;
      try { out = saveTheme({ themesDir: app.themes.dir, dataDir: app.dataDir, model, files: generate(model) }); } catch (e) { throw new HttpError(400, e.message); }
      await app.themes.load();
      this.log(ctx, `saved built theme ${out.slug} (${out.written.length} files)`);
      ctx.json({ ok: true, ...out, themes: builtThemes() });
    });
    this.route(r, 'POST', '/api/builder/delete', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      confirmAdmin(ctx, b.password);
      let done;
      try { done = deleteTheme({ themesDir: app.themes.dir, dataDir: app.dataDir, slug: b.slug }); } catch (e) { throw new HttpError(400, e.message); }
      await app.themes.load();
      this.log(ctx, `deleted built theme ${b.slug}`);
      ctx.json({ ok: done, themes: builtThemes() });
    });
    this.route(r, 'POST', '/api/builder/restore', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      confirmAdmin(ctx, b.password);
      const done = restore({ themesDir: app.themes.dir, dataDir: app.dataDir, slug: b.slug, version: b.version });
      await app.themes.load();
      this.log(ctx, `restored built theme ${b.slug} to ${b.version}`);
      ctx.json({ ok: done, themes: builtThemes() });
    });
    this.route(r, 'POST', '/api/themes/activate', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!app.themes.themes.has(b.id)) throw new HttpError(404, 'Theme not found');
      s.setSettings({ theme: b.id });
      ctx.json({ ok: true });
    });
    this.route(r, 'PUT', '/api/themes/settings', 'manage_themes', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!app.themes.themes.has(b.id) || typeof b.values !== 'object' || !b.values) throw new HttpError(400, 'Theme id and values are required');
      const all = { ...s.setting('themeSettings', {}) };
      all[b.id] = Object.fromEntries(Object.entries(b.values).map(([k, v]) => [k, String(v).slice(0, 100)]));
      s.setSettings({ themeSettings: all });
      ctx.json({ ok: true });
    });
    this.route(r, 'GET', '/api/plugins', 'manage_plugins', (ctx) => ctx.json(app.plugins.list()));
    this.route(r, 'POST', '/api/plugins/:id/toggle', 'manage_plugins', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (!(await app.plugins.toggle(ctx.params.id, !!b.active))) throw new HttpError(404, 'Plugin not found');
      ctx.json(app.plugins.list());
    });

    // ---- dashboard and tools ----
    this.route(r, 'GET', '/api/dashboard', 'read', (ctx) => {
      const posts = s.all('posts');
      ctx.json({
        counts: {
          posts: posts.filter((p) => p.type === 'post' && p.status !== 'trash').length, pages: posts.filter((p) => p.type === 'page' && p.status !== 'trash').length,
          drafts: posts.filter((p) => p.status === 'draft' || p.status === 'pending').length, media: s.all('media').length, comments: s.all('comments').filter((c) => c.status === 'pending').length, users: s.all('users').length,
        },
        recent: posts.filter((p) => p.status !== 'trash').sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)).slice(0, 5).map((p) => postView(s, p)),
        activity: s.all('activity').slice(-10).reverse(),
      });
    });
    this.route(r, 'GET', '/api/tools/health', 'manage_options', (ctx) => {
      let writable = true;
      try { fs.accessSync(app.dataDir, fs.constants.W_OK); } catch { writable = false; }
      let uploadBytes = 0;
      try { for (const f of fs.readdirSync(app.uploadsDir)) uploadBytes += fs.statSync(path.join(app.uploadsDir, f)).size; } catch { /* no uploads yet */ }
      ctx.json({
        node: process.version, platform: `${os.type()} ${os.release()}`, uptimeSeconds: Math.round(process.uptime()), database: this.store.driver.describe(), dataFolderWritable: writable,
        uploadBytes, memoryMB: Math.round(process.memoryUsage().rss / 1048576), themes: app.themes.themes.size, activePlugins: app.plugins.loaded,
      });
    });
    this.route(r, 'GET', '/api/tools/export', 'manage_options', (ctx) => {
      const { users, ...rest } = s.data;
      ctx.header('Content-Disposition', `attachment; filename="basata-export-${nowIso().slice(0, 10)}.json"`);
      ctx.json({ exportedAt: nowIso(), version: 1, ...rest, posts: rest.posts.map(({ passwordHash, ...p }) => ({ ...p, hasPassword: !!passwordHash })), users: users.map((u) => this.userView(u)) });
    });
    this.route(r, 'POST', '/api/tools/import', 'manage_options', async (ctx) => {
      this.csrf(ctx);
      const b = await ctx.body();
      if (b.version !== 1 || !Array.isArray(b.posts) || !Array.isArray(b.terms)) throw new HttpError(400, 'Not a Basata export file');
      let added = 0;
      for (const t of b.terms) if (!s.find('terms', (x) => x.kind === t.kind && x.slug === t.slug) && ['category', 'tag'].includes(t.kind)) { s.insert('terms', { ...(typeof t.id === 'string' && /^[\w-]{1,40}$/.test(t.id) && !s.get('terms', t.id) ? { id: t.id } : {}), kind: t.kind, name: String(t.name).slice(0, 100), slug: slugify(t.slug), description: '' }); }
      for (const p of b.posts) {
        if (!p || !['post', 'page'].includes(p.type) || !okString(p.title, 200)) continue;
        const slug = uniqueSlug(slugify(p.slug || p.title), (x) => s.all('posts').some((q) => q.type === p.type && q.slug === x));
        let data;
        try { data = cleanPostInput({ ...p, pageId: null, parentId: null, slug, status: ['trash', undefined, null].includes(p.status) ? 'draft' : p.status }, s, ctx.user, null); } catch { continue; } // skip a bad item, keep the rest
        s.insert('posts', { ...data, slug, authorId: ctx.user.id });
        added++;
      }
      this.log(ctx, `imported ${added} items`);
      ctx.json({ added });
    });

    // ---- public JSON (read-only REST API for other apps) ----
    r.add('GET', '/api/public/posts', (ctx) => {
      const list = s.all('posts').filter((p) => p.type === 'post' && isPublic(p) && !p.passwordHash).sort((a, b) => new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt));
      ctx.json(list.slice(0, 50).map((p) => ({ ...postView(s, p), blocks: undefined })));
    });
    r.add('GET', '/api/public/posts/:slug', (ctx) => {
      const p = s.find('posts', (x) => x.type === 'post' && x.slug === ctx.params.slug && isPublic(x) && !x.passwordHash);
      if (!p) throw new HttpError(404, 'Not found');
      ctx.json({ ...postView(s, p, true), revisions: undefined, html: this.app.site.bodyHtml(p) });
    });
  }

  /**
   * Find a post by the :id in the url or fail with 404.
   * @param {object} ctx Request context.
   * @returns {object} The stored post.
   */
  findPost(ctx) {
    const p = this.store.get('posts', ctx.params.id);
    if (!p) throw new HttpError(404, 'Not found');
    return p;
  }

  /**
   * Block cross-site requests: changes must carry the X-Requested-With header, which browsers do not add to cross-site form posts.
   * @param {object} ctx Request context.
   */
  csrf(ctx) {
    if (ctx.req.headers['x-requested-with'] !== 'basata') throw new HttpError(403, 'Missing request header');
  }

  /**
   * Categories and tags with the number of public posts for each.
   * @returns {object[]} Terms with a count field.
   */
  termsWithCounts() {
    const posts = this.store.all('posts').filter((p) => p.type === 'post' && p.status !== 'trash');
    return this.store.all('terms').map((t) => ({ ...t, count: posts.filter((p) => (p.categoryIds || []).includes(t.id) || (p.tagIds || []).includes(t.id)).length }));
  }

  /**
   * Create the login cookie for a user (7 days).
   * @param {object} ctx Request context.
   * @param {object} user The stored user.
   */
  startSession(ctx, user) {
    this.app.issueSession(ctx, user, Date.now() + 7 * 86400 * 1000);
  }
}
