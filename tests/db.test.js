// Database drivers: the same checks run against the JSON file, SQLite and (when BASATA_TEST_PG_URL is set) PostgreSQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/lib/store.js';
import { makeDriver } from '../server/lib/db/drivers.js';
import { parsePgUrl } from '../server/lib/db/pgclient.js';
import { pgUrlFromFields } from '../server/install.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbt-'));
const cases = [['json', { driver: 'json', file: 'db.json' }], ['sqlite', { driver: 'sqlite', file: 'test.sqlite' }]];
if (process.env.BASATA_TEST_PG_URL) cases.push(['postgres', { driver: 'postgres', url: process.env.BASATA_TEST_PG_URL }]);

for (const [name, cfg] of cases) {
  test(`${name}: insert, update, remove, settings, menus survive a restart`, async () => {
    const s = await Store.open(makeDriver(cfg, dir));
    const d = s.insert('posts', { title: 'a', type: 'post', slug: 'a-' + name, status: 'published', blocks: [{ type: 'paragraph', text: 'مرحبا "quotes" \' $1 \\ ✓' }] });
    const gone = s.insert('comments', { postId: d.id, text: 'x', status: 'approved' });
    s.update('posts', d.id, { title: 'b' });
    s.setSettings({ x: 1, nested: { a: [1, 2] }, nothing: null });
    s.setMenu('primary', [{ label: 'Home', url: '/' }]);
    s.remove('comments', gone.id);
    await s.close();
    const s2 = await Store.open(makeDriver(cfg, dir));
    assert.equal(s2.get('posts', d.id).title, 'b');
    assert.equal(s2.get('posts', d.id).blocks[0].text, 'مرحبا "quotes" \' $1 \\ ✓');
    assert.equal(s2.get('comments', gone.id), undefined);
    assert.equal(s2.setting('x'), 1);
    assert.deepEqual(s2.setting('nested'), { a: [1, 2] });
    assert.equal(s2.setting('nothing'), null);
    assert.deepEqual(s2.data.menus.primary, [{ label: 'Home', url: '/' }]);
    assert.ok(s2.remove('posts', d.id));
    assert.ok(!s2.remove('posts', 'nope'));
    await s2.close();
    const s3 = await Store.open(makeDriver(cfg, dir));
    assert.equal(s3.all('posts').length, 0);
    await s3.close();
  });
}

test('sqlite: real columns are filled for SQL users', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const s = await Store.open(makeDriver({ driver: 'sqlite', file: 'cols.sqlite' }, dir));
  s.insert('posts', { type: 'page', slug: 'about', status: 'published', title: 't' });
  await s.close();
  const db = new DatabaseSync(path.join(dir, 'cols.sqlite'));
  const row = db.prepare('select type, slug, status from basata_posts').get();
  assert.deepEqual({ ...row }, { type: 'page', slug: 'about', status: 'published' });
  db.close();
});

test('sqlite: a failed write is kept and retried', async () => {
  const s = await Store.open(makeDriver({ driver: 'sqlite', file: 'retry.sqlite' }, dir));
  const real = s.driver.write.bind(s.driver);
  let fail = true;
  s.driver.write = async (ops) => { if (fail) { fail = false; throw new Error('disk full'); } return real(ops); };
  const orig = console.error; console.error = () => {};
  s.insert('media', { name: 'x' });
  await s.flush();
  assert.ok(s.lastError);
  await s.flush();
  console.error = orig;
  assert.equal(s.lastError, null);
  await s.close();
  const s2 = await Store.open(makeDriver({ driver: 'sqlite', file: 'retry.sqlite' }, dir));
  assert.equal(s2.all('media').length, 1);
  await s2.close();
});

test('postgres url parsing and wizard url building', () => {
  const c = parsePgUrl('postgres://us%40er:p%3Ass@db.example.com:6543/my%20db?sslmode=require');
  assert.deepEqual(c, { host: 'db.example.com', port: 6543, user: 'us@er', password: 'p:ss', database: 'my db', sslmode: 'require' });
  assert.throws(() => parsePgUrl('mysql://x/y'));
  assert.throws(() => parsePgUrl('postgres://x@h/'));
  const u = pgUrlFromFields({ host: 'localhost', port: 5432, database: 'cms', user: 'a b', password: 'x/y@z', sslmode: 'disable' });
  assert.deepEqual(parsePgUrl(u), { host: 'localhost', port: 5432, user: 'a b', password: 'x/y@z', database: 'cms', sslmode: 'disable' });
  assert.throws(() => pgUrlFromFields({ host: 'bad host;', database: 'x' }));
});
