import { describe, expect, test } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { freeImageMaxWidth, freeTextFits, type ExamPaper, type FreeBlock, type FreeImageBlock, type FreeTextBlock } from '@sms/contracts';
import { docxWritingFrom, readDocxWriting, type PictureLookup } from '@/features/Exams/paper/config/docxWriting';
import { cropImage, editImage, fullRatio, wrapImage, wrapsText } from '@/features/Exams/paper/config/freeImage';
import { moveFreeBlock } from '@/features/Exams/paper/config/paperMove';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx, type ExportPicture } from '@/features/Exams/paper/config/paperDocx';
import { writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { wordPicture } from '@/features/Exams/paper/config/paperWordImport';

const gap = { partId: null, beforeQuestionId: null };
const SRC = 'data:image/png;base64,AAAA';
const image: FreeImageBlock = { ...gap, id: 'pic', kind: 'image', src: SRC, width: 60, ratio: 1.5, align: 'center' };
const text = (id: string, ...paragraphs: string[]): FreeTextBlock => ({ ...gap, id, kind: 'text', paragraphs });
const paperOf = (freeBlocks: FreeBlock[], language: ExamPaper['language'] = 'fr'): ExamPaper => ({ ...emptyPaper({ language }), parts: [], freeBlocks });
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/58BAwAI/AL+hc2rNAAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const pictures = new Map<string, ExportPicture>([[SRC, { bytes: PNG, type: 'png', width: 300, height: 200 }]]);
const word = (paper: ExamPaper) => paperDocx(paper, { key: false, pictures, title: 'x' });
const xmlOf = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['word/document.xml']);

