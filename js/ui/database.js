// @ts-check
/**
 * Storage: IndexedDB in this browser, on this device only. Lists, items and pictures are
 * kept in separate stores, so lists load without reading every picture.
 */
import { normalizeItem } from '../domain/items.js';
import { normalizeList } from '../domain/lists.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */
/** @typedef {{ id: string, full: Blob, thumb: Blob }} PhotoRecord */

const DATABASE_NAME = 'stash';
// Version 2 added lists.
const DATABASE_VERSION = 2;
const LISTS = 'lists';
const ITEMS = 'items';
const PHOTOS = 'photos';

/** @type {Promise<IDBDatabase> | null} */
let opening = null;

/** @returns {Promise<IDBDatabase>} */
function openDatabase() {
  opening ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser has no IndexedDB storage.'));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const store of [LISTS, ITEMS, PHOTOS]) {
        if (!database.objectStoreNames.contains(store)) database.createObjectStore(store, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      // Another tab upgrading the database needs this one to let go.
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error);
  });
  // A failed open is retried next time rather than remembered.
  opening.catch(() => {
    opening = null;
  });
  return opening;
}

/**
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
const settle = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/**
 * @param {IDBTransaction} transaction
 * @returns {Promise<void>} Resolves once everything in it is saved.
 */
const committed = (transaction) =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Saving was cancelled.'));
  });

/**
 * @param {unknown} record
 * @returns {record is PhotoRecord}
 */
const isPhotoRecord = (record) =>
  typeof record === 'object' && record !== null && 'id' in record && 'full' in record && 'thumb' in record &&
  record.full instanceof Blob && record.thumb instanceof Blob;

/**
 * @template T
 * @param {string} store
 * @param {(raw: unknown) => T | null} read
 * @returns {Promise<T[]>}
 */
async function loadAll(store, read) {
  const database = await openDatabase();
  const records = await settle(database.transaction(store).objectStore(store).getAll());
  return records.map(read).filter((value) => value !== null);
}

/** @returns {Promise<{ lists: StashList[], items: Item[] }>} */
export async function loadCatalog() {
  const [lists, items] = await Promise.all([loadAll(LISTS, normalizeList), loadAll(ITEMS, normalizeItem)]);
  return { lists, items };
}

/** @returns {Promise<PhotoRecord[]>} */
export const loadAllPhotos = () => loadAll(PHOTOS, (record) => (isPhotoRecord(record) ? record : null));

/**
 * @param {string} id
 * @returns {Promise<PhotoRecord | null>}
 */
export async function loadPhoto(id) {
  const database = await openDatabase();
  const record = await settle(database.transaction(PHOTOS).objectStore(PHOTOS).get(id));
  return isPhotoRecord(record) ? record : null;
}

/**
 * Saves lists, items and picture changes together, so a failure leaves nothing half-done.
 * @param {object} changes
 * @param {ReadonlyArray<StashList>} [changes.lists]
 * @param {ReadonlyArray<Item>} [changes.items]
 * @param {ReadonlyArray<PhotoRecord>} [changes.addedPhotos]
 * @param {ReadonlyArray<string>} [changes.removedPhotoIds]
 * @returns {Promise<void>}
 */
export async function saveChanges({ lists = [], items = [], addedPhotos = [], removedPhotoIds = [] }) {
  const database = await openDatabase();
  const transaction = database.transaction([LISTS, ITEMS, PHOTOS], 'readwrite');
  const photos = transaction.objectStore(PHOTOS);
  for (const list of lists) transaction.objectStore(LISTS).put(list);
  for (const item of items) transaction.objectStore(ITEMS).put(item);
  for (const photo of addedPhotos) photos.put(photo);
  for (const id of removedPhotoIds) photos.delete(id);
  await committed(transaction);
}

/**
 * @param {ReadonlyArray<Item>} items
 * @returns {Promise<void>} Resolves once the items and their pictures are gone.
 */
export async function deleteItems(items) {
  const database = await openDatabase();
  const transaction = database.transaction([ITEMS, PHOTOS], 'readwrite');
  for (const item of items) {
    transaction.objectStore(ITEMS).delete(item.id);
    if (item.photoId) transaction.objectStore(PHOTOS).delete(item.photoId);
  }
  await committed(transaction);
}

/**
 * @param {StashList} list
 * @param {ReadonlyArray<Item>} items The list's items, deleted with it.
 * @returns {Promise<void>} Resolves once the list, its items and all their pictures are gone.
 */
export async function deleteList(list, items) {
  const database = await openDatabase();
  const transaction = database.transaction([LISTS, ITEMS, PHOTOS], 'readwrite');
  transaction.objectStore(LISTS).delete(list.id);
  if (list.coverPhotoId) transaction.objectStore(PHOTOS).delete(list.coverPhotoId);
  for (const item of items) {
    transaction.objectStore(ITEMS).delete(item.id);
    if (item.photoId) transaction.objectStore(PHOTOS).delete(item.photoId);
  }
  await committed(transaction);
}

/**
 * Asks the browser not to clear Stash's data when the device is low on space. Browsers may
 * say no; the data is still kept, just with less of a promise.
 * @returns {Promise<void>}
 */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch (error) {
    console.warn('Could not request persistent storage', error);
  }
}

/** @returns {Promise<number | null>} Bytes Stash is using on the device, when the browser says. */
export async function storageUsedBytes() {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return estimate?.usage ?? null;
  } catch (error) {
    console.warn('Could not read storage use', error);
    return null;
  }
}
