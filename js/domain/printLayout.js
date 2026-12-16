// @ts-check
/**
 * The list printout laid out as PDF pages: a title block, then a table of items with their
 * pictures that carries on across pages with its column titles repeated, and a footer with
 * page numbers. Mirrors the paper printout in css/styles.css. Pure.
 */
import { fileSafeName, isoDay, plural } from './format.js';
import { measureText, wrapText } from './pdfFonts.js';
import { formatQuantity } from './quantity.js';

/** @typedef {import('./items.js').Item} Item */
/** @typedef {import('./pdf.js').Shape} Shape */
/** @typedef {import('./pdf.js').PdfPage} PdfPage */
/** @typedef {import('./pdf.js').Rgb} Rgb */
/** @typedef {import('./pdfFonts.js').FontWeight} FontWeight */
/** @typedef {{ id: string, width: number, height: number }} PlacedPicture A picture in the PDF, by its PDF image id. */
/**
 * @typedef {object} PrintoutInput
 * @property {string} appName
 * @property {string} listName
 * @property {ReadonlyArray<Item>} items In the order to print.
 * @property {string} printedOn e.g. "Dec 16, 2026"
 * @property {ReadonlyMap<string, PlacedPicture>} pictures By photo id; items whose picture is missing show "No picture".
 */
/** @typedef {{ x: number, width: number }} Column */
/** @typedef {{ text: string, weight: FontWeight, size: number, color: Rgb, leading: number }} TextLines */

// US Letter, in points (1/72 inch).
const PAGE = Object.freeze({ width: 612, height: 792, marginX: 36, marginTop: 40, marginBottom: 46 });
const CONTENT_WIDTH = PAGE.width - PAGE.marginX * 2;
const FOOTER_GAP = 14;
const BODY_BOTTOM = PAGE.height - PAGE.marginBottom - FOOTER_GAP;

const HEX_RADIX = 16;
const HEX_PAIR = 2;
const CHANNEL_MAX = 255;
const [RED_AT, GREEN_AT, BLUE_AT] = [1, 3, 5];

/**
 * @param {string} hex e.g. "#0f6e63"
 * @returns {Rgb}
 */
function rgb(hex) {
  const channel = (/** @type {number} */ at) => Number.parseInt(hex.slice(at, at + HEX_PAIR), HEX_RADIX) / CHANNEL_MAX;
  return [channel(RED_AT), channel(GREEN_AT), channel(BLUE_AT)];
}
const COLOR = Object.freeze({
  accent: rgb('#0f6e63'),
  ink: rgb('#1d2124'),
  body: rgb('#444c52'),
  muted: rgb('#5d666d'),
  faint: rgb('#a3a9ad'),
  empty: rgb('#c2c7ca'),
  headRule: rgb('#c9c3b6'),
  rowRule: rgb('#e6e1d8'),
  stripe: rgb('#faf8f3'),
  frame: rgb('#e1dbd0'),
  frameFill: rgb('#f3f0ea'),
});

const COLUMN_TITLES = ['#', 'Picture', 'Item', 'Serial no.', 'Quantity', 'Notes'];
// Points for every column but Notes, which takes the rest.
const FIXED_COLUMN_WIDTHS = Object.freeze({ number: 22, picture: 92, item: 150, serial: 84, quantity: 70 });
const COLUMN_WIDTHS = [
  ...Object.values(FIXED_COLUMN_WIDTHS),
  CONTENT_WIDTH - Object.values(FIXED_COLUMN_WIDTHS).reduce((sum, width) => sum + width, 0),
];
/** @type {Column[]} */
const COLUMNS = COLUMN_WIDTHS.map((width, index) => ({
  x: PAGE.marginX + COLUMN_WIDTHS.slice(0, index).reduce((sum, previous) => sum + previous, 0),
  width,
}));
const [NUMBER_COLUMN, PICTURE_COLUMN, ITEM_COLUMN, SERIAL_COLUMN, QUANTITY_COLUMN, NOTES_COLUMN] = COLUMNS;

