// Builds docs/TECHNICAL-REFERENCE.md from the JSDoc comments in the source, so the reference always matches the code.
// Usage: node scripts/gen-docs.js           (writes the file)
//        node scripts/gen-docs.js --check   (exit code 1 and a list when a function has no comment; used by the tests)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['server', 'themes', 'plugins', 'admin/js', 'scripts'];
const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'else']);

/**
 * List all .js source files in the documented folders (vendor code is skipped).
 * @returns {string[]} Paths relative to the project root, sorted.
 */
export function sourceFiles() {
  const out = [];
  /** Walk a folder recursively and collect .js files. */
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith('.js')) out.push(rel);
    }
  };
  for (const d of DIRS) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  return out.sort();
}

/**
 * Does this source line declare a function, class or method?
 * @param {string} line One line of code.
 * @returns {string|null} The declared name, or null when the line is not a declaration.
 */
export function declaredName(line) {
  let m = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/.exec(line);
  if (m) return m[1];
  m = /^\s*(?:export\s+)?class\s+(\w+)/.exec(line);
  if (m) return 'class ' + m[1];
  m = /^\s+(?:static\s+)?(?:async\s+)?(?:get\s+)?([A-Za-z_]\w*)\([^)]*\)\s*\{/.exec(line);
  if (m && !KEYWORDS.has(m[1])) return m[1];
  m = /^\s*(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/.exec(line);
  if (m) return m[1];
  m = /^\s+(\w+):\s*(?:async\s*)?\([^)]*\)\s*=>/.exec(line);
  if (m) return m[1];
  return null;
}

/**
 * Parse one file into documented items and a list of declarations that have no comment.
 * @param {string} rel File path relative to the root.
 * @returns {{items:Array<{name:string,line:number,sig:string,doc:string}>, missing:Array<{name:string,line:number}>, header:string}} Parsed file.
 */
export function parseFile(rel) {
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
  const items = [];
  const missing = [];
  const header = lines[0].startsWith('//') ? lines[0].replace(/^\/\/\s*/, '') : '';
  for (let i = 0; i < lines.length; i++) {
    const name = declaredName(lines[i]);
    if (!name) continue;
    // Walk up over blank lines to find the end of a JSDoc comment.
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === '') j--;
    if (j < 0 || !lines[j].trim().endsWith('*/')) {
      // Single-line arrow helpers declared inside other functions are exempt when indented deeper than 4 spaces.
      if (/^\s{5,}/.test(lines[i]) && !/^\s+(async\s+)?function/.test(lines[i])) continue;
      missing.push({ name, line: i + 1 });
      continue;
    }
    let k = j;
    while (k >= 0 && !lines[k].includes('/**')) k--;
    const block = lines.slice(k, j + 1).map((l) => l.replace(/^\s*\/?\*+\/?\s?/, '').replace(/\*\/\s*$/, '')).filter((l, idx, a) => !(l === '' && (idx === 0 || idx === a.length - 1)));
    items.push({ name, line: i + 1, sig: lines[i].trim().replace(/\s*\{\s*$/, ''), doc: block.join('\n') });
  }
  return { items, missing, header };
}

/**
 * Turn the JSDoc text of one item into markdown (description, parameter list, return value).
 * @param {string} doc Raw comment text without the stars.
 * @returns {string} Markdown.
 */
export function docToMarkdown(doc) {
  const desc = [];
  const params = [];
  let ret = '';
  for (const l of doc.split('\n')) {
    let m;
    if ((m = /^@param\s+(?:\{([^}]*)\}\s+)?(\[?[\w.]+\]?)\s*-?\s*(.*)$/.exec(l))) params.push(`- \`${m[2]}\`${m[1] ? ` (\`${m[1]}\`)` : ''}: ${m[3]}`);
    else if ((m = /^@returns?\s+(?:\{([^}]*)\}\s+)?(.*)$/.exec(l))) ret = `${m[1] ? `\`${m[1]}\`. ` : ''}${m[2]}`;
    else if ((m = /^@throws\s+(?:\{([^}]*)\}\s+)?(.*)$/.exec(l))) ret += `\n  Throws: ${m[2]}`;
    else if (!l.startsWith('@')) desc.push(l);
  }
  return [desc.join(' ').trim(), params.length ? '\n**Parameters**\n\n' + params.join('\n') : '', ret ? `\n**Returns:** ${ret}` : ''].filter(Boolean).join('\n');
}

/**
 * Find every HTTP route in the source (API, public site) with the permission it needs.
 * @returns {Array<{method:string,path:string,needs:string,file:string}>} Routes.
 */
export function routeTable() {
  const rows = [];
  for (const rel of ['server/api.js', 'server/site.js', 'server/install.js']) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of text.matchAll(/this\.route\(r,\s*'(\w+)',\s*'([^']+)',\s*(null|'[\w]+')/g)) rows.push({ method: m[1], path: m[2], needs: m[3] === 'null' ? 'any logged-in user' : m[3].replace(/'/g, ''), file: rel });
    for (const m of text.matchAll(/\br\.add\('(\w+)',\s*'([^']+)'/g)) rows.push({ method: m[1], path: m[2], needs: rel === 'server/site.js' ? 'public' : rel === 'server/install.js' ? 'install token (only before installation)' : (/^\/api\/(auth\/login|auth\/logout|public)/.test(m[2]) ? 'public' : 'any logged-in user'), file: rel });
  }
  return rows;
}

/**
 * Build the whole reference document.
 * @returns {{markdown:string, missing:Array<{file:string,name:string,line:number}>, count:number}} The text, undocumented items and the number of documented items.
 */
export function build() {
  const missingAll = [];
  let count = 0;
  const parts = [];
  for (const rel of sourceFiles()) {
    const { items, missing, header } = parseFile(rel);
    for (const m of missing) missingAll.push({ file: rel, ...m });
    if (!items.length) continue;
    count += items.length;
    parts.push(`### \`${rel}\`\n\n${header ? `_${header}_\n\n` : ''}` + items.map((it) => `#### \`${it.name}\`  <sub>line ${it.line}</sub>\n\n\`${it.sig}\`\n\n${docToMarkdown(it.doc)}\n`).join('\n'));
  }
  const routes = routeTable();
  const table = '| Method | Path | Permission needed | Defined in |\n|---|---|---|---|\n' + routes.map((r) => `| ${r.method} | \`${r.path}\` | ${r.needs} | \`${r.file}\` |`).join('\n');
  return { markdown: `\n## Part C. Generated reference (every class, function and method)\n\nThis part is generated from the comments in the source code by \`npm run docs\`. It lists ${count} items. If you change the code, change its comment and run the command again.\n\n### HTTP routes\n\n${table}\n\n## Source files\n\n${parts.join('\n')}`, missing: missingAll, count };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { markdown, missing, count } = build();
  if (process.argv.includes('--check')) {
    for (const m of missing) console.log(`undocumented: ${m.file}:${m.line} ${m.name}`);
    process.exit(missing.length ? 1 : 0);
  }
  const head = fs.readFileSync(path.join(ROOT, 'docs/technical-intro.md'), 'utf8');
  fs.writeFileSync(path.join(ROOT, 'docs/TECHNICAL.md'), head + markdown);
  console.log(`docs/TECHNICAL.md written: ${count} documented items, ${missing.length} undocumented`);
  for (const m of missing) console.log(`  missing: ${m.file}:${m.line} ${m.name}`);
}
