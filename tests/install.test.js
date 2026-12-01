// The install wizard API and the v2 security fixes (broken cookie, proxy ip, Host header, Secure cookie).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { CmsApp } from '../server/app.js';
import { client } from './helpers.js';

/** Start an app on a fresh data folder (not installed). */
async function fresh(opt = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-'));
  const app = await new CmsApp({ dataDir, ...opt }).init();
  const port = await app.listen(0);
  return { app, dataDir, base: `http://127.0.0.1:${port}`, port };
}

const body = (token, extra = {}) => ({ token, db: { driver: 'sqlite', file: 'site.sqlite' }, site: { title: 'Test site', language: 'en', url: 'https://example.com/' }, admin: { name: 'Boss', email: 'Boss@Example.com', password: 'a-long-password' }, ...extra });

test('before install: site redirects to /install, wizard page is served, api is closed', async () => {
  const { app, base } = await fresh();
  const c = client(base);
  const r = await c.get('/');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/install');
  assert.match((await c.get('/install')).text, /<title>/);
  assert.equal((await c.get('/api/install/status')).json.installed, false);
  assert.equal((await c.get('/api/posts')).status, 302);
  assert.equal((await c.post('/api/posts', {})).status, 503);
  await app.close();
});

test('wizard needs the token, rejects bad input, installs once, creates tables and logs the admin in', async () => {
  const { app, base, dataDir } = await fresh();
  const c = client(base);
  assert.equal((await c.post('/api/install/run', body('wrong'))).status, 403);
  assert.equal((await c.post('/api/install/check-db', { token: app.installer.token, db: { driver: 'sqlite', file: '../evil' } })).status, 400);
  const chk = await c.post('/api/install/check-db', { token: app.installer.token, db: { driver: 'sqlite', file: 'site.sqlite' } });
  assert.equal(chk.status, 200); assert.match(chk.json.version, /SQLite/);
  assert.equal((await c.post('/api/install/run', body(app.installer.token, { admin: { name: 'B', email: 'b@x.co', password: 'short' } }))).status, 400);
  assert.equal((await c.post('/api/install/run', body(app.installer.token, { site: { title: 'x', url: 'javascript:1' } }))).status, 400);
  const run = await c.post('/api/install/run', body(app.installer.token));
  assert.equal(run.status, 201, run.text);
  assert.ok(c.jar.cms_session);
  assert.equal((await c.get('/api/auth/me')).json.user.email, 'boss@example.com');
  assert.equal((await c.get('/api/install/status')).json.installed, true);
  assert.equal((await c.post('/api/install/run', body(app.installer.token))).status, 403);
  assert.equal((await client(base).get('/install')).status, 302);
  const home = await client(base).get('/');
  assert.equal(home.status, 200); assert.match(home.text, /Test site/);
  assert.match((await client(base).get('/robots.txt')).text, /Sitemap: https:\/\/example\.com\/sitemap\.xml/);
  const cfg = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'));
  assert.deepEqual(cfg.db, { driver: 'sqlite', file: 'site.sqlite' });
  await app.close();
  // restart: the site comes back from SQLite without the wizard
  const app2 = await new CmsApp({ dataDir }).init();
  const port = await app2.listen(0);
  const c2 = client(`http://127.0.0.1:${port}`);
  assert.equal((await c2.login('boss@example.com', 'a-long-password')).status, 200);
  assert.equal((await c2.get('/api/posts')).json.items.length >= 1, true);
  await app2.close();
});

test('a database that already holds a site is refused', async () => {
  const a = await fresh();
  const c = client(a.base);
  assert.equal((await c.post('/api/install/run', body(a.app.installer.token))).status, 201);
  await a.app.close();
  const b = await fresh();
  fs.copyFileSync(path.join(a.dataDir, 'site.sqlite'), path.join(b.dataDir, 'site.sqlite'));
  const r = await client(b.base).post('/api/install/run', body(b.app.installer.token));
  assert.equal(r.status, 409);
  await b.app.close();
});

test('old v1 sites (data/db.json) keep working without the wizard', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-'));
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ settings: { siteTitle: 'Old', seeded: true }, menus: {}, users: [], posts: [{ id: 'p_1', type: 'post', title: 'Old post', slug: 'old', status: 'published', publishedAt: '2026-01-01T00:00:00.000Z', blocks: [] }] }));
  const app = await new CmsApp({ dataDir }).init();
  const port = await app.listen(0);
  assert.match((await client(`http://127.0.0.1:${port}`).get('/post/old')).text, /Old post/);
  await app.close();
});

