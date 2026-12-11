// @ts-check
import { createItem } from '../js/domain/items.js';

/** @typedef {import('../js/domain/items.js').Item} Item */
/** @typedef {import('../js/domain/items.js').ItemFields} ItemFields */

/** @type {ItemFields} */
export const BLANK_FIELDS = Object.freeze({
  name: '',
  category: '',
  location: '',
  quantity: 1,
  valueCents: null,
  purchaseDate: '',
  brand: '',
  model: '',
  serial: '',
  notes: '',
  photoIds: [],
});

/**
 * @param {Partial<ItemFields>} fields
 * @param {{ id?: string, at?: string }} [options]
 * @returns {Item}
 */
export function makeItem(fields, { id = fields.name ?? 'item', at = '2026-01-01T00:00:00.000Z' } = {}) {
  return createItem({ ...BLANK_FIELDS, ...fields }, id, new Date(at));
}
