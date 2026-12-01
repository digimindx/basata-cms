// Reset a user's password from the command line (when nobody can log in). Stop Basata first.
// Usage: node scripts/reset-password.js you@example.com            (prints a new random password)
//        node scripts/reset-password.js you@example.com "my new long password"
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/lib/store.js';
import { makeDriver } from '../server/lib/db/drivers.js';
import { resolveConfig } from '../server/config.js';
import { hashPassword, checkPassword } from '../server/lib/auth.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Command line entry. @returns {Promise<void>} */
async function main() {
  const [email, given] = process.argv.slice(2);
  if (!email) { console.log('Usage: node scripts/reset-password.js EMAIL [NEW_PASSWORD]'); process.exit(1); }
  const dataDir = process.env.BASATA_DATA || path.join(ROOT, 'data');
  const cfg = resolveConfig(dataDir);
  if (!cfg) throw new Error('No Basata installation found in ' + dataDir);
  const store = await Store.open(makeDriver(cfg.db, dataDir));
  try {
    const u = store.find('users', (x) => x.email === email.trim().toLowerCase());
    if (!u) throw new Error('No user with that email');
    const pw = given || crypto.randomBytes(12).toString('base64url');
    if (given) { const bad = checkPassword(pw, u); if (bad) throw new Error(bad); }
    store.update('users', u.id, { passwordHash: hashPassword(pw), sv: (u.sv || 1) + 1, mfa: null });
    await store.flush();
    console.log(given ? 'Password changed.' : `Password changed. New password: ${pw}`);
  } finally { await store.close(); }
}

main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
