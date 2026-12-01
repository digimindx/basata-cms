// Storage drivers. A driver saves and loads the CMS data; the Store (store.js) keeps working copies in memory.
// Every driver offers: init(), loadAll(), write(ops), close(), describe().
// An op is one of: {t:'put',col,doc} {t:'del',col,id} {t:'setting',key,value} {t:'menu',name,items}.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TABLES, upsertFor } from './columns.js';
import { PgClient } from './pgclient.js';

const SQL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'sql');
export const SCHEMA_VERSION = 1;

/** An empty data set in the shape loadAll() returns. @returns {{collections:Record<string,object[]>, settings:object, menus:object}} Empty data. */
export function emptyData() {
  return { collections: Object.fromEntries(Object.keys(TABLES).map((c) => [c, []])), settings: {}, menus: {} };
}

/** Keeps nothing on disk. Used by the tests. */
export class MemoryDriver {
  /** Nothing to prepare. @returns {Promise<void>} */
  async init() {}
  /** @returns {Promise<object>} Always empty data. */
  async loadAll() { return emptyData(); }
  /** Ignore the writes. @returns {Promise<void>} */
  async write() {}
  /** Nothing to close. @returns {Promise<void>} */
  async close() {}
  /** @returns {string} Short name for logs. */
  describe() { return 'memory'; }
}

/** The version 1 storage: one db.json file, rewritten completely on every save. Kept so old sites keep working. */
export class JsonDriver {
  /** @param {{file:string}} opt Path of db.json. */
  constructor(opt) { this.file = opt.file; this.store = null; }

  /** Remember the store whose data is written. @param {object} store The Store. */
  attach(store) { this.store = store; }

