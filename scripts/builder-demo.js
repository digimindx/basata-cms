// Generate a theme from the fixed demo model, without the admin UI. Prints what was written.
// Usage: node scripts/builder-demo.js [target-dir]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalize } from '../server/lib/builder/model.js';
import { generate } from '../server/lib/builder/generate.js';
import { saveTheme, versions } from '../server/lib/builder/writer.js';
import { DEMO_MODEL } from '../server/lib/builder/demo.js';

const themesDir = process.argv[2] || path.join(os.tmpdir(), 'builder-demo-themes');
const dataDir = path.join(os.tmpdir(), 'builder-demo-data');
fs.mkdirSync(themesDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });
const model = normalize(DEMO_MODEL);
const files = generate(model);
const out = saveTheme({ themesDir, dataDir, model, files });
console.log('theme:', out.slug, 'in', path.join(themesDir, out.slug));
for (const [rel, content] of Object.entries(files)) console.log(String(content.length).padStart(7), rel);
console.log('\n--- templates/single.html ---');
console.log(files['templates/single.html']);
console.log('--- templates/partials/header.html ---');
console.log(files['templates/partials/header.html']);
console.log('--- theme.json ---');
console.log(files['theme.json']);
const second = saveTheme({ themesDir, dataDir, model, files });
console.log('second save kept a version:', second.version, 'total versions:', versions(dataDir, out.slug).length);
