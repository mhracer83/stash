// @ts-check
/** Stash lists (Jewelry, Food storage, …) and the rules for them. Pure. */
import { cleanLine, isPlainObject, readTimestamp } from './items.js';

/** @typedef {import('./items.js').Item} Item */
/**
 * @typedef {object} StashList
 * @property {string} id
 * @property {string} name
 * @property {string | null} coverPhotoId The list's own fixed picture; null rotates through its items' pictures.
 * @property {string} createdAt
 * @property {string} updatedAt
 */

export const RECOVERED_LIST_NAME = 'My stash';
const EPOCH_ISO = new Date(0).toISOString();

// Ignores case and accents, and sorts "Box 2" before "Box 10".
export const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * @param {string} name What was typed.
 * @param {ReadonlyArray<StashList>} lists
 * @param {string | null} [renamingId] The list being renamed, which may keep its own name.
 * @returns {string | null} What's wrong, or null when the name is fine.
 */
export function validateListName(name, lists, renamingId = null) {
  const cleaned = cleanLine(name);
  if (!cleaned) return 'Give the list a name.';
  const clash = lists.find((list) => list.id !== renamingId && collator.compare(list.name, cleaned) === 0);
  return clash ? `You already have a list called “${clash.name}”.` : null;
}

/**
 * @param {string} name Already checked with validateListName.
 * @param {string} id
 * @param {Date} now
 * @returns {StashList}
 */
export function createList(name, id, now) {
  const timestamp = now.toISOString();
  return { id, name: cleanLine(name), coverPhotoId: null, createdAt: timestamp, updatedAt: timestamp };
}

/**
 * @param {StashList} list
 * @param {string} name Already checked with validateListName.
 * @param {Date} now
 * @returns {StashList}
 */
export const renameList = (list, name, now) => ({ ...list, name: cleanLine(name), updatedAt: now.toISOString() });

/**
 * @param {StashList} list
 * @param {string | null} coverPhotoId A fixed picture, or null to rotate through the items' pictures.
 * @param {Date} now
 * @returns {StashList}
 */
export const setListCover = (list, coverPhotoId, now) => ({ ...list, coverPhotoId, updatedAt: now.toISOString() });

/**
 * @param {StashList} list
 * @param {ReadonlyArray<Item>} items The list's items.
 * @returns {string[]} The pictures its card shows: its fixed one, or else its items' in name order.
 */
export function listCoverPhotoIds(list, items) {
  if (list.coverPhotoId) return [list.coverPhotoId];
  return [...items]
    .sort((first, second) => collator.compare(first.name, second.name))
    .flatMap((item) => (item.photoId ? [item.photoId] : []));
}
/**
 * @param {unknown} raw
 * @returns {StashList | null}
 */
export function normalizeList(raw) {
  if (!isPlainObject(raw)) return null;
  const id = cleanLine(raw.id);
  const name = cleanLine(raw.name);
  if (!id || !name) return null;
  const createdAt = readTimestamp(raw.createdAt) ?? EPOCH_ISO;
  const coverPhotoId = typeof raw.coverPhotoId === 'string' && raw.coverPhotoId ? raw.coverPhotoId : null;
  return { id, name, coverPhotoId, createdAt, updatedAt: readTimestamp(raw.updatedAt) ?? createdAt };
}

/**
 * @param {ReadonlyArray<StashList>} lists
 * @returns {StashList[]} A copy sorted by name.
 */
export const sortLists = (lists) => [...lists].sort((a, b) => collator.compare(a.name, b.name));

/**
 * @param {ReadonlyArray<Item>} items
 * @returns {Map<string, Item[]>} Items grouped by list id.
 */
export function groupByList(items) {
  /** @type {Map<string, Item[]>} */
  const groups = new Map();
  for (const item of items) {
    const group = groups.get(item.listId);
    if (group) group.push(item);
    else groups.set(item.listId, [item]);
  }
  return groups;
}

/**
 * Finds items that belong to no list (saved by the first version of Stash, which had no
 * lists) and puts them in a new list, so nothing is hidden.
 * @param {ReadonlyArray<StashList>} lists
 * @param {ReadonlyArray<Item>} items
 * @param {string} newListId
 * @param {Date} now
 * @returns {{ list: StashList, items: Item[] } | null} What to save, or null if every item has a list.
 */
export function adoptOrphans(lists, items, newListId, now) {
  const listIds = new Set(lists.map((list) => list.id));
  const orphans = items.filter((item) => !listIds.has(item.listId));
  if (!orphans.length) return null;
  let name = RECOVERED_LIST_NAME;
  for (let suffix = 2; validateListName(name, lists); suffix += 1) name = `${RECOVERED_LIST_NAME} ${suffix}`;
  return { list: createList(name, newListId, now), items: orphans.map((item) => ({ ...item, listId: newListId })) };
}
