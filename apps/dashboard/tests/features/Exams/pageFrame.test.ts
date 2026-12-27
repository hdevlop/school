import { describe, expect, it } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExamPaper, ExamPaperPage } from '@sms/contracts';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { schoolPageFrame } from '@/features/Exams/paper/adapter/schoolExtensions';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { clearedPaper, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { changePage, pageSetup } from '@/features/Exams/paper/config/paperPage';
import { placeWordItems } from '@/features/Exams/paper/config/paperWordImport';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const SIDES = ['top', 'left', 'bottom', 'right'];
const wordFile = (borders: string) => zipSync({
  'word/document.xml': strToU8(`<w:document ${W}><w:body><w:p><w:r><w:t>Lis le texte.</w:t></w:r></w:p><w:sectPr>${borders}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`),
});
const around = (val: string | ((side: string) => string), size = 4, sides = SIDES) =>
  `<w:pgBorders w:offsetFrom="page">${sides.map((side) => `<w:${side} w:val="${typeof val === 'string' ? val : val(side)}" w:sz="${size}" w:space="24" w:color="auto"/>`).join('')}</w:pgBorders>`;
const frameOf = (borders: string) => readDocxWriting(wordFile(borders)).frame;
const paperWith = (page?: ExamPaperPage, text = ''): ExamPaper => {
  const paper = clearedPaper(emptyPaper());
  return { ...paper, header: { ...paper.header, ...(page ? { page } : {}) }, freeBlocks: text ? [{ id: 'a', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: [text] }] : [] };
};
const copy = (paper: ExamPaper) => paperDocx(paper, { key: false, pictures: new Map(), title: 'Contrôle' }).bytes;
let ids = 0;
const newId = () => `n${++ids}`;
const place = (paper: ExamPaper, borders: string, placement: 'end' | 'replace' = 'end') => {
  const read = readDocxWriting(wordFile(borders));
  const placed = placeWordItems(paper, read.items as Parameters<typeof placeWordItems>[1], placement, null, newId, null, undefined, read.frame);
  if (placed.outcome !== 'placed') throw new Error(placed.outcome);
  return placed.paper.header.page?.frame;
};

describe('the frame around a paper’s pages', () => {
  it('is the double line of every paper before it, unless the paper says another', () => {
    expect(pageSetup({}).frame).toBe('usual');
    expect(changePage(undefined, { frame: 'none' })).toEqual({ frame: 'none' });
    expect(changePage({ frame: 'thick', numbers: 'total' }, { frame: undefined })).toEqual({ numbers: 'total' });
    expect(changePage({ frame: 'thick' }, { orientation: 'landscape' })).toEqual({ orientation: 'landscape', frame: 'thick' });
    expect(schoolPageFrame(paperWith({ frame: 'none' }))).toBeUndefined();
    // The same function from one drawing to the next: the editor's pages are not drawn again.
    expect(schoolPageFrame(paperWith())).toBe(schoolPageFrame(paperWith({ numbers: 'total' })));
  });

  it('stays the paper’s when the editor changes the page, which knows no frame', () => {
    const paper = paperWith({ frame: 'thick' }, 'Lis le texte.');
    const base = toDocument(paper);
    const owned = { owner: 'p', paper };
    const change = applyDocumentChange(owned, { document: { ...base, page: { ...base.page, margins: { top: 20, right: 9, bottom: 11, left: 9 } } }, from: owned });
    if (change.status !== 'done') throw new Error(JSON.stringify(change));
    expect(change.paper.header.page).toEqual({ margins: { top: 20, right: 9, bottom: 11, left: 9 }, frame: 'thick' });
  });
});

describe('the frame of a Word file', () => {
  it('is the thick line for a thick one or a pair with one, the usual for a thin one, none without', () => {
    // As the CE2 and the Arabic papers have it, their sides one way round or the other.
    expect(frameOf(around((side) => (side === 'top' || side === 'left' ? 'thinThickSmallGap' : 'thickThinSmallGap'), 24))).toBe('thick');
    expect(frameOf(around('single', 24))).toBe('thick');
    expect(frameOf(around('single'))).toBe('usual');
    expect(frameOf(around('double'))).toBe('usual');
    expect(frameOf(around('apples', 24))).toBe('usual');
    for (const borders of ['', around('nil'), around('single', 24, ['top'])]) expect(frameOf(borders)).toBe('none');
  });

  it('comes with a file that makes the whole paper, never over a teacher’s choice nor into a paper already written', () => {
    expect(place(paperWith(), around('single', 24))).toBe('thick');
    expect(place(paperWith(), '')).toBe('none');
    expect(place(paperWith(), around('double'))).toBeUndefined();
    expect(place(paperWith({ frame: 'none' }), around('single', 24))).toBe('none');
    expect(place(paperWith(undefined, 'Déjà là'), '')).toBeUndefined();
    expect(place(paperWith({ frame: 'thick' }, 'Déjà là'), '', 'replace')).toBe('none');
    expect(place(paperWith({ frame: 'thick' }, 'Déjà là'), around('double'), 'replace')).toBeUndefined();
  });

  it('comes back from the paper’s own copy, and an older copy that says none keeps the paper’s', () => {
    for (const frame of ['usual', 'thick', 'none'] as const) {
      expect(readDocxWriting(copy(paperWith(frame === 'usual' ? undefined : { frame }, 'Lis le texte.'))).frame).toBe(frame);
    }
    const files = unzipSync(copy(paperWith(undefined, 'Lis le texte.')));
    const old = zipSync({ ...files, 'word/document.xml': strToU8(strFromU8(files['word/document.xml']).replace(/<w:pgBorders.*?<\/w:pgBorders>/u, '')) });
    expect(readDocxWriting(old).frame).toBeUndefined();
  });
});
