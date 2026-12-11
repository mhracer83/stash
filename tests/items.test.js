// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createItem, isValidDate, normalizeItem, updateItem, validateFields } from '../js/domain/items.js';
import { BLANK_FIELDS, makeItem } from './fixtures.js';

test('validateFields accepts a name alone', () => {
  assert.deepEqual(validateFields({ ...BLANK_FIELDS, name: 'Drill' }), []);
});

test('validateFields explains each problem', () => {
  const problems = validateFields({ ...BLANK_FIELDS, name: '   ', quantity: 0, valueCents: Number.NaN, purchaseDate: '2026-02-31' });
  assert.equal(problems.length, 4);
  assert.match(problems[0], /name/);
  assert.match(problems[1], /Quantity/);
  assert.match(problems[2], /Value/);
  assert.match(problems[3], /date/);
});

test('validateFields rejects fractional quantities', () => {
  assert.equal(validateFields({ ...BLANK_FIELDS, name: 'Screws', quantity: 1.5 }).length, 1);
});

test('isValidDate checks the calendar', () => {
  assert.equal(isValidDate('2024-02-29'), true);
  assert.equal(isValidDate('2023-02-29'), false);
  assert.equal(isValidDate('2026-13-01'), false);
  assert.equal(isValidDate('12/11/2026'), false);
});

test('createItem tidies text and stamps times', () => {
  const item = createItem(
    { ...BLANK_FIELDS, name: '  Stand   mixer ', location: 'Kitchen\n', notes: '  Line one\nLine two  ', photoIds: ['a', 'a', 'b'] },
    'id-1',
    new Date('2026-12-11T10:00:00Z'),
  );
  assert.equal(item.id, 'id-1');
  assert.equal(item.name, 'Stand mixer');
  assert.equal(item.location, 'Kitchen');
  assert.equal(item.notes, 'Line one\nLine two');
  assert.deepEqual(item.photoIds, ['a', 'b']);
  assert.equal(item.createdAt, '2026-12-11T10:00:00.000Z');
  assert.equal(item.updatedAt, item.createdAt);
});

test('updateItem keeps id and creation time', () => {
  const item = makeItem({ name: 'Drill' });
  const updated = updateItem(item, { ...BLANK_FIELDS, name: 'Cordless drill', quantity: 2 }, new Date('2026-06-01T00:00:00Z'));
  assert.equal(updated.id, item.id);
  assert.equal(updated.createdAt, item.createdAt);
  assert.equal(updated.updatedAt, '2026-06-01T00:00:00.000Z');
  assert.equal(updated.name, 'Cordless drill');
  assert.equal(updated.quantity, 2);
});

test('normalizeItem round-trips a valid item', () => {
  const item = makeItem({ name: 'Bike', valueCents: 45000, purchaseDate: '2025-05-04', photoIds: ['p1'] });
  assert.deepEqual(normalizeItem(JSON.parse(JSON.stringify(item))), item);
});

test('normalizeItem rejects records without an id or name', () => {
  assert.equal(normalizeItem({ name: 'No id' }), null);
  assert.equal(normalizeItem({ id: 'x', name: '  ' }), null);
  assert.equal(normalizeItem('nope'), null);
  assert.equal(normalizeItem(null), null);
});

test('normalizeItem replaces bad values with defaults', () => {
  const item = normalizeItem({ id: 'x', name: 'Lamp', quantity: -3, valueCents: 12.5, purchaseDate: 'soon', photoIds: ['ok', 7, ''], createdAt: 'never' });
  assert.ok(item);
  assert.equal(item.quantity, 1);
  assert.equal(item.valueCents, null);
  assert.equal(item.purchaseDate, '');
  assert.deepEqual(item.photoIds, ['ok']);
  assert.equal(item.createdAt, new Date(0).toISOString());
  assert.equal(item.updatedAt, item.createdAt);
  assert.equal(item.category, '');
});
