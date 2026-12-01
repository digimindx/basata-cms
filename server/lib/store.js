// The database used by the app. All content lives in memory for fast reads; every change is also saved
// through a driver (SQLite, PostgreSQL or a JSON file, see db/drivers.js) a moment later.
import { newId, nowIso } from './util.js';
import { TABLES, } from './db/columns.js';
import { MemoryDriver, emptyData } from './db/drivers.js';

const COLLECTIONS = Object.keys(TABLES);

/** Collections of documents that each have an `id`, plus settings and menus. */
export class Store {
  /**
   * Create a store around loaded data. Use Store.open() or Store.memory() instead of calling this directly.
   * @param {object} driver Where changes are saved.
   * @param {{collections:object, settings:object, menus:object}} loaded The data read from the driver.
   */
  constructor(driver, loaded) {
    this.driver = driver;
    this.timer = null;
    this.chain = Promise.resolve();
    this.dirty = new Map();
    this.dirtySettings = new Set();
    this.dirtyMenus = new Set();
    this.lastError = null;
    this.data = { settings: loaded.settings, menus: loaded.menus };
    for (const c of COLLECTIONS) this.data[c] = loaded.collections[c] || [];
    if (driver.attach) driver.attach(this);
  }

  /**
   * Open a driver, create its tables if needed and load everything.
   * @param {object} driver A driver from makeDriver().
   * @returns {Promise<Store>} The ready store.
   */
  static async open(driver) {
    await driver.init();
    return new Store(driver, await driver.loadAll());
  }

  /** @returns {Store} A store that keeps nothing on disk (tests). */
  static memory() {
    return new Store(new MemoryDriver(), emptyData());
  }

  /**
   * All documents of a collection (the live array, do not mutate directly).
   * @param {string} col Collection name.
   * @returns {Array<object>} The documents.
   */
  all(col) {
    return this.data[col];
  }

  /**
   * Find one document by id.
   * @param {string} col Collection name.
   * @param {string} id Document id.
   * @returns {object|undefined} The document or undefined.
   */
  get(col, id) {
    return this.data[col].find((d) => d.id === id);
  }

  /**
   * Find the first document matching a test.
   * @param {string} col Collection name.
   * @param {(doc:object)=>boolean} fn The test.
   * @returns {object|undefined} The document or undefined.
   */
  find(col, fn) {
    return this.data[col].find(fn);
  }

  /**
   * Add a document. An id and createdAt are added when missing.
   * @param {string} col Collection name.
   * @param {object} doc The document.
   * @returns {object} The stored document.
   */
  insert(col, doc) {
    const d = { id: newId(col[0] + '_'), createdAt: nowIso(), ...doc };
    this.data[col].push(d);
    this.touch(col, d);
    return d;
  }

  /**
   * Change fields of a document.
   * @param {string} col Collection name.
   * @param {string} id Document id.
   * @param {object} patch Fields to set.
   * @returns {object|undefined} The updated document, or undefined when not found.
   */
  update(col, id, patch) {
    const d = this.get(col, id);
    if (!d) return undefined;
    Object.assign(d, patch, { updatedAt: nowIso() });
    this.touch(col, d);
    return d;
  }

  /**
   * Delete a document.
   * @param {string} col Collection name.
   * @param {string} id Document id.
   * @returns {boolean} True when something was deleted.
   */
  remove(col, id) {
    const i = this.data[col].findIndex((d) => d.id === id);
    if (i < 0) return false;
    this.data[col].splice(i, 1);
    this.dirty.set(col + '\0' + id, { t: 'del', col, id });
    this.save();
    return true;
  }

  /**
   * Delete every document of a collection that passes a test.
   * @param {string} col Collection name.
   * @param {(doc:object)=>boolean} fn The test.
   * @returns {number} How many were deleted.
   */
  removeWhere(col, fn) {
    const gone = this.data[col].filter(fn);
    for (const d of gone) this.remove(col, d.id);
    return gone.length;
  }

  /**
   * Tell the store that a document was changed in place, so it is saved.
   * @param {string} col Collection name.
   * @param {object} doc The changed document.
   */
  touch(col, doc) {
    this.dirty.set(col + '\0' + doc.id, { t: 'put', col, doc });
    this.save();
  }

  /**
   * Read a site setting.
   * @param {string} key Setting name.
   * @param {*} [fallback] Value when not set.
   * @returns {*} The setting value.
   */
  setting(key, fallback) {
    return key in this.data.settings ? this.data.settings[key] : fallback;
  }

  /**
   * Change several settings at once.
   * @param {object} patch Settings to set.
   */
  setSettings(patch) {
    Object.assign(this.data.settings, patch);
    for (const k of Object.keys(patch)) this.dirtySettings.add(k);
    this.save();
  }

  /**
   * Replace a menu.
   * @param {string} name Menu name, for example "primary".
   * @param {object[]} items The menu items.
   */
  setMenu(name, items) {
    this.data.menus[name] = items;
    this.dirtyMenus.add(name);
    this.save();
  }

  /** Ask for a save soon (changes within 50 ms are written together). */
  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.flush(); }, 50);
    if (this.timer.unref) this.timer.unref();
  }

  /**
   * Save the pending changes now.
   * @returns {Promise<void>} Resolves when the driver has written them. A failed write is kept and retried on the next flush.
   */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ops = [...this.dirty.values()];
    for (const key of this.dirtySettings) ops.push({ t: 'setting', key, value: this.data.settings[key] });
    for (const name of this.dirtyMenus) ops.push({ t: 'menu', name, items: this.data.menus[name] });
    this.dirty = new Map();
    this.dirtySettings = new Set();
    this.dirtyMenus = new Set();
    this.chain = this.chain.then(async () => {
      if (!ops.length) return;
      try { await this.driver.write(ops); this.lastError = null; } catch (e) {
        this.lastError = e;
        console.error('database write failed, will retry:', e.message);
        for (const op of ops) {
          if (op.t === 'put' || op.t === 'del') { const k = op.col + '\0' + (op.doc ? op.doc.id : op.id); if (!this.dirty.has(k)) this.dirty.set(k, op); }
          else if (op.t === 'setting') this.dirtySettings.add(op.key); else this.dirtyMenus.add(op.name);
        }
        this.timer = setTimeout(() => { this.flush(); }, 2000);
        if (this.timer.unref) this.timer.unref();
      }
    });
    return this.chain;
  }

  /** Save everything pending, then close the driver. @returns {Promise<void>} */
  async close() {
    await this.flush();
    await this.chain;
    await this.driver.close();
  }
}
