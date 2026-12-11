// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileSafeName, formatBytes, isoDay, plural } from '../js/domain/format.js';

test('formatBytes picks a sensible unit', () => {
  assert.equal(formatBytes(512), '512 bytes');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(3.4 * 1024 * 1024), '3.4 MB');
  assert.equal(formatBytes(25 * 1024 * 1024), '25 MB');
});

test('isoDay is the UTC day', () => {
  assert.equal(isoDay(new Date('2026-12-11T15:00:00Z')), '2026-12-11');
});

test('plural', () => {
  assert.equal(plural(1, 'item'), '1 item');
  assert.equal(plural(0, 'item'), '0 items');
  assert.equal(plural(3, 'list'), '3 lists');
});

test('fileSafeName makes list names safe for file names', () => {
  assert.equal(fileSafeName('Food storage!'), 'food-storage');
  assert.equal(fileSafeName('Mom’s Jewelry & Watches'), 'mom-s-jewelry-watches');
  assert.equal(fileSafeName('Crème brûlée'), 'creme-brulee');
  assert.equal(fileSafeName('🍎🍎'), 'list');
  assert.ok(fileSafeName('a'.repeat(100)).length <= 40);
});
