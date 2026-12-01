// A small logic-less template language. Templates cannot run code: they can only print values the CMS passes in
// (always HTML-escaped unless the CMS marked the value as safe HTML), loop over lists, test values, include
// partials, ask for posts and print asset urls. No packages, no eval, no function calls.
//
//   {{ post.title }}                         print a value (escaped)
//   {% if post.image %}..{% else %}..{% endif %}     also: not x, a == "b", a != b, and, or
//   {% for p in posts %}..{% else %}..{% endfor %}   `loop.index`, `loop.first`, `loop.last`, `loop.length`
//   {% include "partials/header.html" %}
//   {% asset "css/main.css" %}               url of a file in the theme's assets folder
//   {% query posts page=page.id limit=8 as items %}   fetch posts, then loop over `items`
import { esc } from './util.js';

/** HTML that the CMS has already made safe (post bodies, forms). Only the CMS creates these. */
export class Safe {
  /** @param {string} html Trusted HTML. */
  constructor(html) { this.html = String(html); }

  /** @returns {string} The HTML. */
  toString() { return this.html; }
}

/**
 * Mark trusted HTML as safe.
 * @param {string} html HTML made by the CMS.
 * @returns {Safe} Wrapped value.
 */
export const safe = (html) => new Safe(html);

/** Error with the template name and line, shown to the site owner. */
export class TemplateError extends Error {}

const TOKEN = /\{\{\{[\s\S]*?\}\}\}|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const LIMITS = { depth: 8, steps: 200000, output: 5 * 1024 * 1024, queryLimit: 100 };

/**
 * Turn template text into a tree.
 * @param {string} src Template source.
 * @param {string} name File name, for error messages.
 * @returns {object[]} Nodes.
 */
export function parse(src, name = 'template') {
  const root = []; const stack = [{ nodes: root }];
  /** Line number of a character position. */
  const lineAt = (i) => src.slice(0, i).split('\n').length;
  /** Stop with an error that names the file and line. */
  const fail = (msg, i) => { throw new TemplateError(`${name}:${lineAt(i)}: ${msg}`); };
  /** The innermost open block. */
  const top = () => stack[stack.length - 1];
  let last = 0; let m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(src))) {
    if (m.index > last) top().nodes.push({ t: 'text', v: src.slice(last, m.index) });
    last = m.index + m[0].length;
    const tok = m[0];
    if (tok.startsWith('{{')) {
      const path = tok.replace(/^\{\{\{?|\}\}\}?$/g, '').trim();
      if (!/^[A-Za-z_][\w-]*(\.[\w-]+)*$/.test(path)) fail(`bad value "${path.slice(0, 40)}"`, m.index);
      top().nodes.push({ t: 'var', path, line: lineAt(m.index) });
      continue;
    }
    const body = tok.slice(2, -2).trim();
    const [word, ...restParts] = body.split(/\s+/); const rest = body.slice(word.length).trim();
    if (word === 'include' || word === 'asset') {
      const mm = /^"([^"]{1,120})"$/.exec(rest) || /^'([^']{1,120})'$/.exec(rest);
      if (!mm) fail(`${word} needs a file name in quotes`, m.index);
      top().nodes.push({ t: word, file: mm[1], line: lineAt(m.index) });
    } else if (word === 'for') {
      const mm = /^([A-Za-z_]\w*)\s+in\s+([A-Za-z_][\w-]*(?:\.[\w-]+)*)$/.exec(rest);
      if (!mm) fail('use: {% for item in list %}', m.index);
      const node = { t: 'for', v: mm[1], list: mm[2], body: [], other: [], line: lineAt(m.index) };
      top().nodes.push(node); stack.push({ nodes: node.body, node, kind: 'for' });
    } else if (word === 'if') {
      if (!rest) fail('if needs a condition', m.index);
      const node = { t: 'if', branches: [{ cond: rest, body: [] }], other: null, line: lineAt(m.index) };
      top().nodes.push(node); stack.push({ nodes: node.branches[0].body, node, kind: 'if' });
    } else if (word === 'elif' || word === 'else') {
      const f = top();
      if (word === 'elif' && f.kind === 'if') { const b = { cond: rest, body: [] }; f.node.branches.push(b); f.nodes = b.body; }
      else if (word === 'else' && f.kind === 'if') { f.node.other = []; f.nodes = f.node.other; }
      else if (word === 'else' && f.kind === 'for') { f.nodes = f.node.other; }
      else fail(`unexpected ${word}`, m.index);
    } else if (word === 'endif' || word === 'endfor') {
      const f = top();
      if (stack.length < 2 || f.kind !== (word === 'endif' ? 'if' : 'for')) fail(`unexpected ${word}`, m.index);
      stack.pop();
    } else if (word === 'query') {
      const mm = /^(posts|pages)((?:\s+[a-z]+=(?:"[^"]*"|[\w.-]+))*)\s+as\s+([A-Za-z_]\w*)$/.exec(rest);
      if (!mm) fail('use: {% query posts page=page.id limit=8 as items %}', m.index);
      const params = {};
      for (const p of mm[2].matchAll(/([a-z]+)=("[^"]*"|[\w.-]+)/g)) params[p[1]] = p[2];
      top().nodes.push({ t: 'query', kind: mm[1], params, as: mm[3], line: lineAt(m.index) });
    } else fail(`unknown tag "${word}"${restParts.length ? '' : ''}`, m.index);
  }
  if (last < src.length) top().nodes.push({ t: 'text', v: src.slice(last) });
  if (stack.length > 1) throw new TemplateError(`${name}: a {% ${stack[stack.length - 1].kind} %} is not closed`);
  return root;
}

/** Variable scopes: a small chain, so a loop variable never leaks out of its loop. */
class Scope {
  /**
   * @param {object} data Root data.
   * @param {Scope|null} parent Outer scope.
   */
  constructor(data, parent = null) { this.data = data; this.parent = parent; this.vars = Object.create(null); }

  /**
   * Find the first part of a path.
   * @param {string} key Name.
   * @returns {any} Value.
   */
  get(key) {
    for (let s = this; s; s = s.parent) {
      if (key in s.vars) return s.vars[key];
      if (s.data && Object.hasOwn(s.data, key)) return s.data[key];
    }
    return undefined;
  }
}

/**
 * Read a dotted path from the scope. Only own properties and array positions are readable.
 * @param {Scope} scope Where to look.
 * @param {string} path Like "post.field.price".
 * @returns {any} Value or undefined.
 */
function lookup(scope, path) {
  const parts = path.split('.');
  if (BAD_KEYS.has(parts[0])) return undefined;
  let cur = scope.get(parts[0]);
  for (const k of parts.slice(1)) {
    if (cur === null || cur === undefined || BAD_KEYS.has(k) || typeof cur !== 'object' || cur instanceof Safe) return undefined;
    if (Array.isArray(cur) && k === 'length') { cur = cur.length; continue; }
    cur = Object.hasOwn(cur, k) ? cur[k] : undefined;
  }
  return cur;
}

/**
 * Value of an operand: a quoted string, a number, or a path.
 * @param {string} s Operand text.
 * @param {Scope} scope Scope.
 * @returns {any} Value.
 */
function operand(s, scope) {
  s = s.trim();
  const q = /^"([^"]*)"$/.exec(s) || /^'([^']*)'$/.exec(s);
  if (q) return q[1];
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^[A-Za-z_][\w-]*(\.[\w-]+)*$/.test(s)) return lookup(scope, s);
  throw new TemplateError(`bad condition part "${s.slice(0, 40)}"`);
}

