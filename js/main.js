// @ts-check
/** Wires storage, the list, the filters, the editor and the backup panel together. */
import { isBackupDue } from './domain/backup.js';
import { distinctValues, filterItems, isSortKey, SORT_OPTIONS, sortItems, summarize } from './domain/catalog.js';
import { formatCents } from './domain/format.js';
import { readLastBackup, setupBackupPanel } from './ui/backupPanel.js';
import { deleteItem, loadItems, requestPersistentStorage, saveItem } from './ui/database.js';
import { getButton, getElement, getInput, getSelect, setSelectOptions } from './ui/dom.js';
import { createItemEditor } from './ui/itemEditor.js';
import { onItemOpen, renderItemList } from './ui/itemList.js';
import { forgetThumbnails } from './ui/photos.js';

/** @typedef {import('./domain/items.js').Item} Item */
/** @typedef {import('./domain/catalog.js').SortKey} SortKey */

const SORT_KEY_STORAGE = 'stash.sort';

const elements = {
  search: getInput('search'),
  category: getSelect('filter-category'),
  location: getSelect('filter-location'),
  sort: getSelect('sort'),
  list: getElement('item-list'),
  emptyState: getElement('empty-state'),
  noMatches: getElement('no-matches'),
  resultCount: getElement('result-count'),
  statItems: getElement('stat-items'),
  statPieces: getElement('stat-pieces'),
  statValue: getElement('stat-value'),
  statNote: getElement('stat-note'),
  reminder: getElement('backup-reminder'),
  reminderText: getElement('backup-reminder-text'),
  reminderButton: getButton('backup-reminder-button'),
  addButton: getButton('add-item'),
  error: getElement('app-error'),
};

/** @type {{ items: Item[] }} */
const state = { items: [] };

/** @returns {SortKey} */
function readSortKey() {
  try {
    const saved = localStorage.getItem(SORT_KEY_STORAGE);
    return isSortKey(saved) ? saved : 'name';
  } catch {
    return 'name';
  }
}

/** @param {string} message */
function showError(message) {
  elements.error.textContent = message;
  elements.error.hidden = false;
}

function renderFilters() {
  setSelectOptions(elements.category, [
    { value: '', label: 'All' },
    ...distinctValues(state.items, 'category').map((value) => ({ value, label: value })),
  ]);
  setSelectOptions(elements.location, [
    { value: '', label: 'All' },
    ...distinctValues(state.items, 'location').map((value) => ({ value, label: value })),
  ]);
}

function renderSummary() {
  const summary = summarize(state.items);
  elements.statItems.textContent = String(summary.entries);
  elements.statPieces.textContent = summary.units === summary.entries ? '' : `${summary.units} pieces in all`;
  elements.statValue.textContent = formatCents(summary.totalCents);
  elements.statNote.textContent = summary.unvalued
    ? `${summary.unvalued === 1 ? '1 item has' : `${summary.unvalued} items have`} no value entered, so ${summary.unvalued === 1 ? 'it isn’t' : 'they aren’t'} in the total.`
    : '';
  const lastBackup = readLastBackup();
  elements.reminder.hidden = !isBackupDue(lastBackup, new Date(), state.items.length);
  elements.reminderText.textContent = `${lastBackup ? 'It’s been over a month since your last backup.' : 'You haven’t saved a backup yet.'} Your catalog is only on this device, so if it’s lost, so is the catalog.`;
}

function renderList() {
  const sortKey = elements.sort.value;
  const shown = sortItems(
    filterItems(state.items, { query: elements.search.value, category: elements.category.value, location: elements.location.value }),
    isSortKey(sortKey) ? sortKey : 'name',
  );
  renderItemList(elements.list, shown);
  const isEmpty = state.items.length === 0;
  elements.emptyState.hidden = !isEmpty;
  elements.noMatches.hidden = isEmpty || shown.length > 0;
  elements.resultCount.textContent = isEmpty || shown.length === state.items.length ? '' : `Showing ${shown.length} of ${state.items.length}`;
}

function render() {
  renderFilters();
  renderSummary();
  renderList();
}

async function reload() {
  state.items = await loadItems();
  render();
}

const backupPanel = setupBackupPanel({
  getItems: () => state.items,
  onChanged: async (changedPhotoIds) => {
    forgetThumbnails(changedPhotoIds);
    await reload();
  },
  onBackedUp: renderSummary,
});

const editor = createItemEditor({
  getSuggestions: () => ({ categories: distinctValues(state.items, 'category'), locations: distinctValues(state.items, 'location') }),
  onSave: async (item, addedPhotos, removedPhotoIds) => {
    await saveItem(item, addedPhotos, removedPhotoIds);
    forgetThumbnails(removedPhotoIds);
    await reload();
    backupPanel.refresh();
    requestPersistentStorage();
  },
  onDelete: async (item) => {
    await deleteItem(item);
    forgetThumbnails(item.photoIds);
    await reload();
    backupPanel.refresh();
  },
});

setSelectOptions(elements.sort, SORT_OPTIONS.map(({ key, label }) => ({ value: key, label })));
elements.sort.value = readSortKey();
elements.sort.addEventListener('change', () => {
  try {
    localStorage.setItem(SORT_KEY_STORAGE, elements.sort.value);
  } catch (error) {
    console.warn('Could not save the sort order', error);
  }
  renderList();
});
for (const control of [elements.search, elements.category, elements.location]) control.addEventListener('input', renderList);
elements.addButton.addEventListener('click', () => editor.openNew());
elements.reminderButton.addEventListener('click', () => backupPanel.reveal());
onItemOpen(elements.list, (id) => {
  const item = state.items.find((candidate) => candidate.id === id);
  if (item) editor.openEdit(item);
});

reload().catch((error) => {
  console.error('Could not open the catalog', error);
  elements.addButton.disabled = true;
  showError('Stash can’t store data in this browser. If you’re in a private browsing window, open it in a normal one.');
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((error) => console.warn('Offline support is unavailable', error));
}
