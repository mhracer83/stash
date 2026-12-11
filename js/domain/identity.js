// @ts-check
/** The app's name on this device, which the person can choose. Pure. */

export const DEFAULT_APP_NAME = 'Stash';
// Longer names are cut off under a Home Screen icon anyway.
export const MAX_APP_NAME_LENGTH = 30;
// The link the Home Screen icon opens carries the chosen name, because on iPhone the
// installed app starts with storage of its own, separate from Safari's.
export const NAME_PARAM = 'name';

/**
 * @param {unknown} text
 * @returns {string} Tidied and shortened; '' when there's nothing usable.
 */
export function cleanAppName(text) {
  if (typeof text !== 'string') return '';
  return [...text.replace(/\s+/g, ' ').trim()].slice(0, MAX_APP_NAME_LENGTH).join('').trim();
}

/**
 * @param {string} search A URL's query string, e.g. "?name=Pantry".
 * @returns {string} The name it carries, or ''.
 */
export const nameFromSearch = (search) => cleanAppName(new URLSearchParams(search).get(NAME_PARAM));

/**
 * @param {string} name
 * @returns {string} The query string to carry it, or '' for the default name.
 */
export function searchForName(name) {
  const cleaned = cleanAppName(name);
  return cleaned && cleaned !== DEFAULT_APP_NAME ? `?${new URLSearchParams({ [NAME_PARAM]: cleaned })}` : '';
}

/**
 * @param {string} appName
 * @returns {string} The small label above a printed list's title.
 */
export const printKicker = (appName) => (appName === DEFAULT_APP_NAME ? 'Stash inventory' : appName);
