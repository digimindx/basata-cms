// v2.1 security: password policy, two-step login (TOTP), idle timeout, comment caps, broken cookies.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { start, setupAdmin } from './helpers.js';
import { checkPassword, totpCode, signToken, verifyTotp } from '../server/lib/auth.js';

let srv; let admin;
before(async () => { srv = await start(); admin = await setupAdmin(srv); });
after(() => srv.close());

test('password policy: length, common passwords, own email or name', () => {
  assert.ok(checkPassword('short'));
  for (const p of ['password1234', 'Password12345!', 'qwertyuiop12', '123456789012', 'aaaaaaaaaaaa', 'Admin@123456', 'Basata2026!!']) assert.ok(checkPassword(p), p);
  assert.ok(checkPassword('zizo-is-the-best', { email: 'zizo@x.co' }));
  assert.equal(checkPassword('my-long-blue-bicycle', { email: 'zizo@x.co' }), null);
});

test('password policy is enforced when creating users and changing passwords', async () => {
  const mk = (password) => admin.post('/api/users', { name: 'U', email: 'u' + Math.random().toString(16).slice(2, 6) + '@x.co', password, role: 'editor' });
  assert.equal((await mk('password1234')).status, 400);
  assert.equal((await mk('short')).status, 400);
  assert.equal((await mk('quiet-green-river-42')).status, 201);
  assert.equal((await admin.post('/api/auth/password', { current: 'horse-battery-77', next: 'letmein123456' })).status, 400);
});

test('two-step login: setup, code required at login, replay refused, recovery code works once, disable', async () => {
  const c = srv.client();
  srv.app.store.insert('users', { name: 'M', email: 'mfa@example.com', role: 'editor', passwordHash: (await import('../server/lib/auth.js')).hashPassword('quiet-green-river-42'), sv: 1 });
  assert.equal((await c.login('mfa@example.com', 'quiet-green-river-42')).status, 200);
  const setup = (await c.post('/api/auth/mfa/setup', { password: 'quiet-green-river-42' })).json;
  assert.match(setup.uri, /^otpauth:\/\/totp\//);
  assert.equal((await c.post('/api/auth/mfa/enable', { code: '000000' })).status, 400);
  const step = Math.floor(Date.now() / 30000);
  const en = await c.post('/api/auth/mfa/enable', { code: totpCode(setup.secret, step) });
  assert.equal(en.status, 200);
  assert.equal(en.json.recoveryCodes.length, 8);
  const stored = JSON.stringify(srv.app.store.find('users', (u) => u.email === 'mfa@example.com').mfa);
  assert.ok(!stored.includes(setup.secret), 'secret is stored encrypted');
  const c2 = srv.client();
  const noCode = await c2.login('mfa@example.com', 'quiet-green-river-42');
  assert.equal(noCode.status, 401); assert.equal(noCode.json.mfaRequired, true);
  assert.equal((await c2.get('/api/auth/me')).status, 401);
  // the code used at setup cannot be used again (replay), the next step's code can
  assert.equal((await c2.post('/api/auth/login', { email: 'mfa@example.com', password: 'quiet-green-river-42', code: totpCode(setup.secret, step) })).status, 401);
  const ok = await c2.post('/api/auth/login', { email: 'mfa@example.com', password: 'quiet-green-river-42', code: totpCode(setup.secret, step + 1) });
  assert.equal(ok.status, 200);
  assert.equal((await c2.get('/api/auth/me')).status, 200);
  const rc = en.json.recoveryCodes[0];
  const c3 = srv.client();
  assert.equal((await c3.post('/api/auth/login', { email: 'mfa@example.com', password: 'quiet-green-river-42', code: rc })).status, 200);
  assert.equal((await srv.client().post('/api/auth/login', { email: 'mfa@example.com', password: 'quiet-green-river-42', code: rc })).status, 401);
  assert.equal((await c3.post('/api/auth/mfa/disable', { password: 'quiet-green-river-42', code: '123456' })).status, 400);
  assert.equal(verifyTotp(setup.secret, totpCode(setup.secret, step + 5), 0, Date.now()), null);
});

test('idle timeout: a session with no activity for too long is refused, active sessions are renewed', async () => {
  const u = srv.app.store.find('users', (x) => x.email === 'admin@example.com');
  const old = srv.client(); const fresh = srv.client();
  old.jar.cms_session = signToken({ uid: u.id, sv: u.sv || 1, exp: Date.now() + 1e6, la: Date.now() - 3 * 3600 * 1000 }, srv.app.secret);
  assert.equal((await old.get('/api/auth/me')).status, 401);
  fresh.jar.cms_session = signToken({ uid: u.id, sv: u.sv || 1, exp: Date.now() + 1e6, la: Date.now() - 10 * 60 * 1000 }, srv.app.secret);
  const r = await fresh.get('/api/auth/me');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie') || '', /cms_session=/);
});

test('comment caps: per-IP daily limit and pending queue', async () => {
  const post = (await admin.post('/api/posts', { title: 'C', status: 'published', blocks: [{ type: 'paragraph', text: 'x' }] })).json;
  const store = srv.app.store;
  for (let i = 0; i < 30; i++) store.insert('comments', { postId: post.id, name: 'b', text: 't', status: 'pending', ip: '127.0.0.1' });
  const r = await srv.client().post('/comment', `postId=${post.id}&name=a&text=hello`);
  assert.match(r.headers.get('location') || '', /comment=slow/);
});

test('security: broken cookies of every shape never crash the server', async () => {
  const bad = ['cms_session=%E0%A4%A', 'cms_session=%', 'a=%zz; b=%', '%=%', 'cms_session=' + 'x'.repeat(5000), 'pp_x=%ff%fe', '; ; ;', '=', 'cms_session=a.b.c.d'];
  const port = new URL(srv.base).port;
  for (const cookie of bad) {
    const status = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/', headers: { Cookie: cookie } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject); req.end();
    });
    assert.ok(status < 500, `${cookie.slice(0, 20)} -> ${status}`);
  }
  assert.equal((await srv.client().get('/')).status, 200);
});

test('security: malformed or traversal paths give 4xx, never a crash', async () => {
  const port = new URL(srv.base).port;
  for (const path of ['/%zz', '/post/%E0%A4%A', '/api/%zz', '/category/%', '/theme/%zz/style.css', '/uploads/%zz', '/%2e%2e/%2e%2e/etc/passwd', '/uploads/..%2f..%2fdata%2fsecret.key']) {
    const status = await new Promise((resolve, reject) => { const req = http.request({ host: '127.0.0.1', port, path }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); req.on('error', reject); req.end(); });
    assert.ok(status >= 400 && status < 500, `${path} -> ${status}`);
  }
});

test('import ignores page links from the file and keeps working', async () => {
  const r = await admin.post('/api/tools/import', { version: 1, terms: [{ id: 'x1', kind: 'category', name: 'C', slug: 'c-imp' }], posts: [{ type: 'post', title: 'Imported', status: 'published', pageId: 'nope' }, { type: 'page', title: 'ImpPage', parentId: 'nope' }] });
  assert.equal(r.status, 200); assert.equal(r.json.added, 2);
});
