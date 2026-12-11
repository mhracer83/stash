// @ts-check
/**
 * Light/dark theme toggle that overrides the browser's setting and is remembered.
 *
 * Loaded as a classic (non-module) script in <head> so the saved theme is applied before
 * the page is first painted; a deferred module would flash the wrong colours on load.
 * Wrapped in a block so its names stay out of the global scope.
 */
{
  /** @typedef {'light' | 'dark'} Theme */
  const THEMES = Object.freeze({ LIGHT: 'light', DARK: 'dark' });
  const STORAGE_KEY = 'stash.theme';
  const TOGGLE_ID = 'theme-toggle';
  const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
  // What the button offers, keyed by the theme currently shown.
  const TOGGLE_LABELS = Object.freeze({
    [THEMES.LIGHT]: { text: '☾ Dark', ariaLabel: 'Switch to dark mode' },
    [THEMES.DARK]: { text: '☀ Light', ariaLabel: 'Switch to light mode' },
  });
  const root = document.documentElement;

  /**
   * @param {unknown} value
   * @returns {value is Theme}
   */
  const isTheme = (value) => value === THEMES.LIGHT || value === THEMES.DARK;

  /** @returns {Theme | null} The saved theme, or null to follow the browser. */
  const readSavedTheme = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return isTheme(saved) ? saved : null;
    } catch (error) {
      console.warn('Could not read the saved theme', error);
      return null;
    }
  };

  /** @param {Theme} theme */
  const saveTheme = (theme) => {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      console.warn('Could not save the theme', error);
    }
  };

  /** @returns {Theme} The theme currently shown, whether chosen here or by the browser. */
  const getActiveTheme = () => {
    const chosen = root.dataset.theme;
    if (isTheme(chosen)) return chosen;
    return window.matchMedia(DARK_SCHEME_QUERY).matches ? THEMES.DARK : THEMES.LIGHT;
  };

  /** Labels the button with the theme it switches to. */
  const labelToggle = () => {
    const button = document.getElementById(TOGGLE_ID);
    if (!button) return;
    const label = TOGGLE_LABELS[getActiveTheme()];
    button.textContent = label.text;
    button.setAttribute('aria-label', label.ariaLabel);
  };

  const toggleTheme = () => {
    const nextTheme = getActiveTheme() === THEMES.DARK ? THEMES.LIGHT : THEMES.DARK;
    root.dataset.theme = nextTheme;
    saveTheme(nextTheme);
    labelToggle();
  };

  const savedTheme = readSavedTheme();
  if (savedTheme) root.dataset.theme = savedTheme;

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById(TOGGLE_ID);
    if (!button) throw new Error(`Missing #${TOGGLE_ID}`);
    labelToggle();
    button.addEventListener('click', toggleTheme);
    // Keeps the label right if the browser's setting changes while following it.
    window.matchMedia(DARK_SCHEME_QUERY).addEventListener('change', labelToggle);
  });
}
