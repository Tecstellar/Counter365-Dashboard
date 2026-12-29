// Run: npx tsx src/lib/strandedResponses.test.ts
import assert from 'node:assert/strict';
import { findStranded } from './strandedResponses';

const at = '2026-12-28T10:00:00.000Z';
const row = (id: string, extra: object = {}) => ({ id, shop_id: 's1', created_at: at, notes: id, ...extra });
const run = (local: any[], server: any[] = []) =>
  findStranded(local, server, new Set(['s1']), Date.parse('2026-12-29T00:00:00Z')).map((r) => r.id);

assert.deepEqual(run([row('a')]), ['a']);
assert.deepEqual(run([row('a')], [row('a')]), [], 'same id');
assert.deepEqual(run([row('a')], [row('b', { created_at: '2026-12-28T10:00:00+00:00' })]), [], 'same save, new id');
assert.deepEqual(run([row('a'), row('a2', { notes: 'a' })]), ['a'], 'cached twice');
assert.deepEqual(run([row('a', { shop_id: 'test-shop' })]), [], 'shop not in roster');
assert.deepEqual(run([row('a', { created_at: '2026-12-30T00:00:00Z' })]), [], 'after cutoff');
console.log('ok');
