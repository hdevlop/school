import { describe, expect, it } from 'bun:test';
import { strToU8, zipSync } from 'fflate';
import { EXAM_PAPER_LIMITS, type ImportedQuestion } from '@sms/contracts';
import { addQuestions, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { documentText, docxPaper, docxText, pictureTargets, renumberPictures } from '@/features/Exams/paper/config/docxText';
import { importedQuestion, withImportedPaper } from '@/features/Exams/paper/config/paperImport';
import type { CutQuestion } from '@/features/Exams/paper/config/paperImportPictures';
import { wordPictureWidth } from '@/features/Exams/paper/config/paperImportWord';

/** A Word file's pictures in the AI import: marked where they stand, then put on the paper where the model placed them. */

const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const inline = (id: string, cx = 1_080_000) =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="500000"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const documentXml = (body: string) => `<?xml version="1.0"?><w:document><w:body>${body}<w:sectPr/></w:body></w:document>`;
const RELS = `<?xml version="1.0"?><Relationships>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.jpeg"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.jfif"/>
  <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image3.emf"/>
  <Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.org" TargetMode="External"/>
  <Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.org/a.png" TargetMode="External"/>
</Relationships>`;

describe('a Word file’s pictures, marked in its text', () => {
  it('marks each picture where it stands, numbered as they first appear, a picture placed twice once', () => {
    const file = zipSync({
      'word/document.xml': strToU8(documentXml(
        `<w:p>${inline('rId5')}${run('Contrôle')}</w:p>`
        + `<w:p>${run('Le chat ')}${inline('rId6', 360_000)}</w:p>`
        + `<w:p>${inline('rId5')}</w:p>`
        + `<w:p>${run('Une figure ')}${inline('rId7')}</w:p>`
        + `<w:p>${inline('rId9')}${run('Fin')}</w:p>`,
      )),
      'word/_rels/document.xml.rels': strToU8(RELS),
      'word/media/image1.jpeg': new Uint8Array([1, 2, 3]),
      'word/media/image2.jfif': new Uint8Array([4, 5]),
      'word/media/image3.emf': new Uint8Array([6]),
    });
    const { text, pictures } = docxPaper(file);
    // A picture the browser cannot draw (a Windows metafile) is marked without a number; one outside the file not at all.
    expect(text).toBe('[picture 1] Contrôle\nLe chat  [picture 2]\n[picture 1]\nUne figure  [picture]\nFin');
    expect(pictures).toEqual([
      { mediaType: 'image/jpeg', bytes: new Uint8Array([1, 2, 3]), width: 30 },
      { mediaType: 'image/jpeg', bytes: new Uint8Array([4, 5]), width: 10 },
    ]);
    expect(docxText(file)).toBe(text);
  });

  it('reads a drawing Word keeps twice once, and a drawn shape’s words where it stands', () => {
    const shape = `<w:r><w:drawing><wp:inline><wp:extent cx="1428749" cy="552450"/><a:graphic><a:graphicData><lc:lockedCanvas><a:sp><a:txSp><a:txBody><a:p><a:r><a:t>الخط :</a:t></a:r></a:p></a:txBody></a:txSp></a:sp></lc:lockedCanvas></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    const twice = `<w:r><mc:AlternateContent><mc:Choice Requires="wps">${inline('rId5')}</mc:Choice><mc:Fallback><w:pict><v:shape><v:imagedata r:id="rId5"/></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
    const marks: string[] = [];
    const text = documentText(documentXml(`<w:p>${shape}</w:p><w:p>${twice}</w:p>`), new Map(), (id, width) => {
      marks.push(`${id} ${width}`);
      return '[picture 1]';
    });
    expect(text).toBe('الخط :\n[picture 1]');
    expect(marks).toEqual(['rId5 1080000']);
    // An older picture alone is read, its size unknown.
    documentText(documentXml(`<w:p><w:r><w:pict><v:shape><v:imagedata r:id="rId6"/></v:shape></w:pict></w:r></w:p>`), new Map(), (id, width) => {
      marks.push(`${id} ${width}`);
      return '';
    });
    expect(marks.at(-1)).toBe('rId6 null');
  });

  it('finds each picture’s file from the relationships, inside the package only', () => {
    expect([...pictureTargets(RELS)]).toEqual([['rId5', 'word/media/image1.jpeg'], ['rId6', 'word/media/image2.jfif'], ['rId7', 'word/media/image3.emf']]);
  });

  it('numbers the pictures sent again, a picture left out keeping a mark without a number', () => {
    expect(renumberPictures('[picture 1] a\n[picture 2] b\n[picture 3] c\n[picture] d', new Map([[1, 1], [3, 2]])))
      .toBe('[picture 1] a\n[picture] b\n[picture 2] c\n[picture] d');
  });
});

const read = (change: Partial<ImportedQuestion> = {}): ImportedQuestion => ({
  type: 'short_answer', prompt: 'Pourquoi ?', points: 2, choices: [], expected: '', lines: 0, sentences: [], pairs: [],
  table: { columns: [], rows: [] }, example: false, mark: 'underline', match: 'line', chart: 'read', figure: null, picture: null, shape: null, underline: [], order: [], review: null, ...change,
});
const CAT = 'data:image/png;base64,Q0FU';
const DOG = 'data:image/png;base64,RE9H';

describe('a question imported from a Word file', () => {
  it('puts each picture where the model placed it: a choice, a row, a matching item, a line', () => {
    const mcq = importedQuestion({ ...read({ type: 'mcq', choices: [{ text: 'chat', correct: false, picture: 1 }, { text: 'chien', correct: false, picture: 9 }] }), itemPictures: { 1: CAT } });
    expect(mcq.choices.map(({ text, picture }) => ({ text, picture }))).toEqual([{ text: 'chat', picture: CAT }, { text: 'chien', picture: undefined }]);
    const matching = importedQuestion({ ...read({ type: 'matching', pairs: [{ left: '', right: 'قط', leftPicture: 2 }, { left: 'كلب', right: '', rightPicture: 1 }] }), itemPictures: { 1: CAT, 2: DOG } });
    expect(matching.pairs.map(({ left, right, leftPicture, rightPicture }) => ({ left, right, leftPicture, rightPicture }))).toEqual([
      { left: '', right: 'قط', leftPicture: DOG, rightPicture: undefined },
      { left: 'كلب', right: '', leftPicture: undefined, rightPicture: CAT },
    ]);
    const lines = importedQuestion({ ...read({ type: 'fill_blank', prompt: 'x\na ...\nb ...\nc ...', linePictures: [2, 0, 1, 9] }), itemPictures: { 1: CAT, 2: DOG } });
    // A picture the builder could not make leaves its line without one; none after the last.
    expect(lines.linePictures).toEqual([DOG, '', CAT]);
    expect(importedQuestion(read({ type: 'fill_blank', prompt: 'x\na ...', linePictures: [0, 3] })).linePictures).toBeUndefined();
  });

  it('sets its items side by side only when it has two or more, and keeps its Seyès lines', () => {
    const two = read({ type: 'true_false', pairs: [{ left: 'a', right: '' }, { left: 'b', right: '' }], perLine: 2 });
    expect(importedQuestion(two).perLine).toBe(2);
    expect(importedQuestion({ ...two, pairs: [{ left: 'a', right: '' }] }).perLine).toBeUndefined();
    expect(importedQuestion(read({ type: 'matching', pairs: [{ left: 'a', right: 'b' }, { left: 'c', right: 'd' }], perLine: 3 })).perLine).toBeUndefined();
    const copy = importedQuestion(read({ type: 'writing', lines: 8, ruling: 'seyes' }));
    expect(copy).toMatchObject({ lines: 8, ruling: 'seyes' });
    expect(importedQuestion(read({ type: 'writing' })).ruling).toBeUndefined();
  });

  it('adds the small pictures while the paper has room, and asks for the others to be added', () => {
    const start = emptyPaper();
    const full = Array.from({ length: EXAM_PAPER_LIMITS.itemPictures - 1 }, () => ({ ...createQuestion('mcq'), choices: [{ id: crypto.randomUUID(), text: 'a', picture: CAT }] }));
    const almostFull = addQuestions(start, start.parts[0].id, full);
    const pictured = (refs: number[]): CutQuestion => ({ ...read({ type: 'mcq', choices: refs.map((ref) => ({ text: String(ref), correct: false, picture: ref })) }), itemPictures: { 1: CAT, 2: DOG } });
    const outcome = withImportedPaper(almostFull, { text: null, parts: [{ title: '', questions: [pictured([1]), pictured([1, 2])] }] });
    const [first, second] = outcome.paper.parts.at(-1)!.questions;
    expect(first.choices[0].picture).toBe(CAT);
    expect(first.review).toBeUndefined();
    expect(second.choices.some((choice) => choice.picture)).toBe(false);
    expect(second.review).toBe('picture');
  });

  it('prints its own picture as wide as the file placed it, within the paper’s limits', () => {
    expect(wordPictureWidth(90)).toBe(50);
    expect(wordPictureWidth(400)).toBe(EXAM_PAPER_LIMITS.imageWidthMax);
    expect(wordPictureWidth(10)).toBe(EXAM_PAPER_LIMITS.imageWidthMin);
    expect(wordPictureWidth(null)).toBe(60);
  });
});
