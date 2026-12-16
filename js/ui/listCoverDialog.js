// @ts-check
/**
 * The list picture dialog: the list's card on the home screen either rotates through its
 * items' pictures, or shows one fixed picture picked from them or from the device's photos.
 * A fixed picture is the list's own copy, so editing or deleting an item never changes it.
 */
import { loadPhoto } from './database.js';
import { createElement, getButton, getDialog, getElement, getForm, getInput } from './dom.js';
import { makePhoto, thumbnailUrl } from './photos.js';

/** @typedef {import('../domain/items.js').Item} Item */
/** @typedef {import('../domain/lists.js').StashList} StashList */
/** @typedef {import('./database.js').PhotoRecord} PhotoRecord */
/**
 * The fixed picture chosen: the one already saved, an item's, or a new photo with a preview URL this dialog owns.
 * @typedef {{ source: 'saved', photoId: string }
 *   | { source: 'item', photoId: string }
 *   | { source: 'upload', record: PhotoRecord, previewUrl: string }} CoverChoice
 */
/**
 * What to save: the new fixed picture id (null to rotate), a picture to store and one to delete.
 * @typedef {{ coverPhotoId: string | null, addedPhoto: PhotoRecord | null, removedPhotoId: string | null }} CoverChange
 */

const CHOICE_LABELS = Object.freeze({ saved: 'Current picture', upload: 'New photo', item: 'Item picture' });

/** An item's picture was deleted while the dialog was open. */
class MissingPictureError extends Error {
  constructor() {
    super('That picture is no longer available. Pick another.');
    this.name = 'MissingPictureError';
  }
}

/**
 * @param {CoverChoice} choice
 * @returns {string} Identifies the choice's tile.
 */
const choiceKey = (choice) => (choice.source === 'item' ? `item:${choice.photoId}` : choice.source);

/**
 * @param {StashList} list
 * @param {CoverChoice | null} choice Null when rotating.
 * @returns {Promise<CoverChange | null>} Null when nothing changes.
 * @throws {MissingPictureError} If the chosen item's picture is gone.
 */
async function planCoverChange(list, choice) {
  if (choice?.source === 'saved') return null;
  const removedPhotoId = list.coverPhotoId;
  if (!choice) return removedPhotoId ? { coverPhotoId: null, addedPhoto: null, removedPhotoId } : null;
  if (choice.source === 'upload') return { coverPhotoId: choice.record.id, addedPhoto: choice.record, removedPhotoId };
  const itemPhoto = await loadPhoto(choice.photoId);
  if (!itemPhoto) throw new MissingPictureError();
  const copy = { ...itemPhoto, id: crypto.randomUUID() };
  return { coverPhotoId: copy.id, addedPhoto: copy, removedPhotoId };
}

/**
 * @param {StashList | null} list
 * @param {CoverChoice | null} uploaded
 * @param {ReadonlyArray<string>} itemPhotoIds
 * @returns {CoverChoice[]} Every picture on offer: the saved one, a new photo, then the items'.
 */
function offeredChoices(list, uploaded, itemPhotoIds) {
  return [
    ...(list?.coverPhotoId ? [/** @type {CoverChoice} */ ({ source: 'saved', photoId: list.coverPhotoId })] : []),
    ...(uploaded ? [uploaded] : []),
    ...itemPhotoIds.map((photoId) => /** @type {CoverChoice} */ ({ source: 'item', photoId })),
  ];
}

/**
 * @param {CoverChoice} choice
 * @param {boolean} isChosen
 * @returns {HTMLButtonElement}
 */
function renderChoice(choice, isChosen) {
  const image = createElement('img', { attributes: { alt: '' } });
  if (choice.source === 'upload') image.src = choice.previewUrl;
  else thumbnailUrl(choice.photoId).then((url) => { if (url) image.src = url; });
  return createElement('button', {
    className: 'cover-choice',
    attributes: { type: 'button', 'data-key': choiceKey(choice), 'aria-pressed': String(isChosen), 'aria-label': CHOICE_LABELS[choice.source] },
  }, [image]);
}

/**
 * @param {HTMLElement} status
 * @param {string} text
 * @param {boolean} isError
 */
function showStatus(status, text, isError) {
  status.textContent = text;
  status.classList.toggle('status--error', isError);
}

/**
 * The grid of pictures to pick from, plus "Use another photo". Owns the new photo's preview URL.
 * @param {(text: string, isError?: boolean) => void} setStatus
 * @param {(isBusy: boolean) => void} onBusy Called while a new photo is being read.
 */
