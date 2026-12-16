// @ts-check
/**
 * The two fonts every PDF reader has built in (Helvetica and Helvetica-Bold), so nothing has
 * to be embedded: their character widths for wrapping text, and turning text into the
 * WinAnsi bytes they read. Pure.
 */

/** @typedef {'regular' | 'bold'} FontWeight */

// Widths in 1/1000 of the font size, from Adobe's metrics, for characters 32 (space) to 126 (~).
const FIRST_ASCII = 32;
const LAST_ASCII = 126;
const ASCII_WIDTHS = Object.freeze({
  regular: [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
  ],
  bold: [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
    611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
  ],
});

/**
 * Typographic characters WinAnsi keeps at 0x80–0x9F instead of their Unicode places, with widths.
 * @type {ReadonlyMap<string, { code: number, regular: number, bold: number }>}
 */
const SPECIAL_CHARACTERS = new Map([
  ['€', { code: 0x80, regular: 556, bold: 556 }],
  ['…', { code: 0x85, regular: 1000, bold: 1000 }],
  ['‘', { code: 0x91, regular: 222, bold: 278 }],
  ['’', { code: 0x92, regular: 222, bold: 278 }],
  ['“', { code: 0x93, regular: 333, bold: 500 }],
  ['”', { code: 0x94, regular: 333, bold: 500 }],
  ['•', { code: 0x95, regular: 350, bold: 350 }],
  ['–', { code: 0x96, regular: 556, bold: 556 }],
  ['—', { code: 0x97, regular: 1000, bold: 1000 }],
  ['™', { code: 0x99, regular: 1000, bold: 1000 }],
]);
// Latin-1 letters and signs (é, ñ, °, ·) keep their Unicode code in WinAnsi.
const FIRST_LATIN1 = 0xa0;
const LAST_LATIN1 = 0xff;
const MIDDLE_DOT = 0xb7;
const MIDDLE_DOT_WIDTH = 278;
const FALLBACK_WIDTH = 556;
const REPLACEMENT = '?';
const UNITS_PER_EM = 1000;
const COMBINING_MARKS = /[\u0300-\u036f]/g;

/**
 * @param {string} character
 * @returns {boolean}
 */
function isInWinAnsi(character) {
  const code = character.codePointAt(0) ?? 0;
  const isAscii = code >= FIRST_ASCII && code <= LAST_ASCII;
  const isLatin1 = code >= FIRST_LATIN1 && code <= LAST_LATIN1;
  return isAscii || isLatin1 || SPECIAL_CHARACTERS.has(character);
}

/**
 * @param {string} character One character.
 * @returns {string} A character the fonts can show: itself, its unaccented letter, or "?".
 */
function toShowable(character) {
  if (isInWinAnsi(character) || character === '\n') return character;
  if (character === '\t') return ' ';
  const base = character.normalize('NFD').replace(COMBINING_MARKS, '');
  return base.length === 1 && base !== character ? toShowable(base) : REPLACEMENT;
}

/**
 * @param {string} text
 * @returns {string} The text with every character the fonts can't show replaced.
 */
export const toShowableText = (text) => Array.from(text.normalize('NFC'), toShowable).join('');

/**
 * @param {string} character Already showable.
 * @returns {number} Its WinAnsi byte.
 */
const winAnsiCode = (character) => SPECIAL_CHARACTERS.get(character)?.code ?? (character.codePointAt(0) ?? 0);

/**
 * @param {string} text
 * @returns {Uint8Array} The text as WinAnsi bytes.
 */
export const encodeWinAnsi = (text) => Uint8Array.from(Array.from(toShowableText(text), winAnsiCode));

/**
 * @param {string} character Already showable.
 * @param {FontWeight} weight
 * @returns {number} In 1/1000 of the font size.
 */
function characterWidth(character, weight) {
  const code = character.codePointAt(0) ?? 0;
  if (code >= FIRST_ASCII && code <= LAST_ASCII) return ASCII_WIDTHS[weight][code - FIRST_ASCII];
  const special = SPECIAL_CHARACTERS.get(character);
  if (special) return special[weight];
  if (code === MIDDLE_DOT) return MIDDLE_DOT_WIDTH;
  // Accented letters are as wide as the plain letter.
  const base = character.normalize('NFD').charAt(0);
  return base !== character && base.length === 1 ? characterWidth(base, weight) : FALLBACK_WIDTH;
}

/**
 * @param {string} text
 * @param {FontWeight} weight
 * @param {number} size In points.
 * @returns {number} The text's width in points.
 */
export function measureText(text, weight, size) {
  let units = 0;
  for (const character of toShowableText(text)) units += characterWidth(character, weight);
  return (units * size) / UNITS_PER_EM;
}

const ELLIPSIS = '…';

/**
 * @param {string} word
 * @param {FontWeight} weight
 * @param {number} size
 * @param {number} maxWidth
 * @returns {string[]} The word cut into pieces that each fit, for words too long for a line.
 */
function breakWord(word, weight, size, maxWidth) {
  /** @type {string[]} */
  const pieces = [];
  let piece = '';
  for (const character of word) {
    if (piece && measureText(piece + character, weight, size) > maxWidth) {
      pieces.push(piece);
      piece = '';
    }
    piece += character;
  }
  return piece ? [...pieces, piece] : pieces;
}

/**
 * @param {string} paragraph One line of the original text.
 * @param {FontWeight} weight
 * @param {number} size
 * @param {number} maxWidth
 * @returns {string[]}
 */
function wrapParagraph(paragraph, weight, size, maxWidth) {
  /** @type {string[]} */
  const lines = [];
  let line = '';
  for (const word of paragraph.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measureText(candidate, weight, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    const pieces = breakWord(word, weight, size, maxWidth);
    lines.push(...pieces.slice(0, -1));
    line = pieces.at(-1) ?? '';
  }
  return line ? [...lines, line] : lines;
}

/**
 * @param {string} line
 * @param {FontWeight} weight
 * @param {number} size
 * @param {number} maxWidth
 * @returns {string} The line shortened until it fits with "…" on the end.
 */
function endWithEllipsis(line, weight, size, maxWidth) {
  let kept = line;
  while (kept && measureText(`${kept}${ELLIPSIS}`, weight, size) > maxWidth) kept = kept.slice(0, -1);
  return `${kept.trimEnd()}${ELLIPSIS}`;
}

/**
 * Breaks text into lines that fit a width, keeping its own line breaks.
 * @param {string} text
 * @param {{ weight: FontWeight, size: number, maxWidth: number, maxLines: number }} options
 * @returns {string[]} At most maxLines; the last ends with "…" when text was left out.
 */
export function wrapText(text, { weight, size, maxWidth, maxLines }) {
  const lines = toShowableText(text).split('\n').flatMap((paragraph) => wrapParagraph(paragraph, weight, size, maxWidth));
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = endWithEllipsis(kept[maxLines - 1], weight, size, maxWidth);
  return kept;
}
