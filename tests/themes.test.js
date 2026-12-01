// Template themes: hierarchy, custom fields, assets, multi-menu, advanced mode and the sample landing theme.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, setupAdmin } from './helpers.js';

let srv; let admin;
before(async () => { srv = await start(); admin = await setupAdmin(srv); });
after(() => srv.close());

const mk = (o) => admin.post('/api/posts', { status: 'published', blocks: [{ type: 'paragraph', text: 'Body text' }], ...o });
const use = async (id) => assert.equal((await admin.post('/api/themes/activate', { id })).status, 200);

test('landing theme: page with the landing template shows fields, escaped', async () => {
  await use('landing');
  const info = (await admin.get('/api/theme-editor')).json;
  assert.equal(info.kind, 'templates');
  assert.ok(info.templates.some((t) => t.id === 'landing'));
  assert.ok(info.fields.some((f) => f.key === 'col1_title'));
  const r = await mk({ type: 'page', title: 'Home page', template: 'landing', fields: { hero_title: '<script>alert(1)</script>Hi', col1_title: 'One', hero_button_url: 'javascript:alert(1)', hero_button_text: 'Go' } });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.json.template, 'landing');
  const html = (await srv.client().get(r.json.url)).text;
  assert.match(html, /class="hero"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;Hi/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<h2>One<\/h2>/);
});

