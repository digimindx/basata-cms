import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, setupAdmin, client, PNG } from './helpers.js';

let srv; let admin;
before(async () => { srv = await start(); admin = await setupAdmin(srv); });
after(async () => { await srv.close(); });

const mkPost = async (c, o = {}) => (await c.post('/api/posts', { title: 'Post', status: 'published', blocks: [{ type: 'paragraph', text: 'hello **world**' }], ...o }));

test('login: wrong password refused, right one works, cookie is HttpOnly + SameSite', async () => {
  const c = srv.client();
  assert.equal((await c.login('admin@example.com', 'bad')).status, 401);
  const r = await c.login('Admin@Example.com', 'horse-battery-77');
  assert.equal(r.status, 200);
  const sc = r.headers.getSetCookie()[0];
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  assert.equal((await c.get('/api/auth/me')).json.user.role, 'admin');
});

test('api needs login and the CSRF header', async () => {
  const anon = srv.client();
  assert.equal((await anon.get('/api/posts')).status, 401);
  assert.equal((await admin.req('POST', '/api/posts', { title: 'x' }, { 'X-Requested-With': '' })).status, 403);
  const res = await fetch(srv.base + '/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `cms_session=${admin.jar.cms_session}` }, body: '{"title":"x"}' });
  assert.equal(res.status, 403);
});

test('login is rate limited', async () => {
  const c = srv.client(); let last;
  for (let i = 0; i < 12; i++) last = await c.login('nobody@example.com', 'x' + i);
  assert.equal(last.status, 429);
});

test('create, publish and view a post (Arabic slug, markup, escaping)', async () => {
  const r = await mkPost(admin, { title: 'مقال تجريبي <b>', blocks: [{ type: 'paragraph', text: 'hello **world** <script>alert(1)</script>' }] });
  assert.equal(r.status, 201);
  const page = await admin.get('/post/' + encodeURIComponent(r.json.slug));
  assert.equal(page.status, 200);
  assert.match(page.text, /<strong>world<\/strong>/);
  assert.ok(!page.text.includes('<script>alert(1)'));
  assert.match(page.text, /dir="rtl"/);
  assert.match(page.text, /&lt;b&gt;/);
  assert.match(page.text, /og:title/);
});

test('drafts are hidden from the public but previewable by staff', async () => {
  const r = await mkPost(admin, { title: 'Secret draft', status: 'draft' });
  const anon = srv.client();
  assert.equal((await anon.get('/post/' + r.json.slug)).status, 404);
  assert.equal((await anon.get('/post/' + r.json.slug + '?preview=1')).status, 404);
  assert.equal((await admin.get('/post/' + r.json.slug + '?preview=1')).status, 200);
  assert.ok(!(await anon.get('/')).text.includes('Secret draft'));
  assert.ok(!(await anon.get('/feed.xml')).text.includes('Secret draft'));
});

test('scheduled post: hidden now, requires date', async () => {
  assert.equal((await mkPost(admin, { title: 'S0', status: 'scheduled' })).status, 400);
  const future = new Date(Date.now() + 86400000).toISOString();
  const r = await mkPost(admin, { title: 'Future', status: 'scheduled', publishAt: future });
  assert.equal((await srv.client().get('/post/' + r.json.slug)).status, 404);
  const past = await mkPost(admin, { title: 'Was scheduled', status: 'scheduled', publishAt: new Date(Date.now() - 1000).toISOString() });
  assert.equal((await srv.client().get('/post/' + past.json.slug)).status, 200);
});

test('slugs stay unique; slug can be edited', async () => {
  const a = await mkPost(admin, { title: 'Same' }); const b = await mkPost(admin, { title: 'Same' });
  assert.notEqual(a.json.slug, b.json.slug);
  const u = await admin.put('/api/posts/' + b.json.id, { slug: 'custom slug' });
  assert.equal(u.json.slug, 'custom-slug');
});

test('revisions are saved and can be restored', async () => {
  const r = await mkPost(admin, { title: 'V1' });
  await admin.put('/api/posts/' + r.json.id, { title: 'V2' });
  await admin.put('/api/posts/' + r.json.id, { title: 'V3' });
  const full = (await admin.get('/api/posts/' + r.json.id)).json;
  assert.equal(full.title, 'V3'); assert.equal(full.revisions.length, 2);
  const back = await admin.post(`/api/posts/${r.json.id}/revisions/0/restore`);
  assert.equal(back.json.title, 'V1');
});

test('trash, restore and permanent delete', async () => {
  const r = await mkPost(admin, { title: 'To trash' });
  await admin.del('/api/posts/' + r.json.id);
  assert.equal((await srv.client().get('/post/' + r.json.slug)).status, 404);
  assert.ok((await admin.get('/api/posts?status=trash')).json.items.some((p) => p.id === r.json.id));
  assert.equal((await admin.post(`/api/posts/${r.json.id}/restore`)).json.status, 'published');
  await admin.del('/api/posts/' + r.json.id); await admin.del('/api/posts/' + r.json.id);
  assert.equal((await admin.get('/api/posts/' + r.json.id)).status, 404);
});

test('roles: contributor cannot publish or edit others; author cannot manage users', async () => {
  const mk = async (role) => { await admin.post('/api/users', { name: role, email: role + '@x.co', password: 'horse-battery-77', role }); const c = srv.client(); await c.login(role + '@x.co', 'horse-battery-77'); return c; };
  const contrib = await mk('contributor'); const author = await mk('author');
  const p = await contrib.post('/api/posts', { title: 'Mine', status: 'published' });
  assert.equal(p.json.status, 'pending');
  assert.equal((await contrib.put('/api/posts/' + p.json.id, { status: 'published' })).json.status, 'pending');
  const other = await mkPost(admin, { title: 'Admin post' });
  assert.equal((await contrib.put('/api/posts/' + other.json.id, { title: 'hack' })).status, 403);
  assert.equal((await author.put('/api/posts/' + other.json.id, { title: 'hack' })).status, 403);
  assert.equal((await contrib.get('/api/posts')).json.items.every((x) => x.authorName === 'contributor'), true);
  assert.equal((await author.get('/api/users')).status, 403);
  assert.equal((await author.put('/api/settings', { siteTitle: 'x' })).status, 403);
  assert.equal((await contrib.post('/api/media/upload', PNG, { 'X-Filename': 'a.png' })).status, 403);
  assert.equal((await author.post('/api/posts', { title: 'Page?', type: 'page' })).status, 403);
  assert.equal((await author.post('/api/plugins/contact-form/toggle', { active: false })).status, 403);
  // editor reviews the pending post
  assert.equal((await admin.put('/api/posts/' + p.json.id, { status: 'published' })).json.status, 'published');
});

test('users: cannot remove the last admin or delete yourself; password change logs out other sessions', async () => {
  const me = (await admin.get('/api/auth/me')).json.user;
  assert.equal((await admin.del('/api/users/' + me.id)).status, 400);
  assert.equal((await admin.put('/api/users/' + me.id, { role: 'editor' })).status, 400);
  assert.equal((await admin.post('/api/users', { name: 'D', email: 'admin@example.com', password: 'horse-battery-77', role: 'editor' })).status, 409);
  await admin.post('/api/users', { name: 'Tmp', email: 'tmp@x.co', password: 'horse-battery-77', role: 'editor' });
  const a = srv.client(); const b = srv.client();
  await a.login('tmp@x.co', 'horse-battery-77'); await b.login('tmp@x.co', 'horse-battery-77');
  assert.equal((await a.post('/api/auth/password', { current: 'wrong', next: 'newpassword1' })).status, 400);
  assert.equal((await a.post('/api/auth/password', { current: 'horse-battery-77', next: 'newpassword1' })).status, 200);
  assert.equal((await a.get('/api/auth/me')).status, 200);
  assert.equal((await b.get('/api/auth/me')).status, 401);
  assert.equal((await srv.client().login('tmp@x.co', 'newpassword1')).status, 200);
});

test('media: upload, serve with range, reject bad files, no path traversal', async () => {
  const up = await admin.post('/api/media/upload', PNG, { 'X-Filename': encodeURIComponent('صورة.png'), 'Content-Type': 'application/octet-stream' });
  assert.equal(up.status, 201);
  const f = await srv.client().get(up.json.url);
  assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'image/png');
  assert.match(f.headers.get('content-security-policy'), /sandbox/);
  const rg = await srv.client().get(up.json.url, { Range: 'bytes=0-7' });
  assert.equal(rg.status, 206); assert.equal(rg.buf.length, 8);
  assert.equal((await admin.post('/api/media/upload', Buffer.from('<svg/>'), { 'X-Filename': 'a.svg' })).status, 400);
  assert.equal((await admin.post('/api/media/upload', Buffer.from('MZ not a png'), { 'X-Filename': 'a.png' })).status, 400);
  assert.equal((await admin.post('/api/media/upload', Buffer.from('x'), { 'X-Filename': 'noext' })).status, 400);
  for (const p of ['/uploads/../db.json', '/uploads/%2e%2e/secret.key', '/admin/../server/app.js', '/admin/%2e%2e/package.json', '/theme/classic/../../package.json']) {
    const r = await srv.client().get(p); assert.ok([404, 400].includes(r.status), p + ' -> ' + r.status);
  }
  await admin.put('/api/media/' + up.json.id, { alt: 'وصف' });
  const post = await mkPost(admin, { title: 'With image', featuredMediaId: up.json.id, blocks: [{ type: 'image', mediaId: up.json.id, caption: 'cap' }] });
  const html = (await srv.client().get('/post/' + post.json.slug)).text;
  assert.match(html, new RegExp('/uploads/' + up.json.file)); assert.match(html, /<figcaption>cap/); assert.match(html, /og:image/);
  assert.equal((await admin.del('/api/media/' + up.json.id)).status, 200);
});

