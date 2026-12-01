// Packs the whole project into ONE self-extracting file: node basata-installer.mjs [folder]
// Handy when a chat app refuses .zip files. The output has no dependencies (only built-in node modules).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['data', 'node_modules', '.git']);

/**
 * Collect every project file (except data, node_modules and .git) as {path: base64 content}.
 * @param {string} dir Folder to walk.
 * @param {Record<string,string>} out Result map, filled in place.
 * @returns {Record<string,string>} The same map.
 */
function collect(dir, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) collect(full, out);
    else out[path.relative(ROOT, full).split(path.sep).join('/')] = fs.readFileSync(full).toString('base64');
  }
  return out;
}

const payload = zlib.gzipSync(JSON.stringify(collect(ROOT))).toString('base64');
const lines = payload.match(/.{1,100}/g).join('\n');
const out = process.argv[2] || path.join(ROOT, 'basata-installer.mjs');
fs.writeFileSync(out, `// Basata CMS self-extracting installer. Run:  node basata-installer.mjs [target-folder]
// It creates the folder (default "basata-cms") with the whole project. Then: cd basata-cms && node server/index.js
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const target = path.resolve(process.argv[2] || 'basata-cms');
const DATA = \`
${lines}
\`;
const files = JSON.parse(zlib.gunzipSync(Buffer.from(DATA.replace(/\\s+/g, ''), 'base64')).toString('utf8'));
for (const [rel, b64] of Object.entries(files)) {
  const dest = path.join(target, rel);
  if (!dest.startsWith(target + path.sep)) throw new Error('bad path ' + rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
  if (rel === 'start.sh') fs.chmodSync(dest, 0o755);
}
console.log('Done: ' + Object.keys(files).length + ' files written to ' + target);
console.log('Next:  cd ' + path.basename(target) + '  &&  node server/index.js');
`);
console.log('wrote', out, fs.statSync(out).size, 'bytes');
