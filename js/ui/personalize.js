// @ts-check
/**
 * Personalize: the app's name and Home Screen picture on this device. Both are saved only
 * here; the picture is cropped and shrunk on the device and never uploaded. iPhone copies
 * the name and picture when "Add to Home Screen" is tapped, so they're applied to the page
 * as soon as they're chosen.
 */
import { cleanAppName, DEFAULT_APP_NAME, nameFromSearch, searchForName } from '../domain/identity.js';
import { getButton, getElement, getImage, getInput } from './dom.js';
import { cropToSquare } from './photos.js';

const NAME_KEY = 'stash.appName';
const ICON_KEY = 'stash.appIcon';
// iPhone's Home Screen icon size; it rounds the corners itself.
const ICON_SIZE_PX = 180;
const DEFAULT_ICON = 'icons/apple-touch-icon.png';
const DEFAULT_FAVICON = 'icons/favicon-64.png';
const STANDALONE_QUERY = '(display-mode: standalone)';

/**
 * @param {string} key
 * @returns {string}
 */
function read(key) {
  try {
    return localStorage.getItem(key) ?? '';
  } catch (error) {
    console.warn(`Could not read ${key}`, error);
    return '';
  }
}

/**
 * @param {string} key
 * @param {string} value Removed when blank.
 */
function write(key, value) {
  if (value) localStorage.setItem(key, value);
  else localStorage.removeItem(key);
}

/** @returns {boolean} Whether this is the installed Home Screen app rather than a browser tab. */
const isInstalled = () =>
  window.matchMedia(STANDALONE_QUERY).matches || /** @type {{ standalone?: boolean }} */ (navigator).standalone === true;

/** @returns {string} The name chosen on this device, or the default. */
export function appName() {
  return cleanAppName(read(NAME_KEY)) || DEFAULT_APP_NAME;
}

/**
 * Puts the chosen name and picture on the page, where the browser reads them from when
 * the app is added to the Home Screen.
 */
function applyToPage() {
  const name = appName();
  const icon = read(ICON_KEY);
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', name);
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', icon || DEFAULT_ICON);
  document.querySelector('link[rel="icon"]')?.setAttribute('href', icon || DEFAULT_FAVICON);
  // The address carries the name, so the Home Screen app opens with it (see NAME_PARAM).
  if (!isInstalled()) history.replaceState(history.state, '', `${location.pathname}${searchForName(name)}${location.hash}`);
}

/**
 * The installed app starts with empty storage on iPhone; it picks up the name chosen in
 * Safari from the address the Home Screen icon opens.
 */
function adoptNameFromAddress() {
  const fromAddress = nameFromSearch(location.search);
  if (!fromAddress || read(NAME_KEY)) return;
  try {
    write(NAME_KEY, fromAddress);
  } catch (error) {
    console.warn('Could not save the app name', error);
  }
}

/**
 * @param {{ onChange: () => void }} options onChange runs after the name changes, to redraw titles.
 */
export function setupPersonalize({ onChange }) {
  const nameInput = getInput('app-name');
  const preview = getImage('icon-preview');
  const iconInput = getInput('icon-input');
  const resetButton = getButton('icon-reset');
  const saveButton = getButton('personalize-save');
  const status = getElement('personalize-status');
  const nextStep = getElement('personalize-next');

  /** The picture chosen but not yet saved: a data URL, '' for the default, or null for unchanged. */
  /** @type {string | null} */
  let pendingIcon = null;

  /**
   * @param {string} text
   * @param {boolean} [isError]
   */
  function setStatus(text, isError = false) {
    status.textContent = text;
    status.classList.toggle('status--error', isError);
  }

  function showSaved() {
    const icon = read(ICON_KEY);
    nameInput.value = appName() === DEFAULT_APP_NAME ? '' : appName();
    preview.src = icon || DEFAULT_ICON;
    resetButton.hidden = !icon;
    pendingIcon = null;
    nextStep.textContent = isInstalled()
      ? 'The name below shows inside the app right away. Your Home Screen icon and its label were fixed when Stash was added; to change them, back up all lists, remove Stash from the Home Screen, open the site in Safari, personalize it there, add it again, then restore your backup.'
      : 'After saving, tap Share, then “Add to Home Screen”. iPhone uses this name and picture for the icon. If Stash is already on your Home Screen, remove it first (back up your lists before you do).';
  }

  iconInput.addEventListener('change', async () => {
    const file = iconInput.files?.[0];
    iconInput.value = '';
    if (!file) return;
    setStatus('Preparing picture…');
    try {
      pendingIcon = await cropToSquare(file, ICON_SIZE_PX);
      preview.src = pendingIcon;
      resetButton.hidden = false;
      setStatus('Tap Save to use this picture. The middle of the photo is used.');
    } catch (error) {
      console.warn('Could not read the picture', error);
      setStatus('Couldn’t read that picture. Try another one.', true);
    }
  });

  resetButton.addEventListener('click', () => {
    pendingIcon = '';
    preview.src = DEFAULT_ICON;
    resetButton.hidden = true;
    setStatus('Tap Save to go back to the standard icon.');
  });

  saveButton.addEventListener('click', () => {
    try {
      // The default is saved too, so a name carried in the address isn't picked up again later.
      write(NAME_KEY, cleanAppName(nameInput.value) || DEFAULT_APP_NAME);
      if (pendingIcon !== null) write(ICON_KEY, pendingIcon);
    } catch (error) {
      console.error('Could not save personalization', error);
      setStatus('Couldn’t save on this device. Try a different picture.', true);
      return;
    }
    applyToPage();
    showSaved();
    onChange();
    setStatus('Saved.');
  });

  adoptNameFromAddress();
  applyToPage();
  showSaved();
}
