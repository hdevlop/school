import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import type { ExamPaper, ExamPaperLanguage, FreeTextBlock } from '@sms/contracts';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx, type ExportPicture } from '@/features/Exams/paper/config/paperDocx';
import { withoutWordHeader, type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { replaceWriting } from '@/features/Exams/paper/config/writingFormat';
import { mathTokens } from '@/features/Exams/paper/config/writingMath';
import { convertSource, convertWriting, proposeQuestion } from '@/features/Exams/paper/config/writingQuestion';
import { withWordLeftovers } from '@/features/Exams/paper/config/paperImportMerge';

/**
 * The third review's findings on a paper exported to Word and read back:
 * mathematics keeps its meaning, the pupils' copy hides what is marked, the
 * matching key shows a picture, the header is not imported twice, a page
 * break survives an import between words, and formatting inside mathematics
 * reaches Word.
 */

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/58BAwAI/AL+hc2rNAAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const DATA_URL = 'data:image/png;base64,AAAA';
const pictures = new Map<string, ExportPicture>([[DATA_URL, { bytes: PNG, type: 'png', width: 200, height: 200 }]]);

const documentXml = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['word/document.xml']);
const writingPaper = (block: Omit<FreeTextBlock, 'id' | 'kind' | 'partId' | 'beforeQuestionId'>): ExamPaper => ({
  ...emptyPaper({ header: { kind: 'continuous' } }),
  parts: [],
  freeBlocks: [{ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, ...block }],
});
/** The paper's free writing, exported and read back: its paragraphs. */
async function roundTrip(paper: ExamPaper) {
  const { items } = await readDocxWriting(paperDocx(paper, { key: false, pictures, title: 'Contrôle' }).bytes);
  return items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : []));
}
/** What each power in `text` raises: its exponent's characters. */
const exponents = (text: string) => mathTokens(text).flatMap((token) => (token.kind === 'power' ? [text.slice(token.exponent.start, token.exponent.end).replace(/^\(|\)$/gu, '')] : []));

describe('questions from free writing', () => {
  it('keeps the pupil document identical when the correct checkbox moves', () => {
    function exported(line: string, key: boolean) {
      const paper = writingPaper({ paragraphs: [line] });
      const source = convertSource(paper, { id: 'w', partId: null, beforeQuestionId: null, start: 0, end: line.length })!;
      const next = convertWriting(paper, source, proposeQuestion(source, 'mcq', { recognise: true }))!;
      return documentXml(paperDocx(next, { key, pictures, title: 'Contrôle' }).bytes);
    }
    const text = 'Choisis : ☐ -3 ☐ -4 *';
    const pupil = exported(text, false);
    expect(pupil).toBe(exported('Choisis : ☐ -3 * ☐ -4', false));
    expect(pupil).toContain('☐ -4');
    expect(pupil).not.toContain('*');
    expect(exported(text, true).replace(/<[^>]+>/gu, '')).toContain('☑ -4');
  });

  it('keeps missing calculations and a numeric grid from the Word file', () => {
    const original = writingPaper({ paragraphs: ['Calcule.', '2 + 3 =', '7 × 8 ='] });
    const rows = [['2', '3'], ['4', '5']];
    original.freeBlocks!.push({ kind: 'table', id: 't', partId: null, beforeQuestionId: null, rows, align: ['left', 'left'], header: false });
    const { bytes } = paperDocx(original, { key: false, pictures, title: 'Contrôle' });
    const { items } = withoutWordHeader(readDocxWriting(bytes).items as WordItem[])!;
    const part = createPart('', 0, [createQuestion('short_answer', { prompt: 'Calcule.' })]);
    const result = withWordLeftovers({ ...original, parts: [part], freeBlocks: [] }, [part.id], items);
    expect(result.paper.freeBlocks?.[0]).toMatchObject({ paragraphs: ['2 + 3 =', '7 × 8 ='] });
    expect(result.paper.freeBlocks?.[1]).toMatchObject({ rows });
  });
});

