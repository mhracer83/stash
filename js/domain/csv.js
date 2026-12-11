// @ts-check
/** The catalog as a spreadsheet (CSV), e.g. for an insurance list. Pure. */
import { totalValueCents } from './catalog.js';
import { centsToDecimal } from './format.js';

/** @typedef {import('./items.js').Item} Item */
/** @typedef {string | number | null} Cell */

/**
 * @typedef {object} Column
 * @property {string} title
 * @property {(item: Item) => Cell} read
 * @property {boolean} [isTyped] Text the person typed, which gets the formula guard.
 */

/**
 * @param {number | null} cents
 * @returns {string | null}
 */
const money = (cents) => (cents === null ? null : centsToDecimal(cents));

/** @type {ReadonlyArray<Column>} */
const COLUMNS = [
  { title: 'Name', read: (item) => item.name, isTyped: true },
  { title: 'Category', read: (item) => item.category, isTyped: true },
  { title: 'Location', read: (item) => item.location, isTyped: true },
  { title: 'Quantity', read: (item) => item.quantity },
  { title: 'Value each', read: (item) => money(item.valueCents) },
  { title: 'Total value', read: (item) => money(totalValueCents(item)) },
  { title: 'Purchase date', read: (item) => item.purchaseDate },
  { title: 'Brand', read: (item) => item.brand, isTyped: true },
  { title: 'Model', read: (item) => item.model, isTyped: true },
  { title: 'Serial number', read: (item) => item.serial, isTyped: true },
  { title: 'Notes', read: (item) => item.notes, isTyped: true },
  { title: 'Photos', read: (item) => item.photoIds.length },
];
// Lets Excel read the file as UTF-8, so accents and symbols come through.
const BYTE_ORDER_MARK = '\uFEFF';
// Text starting with these could run as a formula when the file is opened in a spreadsheet.
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * @param {Cell} value
 * @param {boolean} [isTyped] Whether it came from something the person typed.
 * @returns {string}
 */
function toCell(value, isTyped = false) {
  if (value === null) return '';
  let text = String(value);
  if (isTyped && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {ReadonlyArray<Item>} items
 * @returns {string}
 */
export function itemsToCsv(items) {
  const header = COLUMNS.map((column) => toCell(column.title)).join(',');
  const rows = items.map((item) => COLUMNS.map((column) => toCell(column.read(item), column.isTyped)).join(','));
  return BYTE_ORDER_MARK + [header, ...rows].join('\r\n') + '\r\n';
}
