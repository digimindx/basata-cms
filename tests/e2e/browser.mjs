// End-to-end test in a real Chrome: the install wizard (SQLite), create a post with blocks, upload an image, view the public site.
// Run: node tests/e2e/browser.mjs   (needs google-chrome installed; not part of `npm test`)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CmsApp } from '../../server/app.js';
import { PNG } from '../helpers.js';
import { saveUpload } from '../../server/lib/media.js';

const shots = process.env.SHOTS || '/tmp/shots';
fs.mkdirSync(shots, { recursive: true });
const app = await new CmsApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-data-')) }).init();
const port = await app.listen(0);
const base = `http://127.0.0.1:${port}`;
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9333', '--window-size=1280,900', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'ch-'))}`, 'about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 5000));
const target = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value || a.description).join(' '));
};
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.error) return null; if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (expr, what, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let ok = false; try { ok = await ev("!!(" + expr + ")"); } catch { /* page still loading */ } if (ok) return; await sleep(100); } throw new Error('timeout waiting for ' + what); };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(r.result.data, 'base64')); };
const go = async (url) => { await send('Page.navigate', { url }); await sleep(600); };
const fill = (sel, v, n = 0) => ev(`(()=>{const e=document.querySelectorAll(${JSON.stringify(sel)})[${n}];const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement:HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
const click = (text) => ev(`(()=>{const b=[...document.querySelectorAll('button,a.btn')].find(x=>x.textContent.trim().includes(${JSON.stringify(text)}));if(!b)throw new Error('no button '+${JSON.stringify(text)});b.click();return true})()`);
const results = [];
const check = (name, ok) => { results.push([name, ok]); console.log(ok ? 'PASS' : 'FAIL', name); };

await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await go(base + '/install'); await waitFor(`document.querySelector('.card h1')`, 'wizard');
const next = () => ev(`[...document.querySelectorAll('button.primary')][0].click()`);
await click('العربية'); await sleep(200);
check('wizard is RTL in Arabic', (await ev('document.documentElement.dir')) === 'rtl');
await shot('wizard-1-welcome-ar');
await click('English'); await sleep(200);
await fill('input', app.installer.token, 0); await shot('wizard-1-welcome-en'); await next();
await waitFor(`document.querySelector('.choice')`, 'db step');
await ev(`document.querySelectorAll('.choice input')[1].dispatchEvent(new Event('change'))`); await sleep(200);
await shot('wizard-2b-postgres');
await ev(`document.querySelectorAll('.choice input')[0].dispatchEvent(new Event('change'))`); await sleep(200);
await click('Test connection'); await waitFor(`document.querySelector('.msg.ok')`, 'db test ok');
check('database test shows the SQLite version', (await ev(`document.querySelector('.msg.ok').textContent`)).includes('SQLite'));
await shot('wizard-2-database'); await next();
await waitFor(`document.querySelector('input')`, 'site step');
await fill('input', 'Green Market News', 0); await fill('input', 'Fresh local news', 1); await fill('input', 'https://news.example.com', 2); await shot('wizard-3-site'); await next();
await waitFor(`document.querySelector('input[type=email]')`, 'admin step');
await fill('input', 'Sara Ali', 0); await fill('input', 'sara@example.com', 1); await fill('input', 'correct-horse-battery', 2); await fill('input', 'correct-horse-battery', 3); await shot('wizard-4-admin'); await next();
await waitFor(`document.querySelector('dl')`, 'review'); await shot('wizard-5-review');
await ev(`[...document.querySelectorAll('button.primary')][0].click()`);
await waitFor(`document.querySelectorAll('.btns button').length===2 && document.body.innerText.includes('Installed')`, 'installed');
await shot('wizard-6-done');
check('wizard finished', true);
await ev(`localStorage.setItem('basata-lang','ar')`);
await go(base + '/admin/'); await ev('location.reload()'); await sleep(800); await waitFor(`document.querySelector('.shell')`, 'dashboard (already logged in)');
check('logged in after the wizard', true);
await shot('02-dashboard-ar');

// upload an image through the media screen
fs.writeFileSync('/tmp/e2e.png', PNG);
await go(base + '/admin/#/media'); await waitFor(`document.querySelector('input[type=file]')`, 'media screen');
const doc = await send('DOM.getDocument'); const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: ['/tmp/e2e.png'] });
await waitFor(`document.querySelectorAll('.tile').length===1`, 'uploaded tile');
check('image uploaded and shown in library', true);
await shot('03-media');

// new post with heading + paragraph + image block
await go(base + '/admin/#/posts/new'); await waitFor(`document.querySelector('.title-input')`, 'editor');
await fill('.title-input', 'طماطم طازجة اليوم');
await fill('.block textarea', 'وصلت شحنة **طماطم** جديدة. [اطلب الآن](https://example.com)');
await click('+ عنوان'); await waitFor(`document.querySelectorAll('.block').length===2`, 'heading block');
await fill('.block input', 'الأسعار', 0);
await click('+ صورة'); await waitFor(`document.querySelectorAll('.block').length===3`, 'image block');
await click('اختر صورة'); await waitFor(`document.querySelector('.modal .tile')`, 'picker');
await ev(`document.querySelector('.modal .tile').click()`);
await waitFor(`document.querySelector('.block img.thumb')`, 'image chosen');
await shot('04-editor');
await click('منشور'); // publish button in sidebar
await waitFor(`location.hash.startsWith('#/posts/p_')`, 'saved and redirected');
await sleep(500);
check('post saved as published', (await ev(`fetch('/api/posts?status=published').then(r=>r.json()).then(j=>j.items.length)`)) >= 1);
await go(base + '/'); 
const html = await ev('document.body.innerHTML');
check('public home lists the post', html.includes('طماطم طازجة اليوم'));
await shot('05-public-home');
await go(base + '/post/' + encodeURI('طماطم-طازجة-اليوم'));
check('public post shows bold, link, heading and image', await ev(`!!document.querySelector('.content strong') && !!document.querySelector('.content a[href="https://example.com"]') && !!document.querySelector('.content h2') && !!document.querySelector('.content img')`));
check('public site follows the language chosen in the wizard (English = LTR)', (await ev('document.documentElement.dir')) === 'ltr');
await shot('06-public-post');

// English UI + other screens render without errors
await go(base + '/admin/'); await waitFor(`document.querySelector('.topbar')`, 'shell');
await click('English'); await sleep(300);
for (const r of ['', 'posts', 'pages', 'media', 'terms', 'comments', 'menu', 'appearance', 'plugins', 'users', 'settings', 'tools']) {
  await ev(`location.hash='#/${r}'`); await sleep(500);
  const ok = await ev(`!document.querySelector('.error-text') && document.querySelector('main h1')?.textContent.length>0 && document.querySelector('main').innerText.length>3`);
  check('screen renders: ' + (r || 'dashboard'), ok);
  if (['posts', 'appearance'].includes(r)) await shot('07-' + r + '-en');
}
// v2.1: parent pages, a post attached to a page, automatic dropdown menu, two-step login panel
const apiPost = (u, b, m = 'POST') => ev(`fetch(${JSON.stringify(u)},{method:${JSON.stringify(m)},headers:{'Content-Type':'application/json','X-Requested-With':'basata'},body:JSON.stringify(${JSON.stringify(b)})}).then(r=>r.json())`);
const shop = await apiPost('/api/posts', { type: 'page', title: 'Products', status: 'published', blocks: [{ type: 'paragraph', text: 'Our products.' }] });
const bags = await apiPost('/api/posts', { type: 'page', title: 'Bags', status: 'published', parentId: shop.id, blocks: [{ type: 'paragraph', text: 'All bags.' }] });
await apiPost('/api/posts', { title: 'Leather bag', status: 'published', pageId: bags.id, blocks: [{ type: 'paragraph', text: 'A nice leather bag.' }] });
await apiPost('/api/menu', [{ label: 'Products', url: '/products' }], 'PUT');
await go(base + '/products/bags');
check('child page opens at /parent/child and lists its attached post', (await ev('document.body.innerText')).includes('Leather bag'));
await go(base + '/'); await sleep(300);
check('menu item with child pages is a dropdown', await ev(`!!document.querySelector('.has-sub .sub a[href="/products/bags"]')`));
const box = await ev(`(()=>{const r=document.querySelector('.has-sub a').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y }); await sleep(300);
await shot('10-dropdown-menu');
await go(base + '/admin/#/posts/new'); await waitFor(`document.querySelector('.title-input')`, 'editor');
await sleep(500); await shot('11-post-show-on-page');
await go(base + '/admin/#/settings'); await sleep(800);
check('two-step login panel is on the settings screen', (await ev('document.body.innerText')).includes('Two-step login'));
await ev('window.scrollTo(0, document.body.scrollHeight)'); await sleep(300); await shot('12-two-step-login');
// template themes: landing page with custom fields, products grid, Bootstrap sample
const fx = (n) => fs.readFileSync(new URL(`./fixtures/p${n}.png`, import.meta.url));
const mid = (n) => app.store.insert('media', { ...saveUpload(fx(n), `p${n}.png`, app.uploadsDir), alt: '', uploadedBy: 'x' }).id;
await apiPost('/api/themes/activate', { id: 'landing' });
const lf = { hero_title: 'Build your site with Basata', hero_text: 'Simple, fast and secure.', hero_image: mid(5), hero_button_text: 'Get started', hero_button_url: '/products',
  col1_title: 'Fast', col1_text: 'Pages load quickly.', col2_title: 'Simple', col2_text: 'No plugins needed.', col3_title: 'Secure', col3_text: 'Escaped by default.', wide_image: mid(2),
  circle1_image: mid(1), circle1_title: 'Design', circle2_image: mid(2), circle2_title: 'Write', circle3_image: mid(3), circle3_title: 'Publish', circle4_image: mid(4), circle4_title: 'Grow' };
const land = await apiPost('/api/posts', { type: 'page', title: 'Landing', status: 'published', template: 'landing', fields: lf, blocks: [{ type: 'paragraph', text: 'Welcome to the landing page.' }] });
await apiPost('/api/menu?name=primary', [{ label: 'Landing', url: land.url }, { label: 'Products', url: '/products' }], 'PUT');
await apiPost('/api/menu?name=footer', [{ label: 'Privacy', url: '/privacy' }], 'PUT');
await go(base + land.url); await sleep(500);
check('landing template renders hero, columns and circles', await ev(`!!document.querySelector('.hero') && document.querySelectorAll('.cols > div').length===3 && document.querySelectorAll('.circles figure').length===4`));
check('landing circles are round images', await ev(`getComputedStyle(document.querySelector('.circles img')).borderRadius.includes('50%')`));
await shot('13-landing-desktop');
for (const [i, price] of ['120 EGP', '250 EGP', '90 EGP'].entries()) await apiPost('/api/posts', { title: 'Product ' + (i + 1), status: 'published', featuredMediaId: mid(i + 1), fields: { price, buy_url: 'https://example.com/buy/' + (i + 1) }, blocks: [{ type: 'paragraph', text: 'Nice product.' }] });
const prod = await apiPost('/api/posts', { type: 'page', title: 'Products', status: 'published', template: 'products', blocks: [{ type: 'paragraph', text: 'Our products.' }] });
await go(base + prod.url); await sleep(500);
check('products grid shows price and buy link', await ev(`document.querySelectorAll('.products .card .price').length>=3 && !!document.querySelector('.products a.btn[href^="https://example.com/buy/"]')`));
await shot('14-products-grid');
await go(base + '/admin/#/pages/' + land.id); await waitFor(`document.querySelector('.editor-side select')`, 'editor'); await sleep(800);
check('editor shows the Template box and the custom fields panel', (await ev('document.body.innerText')).includes('Custom fields') && (await ev('document.body.innerText')).includes('Template'));
await shot('15-editor-template-fields');
await go(base + '/admin/#/appearance'); await sleep(800); await shot('16-appearance-theme-options');
await apiPost('/api/themes/activate', { id: 'bootstrap-starter' });
await go(base + '/'); await sleep(600);
check('bootstrap-starter renders a Bootstrap navbar', await ev(`getComputedStyle(document.querySelector('.navbar')).display==='flex'`));
await shot('17-bootstrap-starter');
await apiPost('/api/themes/activate', { id: 'landing' });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
await go(base + land.url); await sleep(500);
check('landing page has no horizontal scroll on a phone', await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
await shot('18-landing-mobile');
await go(base + prod.url); await sleep(400); await shot('19-products-mobile');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await apiPost('/api/themes/activate', { id: 'classic' });
// comments: the CMS-drawn form must be laid out in every theme, on desktop and phone
const cp = app.store.find('posts', (x) => x.type === 'post' && x.status === 'published');
app.store.insert('comments', { postId: cp.id, name: 'Sara Ali', email: 's@x.co', text: 'Looks good.\nSecond line.', status: 'approved', createdAt: new Date().toISOString() });
for (const th of ['classic', 'landing', 'bootstrap-starter']) {
  await apiPost('/api/themes/activate', { id: th });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 2, mobile: false });
  await go(base + '/post/' + cp.slug); await sleep(400);
  check('comments form is laid out on a phone (' + th + ')', await ev(`(()=>{const i=document.querySelector('.cms-input'), l=document.querySelector('.cms-field label');if(!i||!l)return false;const a=i.getBoundingClientRect(), b=l.getBoundingClientRect();return a.width>60 && b.bottom<=a.top+1})()`));
  check('no horizontal scroll with comments (' + th + ')', await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
  if (th === 'landing') await shot('20-comments-mobile');
}
await apiPost('/api/themes/activate', { id: 'landing' });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await go(base + '/post/' + cp.slug); await sleep(400);
check('comments render with the CMS layout on desktop', await ev(`!!document.querySelector('.cms-comments .cms-comment-list .cms-comment')`));
await shot('21-comments-desktop');
// mobile layout
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
await go(base + '/'); await shot('08-public-mobile');
await go(base + '/admin/#/posts'); await sleep(600); await shot('09-admin-mobile');
check('no JavaScript errors in the browser console', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5));
chrome.kill(); await app.close();
const failed = results.filter(([, ok]) => !ok).length;
console.log(`${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
