// The tutorial plugin and theme in examples/ must really work, because the docs tell people to copy them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CmsApp } from '../server/app.js';
import { start, setupAdmin, client } from './helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('examples: copy plugin-hello-box and theme-ocean into a project, switch them on, and they work', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-'));
  fs.cpSync(ROOT, root, { recursive: true, filter: (s) => !/node_modules|[\\/]data|[\\/]\.git/.test(s) });
  fs.cpSync(path.join(root, 'examples/plugin-hello-box'), path.join(root, 'plugins/hello-box'), { recursive: true });
  fs.cpSync(path.join(root, 'examples/theme-ocean'), path.join(root, 'themes/ocean'), { recursive: true });
  const app = await new CmsApp({ dataDir: null, rootDir: root }).init();
  const port = await app.listen(0);
  const srv = { app, base: `http://127.0.0.1:${port}`, client: () => client(`http://127.0.0.1:${port}`) };
  const admin = await setupAdmin(srv);
  assert.equal((await admin.post('/api/plugins/hello-box/toggle', { active: true })).status, 200);
  assert.equal((await admin.post('/api/themes/activate', { id: 'ocean' })).status, 200);
  const p = await admin.post('/api/posts', { title: 'Hi', status: 'published', blocks: [{ type: 'paragraph', text: '[hello name="Sara"]' }] });
  const page = await client(srv.base).get('/post/hi');
  assert.match(page.text, /Hello, Sara!/);
  assert.match(page.text, /Thanks for reading/);
  assert.match(page.text, /theme\/ocean\/style\.css/);
  assert.match((await client(srv.base).get('/nope')).text, /sailed away/);
  assert.equal((await client(srv.base).get('/p/hello-box/visit')).json.visits, 1);
  assert.equal((await client(srv.base).get('/p/hello-box/visit')).json.visits, 2);
  assert.ok(p.status === 201);
  await app.close();
});
