// @ts-check
/** Searching, filtering, sorting and totalling the catalog. Pure. */

/** @typedef {import('./items.js').Item} Item */
/** @typedef {{ query: string, category: string, location: string }} ItemFilter */
/** @typedef {'name' | 'newest' | 'value' | 'location'} SortKey */

export const SORT_OPTIONS = /** @type {const} */ ([
  { key: 'name', label: 'Name' },
  { key: 'newest', label: 'Newest' },
  { key: 'value', label: 'Value' },
  { key: 'location', label: 'Location' },
]);
const SEARCH_FIELDS = /** @type {const} */ (['name', 'category', 'location', 'brand', 'model', 'serial', 'notes']);

// Ignores case and accents, and sorts "Box 2" before "Box 10".
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * @param {unknown} value
 * @returns {value is SortKey}
 */
export const isSortKey = (value) => SORT_OPTIONS.some((option) => option.key === value);

/**
 * @param {Item} item
 * @returns {number | null} Value of all of them together, or null if no value was entered.
 */
export const totalValueCents = (item) => (item.valueCents === null ? null : item.valueCents * item.quantity);

/**
 * @param {string} query
 * @returns {string[]} Lower-case words; an item must contain all of them.
 */
const searchWords = (query) => query.toLocaleLowerCase().split(/\s+/).filter(Boolean);

/**
 * @param {Item} item
 * @param {string[]} words
 */
const matchesWords = (item, words) => {
  const text = SEARCH_FIELDS.map((field) => item[field]).join('\n').toLocaleLowerCase();
  return words.every((word) => text.includes(word));
};

/**
 * @param {string} a
 * @param {string} b
 */
const sameText = (a, b) => collator.compare(a, b) === 0;

/**
 * @param {ReadonlyArray<Item>} items
 * @param {ItemFilter} filter Blank category or location means any.
 * @returns {Item[]}
 */
export function filterItems(items, filter) {
  const words = searchWords(filter.query);
  return items.filter(
    (item) =>
      (!filter.category || sameText(item.category, filter.category)) &&
      (!filter.location || sameText(item.location, filter.location)) &&
      matchesWords(item, words),
  );
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number} Blanks sort after everything else.
 */
const compareBlanksLast = (a, b) => (a === '' || b === '' ? Number(a === '') - Number(b === '') : collator.compare(a, b));

/** @type {Record<SortKey, (a: Item, b: Item) => number>} */
const COMPARATORS = {
  name: (a, b) => collator.compare(a.name, b.name),
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  value: (a, b) => {
    const aValue = totalValueCents(a);
    const bValue = totalValueCents(b);
    if (aValue === bValue) return 0;
    if (aValue === null) return 1;
    if (bValue === null) return -1;
    return bValue - aValue;
  },
  location: (a, b) => compareBlanksLast(a.location, b.location),
};

/**
 * @param {ReadonlyArray<Item>} items
 * @param {SortKey} key
 * @returns {Item[]} A sorted copy; ties go by name.
 */
export function sortItems(items, key) {
  const compare = COMPARATORS[key];
  return [...items].sort((a, b) => compare(a, b) || collator.compare(a.name, b.name));
}

/**
 * @param {ReadonlyArray<Item>} items
 * @returns {{ entries: number, units: number, totalCents: number, unvalued: number }}
 *   unvalued counts entries with no value entered, which the total leaves out.
 */
export function summarize(items) {
  let units = 0;
  let totalCents = 0;
  let unvalued = 0;
  for (const item of items) {
    units += item.quantity;
    const value = totalValueCents(item);
    if (value === null) unvalued += 1;
    else totalCents += value;
  }
  return { entries: items.length, units, totalCents, unvalued };
}

/**
 * @param {ReadonlyArray<Item>} items
 * @param {'category' | 'location'} field
 * @returns {string[]} Each value once (ignoring case), sorted; blanks left out.
 */
export function distinctValues(items, field) {
  /** @type {string[]} */
  const values = [];
  for (const item of items) {
    const value = item[field];
    if (value && !values.some((existing) => sameText(existing, value))) values.push(value);
  }
  return values.sort(collator.compare);
}
