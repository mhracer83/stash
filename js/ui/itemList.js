// @ts-check
/**
 * Cards for the items in a list, and for the lists on the home screen. A list card without
 * a fixed picture rotates through its items' pictures.
 */
import { plural } from '../domain/format.js';
import { listCoverPhotoIds } from '../domain/lists.js';
import { createElement } from './dom.js';
import { thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */
/** @typedef {{ thumb: HTMLElement, photoIds: string[], shown: number }} CoverRotation */

const COVER_ROTATION_MS = 3500;

/** @type {CoverRotation[]} */
let coverRotations = [];
/** @type {ReturnType<typeof setInterval> | null} */
let coverTimer = null;

/**
 * @param {HTMLElement} thumb
 * @param {string} photoId
 */
function showThumbPhoto(thumb, photoId) {
  thumbnailUrl(photoId).then((url) => {
    if (!url) return;
    const image = thumb.querySelector('img');
    if (image) image.src = url;
    else thumb.replaceChildren(createElement('img', { attributes: { src: url, alt: '' } }));
  });
}

/**
 * @param {string} name Its first letter stands in when there's no picture.
 * @param {string | null | undefined} photoId
 * @returns {HTMLElement}
 */
function renderThumb(name, photoId) {
  const thumb = createElement('span', { className: 'card-thumb', text: name.charAt(0).toLocaleUpperCase() });
  if (photoId) showThumbPhoto(thumb, photoId);
  return thumb;
}

function advanceCovers() {
  // Nothing to animate while the app is in the background or the home screen is hidden.
  if (document.hidden) return;
  for (const rotation of coverRotations) {
    if (rotation.thumb.offsetParent === null) continue;
    rotation.shown = (rotation.shown + 1) % rotation.photoIds.length;
    showThumbPhoto(rotation.thumb, rotation.photoIds[rotation.shown]);
  }
}

/** @param {CoverRotation[]} rotations Replaces any running from an earlier render. */
function startCoverRotations(rotations) {
  coverRotations = rotations;
  if (coverTimer !== null) clearInterval(coverTimer);
  coverTimer = rotations.length ? setInterval(advanceCovers, COVER_ROTATION_MS) : null;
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
  /** @type {CoverRotation[]} */
  const rotations = [];
  container.replaceChildren(
    ...lists.map((list) => {
      const items = itemsByList.get(list.id) ?? [];
      const photoIds = listCoverPhotoIds(list, items);
      const thumb = renderThumb(list.name, photoIds[0]);
      if (photoIds.length > 1) rotations.push({ thumb, photoIds, shown: 0 });
      return renderCard(list.id, thumb, list.name, [plural(items.length, 'item')], '›');
    }),
  );
  startCoverRotations(rotations);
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
