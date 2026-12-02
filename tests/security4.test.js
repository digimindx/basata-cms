// v2.5.1 hardening: symlinks cannot escape a served folder, and the path is decoded only once.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, setupAdmin } from './helpers.js';
import { Router } from '../server/lib/http.js';
import { ThemeManager } from '../server/lib/themes.js';

let srv; let admin;
before(async () => { srv = await start(); admin = await setupAdmin(srv); });
after(() => srv.close());

test('a symlink inside the uploads folder cannot serve a file outside it', async () => {
  const up = srv.app.uploadsDir;
  fs.mkdirSync(up, { recursive: true });
  fs.writeFileSync(path.join(up, 'plain.txt'), 'normal file');
  const secret = path.join(srv.app.dataDir, 'secret-outside.txt');
  fs.writeFileSync(secret, 'TOP-SECRET');
  fs.symlinkSync('../secret-outside.txt', path.join(up, 'leak.txt'));
  fs.symlinkSync(secret, path.join(up, 'leak-abs.txt'));
  fs.symlinkSync(srv.app.dataDir, path.join(up, 'leakdir'));
  const c = srv.client();
  const ok = await c.get('/uploads/plain.txt');
  assert.equal(ok.status, 200);
  assert.equal(ok.text, 'normal file');
  for (const p of ['/uploads/leak.txt', '/uploads/leak-abs.txt', '/uploads/leakdir/secret-outside.txt', '/uploads/leakdir%2fsecret-outside.txt']) {
    const r = await c.get(p);
    assert.equal(r.status, 404, p);
    assert.doesNotMatch(r.text, /TOP-SECRET/, p);
  }
});

test('a symlinked template file is not loaded from outside the theme', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'themes-'));
  const base = path.join(dir, 'demo');
  fs.mkdirSync(path.join(base, 'templates'), { recursive: true });
  fs.writeFileSync(path.join(base, 'theme.json'), JSON.stringify({ name: 'Demo', version: '1.0.0' }));
  fs.writeFileSync(path.join(base, 'templates', 'page.html'), '<p>inside</p>');
  fs.writeFileSync(path.join(dir, 'outside.html'), '<p>outside</p>');
  fs.symlinkSync(path.join(dir, 'outside.html'), path.join(base, 'templates', 'leak.html'));
  const tm = new ThemeManager(dir);
  await tm.load();
  assert.ok(tm.themes.get('demo'), 'theme loaded');
  assert.ok(tm.loadTemplate('demo', 'page.html'));
  assert.throws(() => tm.loadTemplate('demo', 'leak.html'), /template file not found/);
});

test('the path is decoded once, so a literal percent cannot crash the router', async () => {
  const r = new Router(); r.add('GET', '/a/:id', () => 1);
  // CmsApp.handle decodes the path first, so the router hands the parameter back unchanged
  assert.equal(r.match('GET', '/a/x%20y').params.id, 'x%20y');
  assert.equal(r.match('GET', '/a/x y').params.id, 'x y');
  assert.equal(r.match('GET', '/a/100%').params.id, '100%');
  // a double-encoded traversal is a literal name, not a parent folder
  assert.equal(r.match('GET', '/a/%2e%2e%2f').params.id, '%2e%2e%2f');
  const del = await admin.del('/api/media/%25');
  assert.equal(del.status, 404, del.text);
});
