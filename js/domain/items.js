// @ts-check
/**
 * An item in the catalog and the rules for a valid one. Pure: no DOM or storage.
 */

/**
 * What the person fills in for an item.
 * @typedef {object} ItemFields
 * @property {string} name
 * @property {string} category
 * @property {string} location Where it's kept, e.g. "Garage".
 * @property {number} quantity
 * @property {number | null} valueCents Value of one, in cents; null when not entered.
 * @property {string} purchaseDate YYYY-MM-DD, or '' when not entered.
 * @property {string} brand
 * @property {string} model
 * @property {string} serial
 * @property {string} notes
 * @property {string[]} photoIds
 */

/** @typedef {ItemFields & { id: string, createdAt: string, updatedAt: string }} Item */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EPOCH_ISO = new Date(0).toISOString();

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {string} Trimmed, with runs of whitespace (including line breaks) made one space.
 */
const cleanLine = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/**
 * @param {unknown} value
 * @returns {string} Trimmed; line breaks kept.
 */
const cleanNotes = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * @param {string} text
 * @returns {boolean} Whether it's a real calendar date written YYYY-MM-DD (so 2026-02-31 is not).
 */
export function isValidDate(text) {
  if (!DATE_PATTERN.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/**
 * @param {unknown} text
 * @returns {boolean}
 */
const isIsoTimestamp = (text) => typeof text === 'string' && !Number.isNaN(Date.parse(text));

/**
 * @param {ItemFields} fields
 * @returns {string[]} What's wrong, in words for the person; empty when the fields are fine.
 */
export function validateFields(fields) {
  /** @type {string[]} */
  const problems = [];
  if (!cleanLine(fields.name)) problems.push('Give the item a name.');
  if (!Number.isInteger(fields.quantity) || fields.quantity < 1) problems.push('Quantity must be a whole number, 1 or more.');
  if (fields.valueCents !== null && !(Number.isInteger(fields.valueCents) && fields.valueCents >= 0)) {
    problems.push('Value must be an amount like 25 or 1,299.99.');
  }
  if (fields.purchaseDate && !isValidDate(fields.purchaseDate)) problems.push('The purchase date isn’t a real date.');
  return problems;
}

/**
 * @param {ItemFields} fields
 * @returns {ItemFields}
 */
function cleanFields(fields) {
  return {
    name: cleanLine(fields.name),
    category: cleanLine(fields.category),
    location: cleanLine(fields.location),
    quantity: fields.quantity,
    valueCents: fields.valueCents,
    purchaseDate: fields.purchaseDate,
    brand: cleanLine(fields.brand),
    model: cleanLine(fields.model),
    serial: cleanLine(fields.serial),
    notes: cleanNotes(fields.notes),
    photoIds: [...new Set(fields.photoIds)],
  };
}

/**
 * @param {ItemFields} fields Already checked with validateFields.
 * @param {string} id
 * @param {Date} now
 * @returns {Item}
 */
export function createItem(fields, id, now) {
  const timestamp = now.toISOString();
  return { id, ...cleanFields(fields), createdAt: timestamp, updatedAt: timestamp };
}

/**
 * @param {Item} item
 * @param {ItemFields} fields Already checked with validateFields.
 * @param {Date} now
 * @returns {Item}
 */
export function updateItem(item, fields, now) {
  return { ...item, ...cleanFields(fields), updatedAt: now.toISOString() };
}

/**
 * Reads an item from storage or a backup file, filling gaps with defaults.
 * @param {unknown} raw
 * @returns {Item | null} Null if it has no id or name.
 */
export function normalizeItem(raw) {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = cleanLine(raw.name);
  if (!id || !name) return null;
  const quantity = typeof raw.quantity === 'number' && Number.isInteger(raw.quantity) && raw.quantity >= 1 ? raw.quantity : 1;
  const valueCents = typeof raw.valueCents === 'number' && Number.isInteger(raw.valueCents) && raw.valueCents >= 0 ? raw.valueCents : null;
  const purchaseDate = typeof raw.purchaseDate === 'string' && isValidDate(raw.purchaseDate) ? raw.purchaseDate : '';
  const photoIds = Array.isArray(raw.photoIds) ? raw.photoIds.filter((photoId) => typeof photoId === 'string' && photoId !== '') : [];
  const createdAt = isIsoTimestamp(raw.createdAt) ? /** @type {string} */ (raw.createdAt) : EPOCH_ISO;
  const updatedAt = isIsoTimestamp(raw.updatedAt) ? /** @type {string} */ (raw.updatedAt) : createdAt;
  return {
    id,
    name,
    category: cleanLine(raw.category),
    location: cleanLine(raw.location),
    quantity,
    valueCents,
    purchaseDate,
    brand: cleanLine(raw.brand),
    model: cleanLine(raw.model),
    serial: cleanLine(raw.serial),
    notes: cleanNotes(raw.notes),
    photoIds: [...new Set(photoIds)],
    createdAt,
    updatedAt,
  };
}
