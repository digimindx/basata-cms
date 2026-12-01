// Where the site is configured: data/config.json (written by the install wizard) or environment variables.
import fs from 'node:fs';
import path from 'node:path';

/**
 * Read the database choice from environment variables, if any.
 * BASATA_DB=sqlite|postgres, BASATA_DB_FILE (sqlite file name), BASATA_DB_URL (postgres url). DATABASE_URL also works for postgres.
 * @param {NodeJS.ProcessEnv} env The environment.
 * @returns {{driver:string, file?:string, url?:string}|null} The database settings, or null when the environment does not set them.
 */
export function dbFromEnv(env = process.env) {
  const url = env.BASATA_DB_URL || env.DATABASE_URL;
  const driver = env.BASATA_DB || (url ? 'postgres' : '');
  if (!driver) return null;
  if (driver === 'postgres') return { driver, url };
  if (driver === 'sqlite') return { driver, file: env.BASATA_DB_FILE || 'basata.sqlite' };
  throw new Error('BASATA_DB must be sqlite or postgres');
}

/**
 * Find out which database this installation uses.
 * Order: environment variables, then data/config.json, then an old data/db.json from Basata 1.x.
 * @param {string} dataDir The data folder.
 * @param {NodeJS.ProcessEnv} [env] The environment.
 * @returns {{db:{driver:string,file?:string,url?:string}, fromEnv?:boolean, legacy?:boolean}|null} The configuration, or null when Basata is not installed yet.
 */
export function resolveConfig(dataDir, env = process.env) {
  const fromEnv = dbFromEnv(env);
  const file = path.join(dataDir, 'config.json');
  if (fs.existsSync(file)) {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    return fromEnv ? { ...saved, db: fromEnv, fromEnv: true } : saved;
  }
  if (fs.existsSync(path.join(dataDir, 'db.json'))) return { db: { driver: 'json', file: 'db.json' }, legacy: true };
  return fromEnv ? { db: fromEnv, fromEnv: true } : null;
}

/**
 * Save the configuration. The file is private (mode 600) because it can hold a database password.
 * @param {string} dataDir The data folder.
 * @param {object} cfg What to save.
 */
export function saveConfig(dataDir, cfg) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'config.json');
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/**
 * Read how many reverse proxies stand in front of Basata.
 * @param {string|number|boolean|undefined} v The TRUST_PROXY value: 0 or empty = none, 1 or true = one proxy, 2 = two, and so on.
 * @returns {number} Number of trusted proxies.
 */
export function parseTrustProxy(v) {
  if (v === true || v === 'true') return 1;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 10 ? n : 0;
}
