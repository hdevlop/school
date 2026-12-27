import { describe, expect, it } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { EXAM_PAPER_LIMITS, FREE_IMAGE_MM, type ExamPaper, type ExamPaperPage, type FreeImageBlock } from '@sms/contracts';
import { imageEditor } from '@/features/Exams/paper/components/FreeImage';
import { readDocxWriting, type DocxPage } from '@/features/Exams/paper/config/docxWriting';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import {
  changePage, clampMargin, marginPreset, MARGIN_PRESETS, numbersShown, pageNumberText, pageRoom, pageSetup, printedImage, sheetStyle, sheetWidthPx,
} from '@/features/Exams/paper/config/paperPage';
import { PAGE_BODY_PX, paginate } from '@/features/Exams/paper/config/paperPages';
import { changesPage, placeWordItems, withWordPage } from '@/features/Exams/paper/config/paperWordImport';

const paperWith = (page?: ExamPaperPage): ExamPaper => {
  const paper = emptyPaper({ title: 'Contrôle', header: { kind: 'continuous', subject: 'Français' } });
  return { ...paper, header: { ...paper.header, ...(page ? { page } : {}) }, parts: [createPart('', 0, [createQuestion('short_answer', { prompt: 'Réponds', lines: 2 })])] };
};
const wide = { top: 25, right: 25, bottom: 25, left: 25 };

