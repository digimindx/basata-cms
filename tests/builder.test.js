// Page builder: model validation, the generator, the safe writer and the preview route.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CmsApp } from '../server/app.js';
import { client, setupAdmin } from './helpers.js';
import { normalize } from '../server/lib/builder/model.js';
import { generate } from '../server/lib/builder/generate.js';
import { saveTheme, allowedPath, isBuilt, deleteTheme, versions } from '../server/lib/builder/writer.js';
import { DEMO_MODEL } from '../server/lib/builder/demo.js';

const ROOT = path.resolve(import.meta.dirname, '..');
let root; let app; let srv; let admin;
before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'bld-'));
  fs.cpSync(ROOT, root, { recursive: true, filter: (x) => !/node_modules|[\\/]data$|[\\/]\.git/.test(x) });
  app = await new CmsApp({ dataDir: null, rootDir: root }).init();
  const port = await app.listen(0);
  srv = { app, base: `http://127.0.0.1:${port}`, client: () => client(`http://127.0.0.1:${port}`) };
  admin = await setupAdmin(srv);
});
after(async () => { await app.close(); fs.rmSync(root, { recursive: true, force: true }); });

test('model: unknown parts are dropped, urls and sizes are limited', () => {
  const m = normalize({
    name: 'My <b>shop</b>', slug: 'My Shop!!',
    tokens: { accent: 'red;}body{display:none', font: 'Comic Sans' },
    pages: { 'front-page': [
      { variant: 'evil', pad: 'huge', cols: [[{ type: 'heading', props: { text: 'Hi', level: 9 } }, { type: 'script', props: {} }]] },
      { cols: [[{ type: 'button', props: { label: 'Go', href: 'javascript:alert(1)' } }, { type: 'button', props: { label: 'Ok', href: '/x' } }]] },
    ] },
  });
  assert.equal(m.slug, 'my-shop');
  assert.equal(m.tokens.accent, '#0b7a5b');
  assert.equal(m.tokens.font, 'system-ui, sans-serif');
  const els = m.pages['front-page'][0].cols[0].elements;
  assert.equal(els.length, 1);
  assert.equal(els[0].props.level, 2);
  assert.equal(m.pages['front-page'][0].variant, 'light');
  const btns = m.pages['front-page'][1].cols[0].elements;
  assert.equal(btns[0].props.href, '');
  assert.equal(btns[1].props.href, '/x');
});

test('images: only web addresses and CMS files are kept, and the picker path survives to the template', () => {
  const m = normalize({ name: 'X', pages: { page: [{ cols: [[
    { type: 'image', props: { src: '/uploads/a.png', mediaId: 'media-1', alt: 'A' } },
    { type: 'image', props: { src: 'javascript:alert(1)' } },
    { type: 'image', props: { src: 'data:image/svg+xml,<svg onload=alert(1)>' } },
    { type: 'image', props: { src: 'https://example.com/b.jpg' } },
  ]] }] } });
  const els = m.pages.page[0].cols[0].elements;
  assert.equal(els[0].props.src, '/uploads/a.png');
  assert.equal(els[0].props.mediaId, 'media-1');
  assert.equal(els[1].props.src, '');
  assert.equal(els[2].props.src, '');
  assert.equal(els[3].props.src, 'https://example.com/b.jpg');
  const html = generate(m)['templates/page.html'];
  assert.match(html, /src="\/uploads\/a\.png"/);
  assert.match(html, /alt="A"/);
  assert.doesNotMatch(html, /javascript:|data:image/);
});

