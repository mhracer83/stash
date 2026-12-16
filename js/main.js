// @ts-check
/**
 * Wires storage and the screens together. Two screens: the home screen with all stash
 * lists, and one list's items (address #list/<id>, so the back gesture works).
 */
import { isBackupDue } from './domain/backup.js';
import { isSortKey, searchItems, SORT_OPTIONS, sortItems } from './domain/catalog.js';
import { formatBytes, formatShortDate, plural } from './domain/format.js';
import { adoptOrphans, createList, groupByList, renameList, setListCover, sortLists } from './domain/lists.js';
import { createBackupActions, lastBackupOf } from './ui/backupActions.js';
import { deleteItems, deleteList, loadCatalog, requestPersistentStorage, saveChanges, storageUsedBytes } from './ui/database.js';
import { getButton, getElement, getInput, getSelect, setSelectOptions } from './ui/dom.js';
import { createFileDeliverer } from './ui/fileDelivery.js';
import { createItemEditor } from './ui/itemEditor.js';
import { appName, setupPersonalize } from './ui/personalize.js';
import { onCardOpen, renderItemCards, renderListCards } from './ui/itemList.js';
import { createListCoverDialog } from './ui/listCoverDialog.js';
import { createListDialog } from './ui/listDialog.js';
import { forgetThumbnails } from './ui/photos.js';
import { makePrintoutPdf, shouldPrintAsPdf } from './ui/printPdf.js';
import { printList } from './ui/printView.js';

/** @typedef {import('./domain/items.js').Item} Item */
/** @typedef {import('./domain/lists.js').StashList} StashList */

const SORT_KEY_STORAGE = 'stash.sort';
const LIST_ROUTE = /^#list\/(.+)$/;
const PRINTOUT_READY = Object.freeze({ title: 'Your printout is ready', action: 'Print or share' });

const el = {
  title: getElement('page-title'),
  backButton: getButton('back-button'),
  homeIntro: getElement('home-intro'),
  homeView: getElement('home-view'),
  listView: getElement('list-view'),
  primaryAction: getButton('primary-action'),
  error: getElement('app-error'),
  // Home
  lists: getElement('stash-lists'),
  noLists: getElement('no-lists'),
  reminder: getElement('backup-reminder'),
  reminderText: getElement('backup-reminder-text'),
  reminderButton: getButton('backup-reminder-button'),
  backupSection: /** @type {HTMLDetailsElement} */ (getElement('backup-section')),
  backupAll: getButton('backup-all'),
  restoreInput: getInput('restore-input'),
  backupStatus: getElement('backup-status'),
  storageInfo: getElement('storage-info'),
  // One list
  listSummary: getElement('list-summary'),
  listStatus: getElement('list-status'),
  printButton: getButton('print-list'),
  backupList: getButton('backup-list'),
  renameButton: getButton('rename-list'),
  coverButton: getButton('list-cover'),
  deleteListButton: getButton('delete-list'),
  toolbar: getElement('list-toolbar'),
  search: getInput('search'),
  sort: getSelect('sort'),
  items: getElement('item-list'),
  noItems: getElement('no-items'),
  noMatches: getElement('no-matches'),
};

/** @type {{ lists: StashList[], items: Item[], itemsByList: Map<string, Item[]> }} */
const state = { lists: [], items: [], itemsByList: new Map() };

/** @returns {StashList | null} The list being shown, or null on the home screen. */
function currentList() {
  const match = location.hash.match(LIST_ROUTE);
  const id = match ? decodeURIComponent(match[1]) : null;
  return state.lists.find((list) => list.id === id) ?? null;
}

/** @param {string} listId */
const itemsOf = (listId) => state.itemsByList.get(listId) ?? [];

/**
 * @param {HTMLElement} element
 * @param {string} text
 * @param {boolean} [isError]
 */
function setStatus(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle('status--error', isError);
}

function renderHome() {
  renderListCards(el.lists, state.lists, state.itemsByList);
  el.noLists.hidden = state.lists.length > 0;
  const now = new Date();
  const due = state.lists.filter((list) => isBackupDue(lastBackupOf(list.id), now, itemsOf(list.id).length));
  el.reminder.hidden = due.length === 0;
  el.reminderText.textContent = `${due.length === 1 ? `“${due[0].name}” hasn’t` : `${due.length} lists haven’t`} been backed up recently. Your lists are only on this device, so if it’s cleared or lost, they’re gone.`;
  el.backupAll.disabled = state.lists.length === 0;
  storageUsedBytes().then((bytes) => {
    el.storageInfo.textContent = `Everything is stored only on this device${bytes ? `, using about ${formatBytes(bytes)}` : ''}. Nothing is uploaded.`;
  });
}

