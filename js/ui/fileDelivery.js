// @ts-check
/**
 * Handing a file to the share sheet (or a download), with one more tap through a small dialog
 * when the browser insists: iPhone only opens the share sheet straight after a tap, and
 * preparing a backup or printout can take longer than it allows.
 */
import { getButton, getDialog, getElement } from './dom.js';
import { saveFile } from './files.js';

/** @typedef {{ title: string, action: string }} ReadyWording What the dialog says, e.g. "Your backup is ready" / "Save file". */
/** @typedef {(file: File, wording: ReadyWording) => Promise<boolean>} DeliverFile Resolves true once the file was handed over. */

/** @returns {DeliverFile} */
export function createFileDeliverer() {
  const dialog = getDialog('file-ready');
  const title = getElement('file-ready-title');
  const name = getElement('file-ready-name');
  const saveButton = getButton('file-ready-save');
  /** @type {{ file: File, resolve: (saved: boolean) => void } | null} */
  let waiting = null;

  saveButton.addEventListener('click', async () => {
    if (!waiting) return;
    const { file, resolve } = waiting;
    waiting = null;
    dialog.close();
    resolve((await saveFile(file, true)) !== 'cancelled');
  });
  dialog.addEventListener('close', () => {
    waiting?.resolve(false);
    waiting = null;
  });
  getButton('file-ready-cancel').addEventListener('click', () => dialog.close());

  return async (file, wording) => {
    const result = await saveFile(file);
    if (result !== 'needs-tap') return result !== 'cancelled';
    title.textContent = wording.title;
    saveButton.textContent = wording.action;
    name.textContent = file.name;
    dialog.showModal();
    return new Promise((resolve) => {
      waiting = { file, resolve };
    });
  };
}
