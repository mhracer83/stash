// @ts-check
/** The add/edit sheet: fields, photos (taken, picked, viewed, removed), save and delete. */
import { centsToInputText, parseMoneyToCents } from '../domain/format.js';
import { createItem, updateItem, validateFields } from '../domain/items.js';
import { loadPhoto } from './database.js';
import { createElement, getButton, getDialog, getElement, getForm, getImage, getInput, getTextArea } from './dom.js';
import { makePhoto, thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/items.js').ItemFields} ItemFields */
/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */
/**
 * A photo shown in the sheet. New ones carry their record and a preview URL this sheet owns;
 * saved ones have neither and show the shared thumbnail.
 * @typedef {{ id: string, record: PhotoRecord | null, previewUrl: string | null }} StagedPhoto
 */
/**
 * @typedef {object} EditorCallbacks
 * @property {(item: Item, addedPhotos: PhotoRecord[], removedPhotoIds: string[]) => Promise<void>} onSave
 * @property {(item: Item) => Promise<void>} onDelete
 * @property {() => { categories: string[], locations: string[] }} getSuggestions
 */

/**
 * @param {unknown} error
 * @returns {string}
 */
const describeSaveError = (error) =>
  error instanceof Error && error.name === 'QuotaExceededError'
    ? 'This device is out of room for Stash. Try removing some photos, or free up space on the device.'
    : 'Couldn’t save. Please try again.';

/**
 * @param {EditorCallbacks} callbacks
 * @returns {{ openNew: () => void, openEdit: (item: Item) => void }}
 */
export function createItemEditor(callbacks) {
  const dialog = getDialog('item-dialog');
  const form = getForm('item-form');
  const title = getElement('item-dialog-title');
  const status = getElement('item-status');
  const gallery = getElement('item-photos');
  const photoInput = getInput('item-photo-input');
  const saveButton = getButton('item-save');
  const cancelButton = getButton('item-cancel');
  const deleteButton = getButton('item-delete');
  const categoryList = getElement('category-suggestions');
  const locationList = getElement('location-suggestions');
  const viewer = getDialog('photo-viewer');
  const viewerImage = getImage('photo-viewer-image');
  const fields = {
    name: getInput('item-name'),
    category: getInput('item-category'),
    location: getInput('item-location'),
    quantity: getInput('item-quantity'),
    value: getInput('item-value'),
    purchaseDate: getInput('item-purchase-date'),
    brand: getInput('item-brand'),
    model: getInput('item-model'),
    serial: getInput('item-serial'),
    notes: getTextArea('item-notes'),
  };

  /** @type {Item | null} */
  let editing = null;
  /** @type {StagedPhoto[]} */
  let staged = [];
  /** @type {string[]} */
  let removedPhotoIds = [];
  let pendingPhotos = 0;
  let busy = false;
  // Bumped each time the sheet opens, so photo work from an earlier opening is discarded.
  let session = 0;

  /**
   * @param {string} text
   * @param {boolean} [isError]
   */
  function setStatus(text, isError = false) {
    status.textContent = text;
    status.classList.toggle('status--error', isError);
    if (isError) status.scrollIntoView({ block: 'nearest' });
  }

  function updateButtons() {
    saveButton.disabled = busy || pendingPhotos > 0;
    deleteButton.disabled = busy;
  }

  /**
   * @param {HTMLElement} list
   * @param {string[]} values
   */
  const fillSuggestions = (list, values) =>
    list.replaceChildren(...values.map((value) => createElement('option', { attributes: { value } })));

  function renderGallery() {
    gallery.replaceChildren(
      ...staged.map((photo, index) => {
        const label = `photo ${index + 1}`;
        const image = createElement('img', { attributes: { alt: '' } });
        if (photo.previewUrl) image.src = photo.previewUrl;
        else thumbnailUrl(photo.id).then((url) => url && (image.src = url));
        return createElement('li', { className: 'photo-tile' }, [
          createElement('button', { className: 'photo-view', attributes: { type: 'button', 'data-action': 'view', 'data-photo': photo.id, 'aria-label': `View ${label}` } }, [image]),
          createElement('button', { className: 'photo-remove', text: '×', attributes: { type: 'button', 'data-action': 'remove', 'data-photo': photo.id, 'aria-label': `Remove ${label}` } }),
        ]);
      }),
    );
  }

  /** @param {Item | null} item */
  function open(item) {
    session += 1;
    editing = item;
    staged = item ? item.photoIds.map((id) => ({ id, record: null, previewUrl: null })) : [];
    removedPhotoIds = [];
    pendingPhotos = 0;
    busy = false;

    title.textContent = item ? 'Edit item' : 'Add item';
    deleteButton.hidden = !item;
    fields.name.value = item?.name ?? '';
    fields.category.value = item?.category ?? '';
    fields.location.value = item?.location ?? '';
    fields.quantity.value = String(item?.quantity ?? 1);
    fields.value.value = item && item.valueCents !== null ? centsToInputText(item.valueCents) : '';
    fields.purchaseDate.value = item?.purchaseDate ?? '';
    fields.brand.value = item?.brand ?? '';
    fields.model.value = item?.model ?? '';
    fields.serial.value = item?.serial ?? '';
    fields.notes.value = item?.notes ?? '';
    const suggestions = callbacks.getSuggestions();
    fillSuggestions(categoryList, suggestions.categories);
    fillSuggestions(locationList, suggestions.locations);

    setStatus('');
    renderGallery();
    updateButtons();
    form.scrollTop = 0;
    dialog.showModal();
  }

  /** @returns {ItemFields} */
  function readFields() {
    const quantityText = fields.quantity.value.trim();
    return {
      name: fields.name.value,
      category: fields.category.value,
      location: fields.location.value,
      quantity: quantityText === '' ? 1 : Number(quantityText),
      valueCents: parseMoneyToCents(fields.value.value),
      purchaseDate: fields.purchaseDate.value,
      brand: fields.brand.value,
      model: fields.model.value,
      serial: fields.serial.value,
      notes: fields.notes.value,
      photoIds: staged.map((photo) => photo.id),
    };
  }

  function releasePreviews() {
    for (const photo of staged) if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
  }

  /** @param {string} id */
  async function viewPhoto(id) {
    const photo = staged.find((candidate) => candidate.id === id);
    const full = photo?.record?.full ?? (await loadPhoto(id))?.full;
    if (!full) return;
    const url = URL.createObjectURL(full);
    viewerImage.src = url;
    viewer.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    viewer.showModal();
  }

  /** @param {string} id */
  function removePhoto(id) {
    const photo = staged.find((candidate) => candidate.id === id);
    if (!photo) return;
    staged = staged.filter((candidate) => candidate !== photo);
    if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
    else removedPhotoIds.push(id);
    renderGallery();
  }

  gallery.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button[data-photo]') : null;
    if (!(button instanceof HTMLElement) || !button.dataset.photo) return;
    if (button.dataset.action === 'remove') removePhoto(button.dataset.photo);
    else viewPhoto(button.dataset.photo).catch((error) => console.warn('Could not show photo', error));
  });

  photoInput.addEventListener('change', async () => {
    const files = [...(photoInput.files ?? [])];
    photoInput.value = '';
    if (!files.length) return;
    const openedIn = session;
    pendingPhotos += files.length;
    updateButtons();
    setStatus(files.length === 1 ? 'Adding photo…' : `Adding ${files.length} photos…`);
    let failed = 0;
    for (const file of files) {
      try {
        const record = await makePhoto(file, crypto.randomUUID());
        if (openedIn !== session) return;
        staged.push({ id: record.id, record, previewUrl: URL.createObjectURL(record.thumb) });
        renderGallery();
      } catch (error) {
        console.warn('Could not read photo', error);
        failed += 1;
      } finally {
        if (openedIn === session) {
          pendingPhotos -= 1;
          updateButtons();
        }
      }
    }
    setStatus(failed ? `Couldn’t read ${failed === 1 ? 'that photo' : `${failed} of the photos`}.` : '', failed > 0);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || pendingPhotos > 0) return;
    const data = readFields();
    const problems = validateFields(data);
    if (problems.length) {
      setStatus(problems.join(' '), true);
      return;
    }
    const now = new Date();
    const item = editing ? updateItem(editing, data, now) : createItem(data, crypto.randomUUID(), now);
    const addedPhotos = staged.flatMap((photo) => (photo.record ? [photo.record] : []));
    busy = true;
    updateButtons();
    setStatus('Saving…');
    try {
      await callbacks.onSave(item, addedPhotos, removedPhotoIds);
      dialog.close();
    } catch (error) {
      console.error('Could not save item', error);
      setStatus(describeSaveError(error), true);
    } finally {
      busy = false;
      updateButtons();
    }
  });

  deleteButton.addEventListener('click', async () => {
    const item = editing;
    if (!item || busy) return;
    if (!window.confirm(`Delete “${item.name}” and its photos? This can’t be undone.`)) return;
    busy = true;
    updateButtons();
    try {
      await callbacks.onDelete(item);
      dialog.close();
    } catch (error) {
      console.error('Could not delete item', error);
      setStatus('Couldn’t delete. Please try again.', true);
    } finally {
      busy = false;
      updateButtons();
    }
  });

  cancelButton.addEventListener('click', () => dialog.close());
  // Covers Cancel, Save, Delete and the Escape key alike.
  dialog.addEventListener('close', () => {
    session += 1;
    releasePreviews();
    staged = [];
    editing = null;
  });
  viewer.addEventListener('click', () => viewer.close());

  return { openNew: () => open(null), openEdit: (item) => open(item) };
}
