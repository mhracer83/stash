// @ts-check
/** The add/edit sheet: name, description, serial number, quantity, notes and one picture. */
import { cleanLine, createItem, updateItem, validateFields } from '../domain/items.js';
import { DEFAULT_QUANTITY, DEFAULT_UNIT, isQuantityUnit, parseQuantity, QUANTITY_UNITS, stepQuantity } from '../domain/quantity.js';
import { loadPhoto } from './database.js';
import { getButton, getDialog, getElement, getForm, getImage, getInput, getSelect, getTextArea, setSelectOptions } from './dom.js';
import { appName } from './personalize.js';
import { makePhoto, thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/items.js').ItemFields} ItemFields */
/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */
/**
 * The picture shown in the sheet. A new one carries its record and a preview URL this sheet
 * owns; a saved one has neither and shows the shared thumbnail.
 * @typedef {{ id: string, record: PhotoRecord | null, previewUrl: string | null }} ShownPhoto
 */
/**
 * @typedef {object} EditorCallbacks
 * @property {(item: Item, addedPhoto: PhotoRecord | null, removedPhotoId: string | null) => Promise<void>} onSave
 * @property {(item: Item) => Promise<void>} onDelete
 */

/** What a new item's sheet starts with. */
const NEW_ITEM_FIELDS = Object.freeze({ name: '', description: '', serial: '', quantity: DEFAULT_QUANTITY, unit: DEFAULT_UNIT, notes: '' });

/**
 * @param {unknown} error
 * @returns {string}
 */
const describeSaveError = (error) =>
  error instanceof Error && error.name === 'QuotaExceededError'
    ? `This device is out of room for ${appName()}. Try freeing up space on the device.`
    : 'Couldn’t save. Please try again.';

/**
 * @param {EditorCallbacks} callbacks
 * @returns {{ openNew: (listId: string) => void, openEdit: (item: Item) => void }}
 */
export function createItemEditor(callbacks) {
  const dialog = getDialog('item-dialog');
  const form = getForm('item-form');
  const title = getElement('item-dialog-title');
  const status = getElement('item-status');
  const photoButton = getButton('item-photo-view');
  const photoImage = getImage('item-photo-image');
  const photoInput = getInput('item-photo-input');
  const photoLabel = getElement('item-photo-label');
  const removePhotoButton = getButton('item-photo-remove');
  const saveButton = getButton('item-save');
  const deleteButton = getButton('item-delete');
  const viewer = getDialog('photo-viewer');
  const viewerImage = getImage('photo-viewer-image');
  const fields = {
    name: getInput('item-name'),
    description: getTextArea('item-description'),
    serial: getInput('item-serial'),
    quantity: getInput('item-quantity'),
    unit: getSelect('item-unit'),
    notes: getTextArea('item-notes'),
  };
  setSelectOptions(fields.unit, QUANTITY_UNITS.map(({ key, label }) => ({ value: key, label })));

  /** @type {Item | null} */
  let editing = null;
  let listId = '';
  /** @type {ShownPhoto | null} */
  let photo = null;
  let photoPending = false;
  let busy = false;
  // Bumped each time the sheet opens or closes, so picture work from an earlier opening is discarded.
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
    saveButton.disabled = busy || photoPending;
    deleteButton.disabled = busy;
  }

  function renderPhoto() {
    photoButton.hidden = !photo;
    removePhotoButton.hidden = !photo;
    photoLabel.textContent = photo ? 'Replace picture' : '+ Add picture';
    photoImage.removeAttribute('src');
    if (!photo) return;
    if (photo.previewUrl) {
      photoImage.src = photo.previewUrl;
      return;
    }
    const { id } = photo;
    thumbnailUrl(id).then((url) => {
      if (url && photo?.id === id) photoImage.src = url;
    });
  }

  /** Lets go of a picture added in this sheet but not saved. */
  function releasePreview() {
    if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
  }

  /**
   * @param {Item | null} item
   * @param {string} forList
   */
  function open(item, forList) {
    session += 1;
    editing = item;
    listId = forList;
    photo = item?.photoId ? { id: item.photoId, record: null, previewUrl: null } : null;
    photoPending = false;
    busy = false;
    title.textContent = item ? 'Edit Item' : 'Add Item';
    deleteButton.hidden = !item;
    const shown = item ?? NEW_ITEM_FIELDS;
    fields.name.value = shown.name;
    fields.description.value = shown.description;
    fields.serial.value = shown.serial;
    fields.quantity.value = String(shown.quantity);
    fields.unit.value = shown.unit;
    fields.notes.value = shown.notes;
    setStatus('');
    renderPhoto();
    updateButtons();
    form.scrollTop = 0;
    dialog.showModal();
  }

  /** @returns {ItemFields} */
  const readFields = () => ({
    name: fields.name.value,
    description: fields.description.value,
    serial: fields.serial.value,
    quantity: parseQuantity(fields.quantity.value),
    unit: isQuantityUnit(fields.unit.value) ? fields.unit.value : DEFAULT_UNIT,
    notes: fields.notes.value,
    photoId: photo?.id ?? null,
  });

  /** @param {ItemFields} data Fields that failed validateFields; a missing name comes first. */
  const focusFirstProblem = (data) => (cleanLine(data.name) ? fields.quantity : fields.name).focus();

  /** @param {number} delta */
  const stepQuantityBy = (delta) => {
    fields.quantity.value = String(stepQuantity(parseQuantity(fields.quantity.value), delta));
  };
  getButton('item-quantity-down').addEventListener('click', () => stepQuantityBy(-1));
  getButton('item-quantity-up').addEventListener('click', () => stepQuantityBy(1));

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    photoInput.value = '';
    if (!file) return;
    const openedIn = session;
    photoPending = true;
    updateButtons();
    setStatus('Adding picture…');
    try {
      const record = await makePhoto(file, crypto.randomUUID());
      if (openedIn !== session) return;
      releasePreview();
      photo = { id: record.id, record, previewUrl: URL.createObjectURL(record.thumb) };
      renderPhoto();
      setStatus('');
    } catch (error) {
      console.warn('Could not read picture', error);
      if (openedIn === session) setStatus('Couldn’t read that picture. Try another one.', true);
    } finally {
      if (openedIn === session) {
        photoPending = false;
        updateButtons();
      }
    }
  });

  removePhotoButton.addEventListener('click', () => {
    releasePreview();
    photo = null;
    renderPhoto();
  });

  photoButton.addEventListener('click', async () => {
    const full = photo?.record?.full ?? (photo ? (await loadPhoto(photo.id))?.full : undefined);
    if (!full) return;
    const url = URL.createObjectURL(full);
    viewerImage.src = url;
    viewer.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    viewer.showModal();
  });
  viewer.addEventListener('click', () => viewer.close());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || photoPending) return;
    const data = readFields();
    const problems = validateFields(data);
    if (problems.length) {
      setStatus(problems.join(' '), true);
      focusFirstProblem(data);
      return;
    }
    const now = new Date();
    const item = editing ? updateItem(editing, data, now) : createItem(data, { id: crypto.randomUUID(), listId }, now);
    const savedPhotoId = editing?.photoId ?? null;
    const removedPhotoId = savedPhotoId && savedPhotoId !== item.photoId ? savedPhotoId : null;
    busy = true;
    updateButtons();
    setStatus('Saving…');
    try {
      await callbacks.onSave(item, photo?.record ?? null, removedPhotoId);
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
    if (!window.confirm(`Delete “${item.name}”? This can’t be undone.`)) return;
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

  getButton('item-cancel').addEventListener('click', () => dialog.close());
  // Covers Cancel, Save, Delete and the Escape key alike.
  dialog.addEventListener('close', () => {
    session += 1;
    releasePreview();
    photo = null;
    editing = null;
  });

  return { openNew: (forList) => open(null, forList), openEdit: (item) => open(item, item.listId) };
}