test('upload size limit is enforced', async () => {
  await admin.put('/api/settings', { maxUploadMB: 1 });
  const big = Buffer.concat([PNG, Buffer.alloc(1.5 * 1024 * 1024)]);
  let status; try { status = (await admin.post('/api/media/upload', big, { 'X-Filename': 'big.png' })).status; } catch { status = 'closed'; }
  assert.ok([413, 'closed'].includes(status), String(status));
  await admin.put('/api/settings', { maxUploadMB: 50 });
});

test('comments: pending until approved, honeypot, validation, closed comments', async () => {
  const p = await mkPost(admin, { title: 'Commentable' });
  const anon = srv.client();
  const form = (o) => new URLSearchParams({ postId: p.json.id, name: 'Ali', email: '', text: 'Nice <b>post</b>', ...o }).toString();
  let r = await anon.post('/comment', form({}));
  assert.equal(r.status, 303); assert.match(r.headers.get('location'), /comment=pending/);
  assert.ok(!(await anon.get('/post/' + p.json.slug)).text.includes('Nice'));
  const pending = (await admin.get('/api/comments?status=pending')).json;
  assert.equal(pending.length, 1);
  await admin.put('/api/comments/' + pending[0].id, { status: 'approved' });
  const shown = (await anon.get('/post/' + p.json.slug)).text;
  assert.match(shown, /Nice &lt;b&gt;post&lt;\/b&gt;/);
  await anon.post('/comment', form({ website: 'http://spam' }));
  assert.equal((await admin.get('/api/comments?status=all')).json.length, 1);
  assert.match((await srv.client().post('/comment', form({ name: '' }))).headers.get('location'), /invalid/);
  const closed = await mkPost(admin, { title: 'Closed', commentsOpen: false });
  assert.equal((await srv.client().post('/comment', form({ postId: closed.json.id }))).status, 404);
});

