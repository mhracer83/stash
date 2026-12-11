// @ts-check
/**
 * Backup files: one or more stash lists with their items and pictures, so they can be kept
 * safe and brought back if the device's data is cleared. Pure; reading and writing the
 * files lives in ui/backupActions.js.
 */
import { fileSafeName, isoDay } from './format.js';
import { isPlainObject, normalizeItem } from './items.js';
import { normalizeList } from './lists.js';

/** @typedef {import('./items.js').Item} Item */
/** @typedef {import('./lists.js').StashList} StashList */
/**
 * A picture written into a backup as base64 text.
 * @typedef {{ id: string, type: string, data: string, thumbType: string, thumb: string }} EncodedPhoto
 */
/** @typedef {{ lists: StashList[], items: Item[], photos: EncodedPhoto[] }} BackupContents */
/** @typedef {{ item: Item, removedPhotoId: string | null, isNew: boolean }} ItemWrite */
/**
 * @typedef {object} ImportPlan
 * @property {StashList[]} listWrites Lists to add or rename.
 * @property {ItemWrite[]} itemWrites
 * @property {number} newLists
 * @property {number} unchangedItems Items already the same or newer on this device.
 */

// Marks a file as ours, so an unrelated JSON file is rejected instead of half-read.
const BACKUP_FORMAT = 'stash-backup';
// Version 1 (the first, list-less app) was never used for real data, so it isn't read.
const BACKUP_VERSION = 2;
const DAY_MS = 24 * 60 * 60 * 1000;
export const BACKUP_REMINDER_DAYS = 30;

/**
 * @param {BackupContents} contents
 * @param {Date} exportedAt
 * @returns {string}
 */
export function serializeBackup(contents, exportedAt) {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: exportedAt.toISOString(), ...contents });
}

/**
 * @param {Date} exportedAt
 * @param {string | null} listName The list backed up, or null for all of them.
 * @returns {string} e.g. "stash-jewelry-2026-12-11.json", "stash-all-lists-2026-12-11.json"
 */
export const nameBackupFile = (exportedAt, listName) =>
  `stash-${listName === null ? 'all-lists' : fileSafeName(listName)}-${isoDay(exportedAt)}.json`;

/**
 * @param {unknown} raw
 * @returns {EncodedPhoto | null}
 */
function parsePhoto(raw) {
  if (!isPlainObject(raw)) return null;
  const { id, type, data, thumbType, thumb } = raw;
  const isText = (/** @type {unknown} */ value) => typeof value === 'string' && value !== '';
  const isImageType = (/** @type {unknown} */ value) => typeof value === 'string' && value.startsWith('image/');
  if (!isText(id) || !isText(data) || !isText(thumb) || !isImageType(type) || !isImageType(thumbType)) return null;
  return /** @type {EncodedPhoto} */ ({ id, type, data, thumbType, thumb });
}

/**
 * @template T
 * @param {unknown} raw
 * @param {(entry: unknown) => (T & { id: string }) | null} read
 * @returns {Map<string, T & { id: string }>} Readable entries by id; a repeated id keeps the last.
 */
function readById(raw, read) {
  /** @type {Map<string, T & { id: string }>} */
  const entries = new Map();
  for (const entry of Array.isArray(raw) ? raw : []) {
    const value = read(entry);
    if (value) entries.set(value.id, value);
  }
  return entries;
}

/**
 * Reads a backup file's text. Unreadable lists, items and pictures are dropped, as are items
 * whose list isn't in the file and references to pictures the file doesn't contain.
 * @param {string} text
 * @returns {BackupContents | null} Null if it isn't a Stash backup this version can read.
 */
export function parseBackup(text) {
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    console.warn('Backup file is not valid JSON', error);
    return null;
  }
  if (!isPlainObject(data) || data.format !== BACKUP_FORMAT || data.version !== BACKUP_VERSION) return null;
  const lists = readById(data.lists, normalizeList);
  const photos = readById(data.photos, parsePhoto);
  const items = [...readById(data.items, normalizeItem).values()]
    .filter((item) => lists.has(item.listId))
    .map((item) => (item.photoId && !photos.has(item.photoId) ? { ...item, photoId: null } : item));
  return { lists: [...lists.values()], items, photos: [...photos.values()] };
}

/**
 * @param {{ updatedAt: string }} incoming
 * @param {{ updatedAt: string }} existing
 */
const isNewer = (incoming, existing) => Date.parse(incoming.updatedAt) > Date.parse(existing.updatedAt);

/**
 * Works out what restoring a backup changes. Lists and items missing from this device are
 * added; ones edited more recently in the backup replace this device's copy; nothing is deleted.
 * @param {{ lists: ReadonlyArray<StashList>, items: ReadonlyArray<Item> }} current
 * @param {BackupContents} backup
 * @returns {ImportPlan}
 */
export function planImport(current, backup) {
  const listsById = new Map(current.lists.map((list) => [list.id, list]));
  const itemsById = new Map(current.items.map((item) => [item.id, item]));
  const listWrites = backup.lists.filter((list) => {
    const existing = listsById.get(list.id);
    return !existing || isNewer(list, existing);
  });
  /** @type {ItemWrite[]} */
  const itemWrites = [];
  let unchangedItems = 0;
  for (const item of backup.items) {
    const existing = itemsById.get(item.id);
    if (!existing) {
      itemWrites.push({ item, removedPhotoId: null, isNew: true });
    } else if (isNewer(item, existing)) {
      const removedPhotoId = existing.photoId && existing.photoId !== item.photoId ? existing.photoId : null;
      itemWrites.push({ item, removedPhotoId, isNew: false });
    } else {
      unchangedItems += 1;
    }
  }
  return { listWrites, itemWrites, newLists: listWrites.filter((list) => !listsById.has(list.id)).length, unchangedItems };
}

/**
 * @param {Date | null} lastBackup
 * @param {Date} now
 * @param {number} itemCount
 * @returns {boolean} Whether to nudge the person to back up a list.
 */
export const isBackupDue = (lastBackup, now, itemCount) =>
  itemCount > 0 && (lastBackup === null || now.getTime() - lastBackup.getTime() > BACKUP_REMINDER_DAYS * DAY_MS);
