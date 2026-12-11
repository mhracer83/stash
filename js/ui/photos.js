// @ts-check
/**
 * Turning a picked picture into what's stored: a full-size copy small enough to keep many of,
 * and a thumbnail for the list. Also hands out display URLs for saved thumbnails.
 */
import { fitWithin } from '../domain/photoData.js';
import { loadPhoto } from './database.js';

/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */

// Large enough to read a serial-number plate; a phone photo shrinks to roughly 300–500 KB.
const FULL_EDGE_PX = 1600;
const FULL_QUALITY = 0.82;
// Sharp at the 1.5-inch size the printout uses, as well as in the list.
const THUMB_EDGE_PX = 480;
const THUMB_QUALITY = 0.75;
const PHOTO_TYPE = 'image/jpeg';

/**
 * @param {Blob} file
 * @returns {Promise<HTMLImageElement>} Decoded, with the photo's own rotation applied by the browser.
 */
export async function decodeImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * @param {HTMLImageElement} image
 * @param {number} maxEdge
 * @param {number} quality
 * @returns {Promise<Blob>}
 */
function shrink(image, maxEdge, quality) {
  const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error('Canvas drawing is not available.'));
  context.drawImage(image, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the photo.'))), PHOTO_TYPE, quality);
  });
}

/**
 * @param {Blob} file A photo from the camera or library.
 * @param {string} id
 * @returns {Promise<PhotoRecord>}
 */
export async function makePhoto(file, id) {
  const image = await decodeImage(file);
  const [full, thumb] = await Promise.all([shrink(image, FULL_EDGE_PX, FULL_QUALITY), shrink(image, THUMB_EDGE_PX, THUMB_QUALITY)]);
  return { id, full, thumb };
}

/**
 * @param {Blob} file
 * @param {number} size
 * @returns {Promise<string>} The middle square of the picture as a PNG data URL, size × size.
 */
export async function cropToSquare(file, size) {
  const image = await decodeImage(file);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas drawing is not available.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/png');
}

/** @type {Map<string, Promise<string | null>>} */
const thumbnailUrls = new Map();

/**
 * @param {string} id
 * @returns {Promise<string | null>} A URL to show the saved thumbnail, shared and reused; null if it's missing.
 */
export function thumbnailUrl(id) {
  let url = thumbnailUrls.get(id);
  if (!url) {
    url = loadPhoto(id)
      .then((record) => (record ? URL.createObjectURL(record.thumb) : null))
      .catch((error) => {
        console.warn(`Could not load photo ${id}`, error);
        return null;
      });
    thumbnailUrls.set(id, url);
    // A missing photo may turn up later (from a restored backup), so that answer isn't kept.
    url.then((result) => {
      if (result === null) thumbnailUrls.delete(id);
    });
  }
  return url;
}

/**
 * Releases thumbnail URLs for photos that were deleted or replaced.
 * @param {Iterable<string>} ids
 */
export function forgetThumbnails(ids) {
  for (const id of ids) {
    const url = thumbnailUrls.get(id);
    if (!url) continue;
    thumbnailUrls.delete(id);
    url.then((result) => {
      if (result) URL.revokeObjectURL(result);
    });
  }
}