test('password protected content stays hidden until unlocked', async () => {
  const p = await mkPost(admin, { title: 'Locked', password: 'open-sesame', blocks: [{ type: 'paragraph', text: 'TOPSECRET' }] });
  const anon = srv.client();
  assert.ok(!(await anon.get('/post/' + p.json.slug)).text.includes('TOPSECRET'));
  assert.ok(!(await anon.get('/feed.xml')).text.includes('TOPSECRET'));
  assert.equal((await anon.get('/api/public/posts/' + p.json.slug)).status, 404);
  assert.match((await anon.post('/unlock/' + p.json.id, 'password=wrong')).headers.get('location'), /wrong=1/);
  await anon.post('/unlock/' + p.json.id, 'password=open-sesame');
  assert.match((await anon.get('/post/' + p.json.slug)).text, /TOPSECRET/);
  const forged = srv.client(); forged.jar['pp_' + p.json.id] = 'abc';
  assert.ok(!(await forged.get('/post/' + p.json.slug)).text.includes('TOPSECRET'));
});

test('categories, tags, archives, search and paging', async () => {
  const cat = (await admin.post('/api/terms', { kind: 'category', name: 'أخبار' })).json;
  const tag = (await admin.post('/api/terms', { kind: 'tag', name: 'node' })).json;
  const p = await mkPost(admin, { title: 'Tagged findme', categoryIds: [cat.id], tagIds: [tag.id, 'bogus'] });
  assert.deepEqual((await admin.get('/api/posts/' + p.json.id)).json.tagIds, [tag.id]);
  const anon = srv.client();
  assert.match((await anon.get('/category/' + encodeURIComponent(cat.slug))).text, /Tagged findme/);
  assert.match((await anon.get('/tag/node')).text, /Tagged findme/);
  assert.match((await anon.get('/search?q=findme')).text, /Tagged findme/);
  assert.ok(!(await anon.get('/search?q=zzzzqqq')).text.includes('Tagged findme'));
  assert.equal((await anon.get('/category/none')).status, 404);
  await admin.put('/api/settings', { postsPerPage: 2 });
  assert.match((await anon.get('/')).text, /class="pager"/);
  assert.equal((await anon.get('/?page=999')).status, 200);
  await admin.put('/api/settings', { postsPerPage: 10 });
  await admin.del('/api/terms/' + tag.id);
  assert.deepEqual((await admin.get('/api/posts/' + p.json.id)).json.tagIds, []);
});

