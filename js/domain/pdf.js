// @ts-check
/**
 * A small PDF writer: pages of text, boxes, lines and JPEG pictures, using the fonts built into
 * every PDF reader. Enough for the list printout, with no library and nothing sent anywhere. Pure.
 * Shapes are placed in points from the page's top-left corner; the writer flips them to PDF's
 * bottom-left origin.
 */
import { encodeWinAnsi } from './pdfFonts.js';

/** @typedef {import('./pdfFonts.js').FontWeight} FontWeight */
/** @typedef {readonly [number, number, number]} Rgb Each channel 0–1. */
/** @typedef {{ kind: 'text', x: number, y: number, size: number, weight: FontWeight, color: Rgb, text: string }} TextShape y is the baseline. */
/** @typedef {{ kind: 'rect', x: number, y: number, width: number, height: number, fill: Rgb | null, stroke: Rgb | null, lineWidth: number }} RectShape */
/** @typedef {{ kind: 'line', x1: number, y1: number, x2: number, y2: number, color: Rgb, lineWidth: number }} LineShape */
/** @typedef {{ kind: 'image', imageId: string, x: number, y: number, width: number, height: number }} ImageShape */
/** @typedef {TextShape | RectShape | LineShape | ImageShape} Shape */
/** @typedef {{ width: number, height: number, shapes: Shape[] }} PdfPage */
/** @typedef {{ width: number, height: number, components: number }} JpegInfo */
/** @typedef {JpegInfo & { id: string, bytes: Uint8Array }} PdfImage A JPEG, placed as is. */

const JPEG_START = 0xd8;
const JPEG_SCAN_START = 0xda;
const MARKER_PREFIX = 0xff;
// Start-of-frame markers, which carry the picture's size; C4, C8 and CC are other tables.
const FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const GRAY_CHANNELS = 1;
const RGB_CHANNELS = 3;
const COLOR_SPACES = new Map([[GRAY_CHANNELS, '/DeviceGray'], [RGB_CHANNELS, '/DeviceRGB']]);
// Where a JPEG segment's fields sit, counted from its marker.
const SEGMENT = Object.freeze({ length: 2, frameHeight: 5, frameWidth: 7, frameChannels: 9 });
const BITS_PER_BYTE = 8;
const HEX_RADIX = 16;
const HEX_BYTE_DIGITS = 2;
const HEX_UNIT_DIGITS = 4;
const FONT_NAMES = Object.freeze({ regular: '/F1', bold: '/F2' });
const DECIMALS = 2;
// High bytes on the second line tell file tools the PDF holds binary data.
const BINARY_MARKER = Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3);
const XREF_OFFSET_DIGITS = 10;
// Objects 1–5 are fixed; pictures and then pages follow.
const OBJECT = Object.freeze({ catalog: 1, pages: 2, regular: 3, bold: 4, info: 5, firstFree: 6 });

/**
 * @param {Uint8Array} bytes
 * @param {number} at
 */
const readUint16 = (bytes, at) => (bytes[at] << BITS_PER_BYTE) | bytes[at + 1];

/**
 * @param {Uint8Array} bytes
 * @param {number} at A start-of-frame marker.
 * @returns {JpegInfo | null}
 */
function readFrame(bytes, at) {
  const info = {
    height: readUint16(bytes, at + SEGMENT.frameHeight),
    width: readUint16(bytes, at + SEGMENT.frameWidth),
    components: bytes[at + SEGMENT.frameChannels],
  };
  return COLOR_SPACES.has(info.components) && info.width > 0 && info.height > 0 ? info : null;
}

/**
 * @param {Uint8Array} bytes A JPEG file.
 * @returns {JpegInfo | null} Its size and colour channels, or null if it isn't a JPEG a PDF can hold.
 */
export function readJpegInfo(bytes) {
  if (bytes[0] !== MARKER_PREFIX || bytes[1] !== JPEG_START) return null;
  let at = 2;
  while (at + SEGMENT.frameChannels < bytes.length) {
    if (bytes[at] !== MARKER_PREFIX) return null;
    const marker = bytes[at + 1];
    if (marker === MARKER_PREFIX) {
      // Padding before a marker.
      at += 1;
      continue;
    }
    if (marker === JPEG_SCAN_START) return null;
    if (FRAME_MARKERS.has(marker)) return readFrame(bytes, at);
    at += SEGMENT.length + readUint16(bytes, at + SEGMENT.length);
  }
  return null;
}

/**
 * @param {number} value
 * @returns {string} Short and never in exponent form, which PDF can't read.
 */
const formatNumber = (value) => {
  const fixed = value.toFixed(DECIMALS).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
};

/** @param {Rgb} color */
const formatColor = (color) => color.map(formatNumber).join(' ');

/**
 * @param {Uint8Array} bytes
 * @returns {string} A PDF hex string, which needs no escaping.
 */
const toHexString = (bytes) => `<${Array.from(bytes, (byte) => byte.toString(HEX_RADIX).padStart(HEX_BYTE_DIGITS, '0')).join('')}>`;

/**
 * @param {string} text
 * @returns {string} UTF-16 hex string, for document properties like the title.
 */
function toUnicodeHexString(text) {
  // UTF-16 code units, so characters outside the basic plane keep both halves.
  const units = Array.from({ length: text.length }, (_unit, index) => text.charCodeAt(index).toString(HEX_RADIX).padStart(HEX_UNIT_DIGITS, '0'));
  return `<FEFF${units.join('')}>`;
}

/**
 * @param {Shape} shape
 * @param {number} pageHeight
 * @returns {string} The drawing operators for it.
 */
