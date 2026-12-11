// @ts-check
/**
 * Getting a file off the device. Phones get the share sheet (Save to Files, AirDrop, Mail…),
 * because a plain download from a Home Screen app is unreliable on iPhone; computers get a download.
 */

/** @typedef {'shared' | 'downloaded' | 'cancelled' | 'needs-tap'} SaveResult */

const TOUCH_QUERY = '(pointer: coarse)';

/** @param {File} file */
function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start reading the file before it's released.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * @param {File} file
 * @param {boolean} [isDirectTap] Called straight from a tap, with no waiting before it.
 * @returns {Promise<SaveResult>} 'needs-tap' means the browser wants a fresh tap before it
 *   opens the share sheet (preparing the file took too long); call again from a button.
 */
export async function saveFile(file, isDirectTap = false) {
  const canShare = window.matchMedia(TOUCH_QUERY).matches && navigator.canShare?.({ files: [file] });
  if (canShare) {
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