describe('a paper’s page', () => {
  it('lays out a paper that sets none exactly as before', () => {
    const setup = pageSetup({});
    expect(setup).toMatchObject({ orientation: 'portrait', width: 210, height: 297, textWidth: FREE_IMAGE_MM.width, pictureHeight: FREE_IMAGE_MM.height, header: '', footer: '', numbers: 'auto' });
    expect(sheetStyle({}, 10, 11)).toBeUndefined();
    expect(sheetWidthPx({})).toBe(794);
    const room = pageRoom(setup, 0, 0);
    expect(room).toMatchObject({ firstTop: 10, top: 10, bottom: 11 });
    expect(room.body).toBeCloseTo(PAGE_BODY_PX, 0);
    expect(room.firstBody).toBe(room.body);
  });

  it('turns the sheet, the writing as wide as its margins leave it', () => {
    const setup = pageSetup({ page: { orientation: 'landscape', margins: wide } });
    expect(setup).toMatchObject({ width: 297, height: 210, textWidth: 247 });
    expect(setup.pictureHeight).toBeLessThan(210 - 50);
    expect(sheetWidthPx({ page: { orientation: 'landscape' } })).toBe(1123);
  });

  it('keeps only what is not usual, and nothing at all when all of it is', () => {
    const turned = changePage(undefined, { orientation: 'landscape' });
    expect(turned).toEqual({ orientation: 'landscape' });
    expect(changePage(turned, { orientation: 'portrait' })).toBeUndefined();
    expect(changePage(undefined, { margins: { ...MARGIN_PRESETS.usual } })).toBeUndefined();
    expect(changePage({ numbers: 'none' }, { numbers: undefined })).toBeUndefined();
    expect(changePage(undefined, { header: 'a\nb', footer: '' })).toEqual({ header: 'a b' });
    expect(changePage(undefined, { footer: 'x'.repeat(500) })?.footer).toHaveLength(120);
  });

  it('names its margins, and keeps each within what prints', () => {
    expect(marginPreset(MARGIN_PRESETS.usual)).toBe('usual');
    expect(marginPreset(wide)).toBe('wide');
    expect(marginPreset({ ...wide, left: 30 })).toBeNull();
    expect([clampMargin(2), clampMargin(12.34), clampMargin(90)]).toEqual([8, 12.3, 40]);
  });

  it('numbers its pages as asked, by itself from two pages', () => {
    expect([numbersShown({ numbers: 'auto' }, 1), numbersShown({ numbers: 'auto' }, 2), numbersShown({ numbers: 'total' }, 1), numbersShown({ numbers: 'none' }, 4)]).toEqual([false, true, true, false]);
    expect([pageNumberText({ numbers: 'auto' }, 0, 3), pageNumberText({ numbers: 'number' }, 1, 3)]).toEqual(['1 / 3', '2']);
  });

  it('makes room for a running header from the second page only, and for a footer on all', () => {
    const room = pageRoom(pageSetup({ page: { header: 'Classe', footer: 'École' } }), 4, 8);
    expect(room).toMatchObject({ firstTop: 10, top: 13, bottom: 17 });
    expect(room.firstBody).toBeGreaterThan(room.body);
    // Margins already wide enough are kept.
    expect(pageRoom(pageSetup({ page: { header: 'Classe', footer: 'École', margins: wide } }), 4, 4)).toMatchObject({ top: 25, bottom: 25 });
  });

  it('gives the first page its own height', () => {
    const blocks = ['a', 'b', 'c', 'd'].map((key, index) => ({ key: `q:${key}`, top: index * 400, bottom: (index + 1) * 400 }));
    expect(paginate(blocks, 900, 1300)).toEqual([['q:a', 'q:b', 'q:c'], ['q:d']]);
    expect(paginate(blocks, 900)).toEqual([['q:a', 'q:b'], ['q:c', 'q:d']]);
  });

  it('prints a tall picture narrower on a page on its side, its own width kept', () => {
    const image = { width: 100, ratio: 1 };
    expect(printedImage(image, pageSetup({}))).toBe(image);
    const setup = pageSetup({ page: { orientation: 'landscape' } });
    const printed = printedImage(image, setup);
    expect((printed.width * setup.textWidth) / 100).toBeLessThanOrEqual(setup.pictureHeight);
    expect(image.width).toBe(100);
  });

  describe('a picture shown narrower on a page on its side', () => {
    const start = (image: Partial<FreeImageBlock> = {}): ExamPaper => ({
      ...paperWith({ orientation: 'landscape' }),
      freeBlocks: [
        { id: 'pic', kind: 'image', partId: null, beforeQuestionId: null, src: 'data:image/png;base64,AA==', width: 60, ratio: 0.5, align: 'left', ...image },
        { id: 'text', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Texte'] },
      ],
    });
    const edited = (paper: ExamPaper) => {
      const state = { paper, saves: 0 };
      const editor = imageEditor({
        active: 'pic', label: '', resizeLabel: '', choose() {}, latest: () => state.paper, save: (next) => { state.paper = next; state.saves += 1; },
        write() {}, refuse() {}, confirmReduced: () => true,
      });
      const picture = () => state.paper.freeBlocks!.find((block): block is FreeImageBlock => block.id === 'pic')!;
      return { editor, state, picture, shown: () => printedImage(picture(), pageSetup(state.paper.header)).width };
    };

    it('keeps the width asked for when it is aligned, set beside its text or cropped', () => {
      const { editor, picture, shown } = edited(start());
      expect(shown()).toBeLessThan(60);
      for (const side of ['center', 'right', 'left'] as const) {
        editor.action('pic', side);
        expect(picture()).toMatchObject({ align: side, width: 60 });
      }
      // Cut, then whole again.
      editor.crop('pic', { left: 0, top: 50, right: 0, bottom: 0 });
      expect(picture().width).toBe(60);
      editor.crop('pic', null);
      expect(picture()).toMatchObject({ width: 60, ratio: 0.5 });
      const narrow = edited(start({ width: 40 }));
      narrow.editor.action('pic', 'wrap');
      narrow.editor.action('pic', 'right');
      expect(narrow.picture()).toMatchObject({ wrap: true, align: 'right', width: 40 });
      narrow.editor.action('pic', 'wrap');
      expect(narrow.picture().width).toBe(40);
    });

    it('sizes from what is shown, and changes nothing when there is no more room', () => {
      const { editor, state, picture, shown } = edited(start());
      const before = Math.floor(shown());
      editor.action('pic', 'larger');
      editor.resize('pic', 90, 'drag');
      expect(state.saves).toBe(0);
      expect(picture().width).toBe(60);
      editor.action('pic', 'smaller');
      expect(picture().width).toBe(Math.max(EXAM_PAPER_LIMITS.imageWidthMin, before - 10));
    });
  });
});

const files = (paper: ExamPaper, key = false) => {
  const parts = unzipSync(paperDocx(paper, { key, pictures: new Map(), title: 'Contrôle' }).bytes);
  return { names: Object.keys(parts), text: (name: string) => (parts[name] ? strFromU8(parts[name]) : '') };
};

describe('the page in Word', () => {
  it('writes the usual page with its number alone, on a paper of several pages', () => {
    const { names, text } = files(paperWith());
    expect(names.filter((name) => /header|footer/u.test(name))).toEqual(['word/footer1.xml']);
    expect(text('word/document.xml')).toContain('<w:sectPr><w:footerReference w:type="default" r:id="rId_footer1"/><w:pgSz w:w="11906" w:h="16838"/>');
    expect(text('word/document.xml')).not.toContain('titlePg');
    // Word alone counts its pages: it writes « 1 / 2 » only past one.
    expect(text('word/footer1.xml')).toMatch(/> IF <[\s\S]*NUMPAGES[\s\S]*&gt; 1 "[\s\S]*PAGE[\s\S]*> \/ <[\s\S]*NUMPAGES[\s\S]*" "" /u);
  });

  it('keeps « 1 / 2 » in order beside a footer written from the right, every piece in the number’s size', () => {
    const arabic = { ...paperWith(changePage(undefined, { footer: 'ورقة التلميذ' })), language: 'ar' as const };
    const footer = files(arabic).text('word/footer1.xml');
    expect(footer).toMatch(/<w:tab\/><\/w:r><w:bdo w:val="ltr">[\s\S]*NUMPAGES[\s\S]*<\/w:bdo><\/w:p>/u);
    expect(footer).not.toMatch(/<w:r><w:(?:fldChar|instrText)/u);
    expect(files(paperWith()).text('word/footer1.xml')).not.toContain('<w:bdo');
  });

  it('writes no number on a paper that asks for none', () => {
    const { names } = files(paperWith(changePage(undefined, { numbers: 'none' })));
    expect(names.some((name) => /header|footer/u.test(name))).toBe(false);
  });

  it('reads its own usual number back as the usual, never as a footer’s words', () => {
    for (const footer of [undefined, 'École', 'ورقة التلميذ']) {
      const paper = paperWith(changePage(undefined, { footer }));
      const read = readDocxWriting(paperDocx(paper, { key: false, pictures: new Map(), title: 'Contrôle' }).bytes);
      expect(read.page?.numbers).toBeUndefined();
      expect(read.page?.footer).toBe(footer);
      expect(read.notes.filter((note) => note.kind === 'footer').map((note) => note.near)).toEqual(footer ? [footer] : []);
    }
  });

  for (const key of [false, true]) {
    it(`writes its orientation, margins and running lines on the ${key ? 'key' : 'pupils’ copy'}`, () => {
      const { names, text } = files(paperWith({ orientation: 'landscape', margins: wide, header: 'Classe <A>', footer: 'École', numbers: 'total' }), key);
      const document = text('word/document.xml');
      expect(document).toContain('<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>');
      expect(document).toMatch(/<w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/u);
      // Word's first page has no running header, but its footer.
      expect(document).toContain('<w:titlePg/>');
      expect(document).toContain('<w:headerReference w:type="default"');
      expect(document).not.toContain('<w:headerReference w:type="first"');
      expect(document).toContain('<w:footerReference w:type="first"');
      expect(text('word/header1.xml')).toContain('Classe &lt;A&gt;');
      for (const footer of ['word/footer1.xml', 'word/footer2.xml']) {
        expect(text(footer)).toContain('École');
        expect(text(footer)).toMatch(/PAGE[\s\S]*NUMPAGES/u);
      }
      for (const name of names.filter((item) => /word\/(header|footer)\d/u.test(item))) {
        expect(text('[Content_Types].xml')).toContain(`/${name}`);
        expect(text('word/_rels/document.xml.rels')).toContain(name.replace('word/', ''));
      }
    });
  }

  for (const page of [
    { orientation: 'landscape', margins: wide, header: 'Classe A', footer: 'École', numbers: 'total' },
    { orientation: 'portrait', margins: { top: 15, right: 12, bottom: 20, left: 30 }, footer: 'ورقة التلميذ', numbers: 'number' },
  ] as const) {
    it(`reads back the page it wrote (${page.orientation})`, () => {
      const read = readDocxWriting(paperDocx(paperWith(changePage(undefined, page)), { key: false, pictures: new Map(), title: 'Contrôle' }).bytes);
      const { margins, clamped, ...rest } = read.page!;
      const { margins: asked, ...lines } = page;
      expect(clamped).toBe(false);
      expect(rest).toEqual(lines);
      for (const side of ['top', 'right', 'bottom', 'left'] as const) expect(margins[side]).toBeCloseTo(asked[side], 0);
    });
  }
});

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
/** A Word file of one line, its section and running parts as given. */
const wordFile = (sectPr: string, parts: { header?: string; footer?: string } = {}, before = '') => zipSync(Object.fromEntries(Object.entries({
  'word/document.xml': `<w:document ${W}><w:body><w:p><w:r><w:t>Lis le texte.</w:t></w:r></w:p>${before}<w:sectPr>${parts.header ? '<w:headerReference w:type="default" r:id="h"/>' : ''}${parts.footer ? '<w:footerReference w:type="default" r:id="f"/>' : ''}${sectPr}</w:sectPr></w:body></w:document>`,
  'word/_rels/document.xml.rels': `<Relationships xmlns="${RELS}"><Relationship Id="h" Type="x" Target="header1.xml"/><Relationship Id="f" Type="x" Target="footer1.xml"/></Relationships>`,
  ...(parts.header ? { 'word/header1.xml': `<w:hdr ${W}><w:p>${parts.header}</w:p></w:hdr>` } : {}),
  ...(parts.footer ? { 'word/footer1.xml': `<w:ftr ${W}><w:p>${parts.footer}</w:p></w:ftr>` } : {}),
}).map(([name, text]) => [name, strToU8(text)])));
const t = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const field = (code: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${t('7')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const size = (turned = false) => (turned ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>');
const margins = (mm: number) => `<w:pgMar ${['top', 'right', 'bottom', 'left'].map((side) => `w:${side}="${Math.round((mm * 1440) / 25.4)}"`).join(' ')}/>`;

describe('the page of a Word file', () => {
  it('offers its orientation and margins, brought within a paper’s', () => {
    expect(readDocxWriting(wordFile(size(true) + margins(25))).page).toEqual({ orientation: 'landscape', margins: wide, clamped: false });
    expect(readDocxWriting(wordFile(size() + margins(60))).page).toEqual({ orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 }, clamped: true });
    expect(readDocxWriting(wordFile('')).page).toBeUndefined();
  });

  it('takes a running line’s words without its page’s number', () => {
    const line = (xml: string) => readDocxWriting(wordFile(size() + margins(20), { footer: xml })).page;
    expect(line(t('École – Page ') + field('PAGE') + t(' sur ') + field('NUMPAGES'))).toMatchObject({ footer: 'École', numbers: 'total' });
    expect(line(t('صفحة ') + field('PAGE') + t(' من ') + field('NUMPAGES'))).toMatchObject({ numbers: 'total' });
    expect(line(t('صفحة ') + field('PAGE') + t(' من ') + field('NUMPAGES'))?.footer).toBeUndefined();
    expect(line(`<w:fldSimple w:instr=" PAGE ">${t('1')}</w:fldSimple>`)).toMatchObject({ numbers: 'number' });
    // A number under another condition is still the page's.
    const mark = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const code = (words: string) => `<w:r><w:instrText xml:space="preserve">${words}</w:instrText></w:r>`;
    expect(line(mark('begin') + code(' IF ') + field('PAGE') + code(' &gt; 1 "') + field('PAGE') + code('" "" ') + mark('separate') + field('PAGE') + mark('end'))).toMatchObject({ numbers: 'number' });
    // As Word saves a number kept left to right beside Arabic words.
    expect(line(t('ورقة التلميذ') + '<w:r><w:tab/></w:r>' + t('\u202D') + field('PAGE') + t(' / ') + field('NUMPAGES') + t('\u202C\u202C'))).toMatchObject({ footer: 'ورقة التلميذ', numbers: 'total' });
    // Words that only begin like it are kept.
    expect(line(t('Pages à lire'))).toMatchObject({ footer: 'Pages à lire' });
    expect(line(t('x'.repeat(200)))?.footer).toBeUndefined();
  });

  it('tells of pages some turned and others not, and of columns', () => {
    const first = `<w:p><w:pPr><w:sectPr>${size(true)}${margins(20)}</w:sectPr></w:pPr></w:p>`;
    const kinds = (bytes: Uint8Array) => readDocxWriting(bytes).notes.map((note) => note.kind);
    expect(kinds(wordFile(size() + margins(20), {}, first))).toContain('pageMixed');
    expect(kinds(wordFile(size(true) + margins(20)))).toContain('pageLayout');
    expect(kinds(wordFile(`${size()}${margins(20)}<w:cols w:num="2"/>`))).toContain('pageColumns');
    expect(kinds(wordFile(size() + margins(20)))).toEqual([]);
  });

  const page: DocxPage = { orientation: 'landscape', margins: wide, clamped: false, footer: 'École', numbers: 'total' };
  let made = 0;
  const id = () => `new${(made += 1)}`;
  it('changes nothing until it is taken, then keeps the paper’s own header and lines it does not replace', () => {
    const paper = paperWith({ header: 'Déjà là' });
    const { items } = readDocxWriting(wordFile(size(true) + margins(25)));
    const words = items.filter((item) => item.kind === 'text');
    const kept = placeWordItems(paper, words, 'end', null, id);
    const taken = placeWordItems(paper, words, 'end', null, id, page);
    if (kept.outcome !== 'placed' || taken.outcome !== 'placed') throw new Error('not placed');
    expect(kept.paper.header).toEqual(paper.header);
    expect(taken.paper.header).toEqual({ ...paper.header, page: { orientation: 'landscape', margins: wide, header: 'Déjà là', footer: 'École', numbers: 'total' } });
    expect(changesPage(paper, page)).toBe(true);
    expect(changesPage(withWordPage(paper, page), page)).toBe(false);
    expect(changesPage(paperWith(), { orientation: 'portrait', margins: { ...MARGIN_PRESETS.usual }, clamped: true })).toBe(false);
  });

  it('keeps a picture’s printed size on a wider page', () => {
    const picture = { kind: 'image' as const, src: 'data:image/png;base64,AAAA', width: 50, ratio: 2, align: 'left' as const };
    const widthOf = (taken: DocxPage | null) => {
      const placed = placeWordItems(paperWith(), [picture] as Parameters<typeof placeWordItems>[1], 'end', null, id, taken);
      if (placed.outcome !== 'placed') throw new Error(placed.outcome);
      const image = placed.paper.freeBlocks!.find((block): block is FreeImageBlock => block.kind === 'image')!;
      return (image.width * pageSetup(placed.paper.header).textWidth) / 100;
    };
    expect(Math.abs(widthOf(page) - widthOf(null))).toBeLessThan(3);
  });
});
