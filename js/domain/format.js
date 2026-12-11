// @ts-check
/** Reading and writing money, sizes and dates for people. Pure. */

const CURRENCY = 'USD';
const LOCALE = 'en-US';
const CENTS_PER_DOLLAR = 100;
const BYTES_PER_KB = 1024;
const BYTE_UNITS = ['bytes', 'KB', 'MB', 'GB'];
// Digits with optional thousands commas, then up to two decimal places; or just ".5" style.
const MONEY_PATTERN = /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d{0,2})?$/;

const currencyFormat = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY });
const shortDateFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeZone: 'UTC' });

/**
 * @param {string} text What was typed, e.g. "$1,299.99", "25", ".5".
 * @returns {number | null} Cents; null when blank; NaN when it isn't an amount.
 */
export function parseMoneyToCents(text) {
  const compact = text.replace(/[\s$]/g, '');
  if (compact === '') return null;
  if (!MONEY_PATTERN.test(compact) || !/\d/.test(compact)) return Number.NaN;
  const [whole = '', fraction = ''] = compact.replace(/,/g, '').split('.');
  return Number(whole || '0') * CENTS_PER_DOLLAR + Number(fraction.padEnd(2, '0'));
}

/**
 * @param {number} cents
 * @returns {string} e.g. "$1,299.99"
 */
export const formatCents = (cents) => currencyFormat.format(cents / CENTS_PER_DOLLAR);

/**
 * @param {number} cents
 * @returns {string} For an input box: "25" for whole dollars, otherwise "1299.99".
 */
export const centsToInputText = (cents) =>
  cents % CENTS_PER_DOLLAR === 0 ? String(cents / CENTS_PER_DOLLAR) : (cents / CENTS_PER_DOLLAR).toFixed(2);

/**
 * @param {number} cents
 * @returns {string} Plain decimal for spreadsheets, e.g. "1299.99".
 */
export const centsToDecimal = (cents) => (cents / CENTS_PER_DOLLAR).toFixed(2);

/**
 * @param {number} bytes
 * @returns {string} e.g. "3.4 MB"
 */
export function formatBytes(bytes) {
  let size = bytes;
  let unit = 0;
  while (size >= BYTES_PER_KB && unit < BYTE_UNITS.length - 1) {
    size /= BYTES_PER_KB;
    unit += 1;
  }
  const digits = unit === 0 || size >= 10 ? 0 : 1;
  return `${size.toFixed(digits)} ${BYTE_UNITS[unit]}`;
}

/**
 * @param {Date} date
 * @returns {string} e.g. "Dec 11, 2026"
 */
export const formatShortDate = (date) => shortDateFormat.format(date);

/**
 * @param {Date} date
 * @returns {string} e.g. "2026-12-11", for file names.
 */
export const isoDay = (date) => date.toISOString().slice(0, 'YYYY-MM-DD'.length);