// A line's baseline sits about four fifths of the font size below its top.
const BASELINE_RATIO = 0.8;
const COLUMN_TITLE_BASELINE_LIFT = 6;
const NO_PICTURE_CENTERING = 3;
const FOOTER_BASELINE_LIFT = 4;
const FOOTER_LABEL_GAP = 18;
const CELL_PAD_X = 6;
const CELL_PAD_Y = 8;
const FRAME_SIZE = 80;
const FRAME_INSET = 2;
const TEXT = Object.freeze({
  kicker: { size: 7.5, leading: 10 },
  title: { size: 22, leading: 25 },
  count: { size: 11, leading: 14 },
  meta: { size: 8.5, leading: 12 },
  columnTitle: { size: 6.5 },
  name: { size: 10.5, leading: 13 },
  cell: { size: 8.5, leading: 11.5 },
  footer: { size: 7.5 },
  noPicture: { size: 7 },
});
const META_WIDTH = 150;
const HEADER_RULE = 3;
const HEADER_GAP = 8;
const COLUMN_TITLE_HEIGHT = 20;
const NAME_MAX_LINES = 3;
const NAME_DESCRIPTION_GAP = 3;
const EMPTY_CELL = '—';
// No row may be taller than a page's table area, so long notes are cut short with "…".
const MAX_ROW_HEIGHT = BODY_BOTTOM - PAGE.marginTop - COLUMN_TITLE_HEIGHT;
const MAX_CELL_LINES = Math.floor((MAX_ROW_HEIGHT - CELL_PAD_Y * 2) / TEXT.cell.leading);

/**
 * @param {Shape[]} shapes
 * @param {string[]} lines
 * @param {{ x: number, top: number, weight: FontWeight, size: number, leading: number, color: Rgb }} style
 * @returns {number} The height the lines took.
 */
function drawLines(shapes, lines, { x, top, weight, size, leading, color }) {
  lines.forEach((text, index) => {
    shapes.push({ kind: 'text', x, y: top + index * leading + size * BASELINE_RATIO, size, weight, color, text });
  });
  return lines.length * leading;
}

/**
 * @param {Shape[]} shapes
 * @param {string} text
 * @param {{ right: number, y: number, weight: FontWeight, size: number, color: Rgb }} style
 */
function drawRightAligned(shapes, text, { right, y, weight, size, color }) {
  shapes.push({ kind: 'text', x: right - measureText(text, weight, size), y, size, weight, color, text });
}

/**
 * @param {Shape[]} shapes
 * @param {PrintoutInput} input
 * @returns {number} Where the table starts.
 */
function drawTitleBlock(shapes, input) {
  const left = PAGE.marginX;
  const right = PAGE.width - PAGE.marginX;
  let top = PAGE.marginTop;
  top += drawLines(shapes, [input.appName.toLocaleUpperCase()], { x: left, top, weight: 'bold', ...TEXT.kicker, color: COLOR.accent });
  const titleLines = wrapText(input.listName, { weight: 'bold', size: TEXT.title.size, maxWidth: CONTENT_WIDTH - META_WIDTH, maxLines: 2 });
  const titleBottom = top + drawLines(shapes, titleLines, { x: left, top, weight: 'bold', ...TEXT.title, color: COLOR.ink });

  const withPictures = input.items.filter((item) => item.photoId).length;
  const meta = [
    { text: plural(input.items.length, 'item'), weight: /** @type {FontWeight} */ ('bold'), ...TEXT.count, color: COLOR.ink },
    { text: `${withPictures} with ${withPictures === 1 ? 'a picture' : 'pictures'}`, weight: /** @type {FontWeight} */ ('regular'), ...TEXT.meta, color: COLOR.muted },
    { text: `Printed ${input.printedOn}`, weight: /** @type {FontWeight} */ ('regular'), ...TEXT.meta, color: COLOR.muted },
  ];
  const metaHeight = meta.reduce((sum, line) => sum + line.leading, 0);
  // The facts line up with the bottom of the title, as on paper.
  let metaTop = Math.max(PAGE.marginTop, titleBottom - metaHeight);
  for (const line of meta) {
    drawRightAligned(shapes, line.text, { right, y: metaTop + line.size * BASELINE_RATIO, weight: line.weight, size: line.size, color: line.color });
    metaTop += line.leading;
  }
  const ruleY = Math.max(titleBottom, metaTop) + HEADER_GAP;
  shapes.push({ kind: 'line', x1: left, y1: ruleY, x2: right, y2: ruleY, color: COLOR.accent, lineWidth: HEADER_RULE });
  return ruleY + HEADER_RULE;
}

/**
 * @param {Shape[]} shapes
 * @param {number} top
 * @returns {number} Where the first row starts.
 */
