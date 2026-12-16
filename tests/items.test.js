// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createItem, normalizeItem, updateItem, validateFields } from '../js/domain/items.js';
import { BLANK_FIELDS, makeItem } from './fixtures.js';

test('validateFields needs only a name', () => {
  assert.deepEqual(validateFields({ ...BLANK_FIELDS, name: 'Ring' }), []);
  assert.deepEqual(validateFields({ ...BLANK_FIELDS, name: '   ' }), ['Give the item a name.']);
});

test('validateFields checks the quantity', () => {
  assert.deepEqual(validateFields({ ...BLANK_FIELDS, name: 'Ammo', quantity: 0 }), ['Quantity must be a whole number from 1 to 9999.']);
  assert.equal(validateFields({ ...BLANK_FIELDS, name: 'Ammo', quantity: Number.NaN }).length, 1);
});

test('createItem tidies text and stamps times', () => {
  const item = createItem(
    { ...BLANK_FIELDS, name: '  Gold   ring ', description: ' 14k\nSize 9 ', serial: ' AB 12 ', photoId: '' },
    { id: 'id-1', listId: 'jewelry' },
    new Date('2026-12-11T10:00:00Z'),
  );
  assert.deepEqual(item, {
    id: 'id-1',
    listId: 'jewelry',
    name: 'Gold ring',
    description: '14k\nSize 9',
    serial: 'AB 12',
    quantity: 1,
    unit: 'each',
    notes: '',
    photoId: null,
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
  });
});

test('updateItem keeps id, list and creation time', () => {
  const item = makeItem({ name: 'Ring' });
  const updated = updateItem(item, { ...BLANK_FIELDS, name: 'Gold ring', photoId: 'p1' }, new Date('2026-06-01T00:00:00Z'));
  assert.equal(updated.id, item.id);
  assert.equal(updated.listId, item.listId);
  assert.equal(updated.createdAt, item.createdAt);
  assert.equal(updated.updatedAt, '2026-06-01T00:00:00.000Z');
  assert.equal(updated.photoId, 'p1');
});

test('normalizeItem round-trips a valid item', () => {
  const item = makeItem({ name: 'Ring', description: 'Gold', serial: 'X1', quantity: 2, unit: 'box', notes: 'Gift', photoId: 'p1' });
  assert.deepEqual(normalizeItem(JSON.parse(JSON.stringify(item))), item);
});

test('normalizeItem rejects records without an id or name', () => {
  assert.equal(normalizeItem({ name: 'No id' }), null);
  assert.equal(normalizeItem({ id: 'x', name: '  ' }), null);
  assert.equal(normalizeItem('nope'), null);
});

test('normalizeItem reads items from the first version of Stash', () => {
  const item = normalizeItem({ id: 'x', name: 'Mixer', photoIds: ['p1', 'p2'], brand: 'KitchenAid', createdAt: 'never' });
  assert.ok(item);
  assert.equal(item.listId, '');
  assert.equal(item.photoId, 'p1');
  assert.equal(item.createdAt, new Date(0).toISOString());
  assert.equal(item.updatedAt, item.createdAt);
  assert.equal(item.quantity, 1);
  assert.equal(item.unit, 'each');
});

test('normalizeItem keeps a saved quantity and drops a broken one', () => {
  assert.equal(normalizeItem({ id: 'x', name: 'Ammo', quantity: 500, unit: 'rounds' })?.quantity, 500);
  const broken = normalizeItem({ id: 'x', name: 'Ammo', quantity: -3, unit: 'crate' });
  assert.deepEqual([broken?.quantity, broken?.unit], [1, 'each']);
});