/** @param {StashList} list */
function renderList(list) {
  const all = itemsOf(list.id);
  const sortKey = isSortKey(el.sort.value) ? el.sort.value : 'name';
  const shown = sortItems(searchItems(all, el.search.value), sortKey);
  renderItemCards(el.items, shown);
  const last = lastBackupOf(list.id);
  const counted = el.search.value.trim() && shown.length !== all.length ? `Showing ${shown.length} of ${all.length}` : plural(all.length, 'item');
  el.listSummary.textContent = `${counted} · ${last ? `Last backup ${formatShortDate(last)}` : 'Not backed up yet'}`;
  el.toolbar.hidden = all.length === 0;
  el.printButton.disabled = all.length === 0;
  el.noItems.hidden = all.length > 0;
  el.noMatches.hidden = all.length === 0 || shown.length > 0;
}

function render() {
  const list = currentList();
  if (location.hash && !list) history.replaceState(null, '', location.pathname);
  el.homeView.hidden = Boolean(list);
  el.homeIntro.hidden = Boolean(list);
  el.listView.hidden = !list;
  el.backButton.hidden = !list;
  const name = appName();
  for (const spot of document.querySelectorAll('.app-name')) spot.textContent = name;
  el.homeView.setAttribute('aria-label', `${name} lists`);
  el.title.textContent = list ? list.name : name;
  document.title = list ? `${list.name} · ${name}` : name;
  el.primaryAction.textContent = list ? '+ Add item' : '+ New list';
  if (list) renderList(list);
  else renderHome();
}

async function reload() {
  const catalog = await loadCatalog();
  // Items saved by the first version of Stash had no list; give them one.
  const adopted = adoptOrphans(catalog.lists, catalog.items, crypto.randomUUID(), new Date());
  if (adopted) {
    await saveChanges({ lists: [adopted.list], items: adopted.items });
    return reload();
  }
  state.lists = sortLists(catalog.lists);
  state.items = catalog.items;
  state.itemsByList = groupByList(catalog.items);
  render();
}

/** @param {string} listId */
function openList(listId) {
  el.search.value = '';
  setStatus(el.listStatus, '');
  location.hash = `list/${encodeURIComponent(listId)}`;
  window.scrollTo(0, 0);
}

setupPersonalize({ onChange: render });

const deliverFile = createFileDeliverer();
const backups = createBackupActions(deliverFile);

const listDialog = createListDialog({
  getLists: () => state.lists,
  onSubmit: async (name, renaming) => {
    const now = new Date();
    if (renaming) {
      await saveChanges({ lists: [renameList(renaming, name, now)] });
      await reload();
      return;
    }
    const list = createList(name, crypto.randomUUID(), now);
    await saveChanges({ lists: [list] });
    await reload();
    openList(list.id);
    requestPersistentStorage();
  },
});

const coverDialog = createListCoverDialog({
  onSave: async (list, { coverPhotoId, addedPhoto, removedPhotoId }) => {
    await saveChanges({
      lists: [setListCover(list, coverPhotoId, new Date())],
      addedPhotos: addedPhoto ? [addedPhoto] : [],
      removedPhotoIds: removedPhotoId ? [removedPhotoId] : [],
    });
    if (removedPhotoId) forgetThumbnails([removedPhotoId]);
    await reload();
  },
});

const editor = createItemEditor({
  onSave: async (item, addedPhoto, removedPhotoId) => {
    await saveChanges({ items: [item], addedPhotos: addedPhoto ? [addedPhoto] : [], removedPhotoIds: removedPhotoId ? [removedPhotoId] : [] });
    if (removedPhotoId) forgetThumbnails([removedPhotoId]);
    await reload();
    requestPersistentStorage();
  },
  onDelete: async (item) => {
    await deleteItems([item]);
    if (item.photoId) forgetThumbnails([item.photoId]);
    await reload();
  },
});

el.primaryAction.addEventListener('click', () => {
  const list = currentList();
  if (list) editor.openNew(list.id);
  else listDialog.openNew();
});
el.backButton.addEventListener('click', () => {
  // Going back keeps history tidy when the list was opened from home; a direct link just goes home.
  if (history.length > 1 && history.state?.fromHome) history.back();
  else location.hash = '';
});
window.addEventListener('hashchange', () => {
  if (currentList()) history.replaceState({ fromHome: true }, '');
  render();
});
onCardOpen(el.lists, openList);
onCardOpen(el.items, (id) => {
  const item = state.items.find((candidate) => candidate.id === id);
  if (item) editor.openEdit(item);
});