/** Send a raw request with exact headers (fetch refuses some of them). */
function raw(port, headers, p = '/') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, headers }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: t })); });
    req.on('error', reject); req.end();
  });
}

test('security: a broken cookie does not crash the server (was a High finding)', async () => {
  const { app, port } = await fresh();
  const a = await raw(port, { Cookie: 'a=%zz' }, '/install');
  assert.ok(a.status < 500);
  const b = await raw(port, { Cookie: 'cms_session=%E0%A4%A' }, '/api/install/status');
  assert.equal(b.status, 200);
  assert.equal((await raw(port, {}, '/api/install/status')).status, 200);
  await app.close();
});

test('security: client ip comes from X-Forwarded-For only when TRUST_PROXY is set', async () => {
  for (const [trust, expect] of [[0, '127.0.0.1'], [1, '203.0.113.9']]) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ip-'));
    const app = await new CmsApp({ dataDir, trustProxy: trust }).init();
    const port = await app.listen(0);
    let seen = '';
    app.router.add('GET', '/api/install/ip', (ctx) => { seen = ctx.ip; ctx.json({}); });
    await raw(port, { 'X-Forwarded-For': '6.6.6.6, 203.0.113.9' }, '/api/install/ip');
    assert.equal(seen.replace('::ffff:', ''), expect);
    await app.close();
  }
});

test('security: Host header is ignored for absolute links; Secure cookie and HSTS follow HTTPS', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-'));
  const app = await new CmsApp({ dataDir, trustProxy: 1 }).init();
  const port = await app.listen(0);
  const c = client(`http://127.0.0.1:${port}`);
  assert.equal((await c.post('/api/install/run', body(app.installer.token, { site: { title: 'S', url: '' } }))).status, 201);
  const evil = await raw(port, { Host: 'evil.example' }, '/sitemap.xml');
  assert.ok(!evil.text.includes('evil.example'));
  assert.match(evil.text, /http:\/\/localhost:\d+\//);
  assert.ok(!evil.headers['strict-transport-security']);
  const login = JSON.stringify({ email: 'boss@example.com', password: 'a-long-password' });
  const plain = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: 'POST', headers: { 'X-Requested-With': 'basata', 'Content-Type': 'application/json' }, body: login });
  assert.ok(!/;\s*Secure/i.test(plain.headers.getSetCookie()[0]));
  const tls = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: 'POST', headers: { 'X-Requested-With': 'basata', 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' }, body: login });
  assert.match(tls.headers.getSetCookie()[0], /;\s*Secure/i);
  assert.match(tls.headers.get('strict-transport-security'), /max-age/);
  assert.equal(tls.headers.get('cache-control'), 'no-store');
  await app.close();
});

test('security: login is limited per IP across different emails, and logout cancels the token', async () => {
  const { app, base } = await fresh();
  const c = client(base);
  await c.post('/api/install/run', body(app.installer.token));
  const other = client(base);
  let last = 0;
  for (let i = 0; i < 45; i++) last = (await other.login(`user${i}@example.com`, 'whatever-password')).status;
  assert.equal(last, 429);
  const token = c.jar.cms_session;
  assert.equal((await c.get('/api/auth/me')).status, 200);
  await c.post('/api/auth/logout');
  const old = client(base); old.jar.cms_session = token;
  assert.equal((await old.get('/api/auth/me')).status, 401);
  await app.close();
});

test('database chosen by environment: the wizard skips the database step and still creates the admin', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-'));
  process.env.BASATA_DB = 'sqlite'; process.env.BASATA_DB_FILE = 'env.sqlite';
  try {
    const app = await new CmsApp({ dataDir }).init();
    const port = await app.listen(0);
    const c = client(`http://127.0.0.1:${port}`);
    assert.equal((await c.get('/api/install/status')).json.envDb, 'sqlite');
    const run = await c.post('/api/install/run', { token: app.installer.token, site: { title: 'Env site' }, admin: { name: 'E', email: 'e@x.co', password: 'a-long-password' } });
    assert.equal(run.status, 201, run.text);
    assert.ok(fs.existsSync(path.join(dataDir, 'env.sqlite')));
    await app.close();
  } finally { delete process.env.BASATA_DB; delete process.env.BASATA_DB_FILE; }
});
