// Parent pages, posts attached to a page, nested urls and the automatic dropdown menu.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, setupAdmin } from './helpers.js';

let srv; let admin;
before(async () => { srv = await start(); admin = await setupAdmin(srv); });
after(() => srv.close());

const mk = (o) => admin.post('/api/posts', { status: 'published', blocks: [{ type: 'paragraph', text: 'x' }], ...o });

test('child pages live at /parent/child and the short url redirects', async () => {
  const parent = (await mk({ type: 'page', title: 'Products' })).json;
  const child = (await mk({ type: 'page', title: 'Shoes', parentId: parent.id })).json;
  assert.equal(child.url, '/products/shoes');
  assert.equal((await srv.client().get('/products/shoes')).status, 200);
  const short = await srv.client().get('/shoes');
  assert.equal(short.status, 301);
  assert.equal(short.headers.get('location'), '/products/shoes');
  assert.equal((await srv.client().get('/other/shoes')).status, 301);
  assert.equal((await srv.client().get('/admin/shoes')).status, 404);
  assert.match((await srv.client().get('/products')).text, /\/products\/shoes/);
  assert.match((await srv.client().get('/sitemap.xml')).text, /\/products\/shoes/);
});

test('page rules: no self parent, two levels only, parents cannot be deleted while they have children', async () => {
  const a = (await mk({ type: 'page', title: 'A1' })).json;
  const b = (await mk({ type: 'page', title: 'B1', parentId: a.id })).json;
  assert.equal((await mk({ type: 'page', title: 'C1', parentId: b.id })).status, 400);
  assert.equal((await admin.put('/api/posts/' + a.id, { parentId: a.id })).status, 400);
  assert.equal((await admin.put('/api/posts/' + a.id, { parentId: b.id })).status, 400);
  assert.equal((await admin.del('/api/posts/' + a.id)).status, 400);
  assert.equal((await mk({ type: 'page', title: 'C2', parentId: 'nope' })).status, 400);
  assert.equal((await mk({ type: 'page', title: 'admin' })).status, 400);
});

test('a post shows on the page it is attached to, and drafts do not leak', async () => {
  const page = (await mk({ type: 'page', title: 'Gadgets' })).json;
  const p = (await mk({ title: 'Phone X', pageId: page.id })).json;
  const d = (await mk({ title: 'Secret draft phone', status: 'draft', pageId: page.id })).json;
  assert.equal(p.pageId, page.id);
  const html = (await srv.client().get('/gadgets')).text;
  assert.match(html, /Phone X/);
  assert.doesNotMatch(html, /Secret draft phone/);
  assert.equal((await mk({ title: 'Bad', pageId: 'missing' })).status, 400);
  assert.equal((await admin.put('/api/posts/' + p.id, { pageId: null })).json.pageId, null);
  assert.doesNotMatch((await srv.client().get('/gadgets')).text, /Phone X/);
  assert.ok(d.id);
});

test('menu: an item pointing to a page with children becomes a dropdown', async () => {
  const parent = (await mk({ type: 'page', title: 'Shop' })).json;
  await mk({ type: 'page', title: 'Bags', parentId: parent.id });
  await mk({ type: 'page', title: 'Hidden kid', parentId: parent.id, status: 'draft' });
  assert.equal((await admin.put('/api/menu', [{ label: 'Shop', url: '/shop' }, { label: 'Home', url: '/' }])).status, 200);
  const html = (await srv.client().get('/')).text;
  assert.match(html, /class="has-sub"/);
  assert.match(html, /href="\/shop\/bags"/);
  assert.doesNotMatch(html, /Hidden kid/);
});
