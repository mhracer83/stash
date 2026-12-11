// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemsToCsv } from '../js/domain/csv.js';
import { base64ToBlob, blobToBase64, fitWithin } from '../js/domain/photoData.js';
import { makeItem } from './fixtures.js';

test('itemsToCsv writes a header and one row per item', () => {
  const csv = itemsToCsv([makeItem({ name: 'Drill', quantity: 2, valueCents: 1250, photoIds: ['a'] })]);
  assert.ok(csv.startsWith('﻿'));
  const [header, row] = csv.slice(1).split('\r\n');
  assert.equal(header, 'Name,Category,Location,Quantity,Value each,Total value,Purchase date,Brand,Model,Serial number,Notes,Photos');
  assert.equal(row, 'Drill,,,2,12.50,25.00,,,,,,1');
});

test('itemsToCsv quotes commas, quotes and line breaks', () => {
  const csv = itemsToCsv([makeItem({ name: 'TV, 55"', notes: 'Line 1\nLine 2' })]);
  assert.match(csv, /^﻿.*\r\n"TV, 55""",.*"Line 1\nLine 2",0\r\n$/s);
});

test('itemsToCsv stops typed text from running as a spreadsheet formula', () => {
  const csv = itemsToCsv([makeItem({ name: '=HYPERLINK("x")', serial: '-42' })]);
  const row = csv.split('\r\n')[1];
  assert.ok(row.startsWith(`"'=HYPERLINK(""x"")"`));
  assert.ok(row.includes(",'-42,"));
});

test('fitWithin shrinks the longer side and never enlarges', () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(10000, 1, 320), { width: 320, height: 1 });
});

test('photos survive the trip through base64', async () => {
  const bytes = new Uint8Array(100_000).map((_, index) => (index * 37) % 256);
  const text = await blobToBase64(new Blob([bytes], { type: 'image/jpeg' }));
  const back = base64ToBlob(text, 'image/jpeg');
  assert.equal(back.type, 'image/jpeg');
  assert.deepEqual(new Uint8Array(await back.arrayBuffer()), bytes);
});