function drawColumnTitles(shapes, top) {
  const baseline = top + COLUMN_TITLE_HEIGHT - COLUMN_TITLE_BASELINE_LIFT;
  COLUMNS.forEach((column, index) => {
    const text = COLUMN_TITLES[index].toLocaleUpperCase();
    shapes.push({ kind: 'text', x: column.x + CELL_PAD_X, y: baseline, size: TEXT.columnTitle.size, weight: 'bold', color: COLOR.muted, text });
  });
  const ruleY = top + COLUMN_TITLE_HEIGHT;
  shapes.push({ kind: 'line', x1: PAGE.marginX, y1: ruleY, x2: PAGE.width - PAGE.marginX, y2: ruleY, color: COLOR.headRule, lineWidth: 1 });
  return ruleY;
}

/**
 * @param {Column} column
 * @param {string} text
 * @param {FontWeight} weight
 * @param {number} size
 * @param {number} maxLines
 * @returns {string[]}
 */
const wrapInColumn = (column, text, weight, size, maxLines) => wrapText(text, { weight, size, maxWidth: column.width - CELL_PAD_X * 2, maxLines });

/**
 * @param {Item} item
 * @returns {{ name: string[], description: string[], serial: string[], quantity: string[], notes: string[] }}
 */
function wrapRowText(item) {
  const name = wrapInColumn(ITEM_COLUMN, item.name, 'bold', TEXT.name.size, NAME_MAX_LINES);
  const descriptionRoom = Math.floor((MAX_ROW_HEIGHT - CELL_PAD_Y * 2 - name.length * TEXT.name.leading - NAME_DESCRIPTION_GAP) / TEXT.cell.leading);
  const cell = (/** @type {Column} */ column, /** @type {string} */ text) =>
    (text ? wrapInColumn(column, text, 'regular', TEXT.cell.size, MAX_CELL_LINES) : [EMPTY_CELL]);
  return {
    name,
    description: item.description ? wrapInColumn(ITEM_COLUMN, item.description, 'regular', TEXT.cell.size, descriptionRoom) : [],
    serial: cell(SERIAL_COLUMN, item.serial),
    quantity: cell(QUANTITY_COLUMN, formatQuantity(item.quantity, item.unit)),
    notes: cell(NOTES_COLUMN, item.notes),
  };
}

/**
 * @param {ReturnType<typeof wrapRowText>} text
 * @returns {number}
 */
function measureRow(text) {
  const itemHeight = text.name.length * TEXT.name.leading + (text.description.length ? NAME_DESCRIPTION_GAP + text.description.length * TEXT.cell.leading : 0);
  const cellHeights = [text.serial, text.quantity, text.notes].map((lines) => lines.length * TEXT.cell.leading);
  return Math.max(FRAME_SIZE, itemHeight, ...cellHeights) + CELL_PAD_Y * 2;
}

/**
 * @param {Shape[]} shapes
 * @param {PlacedPicture | undefined} picture
 * @param {number} top
 */
