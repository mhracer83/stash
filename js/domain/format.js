// @ts-check
/** Writing sizes, dates and file names for people. Pure. */

const LOCALE = 'en-US';
const BYTES_PER_KB = 1024;
const BYTE_UNITS = ['bytes', 'KB', 'MB', 'GB'];
const MAX_FILE_WORDS_LENGTH = 40;

const shortDateFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' });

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
 * @returns {string} e.g. "Dec 11, 2026", in the device's time zone.
 */
export const formatShortDate = (date) => shortDateFormat.format(date);

/**
 * @param {Date} date
 * @returns {string} e.g. "2026-12-11", for file names.
 */
export const isoDay = (date) => date.toISOString().slice(0, 'YYYY-MM-DD'.length);

/**
 * @param {number} count
 * @param {string} noun
 * @returns {string} e.g. "1 item", "3 items"
 */
export const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * @param {string} name
 * @returns {string} Safe in a file name on any device, e.g. "Food storage!" → "food-storage".
 */
export function fileSafeName(name) {
  const words = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_FILE_WORDS_LENGTH)
    .replace(/-+$/, '');
  return words || 'list';
}
