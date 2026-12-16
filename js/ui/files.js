// @ts-check
/**
 * Getting a file off the device. Phones get the share sheet (Save to Files, AirDrop, Mail…),
 * because a plain download from a Home Screen app is unreliable on iPhone; computers get a download.
 */

/** @typedef {'shared' | 'downloaded' | 'cancelled' | 'needs-tap'} SaveResult */

const TOUCH_QUERY = '(pointer: coarse)';
// Time for the browser to start reading a downloaded file before its URL is released.
const DOWNLOAD_URL_LIFETIME_MS = 60_000;

/**
 * @returns {boolean} Whether this is Safari or a Home Screen app on iPhone or iPad, even with a
 *   trackpad attached. Macs have navigator.standalone too, but no touch screen.
 */
export const isIosDevice = () => 'standalone' in navigator && navigator.maxTouchPoints > 1;

/** @param {File} file */
function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
}

/**
 * @param {File} file
 * @returns {boolean} Whether to use the share sheet: on phones and tablets (iPads with a trackpad too), when it takes files.
 */
function canUseShareSheet(file) {
  const prefersShareSheet = window.matchMedia(TOUCH_QUERY).matches || isIosDevice();
  return prefersShareSheet && Boolean(navigator.canShare?.({ files: [file] }));
}

/**
 * @param {File} file
 * @param {boolean} [isDirectTap] Called straight from a tap, with no waiting before it.
 * @returns {Promise<SaveResult>} 'needs-tap' means the browser wants a fresh tap before it
 *   opens the share sheet (preparing the file took too long); call again from a button.
 */
export async function saveFile(file, isDirectTap = false) {
  if (canUseShareSheet(file)) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'AbortError') return 'cancelled';
      if (name === 'NotAllowedError' && !isDirectTap) return 'needs-tap';
      console.warn('Share sheet failed; downloading instead', error);
    }
  }
  download(file);
  return 'downloaded';
}
