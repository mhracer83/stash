// @ts-check
/**
 * The printout: a list's items as a table with their pictures. Built into a section that
 * only shows when printing, then handed to the browser's print dialog (on iPhone that
 * also offers saving as a PDF).
 */
import { sortItems } from '../domain/catalog.js';
import { formatShortDate, plural } from '../domain/format.js';
import { formatQuantity } from '../domain/quantity.js';
import { createElement, getElement } from './dom.js';
import { appName } from './personalize.js';
import { thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */

const COLUMNS = [
  { title: '#', className: 'print-number' },
  { title: 'Picture', className: 'print-photo' },
  { title: 'Item', className: 'print-item' },
  { title: 'Serial no.', className: 'print-serial' },
  { title: 'Quantity', className: 'print-quantity' },
  { title: 'Notes', className: 'print-notes' },
];

/**
 * @param {string} text
 * @param {string} className
 * @returns {HTMLTableCellElement} The text, or a faint dash when there's none.
 */
const textCell = (text, className) =>
  text ? createElement('td', { className, text }) : createElement('td', { className: `${className} print-empty`, text: '—' });

/**
 * @param {Item} item
 * @param {number} index
 * @returns {Promise<HTMLTableRowElement>}
 */
async function renderRow(item, index) {
  const url = item.photoId ? await thumbnailUrl(item.photoId) : null;
  const picture = url
    ? createElement('span', { className: 'print-frame' }, [createElement('img', { attributes: { src: url, alt: '' } })])
    : createElement('span', { className: 'print-frame print-frame--empty', text: 'No picture' });
  return createElement('tr', {}, [
    createElement('td', { className: 'print-number', text: String(index + 1) }),
    createElement('td', { className: 'print-photo' }, [picture]),
    createElement('td', { className: 'print-item' }, [
      createElement('div', { className: 'print-name', text: item.name }),
      ...(item.description ? [createElement('div', { className: 'print-description', text: item.description })] : []),
    ]),
    textCell(item.serial, 'print-serial'),
    textCell(formatQuantity(item.quantity, item.unit), 'print-quantity'),
    textCell(item.notes, 'print-notes'),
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
  const withPictures = items.filter((item) => item.photoId).length;
  section.replaceChildren(
    createElement('header', { className: 'print-header' }, [
      createElement('div', {}, [
        createElement('p', { className: 'print-kicker', text: appName() }),
        createElement('h1', { text: list.name }),
      ]),
      createElement('div', { className: 'print-meta' }, [
        createElement('span', { className: 'print-count', text: plural(items.length, 'item') }),
        createElement('span', { text: `${withPictures} with ${withPictures === 1 ? 'a picture' : 'pictures'}` }),
        createElement('span', { text: `Printed ${formatShortDate(new Date())}` }),
      ]),
    ]),
    createElement('table', { className: 'print-table' }, [
      createElement('thead', {}, [createElement('tr', {}, COLUMNS.map(({ title, className }) => createElement('th', { className, text: title })))]),
      createElement('tbody', {}, rows),
    ]),
    createElement('footer', { className: 'print-footer' }, [
      createElement('span', { text: `${list.name} · ${plural(items.length, 'item')}` }),
      createElement('span', { text: 'End of list' }),
    ]),
  );
  // Pictures must be decoded first, or the page can print with blank boxes.
  await Promise.all([...section.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
  window.print();
}