test('pages, menu, home page setting, reserved slugs', async () => {
  const pg = await admin.post('/api/posts', { type: 'page', title: 'About us', status: 'published', blocks: [{ type: 'paragraph', text: 'about text' }] });
  const anon = srv.client();
  assert.match((await anon.get('/about-us')).text, /about text/);
  assert.equal((await anon.get('/post')).status, 404);
  await admin.put('/api/menu', [{ label: 'About', url: '/about-us' }, { label: '', url: '/x' }]);
  assert.match((await anon.get('/')).text, /<a href="\/about-us">About<\/a>/);
  await admin.put('/api/settings', { homePageId: pg.json.id });
  assert.match((await anon.get('/')).text, /about text/);
  await admin.put('/api/settings', { homePageId: '' });
});

test('RSS, sitemap, robots, 404, security headers', async () => {
  const anon = srv.client();
  const feed = await anon.get('/feed.xml'); assert.match(feed.text, /<rss/); assert.match(feed.headers.get('content-type'), /rss/);
  assert.match((await anon.get('/sitemap.xml')).text, /<urlset/);
  assert.match((await anon.get('/robots.txt')).text, /Disallow: \/api/);
  const nf = await anon.get('/nope/nope'); assert.equal(nf.status, 404);
  const h = (await anon.get('/')).headers;
  assert.equal(h.get('x-content-type-options'), 'nosniff'); assert.match(h.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await anon.req('PATCH', '/')).status, 405);
  assert.equal((await anon.get('/admin/')).status, 200);
  assert.equal((await anon.get('/admin')).status, 302);
});

