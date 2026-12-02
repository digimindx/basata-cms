import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, esc, safeUrl, uniqueSlug, paginate, excerpt, readingMinutes, isEmail, safeEqual, parseCookies } from '../server/lib/util.js';
import { inline, renderBlocks, sanitizeBlocks, youtubeId } from '../server/lib/markup.js';
import { hashPassword, verifyPassword, signToken, verifyToken, RateLimiter, can } from '../server/lib/auth.js';
import { Hooks } from '../server/lib/hooks.js';
import { Router } from '../server/lib/http.js';
import { saveUpload } from '../server/lib/media.js';
import { isPublic } from '../server/content.js';
import { PNG } from './helpers.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('slugify keeps Arabic and removes diacritics', () => {
  assert.equal(slugify('أهلاً بك في بساطة'), 'اهلا-بك-في-بساطة'.replace('اهلا', 'أهلا'.normalize('NFKC').replace(/[\u064B-\u065F]/g, '')));
  assert.equal(slugify('Hello, World!'), 'hello-world');
  assert.equal(slugify('!!!'), 'item');
});
test('uniqueSlug adds numbers', () => {
  const taken = new Set(['a', 'a-2']);
  assert.equal(uniqueSlug('a', (s) => taken.has(s)), 'a-3');
});
test('esc and safeUrl block injection', () => {
  assert.equal(esc('<script>"\'&'), '&lt;script&gt;&quot;&#39;&amp;');
  assert.equal(safeUrl('javascript:alert(1)'), '#');
  assert.equal(safeUrl('data:text/html,x'), '#');
  assert.equal(safeUrl('//evil.com'), '#');
  assert.equal(safeUrl('https://ok.com/a'), 'https://ok.com/a');
  assert.equal(safeUrl('/about'), '/about');
});
test('inline markup renders safely', () => {
  assert.equal(inline('**b** *i*'), '<strong>b</strong> <em>i</em>');
  assert.match(inline('[x](https://a.com)'), /<a href="https:\/\/a.com" rel="noopener noreferrer" target="_blank">x<\/a>/);
  assert.ok(!inline('[x](javascript:alert(1))').includes('javascript:alert'));
  assert.ok(!inline('<img src=x onerror=alert(1)>').includes('<img'));
});
test('renderBlocks handles all block types and unknown ones', () => {
  const media = (id) => (id === 'm1' ? { file: 'abc.png', alt: 'alt' } : undefined);
  const html = renderBlocks([{ type: 'heading', level: 9, text: 'T' }, { type: 'list', ordered: true, items: ['a', '<b>'] }, { type: 'image', mediaId: 'm1' }, { type: 'image', mediaId: 'gone' }, { type: 'evil', text: 'x' }, { type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }, { type: 'video', url: 'https://evil.com/x' }, { type: 'button', text: 'Go', url: 'javascript:1' }], { media });
  assert.match(html, /<h2>T<\/h2>/);
  assert.match(html, /<ol><li>a<\/li><li>&lt;b&gt;<\/li><\/ol>/);
  assert.match(html, /\/uploads\/abc.png/);
  assert.match(html, /youtube-nocookie.com\/embed\/dQw4w9WgXcQ/);
  assert.ok(!html.includes('evil.com') && !html.includes('javascript:'));
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
});
test('sanitizeBlocks drops unknown types and caps data', () => {
  const out = sanitizeBlocks([{ type: 'paragraph', text: 'x', evil: 1 }, { type: 'script' }, null, 'str', { type: 'heading', level: 7, text: 'h' }]);
  assert.deepEqual(out, [{ type: 'paragraph', text: 'x' }, { type: 'heading', text: 'h', level: 2 }]);
  assert.deepEqual(sanitizeBlocks('nope'), []);
});
test('passwords: hash, verify, wrong password', () => {
  const h = hashPassword('secret123');
  assert.ok(verifyPassword('secret123', h));
  assert.ok(!verifyPassword('Secret123', h));
  assert.ok(!verifyPassword('x', 'garbage'));
});
test('tokens: signed, tamper-proof, expire', () => {
  const t = signToken({ uid: 'u1', exp: Date.now() + 1000 }, 'k');
  assert.equal(verifyToken(t, 'k').uid, 'u1');
  assert.equal(verifyToken(t, 'other'), null);
  assert.equal(verifyToken(t.replace(/^./, 'X'), 'k'), null);
  assert.equal(verifyToken(signToken({ exp: Date.now() - 1 }, 'k'), 'k'), null);
});
test('rate limiter blocks after max', () => {
  const r = new RateLimiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => r.hit('ip')), [true, true, true, false]);
  r.reset('ip');
  assert.ok(r.hit('ip'));
});
test('roles', () => {
  assert.ok(can({ role: 'admin' }, 'manage_users'));
  assert.ok(!can({ role: 'editor' }, 'manage_users'));
  assert.ok(!can({ role: 'contributor' }, 'publish_posts'));
  assert.ok(!can(null, 'read'));
});
test('hooks: actions run in priority order, filters chain, errors are contained', async () => {
  const h = new Hooks(); const log = [];
  h.addAction('a', () => log.push('late'), 20); h.addAction('a', () => log.push('early'), 5); h.addAction('a', () => { throw new Error('boom'); });
  const orig = console.error; console.error = () => {};
  await h.doAction('a'); console.error = orig;
  assert.deepEqual(log, ['early', 'late']);
  h.addFilter('f', (v) => v + 1); h.addFilter('f', (v) => v * 2);
  assert.equal(h.applyFilters('f', 1), 4);
});
test('router matches params and methods', () => {
  const r = new Router(); r.add('GET', '/a/:id', () => 1);
  // the path is decoded once in CmsApp.handle, so the router hands the parameter back unchanged
  assert.equal(r.match('GET', '/a/x%20y').params.id, 'x%20y');
  assert.equal(r.match('GET', '/a/x y').params.id, 'x y');
  assert.equal(r.match('GET', '/a/100%').params.id, '100%');
  assert.equal(r.match('POST', '/a/1'), null);
  assert.equal(r.match('GET', '/a/1/2'), null);
});
test('uploads check real bytes and refuse svg/html', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'up-'));
  const ok = saveUpload(PNG, 'my pic.png', dir);
  assert.equal(ok.kind, 'image'); assert.ok(fs.existsSync(path.join(dir, ok.file)));
  assert.throws(() => saveUpload(Buffer.from('<svg onload=alert(1)>'), 'x.svg', dir), /not allowed/);
  assert.throws(() => saveUpload(Buffer.from('<html>'), 'x.png', dir), /does not match/);
  assert.throws(() => saveUpload(Buffer.alloc(0), 'x.png', dir), /Empty/);
});
test('misc helpers', () => {
  assert.equal(paginate([1, 2, 3, 4, 5], 2, 2).items.join(), '3,4');
  assert.equal(paginate([1], 99, 10).page, 1);
  assert.equal(excerpt('**hi** [a](http://x)', 50), 'hi a');
  assert.equal(readingMinutes('word '.repeat(450)), 2);
  assert.ok(isEmail('a@b.co') && !isEmail('a@b'));
  assert.ok(safeEqual('a', 'a') && !safeEqual('a', 'b') && !safeEqual('a', 'ab'));
  assert.equal(parseCookies('a=1; b=x%20y').b, 'x y');
});
test('scheduled posts become public when their time passes', () => {
  const now = Date.now();
  assert.ok(!isPublic({ status: 'scheduled', publishAt: new Date(now + 5000).toISOString() }, now));
  assert.ok(isPublic({ status: 'scheduled', publishAt: new Date(now - 5000).toISOString() }, now));
  assert.ok(!isPublic({ status: 'draft' }, now));
});
