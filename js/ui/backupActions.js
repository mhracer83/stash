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
import { getButton, getDialog, getElement } from './dom.js';
import { saveFile } from './files.js';
import { appName } from './personalize.js';

/** @typedef {import('../domain/lists.js').StashList} StashList */
/** @typedef {import('../domain/backup.js').EncodedPhoto} EncodedPhoto */
/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */

const BACKUP_DATES_KEY = 'stash.backupDates';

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
 * Saves a file, asking for one more tap through a small dialog when the browser insists.
 * @returns {(file: File) => Promise<boolean>} Resolves true once the file was handed over.
 */
function createFileDeliverer() {
  const dialog = getDialog('file-ready');
  const name = getElement('file-ready-name');
  const saveButton = getButton('file-ready-save');
  /** @type {{ file: File, resolve: (saved: boolean) => void } | null} */
  let waiting = null;

  saveButton.addEventListener('click', async () => {
    if (!waiting) return;
    const { file, resolve } = waiting;
    waiting = null;
    dialog.close();
    resolve((await saveFile(file, true)) !== 'cancelled');
  });
  dialog.addEventListener('close', () => {
    waiting?.resolve(false);
    waiting = null;
  });
  getButton('file-ready-cancel').addEventListener('click', () => dialog.close());

  return async (file) => {
    const result = await saveFile(file);
    if (result !== 'needs-tap') return result !== 'cancelled';
    name.textContent = file.name;
    dialog.showModal();
    return new Promise((resolve) => {
      waiting = { file, resolve };
    });
  };
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
const isOutOfSpace = (error) => error instanceof Error && error.name === 'QuotaExceededError';

/**
 * @returns {{
 *   backUp: (lists: ReadonlyArray<StashList>, isAll: boolean) => Promise<string>,
 *   restore: (file: File) => Promise<{ message: string, changedPhotoIds: string[] }>,
 * }} Both resolve to a message for the person, and reject with one as the error's message.
 */
export function createBackupActions() {
  const deliver = createFileDeliverer();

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
        if (!(await deliver(file))) return 'Backup not saved.';
        recordBackup([...listIds], now);
        const what = isAll ? `${plural(lists.length, 'list')}, ${plural(items.length, 'item')}` : plural(items.length, 'item');
        return `Backup saved (${what}, ${formatBytes(file.size)}). Keep the file somewhere other than this device, like iCloud Drive or email.`;
      } catch (error) {
        console.error('Backup failed', error);
        throw new Error('Couldn’t make the backup. Please try again.');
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
          const photo = list.coverPhotoId ? photosById.get(list.coverPhotoId) : undefined;
          await saveChanges({ lists: [list], addedPhotos: photo ? [decodePhoto(photo)] : [], removedPhotoIds: removedPhotoId ? [removedPhotoId] : [] });
          if (photo) changedPhotoIds.push(photo.id);
          if (removedPhotoId) changedPhotoIds.push(removedPhotoId);
        }
        for (const { item, removedPhotoId } of plan.itemWrites) {
          const photo = item.photoId ? photosById.get(item.photoId) : undefined;
          await saveChanges({ items: [item], addedPhotos: photo ? [decodePhoto(photo)] : [], removedPhotoIds: removedPhotoId ? [removedPhotoId] : [] });
          if (item.photoId) changedPhotoIds.push(item.photoId);
          if (removedPhotoId) changedPhotoIds.push(removedPhotoId);
        }
        const added = plan.itemWrites.filter((write) => write.isNew).length;
        const updated = plan.itemWrites.length - added;
        const lists = plan.newLists ? `${plural(plan.newLists, 'new list')}; ` : '';
        return {
          message: `Restored: ${lists}${added} new ${added === 1 ? 'item' : 'items'}, ${updated} updated, ${plan.unchangedItems} already up to date.`,
          changedPhotoIds,
        };
      } catch (error) {
        console.error('Restore failed', error);
        throw new Error(isOutOfSpace(error)
          ? 'This device ran out of room while restoring. Some items may not have been added.'
          : 'Couldn’t finish restoring. Items restored so far have been kept; try again to finish.');
      }
    },
  };
}