describe('cropping a picture', () => {
  test('what stays keeps its size on the paper, and the whole picture comes back', () => {
    const cropped = cropImage(image, { left: 25, top: 0, right: 25, bottom: 0 })!;
    expect(cropped).toMatchObject({ width: 30, ratio: 0.75, src: SRC });
    expect(fullRatio(cropped)).toBeCloseTo(1.5);
    const again = cropImage(cropped, { left: 0, top: 50, right: 0, bottom: 0 })!;
    expect(again).toMatchObject({ width: 60, ratio: 3 });
    expect(cropImage(again, null)).toEqual(image);
    expect(freeTextFits([cropped])).toBe(true);
    expect(image.crop).toBeUndefined();
  });

  test('a tall picture with text beside it takes no more room than a page, and its usual width alone', () => {
    const tall: FreeImageBlock = { ...image, width: 20, ratio: 0.1 };
    expect(freeTextFits([tall])).toBe(true);
    const beside = wrapImage(tall, 'left');
    expect(beside).toMatchObject({ wrap: true, align: 'left' });
    expect((192 * beside.width) / 100 / beside.ratio).toBeLessThanOrEqual(250);
    expect(beside.width).toBeGreaterThan(13);
    expect(freeTextFits([beside])).toBe(true);
    // The reviewer's: 20 % wide beside text, 384 mm tall. Refused.
    expect(freeTextFits([{ ...beside, width: 20 }])).toBe(false);
    expect(editImage(beside, 'larger').width).toBe(beside.width);
    expect(editImage(beside, 'smaller').width).toBe(beside.width);
    expect(wrapImage(beside, 'left')).toEqual({ ...tall, align: 'left' });
    expect(editImage(beside, 'center')).toEqual(tall);
    // Cropped and whole again, the text still beside it.
    expect(cropImage(cropImage(beside, { left: 0, top: 50, right: 0, bottom: 0 })!, null)!.width).toBeCloseTo(beside.width, 1);
    const fromWord = wordPicture({ kind: 'picture', picture: 0, width: 40, ratio: 0.1, align: 'left', near: '', wrap: true }, { src: SRC, ratio: 0.1 });
    expect(fromWord).toMatchObject({ width: beside.width, wrap: true });
    // Any other shape keeps its whole per cents.
    expect(wrapImage(image, 'left').width).toBe(60);
  });

  test('a tall picture is no taller in Word than on the paper, its shape kept', () => {
    const long = new Map<string, ExportPicture>([[SRC, { bytes: PNG, type: 'png', width: 100, height: 1000 }]]);
    const tall: FreeImageBlock = { ...image, width: 20, ratio: 0.1 };
    const extent = (paper: ExamPaper) => /<wp:extent cx="(\d+)" cy="(\d+)"/u.exec(xmlOf(paperDocx(paper, { key: false, pictures: long, title: 'x' }).bytes))!.slice(1).map((value) => Number(value) / 36_000);
    for (const blocks of [[tall], [wrapImage(tall, 'left'), text('t', 'À côté')]]) {
      const [width, height] = extent(paperOf(blocks));
      expect(height).toBeGreaterThan(249);
      expect(height).toBeLessThanOrEqual(250);
      expect(width / height).toBeCloseTo(0.1, 3);
    }
  });

  test('a narrow part never prints taller than a page, and the whole picture comes back at its size', () => {
    // A square at 60 % cut by 45 % on each side: 6 % of the width, not a strip 384 mm tall.
    const square = { ...image, ratio: 1 };
    const strip = cropImage(square, { left: 45, top: 0, right: 45, bottom: 0 })!;
    expect(strip).toMatchObject({ width: 6, ratio: 0.1 });
    expect((192 * strip.width) / 100 / strip.ratio).toBeLessThanOrEqual(250);
    expect(cropImage(strip, null)).toEqual(square);
    expect(freeTextFits([strip])).toBe(true);
    expect(freeTextFits([{ ...strip, width: 20 }])).toBe(false);
    let grown = strip;
    for (let i = 0; i < 20; i++) grown = editImage(grown, 'larger');
    expect((192 * grown.width) / 100 / grown.ratio).toBeLessThanOrEqual(250);
    let small = strip;
    for (let i = 0; i < 20; i++) small = editImage(small, 'smaller');
    expect(small.width).toBe(2);
    // Any size and any cut: within a page, kept by the server, and back to the same size.
    for (const ratio of [0.2, 0.5, 1, 1.5, 4]) for (const asked of [20, 47, 60, 100]) for (const [left, right] of [[45, 45], [33.3, 33.3], [0, 12.5], [80, 15]]) for (const top of [0, 37.7]) {
      const whole = { ...image, ratio, width: Math.min(asked, freeImageMaxWidth(ratio)) };
      const part = cropImage(whole, { left, top, right, bottom: 0 });
      if (!part) continue;
      expect((192 * part.width) / 100 / part.ratio).toBeLessThanOrEqual(250.01);
      expect(freeTextFits([part])).toBe(true);
      expect(cropImage(part, null)!.width).toBe(whole.width);
    }
  });

  test('refuses a part too thin to print, never a distorted one', () => {
    expect(cropImage({ ...image, ratio: 10 }, { left: 0, top: 60, right: 0, bottom: 0 })).toBeNull();
    expect(cropImage({ ...image, ratio: 0.1 }, { left: 60, top: 0, right: 0, bottom: 0 })).toBeNull();
  });
});

describe('text beside a picture', () => {
  test('a picture in the middle goes to the side asked, made narrow enough; the middle ends it', () => {
    const wrapped = wrapImage({ ...image, width: 90 }, 'right');
    expect(wrapped).toMatchObject({ wrap: true, align: 'right', width: 60 });
    expect(editImage(wrapped, 'larger').width).toBe(60);
    expect(editImage(wrapped, 'left')).toMatchObject({ align: 'left', wrap: true });
    expect(editImage(wrapped, 'center').wrap).toBeUndefined();
    expect(wrapImage(wrapped, 'right').wrap).toBeUndefined();
    expect(freeTextFits([{ ...wrapped, width: 80 }])).toBe(false);
    // Uncropped, a picture with text beside it stays within its room.
    expect(cropImage(cropImage(wrapped, { left: 50, top: 0, right: 0, bottom: 0 })!, null)!.width).toBe(60);
  });

  test('only text goes beside it, and it follows its paragraph when one is added above', () => {
    const wrapped = wrapImage(image, 'right');
    expect(wrapsText(wrapped, text('a', 'x'))).toBe(true);
    expect(wrapsText(wrapped, { ...gap, id: 'l', kind: 'lines', count: 3, ruling: 'dotted' })).toBe(false);
    expect(wrapsText(wrapped, undefined)).toBe(false);
    const paper = paperOf([text('a', 'Avant', 'Ajouté'), wrapped, text('b', 'Observe la figure.')]);
    const blocks = writingAt(paper, null);
    expect(wrapsText(blocks[1], blocks[2])).toBe(true);
    const up = writingAt(moveFreeBlock(paper, 'pic', 'up')!, null);
    expect(up[1]).toMatchObject({ id: 'pic', wrap: true });
    expect((up[2] as FreeTextBlock).paragraphs).toEqual(['Ajouté', 'Observe la figure.']);
  });
});

