// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBackupDue, nameBackupFile, parseBackup, planImport, serializeBackup } from '../js/domain/backup.js';
import { updateItem } from '../js/domain/items.js';
import { BLANK_FIELDS, makeItem } from './fixtures.js';

const photo = (/** @type {string} */ id) => ({ id, type: 'image/jpeg', data: 'AAAA', thumbType: 'image/jpeg', thumb: 'BBBB' });
const exportedAt = new Date('2026-12-11T12:00:00Z');

test('a backup reads back the same', () => {
  const contents = { items: [makeItem({ name: 'Bike', photoIds: ['p1'] }), makeItem({ name: 'Lamp' })], photos: [photo('p1')] };
  assert.deepEqual(parseBackup(serializeBackup(contents, exportedAt)), contents);
});

test('nameBackupFile includes the date', () => {
  assert.equal(nameBackupFile(exportedAt), 'stash-backup-2026-12-11.json');
});

test('parseBackup rejects other files and newer versions', () => {
  assert.equal(parseBackup('not json'), null);
  assert.equal(parseBackup('{"format":"something-else","version":1}'), null);
  assert.equal(parseBackup('[]'), null);
  assert.equal(parseBackup(JSON.stringify({ format: 'stash-backup', version: 99, items: [] })), null);
  assert.equal(parseBackup(JSON.stringify({ format: 'stash-backup', items: [] })), null);
});

test('parseBackup drops bad items, bad photos and missing photo references', () => {
  const text = JSON.stringify({
    format: 'stash-backup',
    version: 1,
    items: [{ id: 'a', name: 'Bike', photoIds: ['p1', 'gone', 'bad'] }, { name: 'no id' }, 'junk'],
    photos: [photo('p1'), { ...photo('bad'), type: 'text/html' }, { id: 'x' }],
  });
  const backup = parseBackup(text);
  assert.ok(backup);
  assert.equal(backup.items.length, 1);
  assert.deepEqual(backup.items[0].photoIds, ['p1']);
  assert.deepEqual(backup.photos.map((p) => p.id), ['p1']);
});

test('planImport adds new items, updates newer ones and skips the rest', () => {
  const kept = makeItem({ name: 'Kept', photoIds: ['k1'] }, { id: 'kept' });
  const changed = makeItem({ name: 'Changed', photoIds: ['old', 'same'] }, { id: 'changed' });
  const newerHere = updateItem(makeItem({ name: 'Edited here' }, { id: 'here' }), { ...BLANK_FIELDS, name: 'Edited here v2' }, new Date('2026-09-01T00:00:00Z'));

  const imported = [
    kept,
    updateItem(changed, { ...BLANK_FIELDS, name: 'Changed v2', photoIds: ['same', 'new'] }, new Date('2026-08-01T00:00:00Z')),
    makeItem({ name: 'Edited here' }, { id: 'here' }),
    makeItem({ name: 'Brand new' }, { id: 'fresh' }),
  ];
  const { writes, unchanged } = planImport([kept, changed, newerHere], imported);
  assert.equal(unchanged, 2);
  assert.deepEqual(
    writes.map((write) => [write.item.id, write.isNew, write.removedPhotoIds]),
    [['changed', false, ['old']], ['fresh', true, []]],
  );
});

test('isBackupDue nudges after 30 days, and never for an empty catalog', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  assert.equal(isBackupDue(null, now, 0), false);
  assert.equal(isBackupDue(null, now, 3), true);
  assert.equal(isBackupDue(new Date('2026-11-20T00:00:00Z'), now, 3), false);
  assert.equal(isBackupDue(new Date('2026-11-01T00:00:00Z'), now, 3), true);
});
