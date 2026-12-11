// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distinctValues, filterItems, isSortKey, sortItems, summarize, totalValueCents } from '../js/domain/catalog.js';
import { makeItem } from './fixtures.js';

const items = [
  makeItem({ name: 'Cordless drill', category: 'Tools', location: 'Garage', brand: 'DeWalt', serial: 'DW-123', valueCents: 15000 }, { at: '2026-03-01T00:00:00Z' }),
  makeItem({ name: 'Stand mixer', category: 'Kitchen', location: 'kitchen', valueCents: 30000 }, { at: '2026-01-01T00:00:00Z' }),
  makeItem({ name: 'Box 10', category: 'tools', quantity: 4, valueCents: 1000 }, { at: '2026-02-01T00:00:00Z' }),
  makeItem({ name: 'Box 2', location: 'Attic', notes: 'Old photo albums' }, { at: '2026-04-01T00:00:00Z' }),
];

test('totalValueCents multiplies by quantity', () => {
  assert.equal(totalValueCents(items[2]), 4000);
  assert.equal(totalValueCents(items[3]), null);
});

test('search matches every word across fields, ignoring case', () => {
  const names = (/** @type {string} */ query) => filterItems(items, { query, category: '', location: '' }).map((item) => item.name);
  assert.deepEqual(names('dewalt'), ['Cordless drill']);
  assert.deepEqual(names('dw-123'), ['Cordless drill']);
  assert.deepEqual(names('ALBUMS attic'), ['Box 2']);
  assert.deepEqual(names('box garage'), []);
  assert.equal(names('   ').length, items.length);
});

test('category and location filters ignore case', () => {
  assert.deepEqual(filterItems(items, { query: '', category: 'TOOLS', location: '' }).map((item) => item.name), ['Cordless drill', 'Box 10']);
  assert.deepEqual(filterItems(items, { query: '', category: '', location: 'Kitchen' }).map((item) => item.name), ['Stand mixer']);
});

test('sortItems orders by each key without changing the input', () => {
  const before = items.map((item) => item.name);
  assert.deepEqual(sortItems(items, 'name').map((item) => item.name), ['Box 2', 'Box 10', 'Cordless drill', 'Stand mixer']);
  assert.deepEqual(sortItems(items, 'newest').map((item) => item.name), ['Box 2', 'Cordless drill', 'Box 10', 'Stand mixer']);
  assert.deepEqual(sortItems(items, 'value').map((item) => item.name), ['Stand mixer', 'Cordless drill', 'Box 10', 'Box 2']);
  assert.deepEqual(sortItems(items, 'location').map((item) => item.name), ['Box 2', 'Cordless drill', 'Stand mixer', 'Box 10']);
  assert.deepEqual(items.map((item) => item.name), before);
});

test('isSortKey knows the options', () => {
  assert.equal(isSortKey('value'), true);
  assert.equal(isSortKey('price'), false);
  assert.equal(isSortKey(null), false);
});

test('summarize totals value and counts unvalued items', () => {
  assert.deepEqual(summarize(items), { entries: 4, units: 7, totalCents: 49000, unvalued: 1 });
  assert.deepEqual(summarize([]), { entries: 0, units: 0, totalCents: 0, unvalued: 0 });
});

test('distinctValues dedupes ignoring case and sorts', () => {
  assert.deepEqual(distinctValues(items, 'category'), ['Kitchen', 'Tools']);
  assert.deepEqual(distinctValues(items, 'location'), ['Attic', 'Garage', 'kitchen']);
});