describe('powers come back from Word as they went', () => {
  it('a letter exponent stays an exponent, and a power never takes the digit after it', async () => {
    const paragraphs = await roundTrip(writingPaper({ paragraphs: ['Calcule 2^x et x^a.', 'x^(1.5)2', '(3/4)^2 et 10^(-3)'] }));
    expect(paragraphs.slice(0, 3)).toHaveLength(3);
    const [letters, decimal, others] = paragraphs;
    expect(exponents(letters)).toEqual(['x', 'a']);
    expect(letters).toContain('2^x');
    expect(letters).toContain('x^a');
    // 1.5 raised, the 2 after it on the line.
    expect(exponents(decimal)).toEqual(['1.5']);
    expect(decimal.replace(/\s/gu, '')).toBe('x^1.52');
    expect(mathTokens(decimal)[0].end).toBeLessThan(decimal.lastIndexOf('2'));
    // A fraction squared keeps both its terms and its power; Unicode's raised digits are kept as printed.
    expect(others).toMatch(/^\(3\/4\)²/u);
    expect(mathTokens(others).some((token) => token.kind === 'fraction')).toBe(true);
    expect(others).toMatch(/10(\^\(-3\)|\^-3|⁻³)$/u);
  });

  it('writes a power as Word’s own, its base and its exponent apart', () => {
    const xml = documentXml(paperDocx(writingPaper({ paragraphs: ['2^x'] }), { key: false, pictures, title: 'T' }).bytes);
    expect(xml).toMatch(/<m:sSup><m:e><m:r>.*?<m:t xml:space="preserve">2<\/m:t><\/m:r><\/m:e><m:sup><m:r>.*?<m:t xml:space="preserve">x<\/m:t>/u);
    expect(xml).not.toContain('superscript');
  });
});

describe('the pupils’ copy does not show what is to be marked', () => {
  const pupilXml = (prompt: string) => {
    const paper = emptyPaper({ header: { kind: 'continuous' } });
    const question = createQuestion('mark', { prompt, mark: 'underline' });
    question.id = 'q';
    paper.parts = [createPart('Lecture', 0, [question])];
    paper.parts[0].id = 'p';
    return documentXml(paperDocx(paper, { key: false, pictures, title: 'T' }).bytes);
  };

  it('writes the sentence as one run, whichever word is the answer', () => {
    const mange = pupilXml('Le chat {mange} la souris.');
    expect(mange).toContain('>Le chat mange la souris.</w:t>');
    expect(pupilXml('Le {chat} mange la souris.')).toBe(mange);
  });
});

describe('a matching left side that is only a picture', () => {
  const paper = () => {
    const out = emptyPaper({ header: { kind: 'continuous' } });
    out.parts = [createPart('Lecture', 0, [createQuestion('matching', { prompt: 'Relie', pairs: [{ id: 'm', left: '', leftPicture: DATA_URL, right: 'chat' }] })])];
    return out;
  };

  it('is keyed by a small copy of its picture, never in the pupils’ copy', () => {
    const key = documentXml(paperDocx(paper(), { key: true, pictures, title: 'T' }).bytes);
    const pupil = documentXml(paperDocx(paper(), { key: false, pictures, title: 'T' }).bytes);
    expect(key).not.toBe(pupil);
    expect(key).toMatch(/← <\/w:t><\/w:r><w:r><w:drawing>/u);
    expect(pupil).not.toContain('←');
    expect(key.match(/<w:drawing>/gu)).toHaveLength(2);
    expect(pupil.match(/<w:drawing>/gu)).toHaveLength(1);
  });
});

