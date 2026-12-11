// @ts-check
/** Backup & export: saving and restoring backup files, the spreadsheet export, and storage notes. */
import { nameBackupFile, parseBackup, planImport, serializeBackup } from '../domain/backup.js';
import { sortItems } from '../domain/catalog.js';
import { itemsToCsv } from '../domain/csv.js';
import { formatBytes, formatShortDate, isoDay } from '../domain/format.js';
import { base64ToBlob, blobToBase64 } from '../domain/photoData.js';
import { loadAllPhotos, loadItems, saveItem, storageUsedBytes } from './database.js';
import { getButton, getElement, getInput } from './dom.js';
import { saveFile } from './files.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/backup.js').EncodedPhoto} EncodedPhoto */
/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */

const LAST_BACKUP_KEY = 'stash.lastBackup';

/** @returns {Date | null} When a backup was last saved from this device. */
export function readLastBackup() {
  try {
    const saved = localStorage.getItem(LAST_BACKUP_KEY);
    const date = saved ? new Date(saved) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  } catch (error) {
    console.warn('Could not read the last backup date', error);
    return null;
  }
}

/** @param {Date} date */
function writeLastBackup(date) {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, date.toISOString());
  } catch (error) {
    console.warn('Could not save the last backup date', error);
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
 * @param {number} count
 * @param {string} noun
 */
const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * @param {{ getItems: () => ReadonlyArray<Item>, onChanged: (changedPhotoIds: string[]) => Promise<void>, onBackedUp: () => void }} options
 * @returns {{ refresh: () => void, reveal: () => void }}
 */
export function setupBackupPanel({ getItems, onChanged, onBackedUp }) {
  const section = /** @type {HTMLDetailsElement} */ (getElement('backup-section'));
  const exportButton = getButton('export-backup');
  const csvButton = getButton('export-csv');
  const importInput = getInput('import-backup');
  const readyButton = getButton('save-prepared-file');
  const status = getElement('backup-status');
  const lastBackupText = getElement('last-backup');
  const storageText = getElement('storage-info');

  /** @type {{ file: File, isBackup: boolean } | null} */
  let prepared = null;

  /**
   * @param {string} text
   * @param {boolean} [isError]
   */
  function setStatus(text, isError = false) {
    status.textContent = text;
    status.classList.toggle('status--error', isError);
  }

  /** @param {boolean} busy */
  function setBusy(busy) {
    exportButton.disabled = busy;
    csvButton.disabled = busy;
    importInput.disabled = busy;
  }

  function refresh() {
    const last = readLastBackup();
    lastBackupText.textContent = last ? `Last backup: ${formatShortDate(last)}.` : 'No backup saved from this device yet.';
    storageUsedBytes().then((bytes) => {
      storageText.textContent = `Everything is stored only on this device${bytes ? `, using about ${formatBytes(bytes)}` : ''}. Nothing is uploaded.`;
    });
  }

  /**
   * @param {File} file
   * @param {boolean} isBackup
   * @param {string} doneMessage
   * @param {boolean} [isDirectTap]
   */
  async function deliver(file, isBackup, doneMessage, isDirectTap = false) {
    const result = await saveFile(file, isDirectTap);
    if (result === 'needs-tap') {
      prepared = { file, isBackup };
      readyButton.textContent = `Save ${file.name}`;
      readyButton.hidden = false;
      setStatus('Your file is ready. Tap the button to save it.');
      return;
    }
    prepared = null;
    readyButton.hidden = true;
    if (result === 'cancelled') {
      setStatus('Not saved.');
      return;
    }
    if (isBackup) {
      writeLastBackup(new Date());
      onBackedUp();
      refresh();
    }
    setStatus(doneMessage);
  }

  exportButton.addEventListener('click', async () => {
    setBusy(true);
    setStatus('Preparing backup…');
    try {
      const [items, photos] = await Promise.all([loadItems(), loadAllPhotos()]);
      const used = new Set(items.flatMap((item) => item.photoIds));
      const encoded = await Promise.all(photos.filter((photo) => used.has(photo.id)).map(encodePhoto));
      const now = new Date();
      const file = new File([serializeBackup({ items, photos: encoded }, now)], nameBackupFile(now), { type: 'application/json' });
      await deliver(file, true, `Backup saved: ${plural(items.length, 'item')}, ${plural(encoded.length, 'photo')} (${formatBytes(file.size)}). Keep it somewhere other than this device, like iCloud Drive or email.`);
    } catch (error) {
      console.error('Backup failed', error);
      setStatus('Couldn’t make the backup. Please try again.', true);
    } finally {
      setBusy(false);
    }
  });

  csvButton.addEventListener('click', async () => {
    const items = sortItems(getItems(), 'name');
    const file = new File([itemsToCsv(items)], `stash-items-${isoDay(new Date())}.csv`, { type: 'text/csv' });
    try {
      await deliver(file, false, `Spreadsheet saved with ${plural(items.length, 'item')}.`);
    } catch (error) {
      console.error('CSV export failed', error);
      setStatus('Couldn’t export the spreadsheet.', true);
    }
  });

  readyButton.addEventListener('click', () => {
    if (!prepared) return;
    const { file, isBackup } = prepared;
    deliver(file, isBackup, isBackup ? 'Backup saved.' : 'Spreadsheet saved.', true).catch((error) => {
      console.error('Saving the file failed', error);
      setStatus('Couldn’t save the file.', true);
    });
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    setBusy(true);
    setStatus('Reading backup…');
    try {
      const backup = parseBackup(await file.text());
      if (!backup) {
        setStatus('That file isn’t a Stash backup, or it was made by a newer version of Stash.', true);
        return;
      }
      const { writes, unchanged } = planImport(await loadItems(), backup.items);
      const photosById = new Map(backup.photos.map((photo) => [photo.id, photo]));
      /** @type {string[]} */
      const changedPhotoIds = [];
      for (const { item, removedPhotoIds } of writes) {
        const photos = item.photoIds.flatMap((id) => {
          const photo = photosById.get(id);
          return photo ? [decodePhoto(photo)] : [];
        });
        await saveItem(item, photos, removedPhotoIds);
        changedPhotoIds.push(...item.photoIds, ...removedPhotoIds);
      }
      const added = writes.filter((write) => write.isNew).length;
      const updated = writes.length - added;
      await onChanged(changedPhotoIds);
      refresh();
      setStatus(`Restored: ${added} new, ${updated} updated, ${unchanged} already up to date.`);
    } catch (error) {
      console.error('Restore failed', error);
      setStatus(error instanceof Error && error.name === 'QuotaExceededError'
        ? 'This device ran out of room while restoring. Some items may not have been added.'
        : 'Couldn’t restore that backup.', true);
    } finally {
      setBusy(false);
    }
  });

  refresh();
  return {
    refresh,
    reveal: () => {
      section.open = true;
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  };
}
