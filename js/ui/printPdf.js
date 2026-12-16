// @ts-check
/**
 * The printout as a PDF, for iPhone and iPad: the Home Screen app can't print a page at all,
 * and Safari stamps the page's address and date on every printed page. The share sheet the
 * PDF is handed to offers Print, as well as Save to Files and Mail.
 */
import { sortItems } from '../domain/catalog.js';
import { formatShortDate } from '../domain/format.js';
import { readJpegInfo, writePdf } from '../domain/pdf.js';
import { layoutPrintout, namePrintoutFile } from '../domain/printLayout.js';
import { loadPhoto } from './database.js';
import { isIosDevice } from './files.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */
/** @typedef {import('../domain/pdf.js').PdfImage} PdfImage */

const PDF_TYPE = 'application/pdf';

/** @returns {boolean} Whether to print through a PDF instead of the page: on iPhone and iPad. */
export const shouldPrintAsPdf = isIosDevice;

/**
 * @param {string} photoId
 * @param {string} imageId
 * @returns {Promise<PdfImage | null>} The saved thumbnail, or null if it's missing or not a JPEG.
 */
async function loadPdfImage(photoId, imageId) {
  const record = await loadPhoto(photoId);
  if (!record) return null;
  const bytes = new Uint8Array(await record.thumb.arrayBuffer());
  const info = readJpegInfo(bytes);
  if (!info) console.warn(`Picture ${photoId} can't go in a PDF; it's left out`);
  return info ? { id: imageId, bytes, ...info } : null;
}

/**
 * @param {StashList} list
 * @param {ReadonlyArray<Item>} items
 * @param {string} appName
 * @returns {Promise<File>}
 */
export async function makePrintoutPdf(list, items, appName) {
  const sorted = sortItems(items, 'name');
  const photoIds = [...new Set(sorted.flatMap((item) => (item.photoId ? [item.photoId] : [])))];
  // One at a time keeps memory low on a phone with a long list.
  /** @type {Map<string, PdfImage>} */
  const images = new Map();
  for (const [index, photoId] of photoIds.entries()) {
    const image = await loadPdfImage(photoId, `Im${index + 1}`);
    if (image) images.set(photoId, image);
  }
  const now = new Date();
  const pages = layoutPrintout({ appName, listName: list.name, items: sorted, printedOn: formatShortDate(now), pictures: images });
  const bytes = writePdf({ title: `${list.name} · ${appName}`, pages, images: [...images.values()] });
  return new File([bytes], namePrintoutFile(list.name, now), { type: PDF_TYPE });
}