function drawPicture(shapes, picture, top) {
  const x = PICTURE_COLUMN.x + CELL_PAD_X;
  const y = top + CELL_PAD_Y;
  shapes.push({ kind: 'rect', x, y, width: FRAME_SIZE, height: FRAME_SIZE, fill: picture ? COLOR.frameFill : null, stroke: COLOR.frame, lineWidth: 0.75 });
  if (!picture) {
    const label = 'No picture';
    const labelX = x + (FRAME_SIZE - measureText(label, 'regular', TEXT.noPicture.size)) / 2;
    shapes.push({ kind: 'text', x: labelX, y: y + FRAME_SIZE / 2 + TEXT.noPicture.size / NO_PICTURE_CENTERING, size: TEXT.noPicture.size, weight: 'regular', color: COLOR.faint, text: label });
    return;
  }
  // Fit inside the frame without cropping, as on paper.
  const room = FRAME_SIZE - FRAME_INSET * 2;
  const scale = Math.min(room / picture.width, room / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  shapes.push({ kind: 'image', imageId: picture.id, x: x + (FRAME_SIZE - width) / 2, y: y + (FRAME_SIZE - height) / 2, width, height });
}

/**
 * @param {Shape[]} shapes
 * @param {{ index: number, text: ReturnType<typeof wrapRowText>, height: number, picture: PlacedPicture | undefined }} row
 * @param {number} top
 */
function drawRow(shapes, { index, text, height, picture }, top) {
  // Rows are numbered from 1, so even-numbered rows have odd indexes.
  const isEvenRow = index % 2 === 1;
  if (isEvenRow) shapes.push({ kind: 'rect', x: PAGE.marginX, y: top, width: CONTENT_WIDTH, height, fill: COLOR.stripe, stroke: null, lineWidth: 0 });
  const textTop = top + CELL_PAD_Y;
  const cellX = (/** @type {Column} */ column) => column.x + CELL_PAD_X;
  drawLines(shapes, [String(index + 1)], { x: cellX(NUMBER_COLUMN), top: textTop, weight: 'bold', ...TEXT.cell, color: COLOR.faint });
  drawPicture(shapes, picture, top);
  const nameHeight = drawLines(shapes, text.name, { x: cellX(ITEM_COLUMN), top: textTop, weight: 'bold', ...TEXT.name, color: COLOR.ink });
  drawLines(shapes, text.description, { x: cellX(ITEM_COLUMN), top: textTop + nameHeight + NAME_DESCRIPTION_GAP, weight: 'regular', ...TEXT.cell, color: COLOR.body });
  const cellColor = (/** @type {string[]} */ lines) => (lines[0] === EMPTY_CELL ? COLOR.empty : COLOR.ink);
  for (const [column, lines] of /** @type {const} */ ([[SERIAL_COLUMN, text.serial], [QUANTITY_COLUMN, text.quantity], [NOTES_COLUMN, text.notes]])) {
    drawLines(shapes, lines, { x: cellX(column), top: textTop, weight: 'regular', ...TEXT.cell, color: cellColor(lines) });
  }
  const ruleY = top + height;
  shapes.push({ kind: 'line', x1: PAGE.marginX, y1: ruleY, x2: PAGE.width - PAGE.marginX, y2: ruleY, color: COLOR.rowRule, lineWidth: 0.75 });
}

/**
 * @param {Shape[]} shapes
 * @param {string} leftText
 * @param {number} pageNumber
 * @param {number} pageCount
 */
function drawFooter(shapes, leftText, pageNumber, pageCount) {
  const ruleY = PAGE.height - PAGE.marginBottom;
  const baseline = ruleY + FOOTER_GAP - FOOTER_BASELINE_LIFT;
  shapes.push({ kind: 'line', x1: PAGE.marginX, y1: ruleY, x2: PAGE.width - PAGE.marginX, y2: ruleY, color: COLOR.rowRule, lineWidth: 0.75 });
  const pageLabel = `Page ${pageNumber} of ${pageCount}`;
  // A long list name is cut short rather than running into the page number.
  const maxWidth = CONTENT_WIDTH - measureText(pageLabel, 'regular', TEXT.footer.size) - FOOTER_LABEL_GAP;
  const [shownText = ''] = wrapText(leftText, { weight: 'regular', size: TEXT.footer.size, maxWidth, maxLines: 1 });
  shapes.push({ kind: 'text', x: PAGE.marginX, y: baseline, size: TEXT.footer.size, weight: 'regular', color: COLOR.faint, text: shownText });
  drawRightAligned(shapes, pageLabel, { right: PAGE.width - PAGE.marginX, y: baseline, weight: 'regular', size: TEXT.footer.size, color: COLOR.faint });
}

/**
 * @param {PrintoutInput} input
 * @returns {PdfPage[]}
 */
export function layoutPrintout(input) {
  /** @type {Shape[][]} */
  const pages = [[]];
  let shapes = pages[0];
  let top = drawColumnTitles(shapes, drawTitleBlock(shapes, input));
  input.items.forEach((item, index) => {
    const text = wrapRowText(item);
    const height = measureRow(text);
    if (top + height > BODY_BOTTOM) {
      shapes = [];
      pages.push(shapes);
      top = drawColumnTitles(shapes, PAGE.marginTop);
    }
    const picture = item.photoId ? input.pictures.get(item.photoId) : undefined;
    drawRow(shapes, { index, text, height, picture }, top);
    top += height;
  });
  const footerText = `${input.listName} · ${plural(input.items.length, 'item')}`;
  pages.forEach((pageShapes, index) => drawFooter(pageShapes, footerText, index + 1, pages.length));
  return pages.map((pageShapes) => ({ width: PAGE.width, height: PAGE.height, shapes: pageShapes }));
}

/**
 * @param {string} listName
 * @param {Date} printedAt
 * @returns {string} e.g. "jewelry-2026-12-16.pdf"
 */
export const namePrintoutFile = (listName, printedAt) => `${fileSafeName(listName)}-${isoDay(printedAt)}.pdf`;
