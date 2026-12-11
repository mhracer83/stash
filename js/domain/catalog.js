// @ts-check
/** Searching and sorting the items in a list. Pure. */
import { collator } from './lists.js';

/** @typedef {import('./items.js').Item} Item */
/** @typedef {'name' | 'newest'} SortKey */

export const SORT_OPTIONS = /** @type {const} */ ([
  { key: 'name', label: 'Name' },
  { key: 'newest', label: 'Newest' },
]);
const SEARCH_FIELDS = /** @type {const} */ (['name', 'description', 'serial', 'notes']);

/**
 * @param {unknown} value
 * @returns {value is SortKey}
 */
export const isSortKey = (value) => SORT_OPTIONS.some((option) => option.key === value);

/**
 * @param {ReadonlyArray<Item>} items
 * @param {string} query Words that must all appear somewhere in the item, in any case.
 * @returns {Item[]}
 */
export function searchItems(items, query) {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...items];
  return items.filter((item) => {
    const text = SEARCH_FIELDS.map((field) => item[field]).join('\n').toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * @param {ReadonlyArray<Item>} items
 * @param {SortKey} key
 * @returns {Item[]} A sorted copy; ties go by name.
 */
export function sortItems(items, key) {
  const byName = (/** @type {Item} */ a, /** @type {Item} */ b) => collator.compare(a.name, b.name);
  if (key === 'name') return [...items].sort(byName);
  return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b));
}
