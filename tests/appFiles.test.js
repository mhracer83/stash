// @ts-check
/** Checks the offline file list and the page's references, which nothing else would catch. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * @param {string} folder
 * @returns {string[]} Paths relative to the project root.
 */
const listFiles = (folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)).split('\\').join('/'));

const serviceWorker = readFileSync(join(ROOT, 'sw.js'), 'utf8');
const listBlock = serviceWorker.match(/const APP_FILES = \[([\s\S]*?)\];/);
const appFiles = [...(listBlock?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]);

test('the service worker saves every file the app needs offline', () => {
  const needed = ['index.html', 'manifest.webmanifest', ...listFiles('js'), ...listFiles('css'), ...listFiles('icons')];
  assert.deepEqual(needed.filter((file) => !appFiles.includes(file)), []);
});

test('every file the service worker lists exists', () => {
  assert.deepEqual(appFiles.filter((file) => file !== './' && !existsSync(join(ROOT, file))), []);
});

test('the manifest icons exist', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  for (const icon of manifest.icons) assert.ok(existsSync(join(ROOT, icon.src)), icon.src);
});

test('the page loads nothing from other sites', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//);
});
