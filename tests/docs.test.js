import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../scripts/gen-docs.js';

test('every function, class and method has a documentation comment', () => {
  const { missing, count } = build();
  assert.deepEqual(missing.map((m) => `${m.file}:${m.line} ${m.name}`), []);
  assert.ok(count > 200);
});
