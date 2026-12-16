// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchItems, sortItems } from '../js/domain/catalog.js';
import { adoptOrphans, groupByList, listCoverPhotoIds, normalizeList, renameList, setListCover, sortLists, validateListName } from '../js/domain/lists.js';
import { makeItem, makeList } from './fixtures.js';

const jewelry = makeList('Jewelry', { id: 'j' });
const food = makeList('Food storage', { id: 'f' });

test('validateListName needs a name that isn’t taken', () => {
  assert.equal(validateListName('  ', [jewelry]), 'Give the list a name.');
  assert.equal(validateListName(' jewelry ', [jewelry]), 'You already have a list called “Jewelry”.');
  assert.equal(validateListName('Tools', [jewelry]), null);
  assert.equal(validateListName('JEWELRY', [jewelry], 'j'), null, 'renaming a list may change only its case');
});

test('renameList keeps the id and stamps the time', () => {
  const renamed = renameList(jewelry, '  Rings  ', new Date('2026-05-01T00:00:00Z'));
  assert.deepEqual(renamed, { ...jewelry, name: 'Rings', updatedAt: '2026-05-01T00:00:00.000Z' });
});

test('normalizeList reads saved lists and rejects broken ones', () => {
  assert.deepEqual(normalizeList(JSON.parse(JSON.stringify(jewelry))), jewelry);
  assert.equal(normalizeList({ id: 'x' }), null);
  assert.equal(normalizeList([]), null);
});

test('sortLists and groupByList', () => {
  assert.deepEqual(sortLists([jewelry, food]).map((list) => list.name), ['Food storage', 'Jewelry']);
  const groups = groupByList([makeItem({ name: 'Ring' }, { listId: 'j' }), makeItem({ name: 'Rice' }, { listId: 'f' }), makeItem({ name: 'Watch' }, { listId: 'j' })]);
  assert.deepEqual(groups.get('j')?.map((item) => item.name), ['Ring', 'Watch']);
  assert.equal(groups.get('f')?.length, 1);
});

test('adoptOrphans gives listless items a list of their own', () => {
  const ring = makeItem({ name: 'Ring' }, { listId: 'j' });
  const orphan = makeItem({ name: 'Mixer' }, { listId: '' });
  assert.equal(adoptOrphans([jewelry], [ring], 'new', new Date()), null);
  const adopted = adoptOrphans([jewelry, makeList('My stash', { id: 'm' })], [ring, orphan], 'new', new Date('2026-12-11T00:00:00Z'));
  assert.ok(adopted);
  assert.equal(adopted.list.id, 'new');
  assert.equal(adopted.list.name, 'My stash 2');
  assert.deepEqual(adopted.items.map((item) => [item.name, item.listId]), [['Mixer', 'new']]);
});

const items = [
  makeItem({ name: 'Gold ring', description: '14k, size 9', serial: 'GR-1' }, { at: '2026-03-01T00:00:00Z' }),
  makeItem({ name: 'Watch', notes: 'From Grandpa' }, { at: '2026-01-01T00:00:00Z' }),
  makeItem({ name: 'Box 10' }, { at: '2026-02-01T00:00:00Z' }),
  makeItem({ name: 'Box 2' }, { at: '2026-04-01T00:00:00Z' }),
];

test('searchItems matches every word across all fields, ignoring case', () => {
  const names = (/** @type {string} */ query) => searchItems(items, query).map((item) => item.name);
  assert.deepEqual(names('gr-1'), ['Gold ring']);
  assert.deepEqual(names('GRANDPA'), ['Watch']);
  assert.deepEqual(names('ring size'), ['Gold ring']);
  assert.deepEqual(names('ring grandpa'), []);
  assert.equal(names('  ').length, items.length);
});

test('sortItems by name (numbers in order) and newest first', () => {
  assert.deepEqual(sortItems(items, 'name').map((item) => item.name), ['Box 2', 'Box 10', 'Gold ring', 'Watch']);
  assert.deepEqual(sortItems(items, 'newest').map((item) => item.name), ['Box 2', 'Gold ring', 'Box 10', 'Watch']);
});

test('listCoverPhotoIds: a fixed picture, or else the items’ pictures by name', () => {
  const listItems = [makeItem({ name: 'Watch', photoId: 'w' }), makeItem({ name: 'Bare' }), makeItem({ name: 'Anklet', photoId: 'a' })];
  assert.deepEqual(listCoverPhotoIds(jewelry, listItems), ['a', 'w']);
  const fixed = setListCover(jewelry, 'cover', new Date('2026-05-01T00:00:00Z'));
  assert.deepEqual(listCoverPhotoIds(fixed, listItems), ['cover']);
  assert.equal(fixed.updatedAt, '2026-05-01T00:00:00.000Z');
});

test('normalizeList keeps a fixed picture and defaults to rotating', () => {
  assert.equal(normalizeList({ id: 'x', name: 'Ammo', coverPhotoId: 'p1' })?.coverPhotoId, 'p1');
  assert.equal(normalizeList({ id: 'x', name: 'Ammo' })?.coverPhotoId, null);
});
