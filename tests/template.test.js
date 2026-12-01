// The logic-less template engine: escaping, loops, conditions, limits and safety.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, render, safe, TemplateError } from '../server/lib/template.js';

const env = { load: (n) => parse('[inc {{ x }}]', n), asset: (n) => '/a/' + n, query: (k, p) => Array.from({ length: p.limit }, (_, i) => ({ t: k + i })) };
const t = (src, d = {}, e = env) => render(parse(src, 'test.html'), d, e);

test('values are escaped; only Safe values from the CMS print raw', () => {
  assert.equal(t('{{ x }}', { x: '<b>"&\'' }), '&lt;b&gt;&quot;&amp;&#39;');
  assert.equal(t('{{ h }}', { h: safe('<i>ok</i>') }), '<i>ok</i>');
  assert.equal(t('{{ h }}', { h: { __safe: true, html: '<u>' } }).includes('<u>'), false);
});

test('for, else, loop values and if/elif/else', () => {
  assert.equal(t('{% for p in l %}{{ loop.index }}{{ p.n }}{% if loop.last %}!{% endif %},{% else %}none{% endfor %}', { l: [{ n: 'a' }, { n: 'b' }] }), '1a,2b!,');
  assert.equal(t('{% for p in l %}x{% else %}none{% endfor %}', { l: [] }), 'none');
  assert.equal(t('{% if a == "1" and not b %}Y{% elif c %}C{% else %}N{% endif %}', { a: 1, b: 0 }), 'Y');
  assert.equal(t('{% if a == "1" and not b %}Y{% elif c %}C{% else %}N{% endif %}', { a: 2, c: 'z' }), 'C');
});

test('include, asset and query tags; query is capped at 100', () => {
  assert.equal(t('{% include "partials/h.html" %}{% asset "css/m.css" %}', { x: 'X' }), '[inc X]/a/css/m.css');
  assert.equal(t('{% query posts limit=500 as items %}{{ items.length }}', {}), '100');
});

test('prototype keys and inherited properties are not reachable', () => {
  assert.equal(t('{{ constructor }}{{ a.__proto__ }}{{ a.constructor.name }}{{ toString }}', { a: {} }), '');
});

test('errors name the file and line', () => {
  assert.throws(() => parse('{% for x in y %}', 'a.html'), TemplateError);
  assert.throws(() => parse('a\n{{ foo( }}', 'a.html'), /a\.html:2/);
  assert.throws(() => render(parse('{% include "x.html" %}'), {}, { load: () => parse('{% include "x.html" %}'), asset() {}, query() {} }), TemplateError);
});
