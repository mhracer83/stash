// @ts-check
/** Cards for the items in a list, and for the lists on the home screen. */
import { plural } from '../domain/format.js';
import { createElement } from './dom.js';
import { thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */

/**
 * @param {string} name Its first letter stands in when there's no picture.
 * @param {string | null} photoId
 * @returns {HTMLElement}
 */
function renderThumb(name, photoId) {
  const thumb = createElement('span', { className: 'card-thumb', text: name.charAt(0).toLocaleUpperCase() });
  if (photoId) {
    thumbnailUrl(photoId).then((url) => {
      if (url) thumb.replaceChildren(createElement('img', { attributes: { src: url, alt: '' } }));
    });
  }
  return thumb;
}

/**
 * @param {string} id
 * @param {HTMLElement} thumb
 * @param {string} title
 * @param {string[]} lines Shown under the title when not blank.
 * @param {string} [aside] Shown at the right, e.g. a count.
 * @returns {HTMLLIElement}
 */
function renderCard(id, thumb, title, lines, aside) {
  const text = createElement('span', { className: 'card-text' }, [
    createElement('span', { className: 'card-title', text: title }),
    ...lines.filter(Boolean).map((line) => createElement('span', { className: 'card-line', text: line })),
  ]);
  const children = [thumb, text, ...(aside ? [createElement('span', { className: 'card-aside', text: aside })] : [])];
  return createElement('li', {}, [createElement('button', { className: 'card', attributes: { type: 'button', 'data-id': id } }, children)]);
}

/**
 * @param {HTMLElement} container
 * @param {ReadonlyArray<Item>} items
 */
export function renderItemCards(container, items) {
  container.replaceChildren(
    ...items.map((item) =>
      renderCard(item.id, renderThumb(item.name, item.photoId), item.name, [item.description.split('\n')[0] ?? '', item.serial ? `S/N ${item.serial}` : '']),
    ),
  );
}

/**
 * @param {HTMLElement} container
 * @param {ReadonlyArray<StashList>} lists
 * @param {Map<string, Item[]>} itemsByList
 */
export function renderListCards(container, lists, itemsByList) {
  container.replaceChildren(
    ...lists.map((list) => {
      const items = itemsByList.get(list.id) ?? [];
      const cover = items.find((item) => item.photoId)?.photoId ?? null;
      return renderCard(list.id, renderThumb(list.name, cover), list.name, [plural(items.length, 'item')], '›');
    }),
  );
}

/**
 * @param {HTMLElement} container
 * @param {(id: string) => void} onOpen Called with the id of the card tapped.
 */
export function onCardOpen(container, onOpen) {
  container.addEventListener('click', (event) => {
    const card = event.target instanceof Element ? event.target.closest('[data-id]') : null;
    if (card instanceof HTMLElement && card.dataset.id) onOpen(card.dataset.id);
  });
}