function drawShape(shape, pageHeight) {
  switch (shape.kind) {
    case 'text':
      return `BT ${FONT_NAMES[shape.weight]} ${formatNumber(shape.size)} Tf ${formatColor(shape.color)} rg ${formatNumber(shape.x)} ${formatNumber(pageHeight - shape.y)} Td ${toHexString(encodeWinAnsi(shape.text))} Tj ET`;
    case 'rect': {
      const box = [shape.x, pageHeight - shape.y - shape.height, shape.width, shape.height].map(formatNumber).join(' ');
      const fill = shape.fill ? `${formatColor(shape.fill)} rg ` : '';
      const stroke = shape.stroke ? `${formatColor(shape.stroke)} RG ${formatNumber(shape.lineWidth)} w ` : '';
      const paint = shape.fill && shape.stroke ? 'B' : shape.fill ? 'f' : 'S';
      return `${fill}${stroke}${box} re ${paint}`;
    }
    case 'line':
      return `${formatColor(shape.color)} RG ${formatNumber(shape.lineWidth)} w ${formatNumber(shape.x1)} ${formatNumber(pageHeight - shape.y1)} m ${formatNumber(shape.x2)} ${formatNumber(pageHeight - shape.y2)} l S`;
    case 'image': {
      const place = [shape.width, 0, 0, shape.height, shape.x, pageHeight - shape.y - shape.height].map(formatNumber).join(' ');
      return `q ${place} cm /${shape.imageId} Do Q`;
    }
    default:
      throw new TypeError(`Unknown shape ${JSON.stringify(shape)}`);
  }
}

/** Collects the file's bytes and remembers where each object starts, for the cross-reference table. */
function createByteWriter() {
  /** @type {Uint8Array[]} */
  const chunks = [];
  /** @type {number[]} */
  const objectOffsets = [];
  const encoder = new TextEncoder();
  let length = 0;

  /** @param {Uint8Array | string} part ASCII when a string. */
  const write = (part) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };

  return {
    write,
    /**
     * @param {number} number
     * @param {string} body
     * @param {Uint8Array} [stream] Written after the body as the object's stream.
     */
    writeObject(number, body, stream) {
      objectOffsets[number] = length;
      write(`${number} 0 obj\n${body}\n`);
      if (stream) {
        write('stream\n');
        write(stream);
        write('\nendstream\n');
      }
      write('endobj\n');
    },
    getLength: () => length,
    getObjectOffsets: () => objectOffsets,
    /** @returns {Uint8Array<ArrayBuffer>} */
    toBytes() {
      const bytes = new Uint8Array(length);
      let at = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
      }
      return bytes;
    },
  };
}

/**
 * @param {{ title: string, pages: ReadonlyArray<PdfPage>, images: ReadonlyArray<PdfImage> }} document
 * @returns {Uint8Array<ArrayBuffer>} The PDF file.
 * @throws {Error} If a page uses a picture that wasn't given.
 */
export function writePdf({ title, pages, images }) {
  const writer = createByteWriter();
  const encoder = new TextEncoder();
  const imageObjects = new Map(images.map((image, index) => [image.id, OBJECT.firstFree + index]));
  const firstPageObject = OBJECT.firstFree + images.length;
  // Each page takes two objects: the page and its drawing.
  const pageObjects = pages.map((_page, index) => firstPageObject + index * 2);

  writer.write('%PDF-1.4\n%');
  writer.write(BINARY_MARKER);
  writer.write('\n');
  writer.writeObject(OBJECT.catalog, `<< /Type /Catalog /Pages ${OBJECT.pages} 0 R >>`);
  writer.writeObject(OBJECT.pages, `<< /Type /Pages /Kids [${pageObjects.map((number) => `${number} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  writer.writeObject(OBJECT.regular, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  writer.writeObject(OBJECT.bold, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  writer.writeObject(OBJECT.info, `<< /Title ${toUnicodeHexString(title)} /Producer (Stash) >>`);
  for (const image of images) {
    const colorSpace = COLOR_SPACES.get(image.components) ?? COLOR_SPACES.get(RGB_CHANNELS);
    writer.writeObject(
      imageObjects.get(image.id) ?? 0,
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>`,
      image.bytes,
    );
  }
  const imageResources = images.map((image) => `/${image.id} ${imageObjects.get(image.id)} 0 R`).join(' ');
  pages.forEach((page, index) => {
    for (const shape of page.shapes) {
      if (shape.kind === 'image' && !imageObjects.has(shape.imageId)) throw new Error(`Missing picture ${shape.imageId}`);
    }
    const content = encoder.encode(page.shapes.map((shape) => drawShape(shape, page.height)).join('\n'));
    const pageObject = pageObjects[index];
    writer.writeObject(
      pageObject,
      `<< /Type /Page /Parent ${OBJECT.pages} 0 R /MediaBox [0 0 ${formatNumber(page.width)} ${formatNumber(page.height)}] ` +
        `/Resources << /Font << /F1 ${OBJECT.regular} 0 R /F2 ${OBJECT.bold} 0 R >> /XObject << ${imageResources} >> >> /Contents ${pageObject + 1} 0 R >>`,
    );
    writer.writeObject(pageObject + 1, `<< /Length ${content.length} >>`, content);
  });

  const objectCount = firstPageObject + pages.length * 2;
  const xrefStart = writer.getLength();
  const offsets = writer.getObjectOffsets();
  writer.write(`xref\n0 ${objectCount}\n0000000000 65535 f \n`);
  for (let number = 1; number < objectCount; number += 1) {
    writer.write(`${String(offsets[number]).padStart(XREF_OFFSET_DIGITS, '0')} 00000 n \n`);
  }
  writer.write(`trailer\n<< /Size ${objectCount} /Root ${OBJECT.catalog} 0 R /Info ${OBJECT.info} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);
  return writer.toBytes();
}
