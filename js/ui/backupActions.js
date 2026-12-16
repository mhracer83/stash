// @ts-check
/**
 * Making backup files of one or all lists, restoring them, and remembering when each list
 * was last backed up.
 */
import { nameBackupFile, parseBackup, planImport, serializeBackup } from '../domain/backup.js';
import { formatBytes, plural } from '../domain/format.js';
import { isPlainObject } from '../domain/items.js';
import { base64ToBlob, blobToBase64 } from '../domain/photoData.js';
import { loadAllPhotos, loadCatalog, saveChanges } from './database.js';
import { appName } from './personalize.js';

/** @typedef {import('../domain/lists.js').StashList} StashList */
/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/backup.js').EncodedPhoto} EncodedPhoto */
/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */
/** @typedef {import('./fileDelivery.js').DeliverFile} DeliverFile */

const BACKUP_DATES_KEY = 'stash.backupDates';
const BACKUP_READY = Object.freeze({ title: 'Your backup is ready', action: 'Save file' });

/** @returns {Record<string, string>} When each list was last backed up, by list id. */
function readBackupDates() {
  try {
    const saved = JSON.parse(localStorage.getItem(BACKUP_DATES_KEY) ?? '{}');
    return isPlainObject(saved) ? /** @type {Record<string, string>} */ (saved) : {};
  } catch (error) {
    console.warn('Could not read backup dates', error);
    return {};
  }
}

/**
 * @param {string} listId
 * @returns {Date | null}
 */
export function lastBackupOf(listId) {
  const saved = readBackupDates()[listId];
  const date = saved ? new Date(saved) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/**
 * @param {ReadonlyArray<string>} listIds
 * @param {Date} date
 */
function recordBackup(listIds, date) {
  const dates = readBackupDates();
  for (const id of listIds) dates[id] = date.toISOString();
  try {
    localStorage.setItem(BACKUP_DATES_KEY, JSON.stringify(dates));
  } catch (error) {
    console.warn('Could not save backup dates', error);
  }
}

/**
 * @param {PhotoRecord} photo
 * @returns {Promise<EncodedPhoto>}
 */
const encodePhoto = async (photo) => ({
  id: photo.id,
  type: photo.full.type || 'image/jpeg',
  data: await blobToBase64(photo.full),
  thumbType: photo.thumb.type || 'image/jpeg',
  thumb: await blobToBase64(photo.thumb),
});

/**
 * @param {EncodedPhoto} photo
 * @returns {PhotoRecord}
 */
const decodePhoto = (photo) => ({ id: photo.id, full: base64ToBlob(photo.data, photo.type), thumb: base64ToBlob(photo.thumb, photo.thumbType) });

/**
 * Saves one restored list or item along with its picture.
 * @param {{ lists?: StashList[], items?: Item[] }} record
 * @param {string | null} photoId The picture it shows.
 * @param {string | null} removedPhotoId The picture it no longer shows.
 * @param {ReadonlyMap<string, EncodedPhoto>} photosById From the backup.
 * @returns {Promise<string[]>} The pictures added or removed.
 */
async function saveWithPhoto(record, photoId, removedPhotoId, photosById) {
  const photo = photoId ? photosById.get(photoId) : undefined;
  await saveChanges({ ...record, addedPhotos: photo ? [decodePhoto(photo)] : [], removedPhotoIds: removedPhotoId ? [removedPhotoId] : [] });
  return [photo?.id ?? null, removedPhotoId].filter((id) => id !== null);
}

/**
 * @param {import('../domain/backup.js').ImportPlan} plan
 * @returns {string} e.g. "Restored: 1 new list; 3 new items, 1 updated, 0 already up to date."
 */
function describeRestore(plan) {
  const added = plan.itemWrites.filter((write) => write.isNew).length;
  const updated = plan.itemWrites.length - added;
  const lists = plan.newLists ? `${plural(plan.newLists, 'new list')}; ` : '';
  return `Restored: ${lists}${added} new ${added === 1 ? 'item' : 'items'}, ${updated} updated, ${plan.unchangedItems} already up to date.`;
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
const isOutOfSpace = (error) => error instanceof Error && error.name === 'QuotaExceededError';

/**
 * @param {DeliverFile} deliverFile
 * @returns {{
 *   backUp: (lists: ReadonlyArray<StashList>, isAll: boolean) => Promise<string>,
 *   restore: (file: File) => Promise<{ message: string, changedPhotoIds: string[] }>,
 * }} Both resolve to a message for the person, and reject with one as the error's message.
 */
export function createBackupActions(deliverFile) {

  return {
    async backUp(lists, isAll) {
      try {
        const listIds = new Set(lists.map((list) => list.id));
        const [catalog, photos] = await Promise.all([loadCatalog(), loadAllPhotos()]);
        const items = catalog.items.filter((item) => listIds.has(item.listId));
        const used = new Set([...items.map((item) => item.photoId), ...lists.map((list) => list.coverPhotoId)]);
        const encoded = await Promise.all(photos.filter((photo) => used.has(photo.id)).map(encodePhoto));
        const now = new Date();
        const text = serializeBackup({ lists: [...lists], items, photos: encoded }, now);
        const file = new File([text], nameBackupFile(now, isAll ? null : (lists[0]?.name ?? null)), { type: 'application/json' });
        if (!(await deliverFile(file, BACKUP_READY))) return 'Backup not saved.';
        recordBackup([...listIds], now);
        const what = isAll ? `${plural(lists.length, 'list')}, ${plural(items.length, 'item')}` : plural(items.length, 'item');
        return `Backup saved (${what}, ${formatBytes(file.size)}). Keep the file somewhere other than this device, like iCloud Drive or email.`;
      } catch (error) {
        console.error('Backup failed', error);
        throw new Error('Couldn’t make the backup. Please try again.', { cause: error });
      }
    },

    async restore(file) {
      /** @type {import('../domain/backup.js').BackupContents | null} */
      let backup;
      try {
        backup = parseBackup(await file.text());
      } catch (error) {
        console.error('Could not read backup', error);
        backup = null;
      }
      if (!backup) throw new Error(`That file isn’t a ${appName()} backup, or it was made by a different version of ${appName()}.`);
      try {
        const plan = planImport(await loadCatalog(), backup);
        const photosById = new Map(backup.photos.map((photo) => [photo.id, photo]));
        /** @type {string[]} */
        const changedPhotoIds = [];
        // One list or item at a time keeps memory low with many pictures, and keeps what's done if space runs out.
        for (const { list, removedPhotoId } of plan.listWrites) {
          changedPhotoIds.push(...(await saveWithPhoto({ lists: [list] }, list.coverPhotoId, removedPhotoId, photosById)));
        }
        for (const { item, removedPhotoId } of plan.itemWrites) {
          changedPhotoIds.push(...(await saveWithPhoto({ items: [item] }, item.photoId, removedPhotoId, photosById)));
        }
        return { message: describeRestore(plan), changedPhotoIds };
      } catch (error) {
        console.error('Restore failed', error);
        throw new Error(isOutOfSpace(error)
          ? 'This device ran out of room while restoring. Some items may not have been added.'
          : 'Couldn’t finish restoring. Items restored so far have been kept; try again to finish.', { cause: error });
      }
    },
  };
}