test('unknown template ids fall back to the page template and bad field keys are dropped', async () => {
  await use('landing');
  const r = await mk({ type: 'page', title: 'Plain page', template: 'nope', fields: { 'bad key!': 'x', ok_key: 'y' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.fields['bad key!'], undefined);
  const html = (await srv.client().get(r.json.url)).text;
  assert.doesNotMatch(html, /class="hero"/);
  assert.match(html, /Plain page/);
});

test('products template lists posts with price fields', async () => {
  await use('landing');
  await mk({ type: 'post', title: 'Blue Mug', fields: { price: '99 EGP', buy_url: 'https://example.com/buy' } });
  const page = (await mk({ type: 'page', title: 'Shop', template: 'products' })).json;
  const html = (await srv.client().get(page.url)).text;
  assert.match(html, /Blue Mug/);
  assert.match(html, /99 EGP/);
  assert.match(html, /href="https:\/\/example.com\/buy"/);
});

test('home, archive, search and 404 render through templates', async () => {
  await use('landing');
  const c = srv.client();
  assert.match((await c.get('/')).text, /<header class="top">/);
  assert.match((await c.get('/search?q=Mug')).text, /Blue Mug/);
  const nf = await c.get('/nothing-here');
  assert.equal(nf.status, 404);
  assert.match(nf.text, /404/);
});

test('assets: right mime types, caching, allow-list, no template or theme.json exposure', async () => {
  await use('landing');
  const c = srv.client();
  const css = await c.get('/theme/landing/assets/css/main.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  assert.match((await c.get('/theme/landing/assets/img/placeholder-1.svg')).headers.get('content-type'), /image\/svg\+xml/);
  assert.match((await c.get('/theme/landing/assets/css/main.css?v=1')).headers.get('cache-control'), /immutable/);
  for (const p of ['/theme/landing/theme.json', '/theme/landing/templates/page.html', '/theme/landing/assets/../theme.json', '/theme/landing/assets/%2e%2e/theme.json']) assert.equal((await c.get(p)).status, 404, p);
});

test('multi-menu: separate menus by location', async () => {
  await use('landing');
  assert.equal((await admin.put('/api/menu?name=footer', [{ label: 'Privacy', url: '/privacy' }, { label: 'Bad', url: 'javascript:alert(1)' }])).status, 200);
  const foot = (await admin.get('/api/menu?name=footer')).json;
  assert.equal(foot[0].label, 'Privacy');
  assert.ok(!foot.some((i) => /^javascript:/i.test(i.url)));
  assert.equal((await admin.get('/api/menu?name=../x')).status, 400);
  assert.match((await srv.client().get('/')).text, /Privacy/);
});

test('advanced mode: refused without password or confirmation, and for themes with no theme.js', async () => {
  await use('landing');
  assert.equal((await admin.post('/api/themes/advanced', { id: 'landing', enabled: true, understand: true, password: 'horse-battery-77' })).status, 400);
  assert.equal((await admin.post('/api/themes/csp', { id: 'landing', mode: 'weird' })).status, 400);
  const ok = await admin.post('/api/themes/csp', { id: 'landing', mode: 'inline' });
  assert.equal(ok.status, 200);
  assert.match((await srv.client().get('/')).headers.get('content-security-policy'), /script-src 'self' 'unsafe-inline'/);
  await admin.post('/api/themes/csp', { id: 'landing', mode: 'strict' });
  assert.doesNotMatch(String((await srv.client().get('/')).headers.get('content-security-policy')), /unsafe-inline'; frame|script-src 'self' 'unsafe-inline'/);
});

test('old JS themes still work', async () => {
  for (const id of ['classic', 'midnight']) { await use(id); assert.equal((await srv.client().get('/')).status, 200); }
});

test('bootstrap-starter sample theme renders with its bundled files', async () => {
  await use('bootstrap-starter');
  const html = (await srv.client().get('/')).text;
  assert.match(html, /navbar-expand-lg/);
  const href = /href="(\/theme\/bootstrap-starter\/assets\/css\/[^"]+)"/.exec(html);
  assert.ok(href);
  const css = await srv.client().get(href[1].replace(/&amp;/g, '&'));
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const js = await srv.client().get('/theme/bootstrap-starter/assets/js/bootstrap.bundle.min.js');
  assert.match(js.headers.get('content-type'), /javascript/);
});

test('advanced theme.js: never runs until the admin turns it on with password and confirmation', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const { CmsApp } = await import('../server/app.js');
  const { client } = await import('./helpers.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adv-'));
  fs.cpSync(path.resolve(import.meta.dirname, '..'), root, { recursive: true, filter: (s) => !/node_modules|[\\/]data|[\\/]\.git/.test(s) });
  fs.cpSync(path.join(root, 'examples/theme-advanced'), path.join(root, 'themes/advanced'), { recursive: true });
  const app = await new CmsApp({ dataDir: null, rootDir: root }).init();
  const port = await app.listen(0);
  const s2 = { app, base: `http://127.0.0.1:${port}`, client: () => client(`http://127.0.0.1:${port}`) };
  try {
    const a = await setupAdmin(s2);
    await a.post('/api/themes/activate', { id: 'advanced' });
    await a.post('/api/posts', { type: 'post', title: 'Latest one', status: 'published', blocks: [{ type: 'paragraph', text: 'x' }] });
    const off = (await s2.client().get('/')).text;
    assert.doesNotMatch(off, /Hello from|rendered by theme\.js/);
    const th = (await a.get('/api/themes')).json.themes.find((x) => x.id === 'advanced');
    assert.equal(th.hasServerCode, true); assert.equal(th.advanced, false);
    assert.equal((await a.post('/api/themes/advanced', { id: 'advanced', enabled: true, understand: true, password: 'wrong-password-123' })).status, 400);
    assert.equal((await a.post('/api/themes/advanced', { id: 'advanced', enabled: true, understand: false, password: 'horse-battery-77' })).status, 400);
    assert.equal((await a.post('/api/themes/advanced', { id: 'advanced', enabled: true, understand: true, password: 'horse-battery-77' })).status, 200);
    const on = (await s2.client().get('/')).text;
    assert.match(on, /Hello from/); assert.match(on, /Latest one/); assert.match(on, /rendered by theme\.js/);
    assert.equal((await a.post('/api/themes/advanced', { id: 'advanced', enabled: false, understand: false, password: 'horse-battery-77' })).status, 200);
    assert.doesNotMatch((await s2.client().get('/')).text, /rendered by theme\.js/);
  } finally { await app.close(); }
});

test('comment form and password form are self-contained and work in every theme', async () => {
  const c = srv.client();
  const p = (await mk({ type: 'post', title: 'With comments', commentsOpen: true })).json;
  srv.app.store.insert('comments', { postId: p.id, name: 'Sara', email: 's@x.co', text: 'Nice', status: 'approved', createdAt: new Date().toISOString() });
  for (const theme of ['classic', 'midnight', 'landing', 'bootstrap-starter']) {
    await use(theme);
    const html = (await c.get(p.url)).text;
    assert.match(html, /class="cms-form cms-comment-form"/, theme);
    assert.match(html, /class="cms-comment-list"/, theme);
    assert.match(html, /<label for="cms-c-/, theme);
    assert.doesNotMatch(html, /<label>[^<]*<input/, theme);
    assert.match(html, /class="cms-hp"/, theme);
    assert.match(html, /<link rel="stylesheet" href="\/cms.css">/, theme);
  }
  const css = await c.get('/cms.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const locked = (await admin.post('/api/posts', { type: 'page', title: 'Secret page', status: 'published', password: 'open-sesame-1', blocks: [] })).json;
  const lh = (await c.get(locked.url)).text;
  assert.match(lh, /class="cms-form cms-lock"/);
  assert.match(lh, /<label for="cms-lock-/);
});