describe('a paper exported then imported does not print its header twice', () => {
  for (const [language, subject, prompt] of [['fr', 'Français', 'Réponds à la question'], ['ar', 'اللغة العربية', 'أجب عن السؤال']] as const) {
    it.each(['continuous', 'local', 'provincial'] as const)(`leaves out the export's whole header (${language}, %s)`, async (kind) => {
      const paper = emptyPaper({ title: 'Contrôle', header: { kind, subject, level: 'CE2', showPoints: true, totalPoints: 20, finalScale: 20 } });
      paper.language = language as ExamPaperLanguage;
      paper.parts = [createPart('Lecture', 0, [createQuestion('short_answer', { prompt, lines: 1 })])];
      const { items } = await readDocxWriting(paperDocx(paper, { key: false, pictures, title: 'Contrôle' }).bytes);
      // No picture in this file: its items are the import's as they are.
      const cut = withoutWordHeader(items as WordItem[])!;
      expect(cut).not.toBeNull();
      const kept = JSON.stringify(cut.items);
      expect(kept).not.toContain(subject);
      expect(kept).not.toMatch(/Nom et prénom|Classe :|الاسم|اسم التلميذ|رقم الامتحان/u);
      expect(kept).toContain(prompt);
    });
  }
});

describe('a page break imported between words', () => {
  it('stays before the paragraph that starts the new page, the words after the caret with it', () => {
    const block: FreeTextBlock = { id: 'b', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Hello world'] };
    const out = replaceWriting(block, { start: 5, end: 5 }, { paragraphs: [' A', 'B'], layout: [{ index: 1, pageBreak: true }] });
    expect(out.paragraphs).toEqual(['Hello A', 'B world']);
    expect(out.layout).toEqual([{ index: 1, pageBreak: true }]);
  });

  it('keeps the host paragraph’s points on the half before, and the break', () => {
    const block: FreeTextBlock = { id: 'b', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Hello world'], layout: [{ index: 0, points: 3 }] };
    const out = replaceWriting(block, { start: 5, end: 5 }, { paragraphs: [' A', 'B'], layout: [{ index: 1, pageBreak: true }] });
    expect(out.layout).toEqual([{ index: 0, points: 3 }, { index: 1, pageBreak: true }]);
  });
});

describe('formatting inside mathematics reaches Word', () => {
  it('a bold last digit stays bold under the root and in the exponent', () => {
    const xml = documentXml(paperDocx(writingPaper({ paragraphs: ['√169 et x^12'], runs: [{ start: 3, end: 4, bold: true }, { start: 11, end: 12, bold: true }] }), { key: false, pictures, title: 'T' }).bytes);
    const radicand = xml.slice(xml.indexOf('<m:rad>'), xml.indexOf('</m:rad>'));
    expect(radicand).toMatch(/<m:t xml:space="preserve">16<\/m:t>/u);
    expect(radicand).toMatch(/<w:b\/>.*?<m:t xml:space="preserve">9<\/m:t>/u);
    const exponent = xml.slice(xml.indexOf('<m:sup>'), xml.indexOf('</m:sup>'));
    expect(exponent).toMatch(/<m:t xml:space="preserve">1<\/m:t>/u);
    expect(exponent).toMatch(/<w:b\/>.*?<m:t xml:space="preserve">2<\/m:t>/u);
    expect(exponent.match(/<w:b\/>/gu)).toHaveLength(1);
  });
});

describe('a picture of the paper is read without fetching it', () => {
  // The app's Content-Security-Policy refuses `fetch` of a data: URL (connect-src 'self'): every picture put on a paper is one.
  it('decodes a base64 or a written-out data: URL in place, keeping its type', async () => {
    const { sourceBlob } = await import('@/features/Exams/paper/components/paperDocxPictures');
    const original = globalThis.fetch;
    globalThis.fetch = (() => { throw new Error('fetched'); }) as unknown as typeof fetch;
    try {
      const png = await sourceBlob(`data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`);
      expect(png?.type).toBe('image/png');
      expect(new Uint8Array(await png!.arrayBuffer())).toEqual(PNG);
      const svg = await sourceBlob('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E');
      expect(svg?.type).toBe('image/svg+xml');
      expect(await svg!.text()).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>');
    } finally {
      globalThis.fetch = original;
    }
  });
});
