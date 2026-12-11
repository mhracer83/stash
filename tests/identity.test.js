// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressWithName, cleanAppName, MAX_APP_NAME_LENGTH, nameFromSearch, printKicker } from '../js/domain/identity.js';

test('cleanAppName tidies and shortens', () => {
  assert.equal(cleanAppName('  Mom’s   Jewelry \n'), 'Mom’s Jewelry');
  assert.equal(cleanAppName(''), '');
  assert.equal(cleanAppName(null), '');
  assert.equal(cleanAppName('x'.repeat(50)).length, MAX_APP_NAME_LENGTH);
  assert.equal(cleanAppName('💍'.repeat(40)), '💍'.repeat(MAX_APP_NAME_LENGTH), 'counts emoji as one character each');
});

test('the name survives the trip through the address', () => {
  for (const name of ['Pantry', 'Mom’s Jewelry & Watches', 'A+B=C?']) {
    const address = addressWithName('/stash/', '', '', name);
    assert.equal(nameFromSearch(address.slice(address.indexOf('?'))), name);
  }
});

test('addressWithName keeps the rest of the address', () => {
  assert.equal(addressWithName('/stash/', '?v=2', '#list/abc', 'Pantry'), '/stash/?v=2&name=Pantry#list/abc');
  assert.equal(addressWithName('/stash/', '?name=Old&v=2', '', 'New name'), '/stash/?name=New+name&v=2');
});

test('the default name and blanks leave the address clean', () => {
  assert.equal(addressWithName('/stash/', '?name=Pantry', '', 'Stash'), '/stash/');
  assert.equal(addressWithName('/stash/', '', '#list/x', '   '), '/stash/#list/x');
  assert.equal(nameFromSearch(''), '');
  assert.equal(nameFromSearch('?other=1'), '');
});

test('an address already carrying the name is left alone, so the page reloads only once', () => {
  const first = addressWithName('/stash/', '', '', 'Mom’s Jewelry');
  const url = new URL(first, 'https://example.test');
  assert.equal(addressWithName(url.pathname, url.search, url.hash, 'Mom’s Jewelry'), first);
});

test('printKicker labels the printout', () => {
  assert.equal(printKicker('Stash'), 'Stash inventory');
  assert.equal(printKicker('Pantry'), 'Pantry inventory');
});