el.renameButton.addEventListener('click', () => {
  const list = currentList();
  if (list) listDialog.openRename(list);
});
el.coverButton.addEventListener('click', () => {
  const list = currentList();
  if (list) coverDialog.open(list, itemsOf(list.id));
});
el.deleteListButton.addEventListener('click', async () => {
  const list = currentList();
  if (!list) return;
  const items = itemsOf(list.id);
  const warning = items.length ? ` and its ${plural(items.length, 'item')}` : '';
  if (!window.confirm(`Delete “${list.name}”${warning}? This can’t be undone. If you might want it back, save a backup first.`)) return;
  try {
    await deleteList(list, items);
    forgetThumbnails([list.coverPhotoId, ...items.map((item) => item.photoId)].filter((id) => id !== null));
    location.hash = '';
    await reload();
  } catch (error) {
    console.error('Could not delete list', error);
    setStatus(el.listStatus, 'Couldn’t delete the list. Please try again.', true);
  }
});
/**
 * iPhone and iPad can't print the page cleanly (or at all, from the Home Screen), so the
 * printout goes to the share sheet as a PDF, which offers Print.
 * @param {StashList} list
 */
async function sharePrintout(list) {
  setStatus(el.listStatus, 'Preparing printout…');
  const file = await makePrintoutPdf(list, itemsOf(list.id), appName());
  const isShared = await deliverFile(file, PRINTOUT_READY);
  setStatus(el.listStatus, isShared ? '' : 'Printout not shared.');
}

el.printButton.addEventListener('click', async () => {
  const list = currentList();
  if (!list) return;
  el.printButton.disabled = true;
  try {
    if (shouldPrintAsPdf()) await sharePrintout(list);
    else await printList(list, itemsOf(list.id));
  } catch (error) {
    console.error('Could not print', error);
    setStatus(el.listStatus, 'Couldn’t open printing on this device.', true);
  } finally {
    el.printButton.disabled = false;
  }
});

/**
 * @param {HTMLButtonElement} button
 * @param {HTMLElement} status
 * @param {() => ReadonlyArray<StashList>} getLists
 * @param {boolean} isAll
 */
function wireBackupButton(button, status, getLists, isAll) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    setStatus(status, 'Preparing backup…');
    try {
      setStatus(status, await backups.backUp(getLists(), isAll));
    } catch (error) {
      setStatus(status, error instanceof Error ? error.message : String(error), true);
    } finally {
      button.disabled = false;
      render();
    }
  });
}
wireBackupButton(el.backupList, el.listStatus, () => {
  const list = currentList();
  return list ? [list] : [];
}, false);
wireBackupButton(el.backupAll, el.backupStatus, () => state.lists, true);

el.restoreInput.addEventListener('change', async () => {
  const file = el.restoreInput.files?.[0];
  el.restoreInput.value = '';
  if (!file) return;
  el.restoreInput.disabled = true;
  setStatus(el.backupStatus, 'Restoring…');
  try {
    const { message, changedPhotoIds } = await backups.restore(file);
    forgetThumbnails(changedPhotoIds);
    setStatus(el.backupStatus, message);
  } catch (error) {
    setStatus(el.backupStatus, error instanceof Error ? error.message : String(error), true);
  } finally {
    el.restoreInput.disabled = false;
    await reload();
  }
});
el.reminderButton.addEventListener('click', () => {
  el.backupSection.open = true;
  el.backupSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

setSelectOptions(el.sort, SORT_OPTIONS.map(({ key, label }) => ({ value: key, label })));
try {
  const savedSort = localStorage.getItem(SORT_KEY_STORAGE);
  if (isSortKey(savedSort)) el.sort.value = savedSort;
} catch (error) {
  console.warn('Could not read the sort order', error);
}
el.sort.addEventListener('change', () => {
  try {
    localStorage.setItem(SORT_KEY_STORAGE, el.sort.value);
  } catch (error) {
    console.warn('Could not save the sort order', error);
  }
  render();
});
el.search.addEventListener('input', render);

reload().catch((error) => {
  console.error('Could not open the app', error);
  el.primaryAction.disabled = true;
  el.error.textContent = `${appName()} can’t store data in this browser. If you’re in a private browsing window, open it in a normal one.`;
  el.error.hidden = false;
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((error) => console.warn('Offline support is unavailable', error));
}
