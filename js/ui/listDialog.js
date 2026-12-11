// @ts-check
/** The small dialog for naming a new list or renaming one. */
import { validateListName } from '../domain/lists.js';
import { getButton, getDialog, getElement, getForm, getInput } from './dom.js';
import { appName } from './personalize.js';

/** @typedef {import('../domain/lists.js').StashList} StashList */

/**
 * @param {{ getLists: () => ReadonlyArray<StashList>, onSubmit: (name: string, list: StashList | null) => Promise<void> }} options
 *   onSubmit gets the typed name, and the list being renamed or null for a new one.
 * @returns {{ openNew: () => void, openRename: (list: StashList) => void }}
 */
export function createListDialog({ getLists, onSubmit }) {
  const dialog = getDialog('list-dialog');
  const form = getForm('list-form');
  const title = getElement('list-dialog-title');
  const input = getInput('list-name');
  const status = getElement('list-dialog-status');
  const saveButton = getButton('list-save');

  /** @type {StashList | null} */
  let renaming = null;

  /** @param {StashList | null} list */
  function open(list) {
    renaming = list;
    title.textContent = list ? 'Rename list' : `New ${appName()} list`;
    saveButton.textContent = list ? 'Save' : 'Create';
    input.value = list?.name ?? '';
    status.textContent = '';
    dialog.showModal();
    input.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const problem = validateListName(input.value, getLists(), renaming?.id ?? null);
    if (problem) {
      status.textContent = problem;
      return;
    }
    saveButton.disabled = true;
    try {
      await onSubmit(input.value, renaming);
      dialog.close();
    } catch (error) {
      console.error('Could not save list', error);
      status.textContent = 'Couldn’t save. Please try again.';
    } finally {
      saveButton.disabled = false;
    }
  });
  getButton('list-cancel').addEventListener('click', () => dialog.close());

  return { openNew: () => open(null), openRename: (list) => open(list) };
}
