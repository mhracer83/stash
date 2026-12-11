// @ts-check
/**
 * The catalog's storage: IndexedDB in this browser, on this device only. Items and photos
 * are kept in separate stores so the list loads without reading every photo.
 */
import { normalizeItem } from '../domain/items.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {{ id: string, full: Blob, thumb: Blob }} PhotoRecord */

const DATABASE_NAME = 'stash';
const DATABASE_VERSION = 1;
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
      if (!database.objectStoreNames.contains(ITEMS)) database.createObjectStore(ITEMS, { keyPath: 'id' });
      if (!database.objectStoreNames.contains(PHOTOS)) database.createObjectStore(PHOTOS, { keyPath: 'id' });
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

/** @returns {Promise<Item[]>} */
export async function loadItems() {
  const database = await openDatabase();
  const records = await settle(database.transaction(ITEMS).objectStore(ITEMS).getAll());
  return records.map(normalizeItem).filter((item) => item !== null);
}

/**
 * @param {string} id
 * @returns {Promise<PhotoRecord | null>}
 */
export async function loadPhoto(id) {
  const database = await openDatabase();
  const record = await settle(database.transaction(PHOTOS).objectStore(PHOTOS).get(id));
  return isPhotoRecord(record) ? record : null;
}

/** @returns {Promise<PhotoRecord[]>} */
export async function loadAllPhotos() {
  const database = await openDatabase();
  const records = await settle(database.transaction(PHOTOS).objectStore(PHOTOS).getAll());
  return records.filter(isPhotoRecord);
}

/**
 * Saves an item and its photo changes together, so a failure leaves neither half-done.
 * @param {Item} item
 * @param {ReadonlyArray<PhotoRecord>} [addedPhotos]
 * @param {ReadonlyArray<string>} [removedPhotoIds]
 * @returns {Promise<void>}
 */
export async function saveItem(item, addedPhotos = [], removedPhotoIds = []) {
  const database = await openDatabase();
  const transaction = database.transaction([ITEMS, PHOTOS], 'readwrite');
  const photos = transaction.objectStore(PHOTOS);
  transaction.objectStore(ITEMS).put(item);
  for (const photo of addedPhotos) photos.put(photo);
  for (const id of removedPhotoIds) photos.delete(id);
  await committed(transaction);
}

/**
 * @param {Item} item
 * @returns {Promise<void>} Resolves once the item and its photos are gone.
 */
export async function deleteItem(item) {
  const database = await openDatabase();
  const transaction = database.transaction([ITEMS, PHOTOS], 'readwrite');
  const photos = transaction.objectStore(PHOTOS);
  transaction.objectStore(ITEMS).delete(item.id);
  for (const id of item.photoIds) photos.delete(id);
  await committed(transaction);
}

/**
 * Asks the browser not to clear the catalog when the device is low on space. Browsers may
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

/** @returns {Promise<number | null>} Bytes this app is using on the device, when the browser says. */
export async function storageUsedBytes() {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return estimate?.usage ?? null;
  } catch (error) {
    console.warn('Could not read storage use', error);
    return null;
  }
}
