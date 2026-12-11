// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanAppName, MAX_APP_NAME_LENGTH, nameFromSearch, printKicker, searchForName } from '../js/domain/identity.js';

test('cleanAppName tidies and shortens', () => {
  assert.equal(cleanAppName('  Mom’s   Jewelry \n'), 'Mom’s Jewelry');
  assert.equal(cleanAppName(''), '');
  assert.equal(cleanAppName(null), '');
  assert.equal(cleanAppName('x'.repeat(50)).length, MAX_APP_NAME_LENGTH);
  assert.equal(cleanAppName('💍'.repeat(40)), '💍'.repeat(MAX_APP_NAME_LENGTH), 'counts emoji as one character each');
});

test('the name survives the trip through the address', () => {
  for (const name of ['Pantry', 'Mom’s Jewelry & Watches', 'A+B=C?']) assert.equal(nameFromSearch(searchForName(name)), name);
});

test('the default name and blanks leave the address clean', () => {
  assert.equal(searchForName('Stash'), '');
  assert.equal(searchForName('   '), '');
  assert.equal(nameFromSearch(''), '');
  assert.equal(nameFromSearch('?other=1'), '');
});

test('printKicker labels the printout', () => {
  assert.equal(printKicker('Stash'), 'Stash inventory');
  assert.equal(printKicker('Pantry'), 'Pantry');
});
