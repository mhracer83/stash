// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBackupDue, nameBackupFile, parseBackup, planImport, serializeBackup } from '../js/domain/backup.js';
import { updateItem } from '../js/domain/items.js';
import { renameList, setListCover } from '../js/domain/lists.js';
import { base64ToBlob, blobToBase64, fitWithin } from '../js/domain/photoData.js';
import { BLANK_FIELDS, makeItem, makeList } from './fixtures.js';

const photo = (/** @type {string} */ id) => ({ id, type: 'image/jpeg', data: 'AAAA', thumbType: 'image/jpeg', thumb: 'BBBB' });
const exportedAt = new Date('2026-12-11T12:00:00Z');
const jewelry = makeList('Jewelry', { id: 'j' });

test('a backup reads back the same', () => {
  const contents = { lists: [jewelry], items: [makeItem({ name: 'Ring', photoId: 'p1' }, { listId: 'j' }), makeItem({ name: 'Watch' }, { listId: 'j' })], photos: [photo('p1')] };
  assert.deepEqual(parseBackup(serializeBackup(contents, exportedAt)), contents);
});

test('nameBackupFile names the list, or all lists', () => {
  assert.equal(nameBackupFile(exportedAt, 'Food storage'), 'stash-food-storage-2026-12-11.json');
  assert.equal(nameBackupFile(exportedAt, null), 'stash-all-lists-2026-12-11.json');
});

test('parseBackup rejects other files and other versions', () => {
  assert.equal(parseBackup('not json'), null);
  assert.equal(parseBackup('[]'), null);
  assert.equal(parseBackup('{"format":"something-else","version":2}'), null);
  for (const version of [1, 3, undefined]) assert.equal(parseBackup(JSON.stringify({ format: 'stash-backup', version, lists: [] })), null);
});

test('parseBackup drops what it can’t use', () => {
  const backup = parseBackup(JSON.stringify({
    format: 'stash-backup',
    version: 2,
    lists: [jewelry, { name: 'no id' }],
    items: [
      { id: 'a', listId: 'j', name: 'Ring', photoId: 'p1' },
      { id: 'b', listId: 'j', name: 'Watch', photoId: 'missing' },
      { id: 'c', listId: 'nowhere', name: 'Lost' },
      { id: 'd', listId: 'j' },
    ],
    photos: [photo('p1'), { ...photo('bad'), type: 'text/html' }, { id: 'x' }],
  }));
  assert.ok(backup);
  assert.deepEqual(backup.lists.map((list) => list.id), ['j']);
  assert.deepEqual(backup.items.map((item) => [item.id, item.photoId]), [['a', 'p1'], ['b', null]]);
  assert.deepEqual(backup.photos.map((p) => p.id), ['p1']);
});

test('planImport adds what’s missing, updates what’s newer, and deletes nothing', () => {
  const food = makeList('Food storage', { id: 'f' });
  const kept = makeItem({ name: 'Kept', photoId: 'k1' }, { id: 'kept', listId: 'j' });
  const changed = makeItem({ name: 'Changed', photoId: 'old' }, { id: 'changed', listId: 'j' });
  const editedHere = updateItem(makeItem({ name: 'Here' }, { id: 'here', listId: 'j' }), { ...BLANK_FIELDS, name: 'Here v2' }, new Date('2026-09-01T00:00:00Z'));
  const onlyHere = makeItem({ name: 'Only here' }, { id: 'only', listId: 'j' });

  const plan = planImport(
    { lists: [jewelry], items: [kept, changed, editedHere, onlyHere] },
    {
      lists: [renameList(jewelry, 'Rings', new Date('2026-08-01T00:00:00Z')), food],
      items: [
        kept,
        updateItem(changed, { ...BLANK_FIELDS, name: 'Changed v2', photoId: 'new' }, new Date('2026-08-01T00:00:00Z')),
        makeItem({ name: 'Here' }, { id: 'here', listId: 'j' }),
        makeItem({ name: 'Rice' }, { id: 'rice', listId: 'f' }),
      ],
      photos: [],
    },
  );
  assert.deepEqual(plan.listWrites.map((write) => write.list.name), ['Rings', 'Food storage']);
  assert.equal(plan.newLists, 1);
  assert.equal(plan.unchangedItems, 2);
  assert.deepEqual(plan.itemWrites.map((write) => [write.item.id, write.isNew, write.removedPhotoId]), [['changed', false, 'old'], ['rice', true, null]]);
});

test('isBackupDue nudges after 30 days, and never for an empty list', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  assert.equal(isBackupDue(null, now, 0), false);
  assert.equal(isBackupDue(null, now, 3), true);
  assert.equal(isBackupDue(new Date('2026-11-20T00:00:00Z'), now, 3), false);
  assert.equal(isBackupDue(new Date('2026-11-01T00:00:00Z'), now, 3), true);
});

test('fitWithin shrinks the longer side and never enlarges', () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
});

test('pictures survive the trip through base64', async () => {
  const bytes = new Uint8Array(100_000).map((_, index) => (index * 37) % 256);
  const back = base64ToBlob(await blobToBase64(new Blob([bytes], { type: 'image/jpeg' })), 'image/jpeg');
  assert.equal(back.type, 'image/jpeg');
  assert.deepEqual(new Uint8Array(await back.arrayBuffer()), bytes);
});

test('a newer list picture in a backup replaces the one on the device', () => {
  const earlier = new Date('2026-02-01T00:00:00Z');
  const later = new Date('2026-08-01T00:00:00Z');
  const backup = { lists: [setListCover(jewelry, 'c2', later)], items: [], photos: [photo('c2')] };
  const plan = planImport({ lists: [setListCover(jewelry, 'c1', earlier)], items: [] }, backup);
  assert.deepEqual(plan.listWrites.map((write) => [write.list.coverPhotoId, write.removedPhotoId]), [['c2', 'c1']]);
});

test('a list picture missing from a backup never deletes the one on the device', () => {
  const earlier = new Date('2026-02-01T00:00:00Z');
  const later = new Date('2026-08-01T00:00:00Z');
  const tools = makeList('Tools', { id: 't' });
  const backup = { lists: [setListCover(renameList(jewelry, 'Rings', later), 'gone', later), setListCover(tools, 'gone', later)], items: [], photos: [] };
  const plan = planImport({ lists: [setListCover(jewelry, 'c1', earlier)], items: [] }, backup);
  assert.deepEqual(plan.listWrites.map((write) => [write.list.name, write.list.coverPhotoId, write.removedPhotoId]), [['Rings', 'c1', null], ['Tools', null, null]]);
});
