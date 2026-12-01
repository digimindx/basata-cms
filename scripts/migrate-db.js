// Copy all data from one storage to another, for example from the old db.json to SQLite, or from SQLite to PostgreSQL.
// Usage:
//   node scripts/migrate-db.js --from json --to sqlite
//   node scripts/migrate-db.js --from sqlite --to postgres --to-url postgres://user:pass@host:5432/dbname
// Options: --from/--to json|sqlite|postgres, --from-file/--to-file (file names inside data/), --from-url/--to-url (postgres).
// The target must be empty. When it finishes, data/config.json is updated only if you pass --switch.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/lib/store.js';
import { makeDriver } from '../server/lib/db/drivers.js';
import { TABLES } from '../server/lib/db/columns.js';
import { saveConfig } from '../server/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Read command line options like --from json into an object.
 * @param {string[]} argv The arguments.
 * @returns {Record<string,string|boolean>} The options.
 */
export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; }
  return o;
}

/**
 * Copy everything from the source database into an empty target database.
 * @param {object} from Source settings {driver, file|url}.
 * @param {object} to Target settings.
 * @param {string} dataDir The data folder.
 * @returns {Promise<Record<string,number>>} How many documents were copied per collection.
 */
export async function migrate(from, to, dataDir) {
  const src = await Store.open(makeDriver(from, dataDir));
  const dst = await Store.open(makeDriver(to, dataDir));
  try {
    if (dst.all('users').length || dst.all('posts').length) throw new Error('The target database is not empty. Use a new file or an empty database.');
    const counts = {};
    for (const c of Object.keys(TABLES)) { for (const d of src.all(c)) dst.touch(c, d); counts[c] = src.all(c).length; }
    dst.setSettings(src.data.settings);
    for (const [name, items] of Object.entries(src.data.menus)) dst.setMenu(name, items);
    await dst.flush();
    if (dst.lastError) throw dst.lastError;
    return counts;
  } finally { await src.close(); await dst.close(); }
}

/** Command line entry. @returns {Promise<void>} */
async function main() {
  const o = parseArgs(process.argv.slice(2));
  const dataDir = path.resolve(ROOT, String(o.data || 'data'));
  /** Build the settings of one side (from or to) out of the options. */
  const side = (p, def) => ({ driver: o[p], file: o[p + '-file'] || def, url: o[p + '-url'] || process.env.BASATA_DB_URL });
  if (!o.from || !o.to) { console.log('Usage: node scripts/migrate-db.js --from json|sqlite|postgres --to json|sqlite|postgres [--from-file F] [--to-file F] [--from-url U] [--to-url U] [--switch]'); process.exit(1); }
  const from = side('from', o.from === 'json' ? 'db.json' : 'basata.sqlite');
  const to = side('to', o.to === 'json' ? 'db.json' : 'basata.sqlite');
  const counts = await migrate(from, to, dataDir);
  console.log('Copied:', counts);
  if (o.switch) {
    saveConfig(dataDir, { db: to.driver === 'postgres' ? { driver: 'postgres', url: to.url } : { driver: to.driver, file: to.file }, installedAt: new Date().toISOString(), version: 2 });
    console.log('data/config.json now points to the new database. Restart Basata.');
  } else console.log('Done. Add --switch to make Basata use the new database, or edit data/config.json yourself.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
