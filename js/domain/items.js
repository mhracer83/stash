// @ts-check
/**
 * An item in a stash list and the rules for a valid one. Pure: no DOM or storage.
 */

/**
 * What the person fills in for an item.
 * @typedef {object} ItemFields
 * @property {string} name
 * @property {string} description
 * @property {string} serial
 * @property {string} notes
 * @property {string | null} photoId The item's picture, if it has one.
 */

/** @typedef {ItemFields & { id: string, listId: string, createdAt: string, updatedAt: string }} Item */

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
export const cleanLine = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/**
 * @param {unknown} value
 * @returns {string} Trimmed; line breaks kept.
 */
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * @param {unknown} value
 * @returns {string | null} The value if it's a usable ISO timestamp.
 */
export const readTimestamp = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

/**
 * @param {ItemFields} fields
 * @returns {string[]} What's wrong, in words for the person; empty when the fields are fine.
 */
export function validateFields(fields) {
  return cleanLine(fields.name) ? [] : ['Give the item a name.'];
}

/**
 * @param {ItemFields} fields
 * @returns {ItemFields}
 */
const cleanFields = (fields) => ({
  name: cleanLine(fields.name),
  description: cleanText(fields.description),
  serial: cleanLine(fields.serial),
  notes: cleanText(fields.notes),
  photoId: fields.photoId || null,
});

/**
 * @param {ItemFields} fields Already checked with validateFields.
 * @param {{ id: string, listId: string }} where
 * @param {Date} now
 * @returns {Item}
 */
export function createItem(fields, { id, listId }, now) {
  const timestamp = now.toISOString();
  return { id, listId, ...cleanFields(fields), createdAt: timestamp, updatedAt: timestamp };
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
 * @returns {Item | null} Null if it has no id or name. listId is '' when missing.
 */
export function normalizeItem(raw) {
  if (!isPlainObject(raw)) return null;
  const id = cleanLine(raw.id);
  const name = cleanLine(raw.name);
  if (!id || !name) return null;
  // The first version of Stash kept a list of photos; its first one becomes the picture.
  const legacyPhoto = Array.isArray(raw.photoIds) ? raw.photoIds.find((photoId) => typeof photoId === 'string' && photoId) : undefined;
  const photoId = typeof raw.photoId === 'string' && raw.photoId ? raw.photoId : (legacyPhoto ?? null);
  const createdAt = readTimestamp(raw.createdAt) ?? EPOCH_ISO;
  return {
    id,
    listId: cleanLine(raw.listId),
    name,
    description: cleanText(raw.description),
    serial: cleanLine(raw.serial),
    notes: cleanText(raw.notes),
    photoId,
    createdAt,
    updatedAt: readTimestamp(raw.updatedAt) ?? createdAt,
  };
}