  /** Create the folder. @returns {Promise<void>} */
  async init() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); }

  /** Read db.json when it exists. @returns {Promise<object>} The data. */
  async loadAll() {
    const out = emptyData();
    if (!fs.existsSync(this.file)) return out;
    const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    for (const c of Object.keys(TABLES)) out.collections[c] = j[c] || [];
    out.settings = j.settings || {};
    out.menus = j.menus || {};
    this._backup();
    return out;
  }

  /** Keep one copy of the file from each start in backups/ (last 10 kept). */
  _backup() {
    try {
      const dir = path.join(path.dirname(this.file), 'backups');
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(this.file, path.join(dir, `db-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
      const files = fs.readdirSync(dir).sort();
      for (const f of files.slice(0, Math.max(0, files.length - 10))) fs.unlinkSync(path.join(dir, f));
    } catch (e) { console.error('backup failed:', e.message); }
  }

  /** Write the whole database atomically (temp file, then rename). @returns {Promise<void>} */
  async write() {
    const s = this.store;
    const data = { settings: s.data.settings, menus: s.data.menus };
    for (const c of Object.keys(TABLES)) data[c] = s.data[c];
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, this.file);
  }

  /** Nothing to close. @returns {Promise<void>} */
  async close() {}
  /** @returns {string} Short name for logs. */
  describe() { return 'json file ' + this.file; }
}

/** SQLite through the sqlite module that ships inside Node (no npm package). One file, no server to install. */
export class SqliteDriver {
  /** @param {{file:string}} opt Path of the database file. */
  constructor(opt) { this.file = opt.file; this.db = null; }

  /** Open the file and create the tables when they are missing. @returns {Promise<void>} */
  async init() {
    let mod;
    try { mod = await import('node:sqlite'); } catch { throw new Error('This Node.js has no built-in SQLite. Use Node 22.13 or newer, or choose PostgreSQL.'); }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.db = new mod.DatabaseSync(this.file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
    this.db.exec(fs.readFileSync(path.join(SQL_DIR, 'sqlite.sql'), 'utf8'));
    this.db.prepare("INSERT INTO basata_meta (key, value) VALUES ('schema_version', ?) ON CONFLICT (key) DO NOTHING").run(String(SCHEMA_VERSION));
    try { fs.chmodSync(this.file, 0o600); } catch { /* not supported on this system */ }
  }

  /** Read every table. @returns {Promise<object>} The data. */
  async loadAll() {
    const out = emptyData();
    for (const [c, { table }] of Object.entries(TABLES)) out.collections[c] = this.db.prepare(`SELECT data FROM ${table} ORDER BY created_at, id`).all().map((r) => JSON.parse(r.data));
    for (const r of this.db.prepare('SELECT key, value FROM basata_settings').all()) out.settings[r.key] = JSON.parse(r.value);
    for (const r of this.db.prepare('SELECT name, items FROM basata_menus').all()) out.menus[r.name] = JSON.parse(r.items);
    return out;
  }

  /** Apply a list of changes in one transaction. @param {object[]} ops The changes. @returns {Promise<void>} */
  async write(ops) {
    const db = this.db;
    db.exec('BEGIN');
    try {
      for (const op of ops) {
        if (op.t === 'put') { const q = upsertFor(op.col, op.doc, () => '?'); db.prepare(q.sql).run(...q.params); }
        else if (op.t === 'del') db.prepare(`DELETE FROM ${TABLES[op.col].table} WHERE id = ?`).run(op.id);
        else if (op.t === 'setting') db.prepare('INSERT INTO basata_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(op.key, JSON.stringify(op.value ?? null));
        else if (op.t === 'menu') db.prepare('INSERT INTO basata_menus (name, items) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET items = excluded.items').run(op.name, JSON.stringify(op.items));
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  /** Close the file. @returns {Promise<void>} */
  async close() { if (this.db) { this.db.close(); this.db = null; } }
  /** @returns {string} Short name for logs. */
  describe() { return 'sqlite ' + this.file; }
  /** @returns {Promise<string>} SQLite version text. */
  async version() { return 'SQLite ' + this.db.prepare('select sqlite_version() v').get().v; }
}

/** PostgreSQL through our own small client (pgclient.js). For bigger sites, or when a database server already exists. */
export class PostgresDriver {
  /** @param {{url:string}} opt Connection url. */
  constructor(opt) { this.url = opt.url; this.client = new PgClient(opt.url); }

  /** Connect and create the tables when they are missing. @returns {Promise<void>} */
  async init() {
    await this.client.connect();
    await this.client.query(fs.readFileSync(path.join(SQL_DIR, 'postgres.sql'), 'utf8'));
    await this.client.query("INSERT INTO basata_meta (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO NOTHING", [String(SCHEMA_VERSION)]);
  }

  /** Read every table. @returns {Promise<object>} The data. */
  async loadAll() {
    const out = emptyData();
    for (const [c, { table }] of Object.entries(TABLES)) out.collections[c] = (await this.client.query(`SELECT data FROM ${table} ORDER BY created_at, id`, [])).map((r) => JSON.parse(r.data));
    for (const r of await this.client.query('SELECT key, value FROM basata_settings', [])) out.settings[r.key] = JSON.parse(r.value);
    for (const r of await this.client.query('SELECT name, items FROM basata_menus', [])) out.menus[r.name] = JSON.parse(r.items);
    return out;
  }

  /** Apply a list of changes in one transaction. @param {object[]} ops The changes. @returns {Promise<void>} */
  async write(ops) {
    const c = this.client;
    await c.query('BEGIN');
    try {
      for (const op of ops) {
        if (op.t === 'put') { const q = upsertFor(op.col, op.doc, (i) => '$' + i); await c.query(q.sql, q.params); }
        else if (op.t === 'del') await c.query(`DELETE FROM ${TABLES[op.col].table} WHERE id = $1`, [op.id]);
        else if (op.t === 'setting') await c.query('INSERT INTO basata_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [op.key, JSON.stringify(op.value ?? null)]);
        else if (op.t === 'menu') await c.query('INSERT INTO basata_menus (name, items) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET items = excluded.items', [op.name, JSON.stringify(op.items)]);
      }
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  }

  /** Close the connection. @returns {Promise<void>} */
  async close() { await this.client.close(); }
  /** @returns {string} Short name for logs, without the password. */
  describe() { const c = this.client.cfg; return `postgres ${c.user}@${c.host}:${c.port}/${c.database}`; }
  /** @returns {Promise<string>} PostgreSQL version text. */
  async version() { return 'PostgreSQL ' + this.client.serverVersion; }
}

/**
 * Create a driver from a saved or typed configuration.
 * @param {{driver:string, file?:string, url?:string}} db Settings: driver is "sqlite", "postgres" or "json".
 * @param {string} dataDir The data folder (relative sqlite files are placed inside it).
 * @returns {object} A driver (not yet initialised).
 */
export function makeDriver(db, dataDir) {
  if (db.driver === 'sqlite') return new SqliteDriver({ file: path.resolve(dataDir, db.file || 'basata.sqlite') });
  if (db.driver === 'postgres') return new PostgresDriver({ url: db.url });
  if (db.driver === 'json') return new JsonDriver({ file: path.resolve(dataDir, db.file || 'db.json') });
  throw new Error('Unknown database driver: ' + db.driver);
}
