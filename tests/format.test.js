// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centsToDecimal, centsToInputText, formatBytes, formatCents, formatShortDate, isoDay, parseMoneyToCents } from '../js/domain/format.js';

test('parseMoneyToCents reads the ways people type amounts', () => {
  assert.equal(parseMoneyToCents('25'), 2500);
  assert.equal(parseMoneyToCents('$1,299.99'), 129999);
  assert.equal(parseMoneyToCents(' 12.5 '), 1250);
  assert.equal(parseMoneyToCents('.5'), 50);
  assert.equal(parseMoneyToCents('7.'), 700);
  assert.equal(parseMoneyToCents('0'), 0);
  assert.equal(parseMoneyToCents('1234567'), 123456700);
});

test('parseMoneyToCents: blank is null, nonsense is NaN', () => {
  assert.equal(parseMoneyToCents(''), null);
  assert.equal(parseMoneyToCents('  $ '), null);
  for (const text of ['abc', '1.234', '-5', '12,34', '1,2345', '.', '$.', '1.2.3']) {
    assert.ok(Number.isNaN(parseMoneyToCents(text)), text);
  }
});

test('formatCents writes dollars', () => {
  assert.equal(formatCents(129999), '$1,299.99');
  assert.equal(formatCents(0), '$0.00');
});

test('centsToInputText drops .00 for whole dollars', () => {
  assert.equal(centsToInputText(2500), '25');
  assert.equal(centsToInputText(1250), '12.50');
  assert.equal(parseMoneyToCents(centsToInputText(129999)), 129999);
});

test('centsToDecimal is plain for spreadsheets', () => {
  assert.equal(centsToDecimal(129999), '1299.99');
  assert.equal(centsToDecimal(5), '0.05');
});

test('formatBytes picks a sensible unit', () => {
  assert.equal(formatBytes(512), '512 bytes');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(3.4 * 1024 * 1024), '3.4 MB');
  assert.equal(formatBytes(25 * 1024 * 1024), '25 MB');
});

test('dates for people and for file names', () => {
  const date = new Date('2026-12-11T15:00:00Z');
  assert.equal(formatShortDate(date), 'Dec 11, 2026');
  assert.equal(isoDay(date), '2026-12-11');
});
