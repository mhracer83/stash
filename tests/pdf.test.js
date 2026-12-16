// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readJpegInfo, writePdf } from '../js/domain/pdf.js';
import { encodeWinAnsi, measureText, toShowableText, wrapText } from '../js/domain/pdfFonts.js';
import { layoutPrintout, namePrintoutFile } from '../js/domain/printLayout.js';
import { makeItem } from './fixtures.js';

const FONT_SIZE = 1000;
// The smallest real JPEG header: start, then a baseline frame of 40 × 30 with 3 channels.
const TINY_JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 30, 0x00, 40, 3, 0, 0, 0, 0, 0, 0);

test('measureText uses Helvetica’s widths, ends of the table included', () => {
  assert.equal(measureText(' ', 'regular', FONT_SIZE), 278);
  assert.equal(measureText('~', 'regular', FONT_SIZE), 584);
  assert.equal(measureText('~', 'bold', FONT_SIZE), 584);
  assert.equal(measureText('Wm', 'bold', FONT_SIZE), 944 + 889);
  assert.equal(measureText('é', 'regular', FONT_SIZE), measureText('e', 'regular', FONT_SIZE));
});

test('encodeWinAnsi maps curly quotes and accents, and replaces what the font lacks', () => {
  assert.deepEqual([...encodeWinAnsi('A’é—')], [0x41, 0x92, 0xe9, 0x97]);
  assert.equal(toShowableText('Crème brûlée, Łódź 🙂'), 'Crème brûlée, ?ódz ?');
});

test('wrapText fits the width, keeps line breaks, and cuts off with an ellipsis', () => {
  const options = { weight: /** @type {const} */ ('regular'), size: 10, maxWidth: 60, maxLines: 10 };
  const lines = wrapText('one two three four\nfive', options);
  assert.ok(lines.length >= 3);
  assert.equal(lines.at(-1), 'five');
  for (const line of lines) assert.ok(measureText(line, 'regular', 10) <= 60, line);
  assert.deepEqual(wrapText('Supercalifragilistic', { ...options, maxWidth: 30 }).join(''), 'Supercalifragilistic');
  const cut = wrapText('a b c d e f g h i j k l m n o p', { ...options, maxWidth: 12, maxLines: 2 });
  assert.equal(cut.length, 2);
  assert.ok(cut[1].endsWith('…'));
});

test('readJpegInfo reads the size and refuses other files', () => {
  assert.deepEqual(readJpegInfo(TINY_JPEG), { width: 40, height: 30, components: 3 });
  assert.equal(readJpegInfo(Uint8Array.of(0x89, 0x50, 0x4e, 0x47)), null);
});

test('writePdf writes a well-formed file whose cross-reference points at each object', () => {
  const page = { width: 612, height: 792, shapes: [
    { kind: /** @type {const} */ ('text'), x: 36, y: 50, size: 12, weight: /** @type {const} */ ('bold'), color: /** @type {const} */ ([0, 0, 0]), text: 'Gold ring' },
    { kind: /** @type {const} */ ('image'), imageId: 'Im1', x: 36, y: 60, width: 40, height: 30 },
  ] };
  const bytes = writePdf({ title: 'Jewelry', pages: [page], images: [{ id: 'Im1', bytes: TINY_JPEG, width: 40, height: 30, components: 3 }] });
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  const xrefAt = Number(text.match(/startxref\n(\d+)/)?.[1]);
  assert.ok(text.slice(xrefAt).startsWith('xref'));
  const offsets = [...text.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  offsets.forEach((offset, index) => assert.ok(text.slice(offset).startsWith(`${index + 1} 0 obj`), `object ${index + 1}`));
  assert.match(text, /<476f6c642072696e67> Tj/);
  assert.throws(() => writePdf({ title: 'x', pages: [page], images: [] }), /Missing picture Im1/);
});

test('layoutPrintout carries a long list across pages, numbering every page', () => {
  const items = Array.from({ length: 20 }, (_unused, index) => makeItem({ name: `Item ${index + 1}`, photoId: index === 0 ? 'p1' : null, quantity: 3, unit: 'box' }));
  const pages = layoutPrintout({ appName: 'Stash', listName: 'Ammo', items, printedOn: 'Dec 16, 2026', pictures: new Map([['p1', { id: 'Im1', width: 40, height: 30 }]]) });
  assert.ok(pages.length > 1);
  const texts = pages.map((page) => page.shapes.flatMap((shape) => (shape.kind === 'text' ? [shape.text] : [])));
  texts.forEach((pageTexts, index) => {
    assert.ok(pageTexts.includes(`Page ${index + 1} of ${pages.length}`));
    assert.ok(pageTexts.includes('QUANTITY'), 'column titles repeat');
  });
  assert.equal(texts.flat().filter((text) => text === 'x3 Box').length, 20);
  assert.equal(pages.flatMap((page) => page.shapes).filter((shape) => shape.kind === 'image').length, 1);
  for (const shape of pages.flatMap((page) => page.shapes)) {
    if (shape.kind === 'text') assert.ok(shape.y > 0 && shape.y < 792, shape.text);
  }
});

test('layoutPrintout cuts a long list name short in the footer', () => {
  const listName = `Grandma’s estate ${'jewelry, coins and watches '.repeat(6)}`;
  const [page] = layoutPrintout({ appName: 'Stash', listName, items: [], printedOn: 'Dec 16, 2026', pictures: new Map() });
  const footer = page.shapes.find((shape) => shape.kind === 'text' && shape.text.startsWith('Grandma’s estate') && shape.size < 8);
  assert.ok(footer?.kind === 'text' && footer.text.endsWith('…'));
});

test('namePrintoutFile', () => {
  assert.equal(namePrintoutFile('Food storage!', new Date('2026-12-16T10:00:00Z')), 'food-storage-2026-12-16.pdf');
});
