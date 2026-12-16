// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatQuantity, isQuantityUnit, isValidQuantity, parseQuantity, stepQuantity } from '../js/domain/quantity.js';

test('parseQuantity and isValidQuantity accept whole numbers from 1 to 9999', () => {
  for (const text of ['1', ' 12 ', '9999']) assert.ok(isValidQuantity(parseQuantity(text)), text);
  for (const text of ['', '0', '-2', '3.5', 'abc', '10000']) assert.ok(!isValidQuantity(parseQuantity(text)), text);
});

test('stepQuantity stays in range and recovers from a bad value', () => {
  assert.equal(stepQuantity(1, -1), 1);
  assert.equal(stepQuantity(1, 1), 2);
  assert.equal(stepQuantity(9999, 1), 9999);
  assert.equal(stepQuantity(Number.NaN, 1), 2);
});

test('formatQuantity writes the count and label', () => {
  assert.equal(formatQuantity(3, 'box'), 'x3 Box');
  assert.equal(formatQuantity(500, 'rounds'), 'x500 Rounds');
});

test('isQuantityUnit knows the four labels', () => {
  for (const unit of ['case', 'box', 'rounds', 'each']) assert.ok(isQuantityUnit(unit));
  assert.ok(!isQuantityUnit('Box'));
});