describe('crop and wrapping through Word', () => {
  const crop = { left: 12.5, top: 5, right: 20, bottom: 0 };
  test('an exported picture is anchored in its paragraph, cut as on the paper, and comes back the same', () => {
    for (const [language, align] of [['fr', 'right'], ['ar', 'left']] as const) {
      const placed = { ...cropImage(wrapImage({ ...image, align }, align), crop)! };
      const { bytes, notes } = word(paperOf([text('a', 'Avant'), placed, text('b', 'Observe la figure.', 'Réponds.'), { ...gap, id: 'l', kind: 'lines', count: 2, ruling: 'dotted' }], language));
      const xml = xmlOf(bytes);
      expect(xml).toContain(`<wp:align>${align}</wp:align>`);
      expect(xml).toContain('<a:srcRect l="12500" t="5000" r="20000" b="0"/>');
      expect(xml).toContain('w:clear="all"');
      expect(notes.map((note) => note.kind)).toContain('wrapped');
      const { items } = readDocxWriting(bytes);
      const at = items.findIndex((item) => item.kind === 'picture');
      const read = items[at] as Extract<typeof items[number], { kind: 'picture' }>;
      expect(read).toMatchObject({ align, wrap: true, crop });
      const after = items[at + 1];
      expect(after.kind === 'text' && after.fragment.paragraphs.slice(0, 2)).toEqual(['Observe la figure.', 'Réponds.']);
      const back = wordPicture(read, { src: SRC, ratio: 1.5 });
      expect(back.ratio).toBeCloseTo(placed.ratio, 2);
      expect(Math.abs(back.width - placed.width)).toBeLessThanOrEqual(0.1);
      expect(freeTextFits([back])).toBe(true);
    }
  });

  test('long text passes the picture by itself: no break after it', () => {
    const { bytes } = word(paperOf([wrapImage({ ...image, width: 20 }, 'right'), text('b', 'mot '.repeat(400))]));
    expect(xmlOf(bytes)).not.toContain('w:clear');
  });

  const lookup: PictureLookup = () => 0;
  const anchor = (inner: string) => `<w:r><w:drawing><wp:anchor>${inner}<wp:extent cx="1800000" cy="1800000"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="r"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  const words = (value: string) => `<w:r><w:t>${value}</w:t></w:r>`;
  const read = (inner: string) => docxWritingFrom(`<w:document xmlns:w="w"><w:body><w:p>${words('Observe')}${anchor(inner)}</w:p><w:p>${words('Fin')}</w:p></w:body></w:document>`, undefined, undefined, lookup);
  const square = '<wp:wrapSquare wrapText="bothSides"/>';

  test('reads the side from Word, and keeps apart a picture words do not run beside', () => {
    const at = (from: string, offset: number) => `<wp:positionH relativeFrom="${from}"><wp:posOffset>${offset}</wp:posOffset></wp:positionH>${square}`;
    for (const [inner, side] of [
      [at('column', 0), 'left'], [at('column', 4000000), 'right'], [at('page', 1000000), 'left'], [at('page', 4500000), 'right'],
      [`<wp:positionH relativeFrom="margin"><wp:align>right</wp:align></wp:positionH>${square}`, 'right'], ['<wp:wrapTight wrapText="right"/>', 'left'],
    ]) {
      const { items, notes } = read(inner);
      expect(items[0]).toMatchObject({ kind: 'picture', wrap: true, align: side });
      expect(items[1]).toMatchObject({ kind: 'text', fragment: { paragraphs: ['Observe', 'Fin'] } });
      expect(notes).toEqual([]);
    }
    for (const inner of ['<wp:wrapNone/>', '<wp:wrapTopAndBottom/>', `<wp:positionH relativeFrom="margin"><wp:align>center</wp:align></wp:positionH>${square}`]) {
      const { items, notes } = read(inner);
      expect(items.map((item) => item.kind)).toEqual(['text', 'picture', 'text']);
      expect(items[1]).not.toHaveProperty('wrap');
      expect(notes.map((note) => note.kind)).toEqual(['floatingPicture']);
    }
  });

  test('keeps a picture at the foot of its page, with its frame, when nothing follows it there', () => {
    const framed = (down: string) => anchor(`<wp:positionH relativeFrom="margin"><wp:posOffset>4000000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="margin">${down}</wp:positionV>${square}`)
      .replace('</pic:pic>', '<pic:spPr><a:ln w="38100"><a:solidFill><a:srgbClr val="1F2937"/></a:solidFill></a:ln><a:effectLst><a:outerShdw/></a:effectLst></pic:spPr></pic:pic>');
    const items = (body: string) => docxWritingFrom(`<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`, undefined, undefined, lookup).items;
    const low = '<wp:posOffset>7200000</wp:posOffset>';
    const border = { width: 3, color: '1f2937', shadow: true };
    const [text, picture, ...more] = items(`<w:p>${framed(low)}${words('Fin')}</w:p><w:p/>`);
    expect([text.kind, more]).toEqual(['text', []]);
    expect(picture).toMatchObject({ kind: 'picture', align: 'right', foot: true, border });
    expect(picture).not.toHaveProperty('wrap');
    expect(wordPicture(picture as never, { src: SRC, ratio: 1 })).toMatchObject({ foot: true, align: 'right', border });
    expect(items(`<w:p>${framed('<wp:align>bottom</wp:align>')}</w:p><w:p><w:pPr><w:pageBreakBefore/></w:pPr>${words('Suite')}</w:p>`)[0]).toMatchObject({ foot: true });
    // Higher on the page, or with words after its own: beside its words, as before.
    for (const body of [`<w:p>${framed('<wp:posOffset>3000000</wp:posOffset>')}${words('Fin')}</w:p>`, `<w:p>${framed(low)}${words('Un')}</w:p><w:p>${words('Deux')}</w:p>`]) {
      expect(items(body)[0]).toMatchObject({ kind: 'picture', wrap: true, border });
      expect(items(body)[0]).not.toHaveProperty('foot');
    }
  });

  test('goes to Word and back at the foot of its page, in its frame', () => {
    const border = { width: 1.5, color: '1f2937', shadow: true as const };
    const { wrap: _wrap, ...alone } = image;
    const { bytes } = word(paperOf([text('a', 'Avant'), { ...alone, align: 'right', foot: true, border }]));
    expect(xmlOf(bytes)).toContain('<wp:positionV relativeFrom="margin"><wp:align>bottom</wp:align></wp:positionV>');
    expect(readDocxWriting(bytes).items.at(-1)).toMatchObject({ kind: 'picture', align: 'right', foot: true, border });
    expect(wrapImage({ ...alone, foot: true }, 'left')).not.toHaveProperty('foot');
  });

  test('a picture too wide for text beside it stands alone', () => {
    const item = { kind: 'picture', picture: 0, width: 150, ratio: 2, align: 'left', near: '', wrap: true } as const;
    expect(wordPicture(item, { src: SRC, ratio: 2 }).wrap).toBeUndefined();
    expect(wordPicture({ ...item, width: 80 }, { src: SRC, ratio: 2 }).wrap).toBe(true);
  });
});