/**
 * Is a value "true" for if tests? Empty strings, empty lists, 0, null are false.
 * @param {any} v Value.
 * @returns {boolean} Truthiness.
 */
function truthy(v) {
  if (v instanceof Safe) return v.html.trim() !== '';
  if (Array.isArray(v)) return v.length > 0;
  return !!v;
}

/**
 * Evaluate an if condition: atoms joined by `or` / `and`, each atom `x`, `not x`, `a == b`, `a != b`.
 * @param {string} cond Condition text.
 * @param {Scope} scope Scope.
 * @returns {boolean} Result.
 */
function evalCond(cond, scope) {
  return cond.split(/\s+or\s+/).some((orPart) => orPart.split(/\s+and\s+/).every((atom) => {
    atom = atom.trim();
    let m;
    if ((m = /^(.+?)\s*(==|!=)\s*(.+)$/.exec(atom))) {
      const a = String(operand(m[1], scope) ?? ''); const b = String(operand(m[3], scope) ?? '');
      return m[2] === '==' ? a === b : a !== b;
    }
    if ((m = /^not\s+(.+)$/.exec(atom))) return !truthy(operand(m[1], scope));
    return truthy(operand(atom, scope));
  }));
}

/**
 * Print a value as text. HTML-escaped unless the CMS marked it safe.
 * @param {any} v Value.
 * @returns {string} Text for the page.
 */
function printValue(v) {
  if (v === undefined || v === null) return '';
  if (v instanceof Safe) return v.html;
  if (typeof v === 'object') return '';
  return esc(String(v));
}

/**
 * Render a parsed template.
 * @param {object[]} nodes Parsed tree.
 * @param {object} data Values the template may read.
 * @param {{load:(name:string)=>object[], asset:(name:string)=>string, query:(kind:string,params:object)=>object[]}} env Callbacks from the CMS.
 * @returns {string} HTML.
 */
export function render(nodes, data, env) {
  const state = { steps: 0, out: 0 };
  /** Render a node list in a scope. */
  const run = (list, scope, depth) => {
    let out = '';
    for (const n of list) {
      if (++state.steps > LIMITS.steps) throw new TemplateError('The template is too large or loops too much');
      let piece = '';
      if (n.t === 'text') piece = n.v;
      else if (n.t === 'var') piece = printValue(lookup(scope, n.path));
      else if (n.t === 'asset') piece = esc(env.asset(n.file));
      else if (n.t === 'include') {
        if (depth >= LIMITS.depth) throw new TemplateError(`includes are nested too deep at line ${n.line}`);
        piece = run(env.load(n.file), scope, depth + 1);
      } else if (n.t === 'if') {
        const b = n.branches.find((x) => evalCond(x.cond, scope));
        piece = b ? run(b.body, scope, depth) : (n.other ? run(n.other, scope, depth) : '');
      } else if (n.t === 'for') {
        const items = lookup(scope, n.list);
        if (!Array.isArray(items) || !items.length) piece = run(n.other, scope, depth);
        else {
          for (let i = 0; i < items.length; i++) {
            const inner = new Scope(null, scope);
            inner.vars[n.v] = items[i];
            inner.vars.loop = { index: i + 1, first: i === 0, last: i === items.length - 1, length: items.length };
            piece += run(n.body, inner, depth);
          }
        }
      } else if (n.t === 'query') {
        const params = {};
        for (const [k, raw] of Object.entries(n.params)) params[k] = operand(raw, scope);
        params.limit = Math.min(Math.max(parseInt(params.limit, 10) || 10, 1), LIMITS.queryLimit);
        scope.vars[n.as] = env.query(n.kind, params);
      }
      state.out += piece.length;
      if (state.out > LIMITS.output) throw new TemplateError('The page is too big');
      out += piece;
    }
    return out;
  };
  return run(nodes, new Scope(data), 0);
}
