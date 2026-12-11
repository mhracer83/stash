// @ts-check
/**
 * The printout: a table of a list's items with their pictures. Built into a section that
 * only shows when printing, then handed to the browser's print dialog (on iPhone that
 * also offers saving as a PDF).
 */
import { sortItems } from '../domain/catalog.js';
import { formatShortDate, plural } from '../domain/format.js';
import { createElement, getElement } from './dom.js';
import { thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */

const COLUMNS = ['Picture', 'Item', 'Serial number', 'Notes'];

/**
 * @param {Item} item
 * @returns {Promise<HTMLTableRowElement>}
 */
async function renderRow(item) {
  const url = item.photoId ? await thumbnailUrl(item.photoId) : null;
  const picture = url ? createElement('img', { attributes: { src: url, alt: '' } }) : createElement('span', { className: 'print-no-photo', text: 'No picture' });
  const name = createElement('td', {}, [
    createElement('strong', { text: item.name }),
    ...(item.description ? [createElement('div', { className: 'print-text', text: item.description })] : []),
  ]);
  return createElement('tr', {}, [
    createElement('td', { className: 'print-photo' }, [picture]),
    name,
    createElement('td', { text: item.serial }),
    createElement('td', { className: 'print-text', text: item.notes }),
  ]);
}

/**
 * @param {StashList} list
 * @param {ReadonlyArray<Item>} items
 * @returns {Promise<void>} Resolves once the print dialog has been opened.
 */
export async function printList(list, items) {
  const section = getElement('print-view');
  const rows = await Promise.all(sortItems(items, 'name').map(renderRow));
  section.replaceChildren(
    createElement('h1', { text: list.name }),
    createElement('p', { className: 'print-meta', text: `${plural(items.length, 'item')} · Printed ${formatShortDate(new Date())}` }),
    createElement('table', {}, [
      createElement('thead', {}, [createElement('tr', {}, COLUMNS.map((title) => createElement('th', { text: title })))]),
      createElement('tbody', {}, rows),
    ]),
  );
  // Pictures must be decoded first, or the page can print with blank boxes.
  await Promise.all([...section.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
  window.print();
}
