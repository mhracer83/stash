// @ts-check
/** Photo sizing and conversion to and from the text a backup file holds. No DOM. */

/**
 * @param {number} width
 * @param {number} height
 * @param {number} maxEdge
 * @returns {{ width: number, height: number }} The size that fits within maxEdge on its longer side, never enlarged.
 */
export function fitWithin(width, height, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// String.fromCharCode takes its bytes as arguments; this keeps each call well under engine limits.
const CHUNK_BYTES = 0x8000;

/**
 * @param {Blob} blob
 * @returns {Promise<string>} Base64 text.
 */
export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let start = 0; start < bytes.length; start += CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK_BYTES));
  }
  return btoa(binary);
}

/**
 * @param {string} base64
 * @param {string} type MIME type, e.g. "image/jpeg".
 * @returns {Blob}
 * @throws {DOMException} If the text isn't valid base64.
 */
export function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type });
}
