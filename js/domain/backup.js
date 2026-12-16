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
/** @typedef {{ list: StashList, removedPhotoId: string | null }} ListWrite */
/**
 * @typedef {object} ImportPlan
 * @property {ListWrite[]} listWrites Lists to add or change, with any fixed picture they replace.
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
 * whose list isn't in the file and item references to pictures the file doesn't contain. A list's
 * missing picture is sorted out by planImport, which can keep the one on the device.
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
  const photos = readById(data.photos, parsePhoto);
  const lists = [...readById(data.lists, normalizeList).values()];
  const listIds = new Set(lists.map((list) => list.id));
  const items = [...readById(data.items, normalizeItem).values()]
    .filter((item) => listIds.has(item.listId))
    .map((item) => (item.photoId && !photos.has(item.photoId) ? { ...item, photoId: null } : item));
  return { lists, items, photos: [...photos.values()] };
}

/**
 * @param {{ updatedAt: string }} incoming
 * @param {{ updatedAt: string }} existing
 */
const isNewer = (incoming, existing) => Date.parse(incoming.updatedAt) > Date.parse(existing.updatedAt);

/**
 * @param {StashList} incoming From the backup, and newer than the device's copy.
 * @param {StashList | null} existing
 * @param {ReadonlySet<string>} backupPhotoIds
 * @returns {ListWrite}
 */
function planListWrite(incoming, existing, backupPhotoIds) {
  const oldCover = existing?.coverPhotoId ?? null;
  // A picture the file doesn't carry can't replace the one here, so this device's is kept.
  const isCoverMissing = incoming.coverPhotoId !== null && !backupPhotoIds.has(incoming.coverPhotoId);
  const list = isCoverMissing ? { ...incoming, coverPhotoId: oldCover } : incoming;
  return { list, removedPhotoId: oldCover && oldCover !== list.coverPhotoId ? oldCover : null };
}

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
  const backupPhotoIds = new Set(backup.photos.map((photo) => photo.id));
  const listWrites = backup.lists.flatMap((incoming) => {
    const existing = listsById.get(incoming.id);
    return !existing || isNewer(incoming, existing) ? [planListWrite(incoming, existing ?? null, backupPhotoIds)] : [];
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
  return { listWrites, itemWrites, newLists: listWrites.filter((write) => !listsById.has(write.list.id)).length, unchangedItems };
}

/**
 * @param {Date | null} lastBackup
 * @param {Date} now
 * @param {number} itemCount
 * @returns {boolean} Whether to nudge the person to back up a list.
 */
export const isBackupDue = (lastBackup, now, itemCount) =>
  itemCount > 0 && (lastBackup === null || now.getTime() - lastBackup.getTime() > BACKUP_REMINDER_DAYS * DAY_MS);
