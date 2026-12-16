// @ts-check
import { createItem } from '../js/domain/items.js';
import { createList } from '../js/domain/lists.js';

/** @typedef {import('../js/domain/items.js').Item} Item */
/** @typedef {import('../js/domain/items.js').ItemFields} ItemFields */
/** @typedef {import('../js/domain/lists.js').StashList} StashList */

export const DEFAULT_TIME = '2026-01-01T00:00:00.000Z';

/** @type {ItemFields} */
export const BLANK_FIELDS = Object.freeze({ name: '', description: '', serial: '', quantity: 1, unit: 'each', notes: '', photoId: null });

/**
 * @param {Partial<ItemFields>} fields
 * @param {{ id?: string, listId?: string, at?: string }} [options]
 * @returns {Item}
 */
export function makeItem(fields, { id = fields.name ?? 'item', listId = 'list-1', at = DEFAULT_TIME } = {}) {
  return createItem({ ...BLANK_FIELDS, ...fields }, { id, listId }, new Date(at));
}

/**
 * @param {string} name
 * @param {{ id?: string, at?: string }} [options]
 * @returns {StashList}
 */
export const makeList = (name, { id = 'list-1', at = DEFAULT_TIME } = {}) => createList(name, id, new Date(at));