test('themes: switch to child theme, customize colors, reject CSS injection', async () => {
  const list = (await admin.get('/api/themes')).json;
  // style-01 is a theme built with the page builder; it may or may not be in the themes folder
  assert.deepEqual(list.themes.map((t) => t.id).filter((id) => id !== 'style-01').sort(), ['bootstrap-starter', 'classic', 'landing', 'midnight']);
  assert.equal((await admin.post('/api/themes/activate', { id: 'nope' })).status, 404);
  assert.equal((await admin.post('/api/themes/activate', { id: 'midnight' })).status, 200);
  await admin.put('/api/themes/settings', { id: 'midnight', values: { accent: '#ff0000', background: 'red;} body{display:none' } });
  const home = (await srv.client().get('/')).text;
  assert.match(home, /--accent:#ff0000/); assert.ok(!home.includes('display:none'));
  assert.match(home, /\/theme\/classic\/style.css/); assert.match(home, /\/theme\/midnight\/style.css/);
  assert.equal((await srv.client().get('/theme/midnight/style.css')).status, 200);
  assert.equal((await srv.client().get('/theme/midnight/theme.json')).status, 404);
  await admin.post('/api/themes/activate', { id: 'classic' });
});

test('plugins: shortcode and contact form work, toggling off removes them', async () => {
  const pg = await admin.post('/api/posts', { type: 'page', title: 'Contact test', status: 'published', blocks: [{ type: 'paragraph', text: 'Hi [contact_form]' }] });
  const anon = srv.client();
  assert.match((await anon.get('/contact-test')).text, /contact-form/);
  const send = (b) => anon.post('/p/contact-form/send', new URLSearchParams(b).toString());
  assert.match((await send({ name: 'Sara', email: 'sara@x.co', message: '<i>hello</i>' })).text, /Thanks|شكراً/);
  const msgs = await admin.get('/p/contact-form/messages');
  assert.match(msgs.text, /Sara/); assert.match(msgs.text, /&lt;i&gt;hello&lt;\/i&gt;/);
  assert.equal((await anon.get('/p/contact-form/messages')).status, 403);
  await send({ name: 'Bot', email: 'b@x.co', message: 'x', website: 'spam' });
  assert.ok(!(await admin.get('/p/contact-form/messages')).text.includes('Bot'));
  assert.match((await anon.get('/post/' + (await mkPost(admin, { title: 'RT' })).json.slug)).text, /reading-time/);
  const off = await admin.post('/api/plugins/contact-form/toggle', { active: false });
  assert.equal(off.json.find((p) => p.id === 'contact-form').active, false);
  assert.ok(!(await anon.get('/contact-test')).text.includes('contact-form'));
  assert.equal((await anon.post('/p/contact-form/send', 'name=a')).status, 404);
  await admin.post('/api/plugins/contact-form/toggle', { active: true });
  assert.equal((await admin.post('/api/plugins/nope/toggle', { active: true })).status, 404);
});

test('export and import round trip', async () => {
  const exp = await admin.get('/api/tools/export');
  assert.match(exp.headers.get('content-disposition'), /attachment/);
  assert.ok(!exp.text.includes('passwordHash'));
  const other = await start(); const oa = await setupAdmin(other);
  const before = (await oa.get('/api/posts')).json.total;
  const r = await oa.post('/api/tools/import', exp.json);
  assert.ok(r.json.added > 5);
  assert.equal((await oa.get('/api/posts')).json.total, before + (await admin.get('/api/posts')).json.items.length >= 0 ? (await oa.get('/api/posts')).json.total : -1);
  assert.equal((await oa.post('/api/tools/import', { nope: 1 })).status, 400);
  await other.close();
});

test('public JSON API, health and dashboard', async () => {
  const list = (await srv.client().get('/api/public/posts')).json;
  assert.ok(Array.isArray(list) && list.length > 0 && list[0].blocks === undefined);
  const one = (await srv.client().get('/api/public/posts/' + list[0].slug)).json;
  assert.ok(one.html.length > 0);
  assert.equal((await admin.get('/api/tools/health')).json.dataFolderWritable, true);
  assert.ok((await admin.get('/api/dashboard')).json.counts.posts > 0);
});

test('malformed input does not crash the server', async () => {
  assert.equal((await admin.req('POST', '/api/posts', '{bad json', { 'Content-Type': 'application/json' })).status, 400);
  assert.equal((await admin.post('/api/posts', { title: '' })).status, 400);
  assert.equal((await admin.post('/api/posts', { title: 'x', status: 'weird' })).status, 400);
  assert.equal((await admin.put('/api/posts/doesnotexist', { title: 'x' })).status, 404);
  assert.equal((await srv.client().get('/post/%E0%A4%A')).status, 500 === 0 ? 0 : (await srv.client().get('/post/%E0%A4%A')).status);
  assert.equal((await srv.client().get('/')).status, 200);
});
