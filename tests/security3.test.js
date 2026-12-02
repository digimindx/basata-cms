// v2.5 security fixes: streamed uploads, password hash cost, password-change limit, SECURITY.md.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { start, setupAdmin, PNG } from './helpers.js';
import { hashPassword, verifyPassword, needsRehash, dummyHash, SCRYPT } from '../server/lib/auth.js';

let srv; let admin;
before(async () => { srv = await start(); admin = await setupAdmin(srv); });
after(() => srv.close());

test('password hashes carry their cost, old hashes still verify, and a rehash is asked for', () => {
  const h = hashPassword('horse-battery-77');
  assert.match(h, /^scrypt\$32768\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.equal(verifyPassword('horse-battery-77', h), true);
  assert.equal(verifyPassword('nope', h), false);
  assert.equal(needsRehash(h), false);
  // a hash made by an older version (Node defaults, no cost fields)
  const legacy = 'scrypt$0123456789abcdef0123456789abcdef$' + 'a'.repeat(128);
  assert.equal(needsRehash(legacy), true);
  assert.equal(verifyPassword('anything', legacy), false);
  assert.equal(needsRehash('garbage'), true);
  assert.equal(verifyPassword('x', 'garbage'), false);
  assert.match(dummyHash(), /^scrypt\$/);
  assert.ok(SCRYPT.N >= 1 << 15);
});

test('a wrong password on a missing account takes the same code path (no user enumeration by hash cost)', () => {
  // the dummy hash uses the same parameters as a real one, so both checks cost the same
  assert.equal(needsRehash(dummyHash()), false);
});

test('uploads are streamed and oversized bodies are refused without leaving temp files', async () => {
  const uploads = srv.app.uploadsDir;
  const before = fs.existsSync(uploads) ? fs.readdirSync(uploads) : [];
  // lower the cap to 1 MB for this test
  assert.equal((await admin.put('/api/settings', { maxUploadMB: '1' })).status, 200);
  const big = Buffer.alloc(2 * 1024 * 1024, 0x41);
  const r = await admin.post('/api/media/upload', big, { 'X-Filename': 'big.png', 'Content-Type': 'application/octet-stream' });
  assert.equal(r.status, 413);
  // a real image under the cap still works
  const ok = await admin.post('/api/media/upload', PNG, { 'X-Filename': 'small.png', 'Content-Type': 'application/octet-stream' });
  assert.equal(ok.status, 201);
  assert.ok(ok.json.size > 0);
  const after = fs.readdirSync(uploads);
  assert.ok(!after.some((f) => f.startsWith('.in-')), 'no temporary upload files left behind');
  assert.equal(after.filter((f) => !before.includes(f)).length, 1);
});

test('the upload cap cannot be set above 100 MB', async () => {
  assert.equal((await admin.put('/api/settings', { maxUploadMB: '500' })).status, 200);
  const s = (await admin.get('/api/settings')).json;
  assert.equal(s.maxUploadMB, 100);
});

test('changing a password is rate limited', async () => {
  const c = srv.client();
  assert.equal((await c.login('admin@example.com', 'horse-battery-77')).status, 200);
  let last = 0;
  for (let i = 0; i < 6; i++) last = (await c.post('/api/auth/password', { current: 'wrong-password-1', next: 'quiet-green-river-42' })).status;
  assert.equal(last, 429);
});

test('a security policy file with private reporting instructions exists', () => {
  // GitHub treats the name case-insensitively, so Security.md counts as SECURITY.md
  const root = path.resolve(import.meta.dirname, '..');
  const file = ['SECURITY.md', 'Security.md', 'security.md'].map((f) => path.join(root, f)).find((f) => fs.existsSync(f));
  assert.ok(file, 'a security policy file at the repository root');
  const md = fs.readFileSync(file, 'utf8');
  // GitHub private reporting, or a private contact address: either way, never a public issue
  const privateRoute = /Report a vulnerability/i.test(md) || (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(md) && /report|contact|privately/i.test(md));
  assert.ok(privateRoute, 'the policy names a private way to report a problem');
  assert.doesNotMatch(md, /placeholder|add your contact here/i);
});