function createCoverPicker(setStatus, onBusy) {
  const choices = getElement('cover-choices');
  const photoInput = getInput('cover-input');
  /** @type {StashList | null} */
  let list = null;
  /** @type {string[]} */
  let itemPhotoIds = [];
  /** @type {CoverChoice | null} */
  let chosen = null;
  /** @type {CoverChoice | null} */
  let uploaded = null;
  // Bumped on each reset, so a photo still being read for an earlier opening is discarded.
  let session = 0;

  const offered = () => offeredChoices(list, uploaded, itemPhotoIds);
  const render = () =>
    choices.replaceChildren(...offered().map((choice) => renderChoice(choice, chosen !== null && choiceKey(chosen) === choiceKey(choice))));

  /** Lets go of the new photo's preview; once saved, the photo itself lives in storage. */
  function dropUpload() {
    if (uploaded?.source === 'upload') URL.revokeObjectURL(uploaded.previewUrl);
    uploaded = null;
  }

  function release() {
    session += 1;
    dropUpload();
  }

  choices.addEventListener('click', (event) => {
    const tile = event.target instanceof Element ? event.target.closest('[data-key]') : null;
    if (!(tile instanceof HTMLElement)) return;
    chosen = offered().find((choice) => choiceKey(choice) === tile.dataset.key) ?? null;
    setStatus('');
    render();
  });

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    photoInput.value = '';
    if (!file) return;
    const openedIn = session;
    onBusy(true);
    setStatus('Adding picture…');
    try {
      const record = await makePhoto(file, crypto.randomUUID());
      if (openedIn !== session) return;
      dropUpload();
      uploaded = { source: 'upload', record, previewUrl: URL.createObjectURL(record.thumb) };
      chosen = uploaded;
      setStatus('');
      render();
    } catch (error) {
      console.warn('Could not read picture', error);
      if (openedIn === session) setStatus('Couldn’t read that picture. Try another one.', true);
    } finally {
      onBusy(false);
    }
  });

  return {
    /**
     * @param {StashList} forList
     * @param {ReadonlyArray<Item>} items
     */
    reset(forList, items) {
      release();
      list = forList;
      itemPhotoIds = items.flatMap((item) => (item.photoId ? [item.photoId] : []));
      chosen = forList.coverPhotoId ? { source: 'saved', photoId: forList.coverPhotoId } : null;
      render();
    },
    getChosen: () => chosen,
    release,
  };
}

/**
 * @param {{ onSave: (list: StashList, change: CoverChange) => Promise<void> }} options
 * @returns {{ open: (list: StashList, items: ReadonlyArray<Item>) => void }}
 */
export function createListCoverDialog({ onSave }) {
  const dialog = getDialog('cover-dialog');
  const rotateOption = getInput('cover-mode-rotate');
  const fixedOption = getInput('cover-mode-fixed');
  const fixedPanel = getElement('cover-fixed');
  const status = getElement('cover-status');
  const saveButton = getButton('cover-save');
  /** @param {string} text @param {boolean} [isError] */
  const setStatus = (text, isError = false) => showStatus(status, text, isError);
  let isSaving = false;
  let isReadingPhoto = false;
  const updateSaveButton = () => { saveButton.disabled = isSaving || isReadingPhoto; };
  const picker = createCoverPicker(setStatus, (isBusy) => {
    isReadingPhoto = isBusy;
    updateSaveButton();
  });
  /** @type {StashList | null} */
  let editing = null;

  const showMode = () => { fixedPanel.hidden = !fixedOption.checked; };
  rotateOption.addEventListener('change', showMode);
  fixedOption.addEventListener('change', showMode);

  getForm('cover-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const list = editing;
    if (!list || isSaving || isReadingPhoto) return;
    const choice = fixedOption.checked ? picker.getChosen() : null;
    if (fixedOption.checked && !choice) {
      setStatus('Pick a picture, or choose “Rotate”.', true);
      return;
    }
    isSaving = true;
    updateSaveButton();
    setStatus('Saving…');
    try {
      const change = await planCoverChange(list, choice);
      if (change) await onSave(list, change);
      dialog.close();
    } catch (error) {
      console.error('Could not save list picture', error);
      setStatus(error instanceof MissingPictureError ? error.message : 'Couldn’t save. Please try again.', true);
    } finally {
      isSaving = false;
      updateSaveButton();
    }
  });

  getButton('cover-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    picker.release();
    editing = null;
  });

  return {
    open(list, items) {
      editing = list;
      rotateOption.checked = !list.coverPhotoId;
      fixedOption.checked = Boolean(list.coverPhotoId);
      updateSaveButton();
      setStatus('');
      picker.reset(list, items);
      showMode();
      dialog.showModal();
    },
  };
}
