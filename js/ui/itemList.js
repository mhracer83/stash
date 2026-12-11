// @ts-check
/** The list of item cards. */
import { totalValueCents } from '../domain/catalog.js';
import { formatCents } from '../domain/format.js';
import { createElement } from './dom.js';
import { thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */

/**
 * @param {Item} item
 * @returns {HTMLElement}
 */
function renderThumb(item) {
  const thumb = createElement('span', { className: 'item-thumb', text: item.name.charAt(0).toLocaleUpperCase() });
  const photoId = item.photoIds[0];
  if (photoId) {
    thumbnailUrl(photoId).then((url) => {
      if (url) thumb.replaceChildren(createElement('img', { attributes: { src: url, alt: '' } }));
    });
  }
  return thumb;
}

/**
 * @param {Item} item
 * @returns {HTMLLIElement}
 */
function renderCard(item) {
  const meta = [item.category, item.location].filter(Boolean).join(' · ');
  const total = totalValueCents(item);
  const text = createElement('span', { className: 'item-text' }, [
    createElement('span', { className: 'item-name', text: item.name }),
    ...(meta ? [createElement('span', { className: 'item-meta', text: meta })] : []),
  ]);
  const figures = createElement('span', { className: 'item-figures' }, [
    ...(total !== null ? [createElement('span', { className: 'item-value', text: formatCents(total) })] : []),
    ...(item.quantity > 1 ? [createElement('span', { className: 'item-quantity', text: `× ${item.quantity}` })] : []),
  ]);
  const card = createElement('button', { className: 'item-card', attributes: { type: 'button', 'data-id': item.id } }, [
    renderThumb(item),
    text,
    figures,
  ]);
  return createElement('li', {}, [card]);
}

/**
 * @param {HTMLElement} list
 * @param {ReadonlyArray<Item>} items
 */
export function renderItemList(list, items) {
  list.replaceChildren(...items.map(renderCard));
}

/**
 * @param {HTMLElement} list
 * @param {(id: string) => void} onOpen Called with the id of the item tapped.
 */
export function onItemOpen(list, onOpen) {
  list.addEventListener('click', (event) => {
    const card = event.target instanceof Element ? event.target.closest('[data-id]') : null;
    if (card instanceof HTMLElement && card.dataset.id) onOpen(card.dataset.id);
  });
}
