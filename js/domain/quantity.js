// @ts-check
/** How many of an item there are, and in what unit (Case, Box, Rounds, Each). Pure. */

/** @typedef {'case' | 'box' | 'rounds' | 'each'} QuantityUnit */

export const QUANTITY_UNITS = /** @type {const} */ ([
  { key: 'case', label: 'Case' },
  { key: 'box', label: 'Box' },
  { key: 'rounds', label: 'Rounds' },
  { key: 'each', label: 'Each' },
]);
/** @type {QuantityUnit} */
export const DEFAULT_UNIT = 'each';
export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 9999;
export const DEFAULT_QUANTITY = MIN_QUANTITY;
export const QUANTITY_PROBLEM = `Quantity must be a whole number from ${MIN_QUANTITY} to ${MAX_QUANTITY}.`;

/**
 * @param {unknown} value
 * @returns {value is QuantityUnit}
 */
export const isQuantityUnit = (value) => QUANTITY_UNITS.some((unit) => unit.key === value);

/**
 * @param {unknown} value
 * @returns {value is number} A whole number within the allowed range.
 */
export const isValidQuantity = (value) =>
  typeof value === 'number' && Number.isInteger(value) && value >= MIN_QUANTITY && value <= MAX_QUANTITY;

/**
 * Reads a quantity typed in a box ("", "3", "3.5", "abc").
 * @param {string} text
 * @returns {number} The number, or NaN when it isn't one; check it with isValidQuantity.
 */
export const parseQuantity = (text) => (text.trim() === '' ? Number.NaN : Number(text));

/**
 * @param {number} quantity
 * @param {number} delta e.g. +1 or -1 from the stepper buttons.
 * @returns {number} Kept within the allowed range; an unreadable quantity restarts from the default.
 */
export function stepQuantity(quantity, delta) {
  const start = isValidQuantity(quantity) ? quantity : DEFAULT_QUANTITY;
  return Math.min(MAX_QUANTITY, Math.max(MIN_QUANTITY, start + delta));
}

/**
 * @param {number} quantity
 * @param {QuantityUnit} unit
 * @returns {string} e.g. "x3 Box"
 */
export function formatQuantity(quantity, unit) {
  const label = QUANTITY_UNITS.find((option) => option.key === unit)?.label ?? unit;
  return `x${quantity} ${label}`;
}
