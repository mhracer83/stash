// @ts-check
/**
 * Backup files: every item plus its photos, so the catalog can be kept safe or moved to
 * another device. Pure; reading and writing the files lives in ui/backupPanel.js.
 */
import { isoDay } from './format.js';
import { isPlainObject, normalizeItem } from './items.js';

/** @typedef {import('./items.js').Item} Item */
/**
 * A photo written into a backup as base64 text.
 * @typedef {{ id: string, type: string, data: string, thumbType: string, thumb: string }} EncodedPhoto
 */
/** @typedef {{ items: Item[], photos: EncodedPhoto[] }} BackupContents */
/** @typedef {{ item: Item, removedPhotoIds: string[], isNew: boolean }} ImportWrite */

// Marks a file as ours, so an unrelated JSON file is rejected instead of half-read.
const BACKUP_FORMAT = 'stash-backup';
const BACKUP_VERSION = 1;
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
 * @returns {string} e.g. "stash-backup-2026-12-11.json"
 */
export const nameBackupFile = (exportedAt) => `stash-backup-${isoDay(exportedAt)}.json`;

/**
 * @param {unknown} raw
 * @returns {EncodedPhoto | null}
 */
function parsePhoto(raw) {
  if (!isPlainObject(raw)) return null;
  const { id, type, data, thumbType, thumb } = raw;
  const isImageType = (/** @type {unknown} */ value) => typeof value === 'string' && value.startsWith('image/');
  if (typeof id !== 'string' || !id || typeof data !== 'string' || !data || typeof thumb !== 'string' || !thumb) return null;
  if (!isImageType(type) || !isImageType(thumbType)) return null;
  return { id, type: /** @type {string} */ (type), data, thumbType: /** @type {string} */ (thumbType), thumb };
}

/**
 * Reads a backup file's text. Unusable items or photos inside it are dropped, as are
 * references to photos the file doesn't contain.
 * @param {string} text
 * @returns {BackupContents | null} Null if it isn't a Stash backup, or is from a newer version of Stash.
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
  if (!isPlainObject(data) || data.format !== BACKUP_FORMAT) return null;
  // A newer layout could mean something different by the same fields, so it isn't guessed at.
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) return null;

  /** @type {Map<string, EncodedPhoto>} */
  const photos = new Map();
  for (const raw of Array.isArray(data.photos) ? data.photos : []) {
    const photo = parsePhoto(raw);
    if (photo) photos.set(photo.id, photo);
  }
  /** @type {Map<string, Item>} */
  const items = new Map();
  for (const raw of Array.isArray(data.items) ? data.items : []) {
    const item = normalizeItem(raw);
    if (item) items.set(item.id, { ...item, photoIds: item.photoIds.filter((id) => photos.has(id)) });
  }
  return { items: [...items.values()], photos: [...photos.values()] };
}

/**
 * Works out what restoring a backup changes. Items not on this device are added; items
 * edited more recently in the backup replace this device's copy; nothing is deleted.
 * @param {ReadonlyArray<Item>} current
 * @param {ReadonlyArray<Item>} imported
 * @returns {{ writes: ImportWrite[], unchanged: number }}
 */
export function planImport(current, imported) {
  const currentById = new Map(current.map((item) => [item.id, item]));
  /** @type {ImportWrite[]} */
  const writes = [];
  let unchanged = 0;
  for (const item of imported) {
    const existing = currentById.get(item.id);
    if (!existing) {
      writes.push({ item, removedPhotoIds: [], isNew: true });
    } else if (Date.parse(item.updatedAt) > Date.parse(existing.updatedAt)) {
      const kept = new Set(item.photoIds);
      writes.push({ item, removedPhotoIds: existing.photoIds.filter((id) => !kept.has(id)), isNew: false });
    } else {
      unchanged += 1;
    }
  }
  return { writes, unchanged };
}

/**
 * @param {Date | null} lastBackup
 * @param {Date} now
 * @param {number} itemCount
 * @returns {boolean} Whether to nudge the person to make a backup.
 */
export const isBackupDue = (lastBackup, now, itemCount) =>
  itemCount > 0 && (lastBackup === null || now.getTime() - lastBackup.getTime() > BACKUP_REMINDER_DAYS * DAY_MS);