test('generator: templates use tags only, text is escaped, no theme.js', () => {
  const files = generate(normalize(DEMO_MODEL));
  assert.ok(files['theme.json'] && files['assets/css/site.css'] && files['templates/front-page.html']);
  assert.ok(!Object.keys(files).some((f) => f.endsWith('theme.js')));
  const home = files['templates/front-page.html'];
  assert.match(home, /\{% include "partials\/header.html" %\}/);
  assert.match(home, /\{% query posts limit=3 as items %\}/);
  assert.match(home, /\{\{ p.title \}\}/);
  const evil = generate(normalize({ name: 'X', pages: { page: [{ cols: [[{ type: 'text', props: { text: '<script>alert(1)</script>' } }]] }] } }));
  assert.doesNotMatch(evil['templates/page.html'], /<script>/);
  assert.match(evil['templates/page.html'], /&lt;script&gt;/);
});

test('writer: only generated paths, only built themes, versions kept', () => {
  assert.equal(allowedPath('templates/page.html'), true);
  assert.equal(allowedPath('assets/css/site.css'), true);
  assert.equal(allowedPath('../x.html'), false);
  assert.equal(allowedPath('theme.js'), false);
  assert.equal(allowedPath('assets/img/a.png'), false);
  const dir = path.join(root, 'themes');
  const model = normalize({ ...DEMO_MODEL, name: 'Writer test', slug: 'writer-test' });
  const out = saveTheme({ themesDir: dir, dataDir: app.dataDir, model, files: generate(model) });
  assert.equal(out.slug, 'writer-test');
  assert.equal(isBuilt(dir, 'writer-test'), true);
  assert.equal(versions(app.dataDir, 'writer-test').length, 0);
  saveTheme({ themesDir: dir, dataDir: app.dataDir, model, files: generate(model) });
  assert.equal(versions(app.dataDir, 'writer-test').length, 1);
  assert.throws(() => saveTheme({ themesDir: dir, dataDir: app.dataDir, model: normalize({ ...DEMO_MODEL, slug: 'classic' }), files: generate(model) }), /already exists/);
  assert.throws(() => deleteTheme({ themesDir: dir, dataDir: app.dataDir, slug: 'classic' }), /Only themes built/);
  assert.equal(deleteTheme({ themesDir: dir, dataDir: app.dataDir, slug: 'writer-test' }), true);
});

test('api: save needs the password, then the theme renders and previews without publishing', async () => {
  const before = (await admin.get('/api/builder')).json;
  // a theme already built with the builder (such as style-01) may be in the folder; ours must not be
  const builtBefore = before.themes.map((t) => t.slug);
  assert.ok(!builtBefore.includes('builder-demo'));
  assert.equal((await admin.post('/api/builder/save', { model: DEMO_MODEL })).status, 400);
  assert.equal((await admin.post('/api/builder/save', { model: DEMO_MODEL, password: 'wrong-password-1' })).status, 400);
  const saved = await admin.post('/api/builder/save', { model: DEMO_MODEL, password: 'horse-battery-77' });
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.json.slug, 'builder-demo');
  assert.equal(saved.json.themes.length, builtBefore.length + 1);
  const list = (await admin.get('/api/themes')).json;
  assert.ok(list.themes.some((t) => t.id === 'builder-demo'));
  assert.equal(list.active, 'classic');
  // not published: the public site still uses classic
  assert.doesNotMatch((await srv.client().get('/')).text, /Build a shop in an afternoon/);
  // preview for a signed-in admin shows the built theme
  const prev = await admin.get('/theme-preview/builder-demo/');
  assert.equal(prev.status, 200);
  assert.match(prev.text, /Build a shop in an afternoon/);
  assert.equal((await srv.client().get('/theme-preview/builder-demo/')).status, 404);
  // the model comes back for the editor
  assert.equal((await admin.get('/api/builder/model?slug=builder-demo')).json.model.slug, 'builder-demo');
  assert.equal((await admin.get('/api/builder/model?slug=nope')).status, 404);
  // activating it makes it public
  assert.equal((await admin.post('/api/themes/activate', { id: 'builder-demo' })).status, 200);
  assert.match((await srv.client().get('/')).text, /Build a shop in an afternoon/);
  assert.equal((await admin.post('/api/builder/delete', { slug: 'builder-demo', password: 'horse-battery-77' })).status, 200);
});
