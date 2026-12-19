import { describe, expect, it } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExamPaper, ExamPaperLanguage, FreeTextBlock } from '@sms/contracts';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx, type ExportPicture } from '@/features/Exams/paper/config/paperDocx';
import { withoutWordHeader, type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { replaceWriting } from '@/features/Exams/paper/config/writingFormat';
import { readEquation } from '@/features/Exams/paper/config/equation';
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

/** What a line says, its mathematics as boxes: « (1)/(2) » is « 1/2 ». */
const spokenMath = (line: string) => JSON.stringify(readEquation(line)).replace(/\s/gu, '');

/** The same, its formatting too: each character's, by paragraph. */
function formattedTrip(block: Parameters<typeof writingPaper>[0]) {
  const { items } = readDocxWriting(paperDocx(writingPaper(block), { key: false, pictures, title: 'Contrôle' }).bytes);
  const { fragment } = items.filter((item) => item.kind === 'text').at(-1)!;
  const text = fragment.paragraphs.join('\n');
  const at = (index: number) => { const run = fragment.runs?.find((item) => item.start <= index && index < item.end); if (!run) return {}; const { start: _start, end: _end, ...style } = run; return style; };
  return { text, layout: fragment.layout ?? [], styles: text.split('').map((_, index) => at(index)) };
}

describe('formatting on the Word copy, read back', () => {
  const look = { pt: 18, color: 'c00000', highlight: 'yellow', font: 'arial', italic: true, bold: true } as const;
  for (const [written, read] of [['12/34', '12/34'], ['√169', '√169'], ['x^12', 'x^12'], ['2^x', '2^x'], ['u_n', 'u_n'], ['x_(n+1)', 'x_(n+1)'], ['√((x+1)/(2))', '√((x+1)/2)'], ['(x+1)/3', '(x+1)/3'], ['√(x+1)', '√(x+1)'], ['∛27', '∛27']] as const) {
    it(`keeps every formatting of ${written}`, () => {
      const trip = formattedTrip({ paragraphs: [`Calcule ${written} ici.`], runs: [{ start: 8, end: 8 + written.length, ...look }] });
      expect(trip.text).toBe(`Calcule ${read} ici.`);
      trip.styles.forEach((style, index) => expect(style).toEqual(index >= 8 && index < 8 + read.length ? look : {}));
    });
  }

  it('keeps two formattings in one fraction, and the fraction whole', () => {
    const trip = formattedTrip({ paragraphs: ['a 12/34 b'], runs: [{ start: 2, end: 4, color: 'c00000' }, { start: 5, end: 6, bold: true }] });
    expect(trip.text).toBe('a 12/34 b');
    expect([2, 3, 5, 6, 8].map((index) => trip.styles[index])).toEqual([{ color: 'c00000' }, { color: 'c00000' }, { bold: true }, {}, {}]);
  });

  it('keeps a direction the words do not have, with its alignment, Word having left out what is usual or not', () => {
    const layout = [
      { index: 0, direction: 'ltr' as const, align: 'left' as const }, { index: 1, direction: 'ltr' as const }, { index: 2, direction: 'ltr' as const, align: 'right' as const },
      { index: 3, direction: 'rtl' as const, align: 'right' as const }, { index: 4, direction: 'rtl' as const, align: 'left' as const }, { index: 5, direction: 'rtl' as const },
    ];
    const paragraphs = ['مرحبا ABC', 'مرحبا', 'مرحبا ABC', 'Bonjour', 'مرحبا', 'ABC'];
    const { bytes } = paperDocx(writingPaper({ paragraphs, layout }), { key: false, pictures, title: 'Contrôle' });
    const layoutOf = (file: Uint8Array) => { const item = readDocxWriting(file).items.filter((found) => found.kind === 'text').at(-1)!; return item.fragment.layout; };
    expect(layoutOf(bytes)).toEqual(layout);
    const files = unzipSync(bytes);
    files['word/document.xml'] = strToU8(strFromU8(files['word/document.xml']).replaceAll('<w:bidi w:val="0"/>', ''));
    expect(layoutOf(zipSync(files))).toEqual(layout);
  });

  it('marks only the Arabic words of a mixed line right to left, so Word orders them as the paper does', () => {
    const marked = (paragraph: string, direction: 'ltr' | 'rtl', runs?: FreeTextBlock['runs']) => {
      const xml = documentXml(paperDocx(writingPaper({ paragraphs: [paragraph], layout: [{ index: 0, direction }], runs }), { key: false, pictures, title: 'x' }).bytes);
      const body = xml.slice(0, xml.lastIndexOf('<w:sectPr')).split('<w:p>').findLast((item) => item.includes('<w:t'))!;
      return [...body.matchAll(/<w:r>([\s\S]*?)<\/w:r>/gu)].map(([, run]) => `${run.includes('<w:rtl/>') ? 'R' : 'L'}:${run.replace(/<[^>]+>/gu, '')}`);
    };
    expect(marked('مرحبا ABC', 'ltr')).toEqual(['R:مرحبا', 'L: ABC']);
    expect(marked('مرحبا ABC', 'rtl')).toEqual(['R:مرحبا ', 'L:ABC']);
    // Spaces and signs between two words of one side go with them, a number with the word before it; at the edges, with the paragraph.
    expect(marked('احسب العدد 12 ثم Word Excel.', 'rtl')).toEqual(['R:احسب العدد 12 ثم ', 'L:Word Excel', 'R:.']);
    expect(marked('Lis « كتاب » 3 fois', 'ltr')).toEqual(['L:Lis « ', 'R:كتاب » 3', 'L: fois']);
    expect(marked('درس جديد', 'ltr')).toEqual(['R:درس جديد']);
    const trip = formattedTrip({ paragraphs: ['مرحبا ABC 12'], runs: [{ start: 2, end: 8, color: 'c00000', pt: 18 }] });
    expect(trip.text).toBe('مرحبا ABC 12');
    trip.styles.forEach((style, index) => expect(style).toEqual(index >= 2 && index < 8 ? { color: 'c00000', pt: 18 } : {}));
  });

  it('keeps every line spacing, and room set to as much as Word’s usual', () => {
    const layout = [
      { index: 0, spacing: 'compact' as const }, { index: 1, spacing: 'normal' as const }, { index: 2, spacing: 'airy' as const },
      { index: 3, after: 2 }, { index: 4, title: true as const, before: 6, after: 4 }, { index: 5, before: 0.5, after: 12 },
    ];
    const trip = formattedTrip({ paragraphs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], layout });
    expect(trip.layout).toEqual(layout);
  });
});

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
  it('keeps an Arabic variable and its exponent in one equation, with each digit printed once', async () => {
    const paragraphs = ['احسب س^2 + 5', 'احسب س^2 + 2/3', 'احسب س_1 + 5'];
    const paper = writingPaper({ paragraphs });
    const xml = documentXml(paperDocx(paper, { key: false, pictures, title: 'T' }).bytes);
    expect(xml.match(/<m:oMath>/gu)).toHaveLength(3);
    expect(xml.match(/<m:sSup>/gu)).toHaveLength(2);
    expect(xml.match(/<m:sSub>/gu)).toHaveLength(1);
    expect(await roundTrip(paper)).toEqual(paragraphs);
  });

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
    // A fraction squared keeps both its terms and its power.
    expect(others).toBe('(3/4)^2 et 10^−3');
    expect(mathTokens(others).some((token) => token.kind === 'fraction')).toBe(true);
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

describe('an expression is one equation of Word’s', () => {
  const body = (paragraph: string, direction?: 'rtl') => documentXml(paperDocx(writingPaper({ paragraphs: [paragraph], ...(direction && { layout: [{ index: 0, direction }] }) }), { key: false, pictures, title: 'T' }).bytes);
  const equations = (xml: string) => [...xml.matchAll(/<m:oMath>([\s\S]*?)<\/m:oMath>/gu)].map(([, math]) => math.replace(/<[^>]+>/gu, ''));

  it('its signs and its operands in it, the sentence outside', () => {
    expect(equations(body('Calcule 3/4 + 1/2, puis x^2.'))).toEqual(['34 + 12', 'x2']);
    const nested = body('√((x+1)/(2))');
    expect(nested).toMatch(/<m:rad>.*<m:e><m:f><m:num>.*<\/m:f><\/m:e><\/m:rad>/u);
    expect(body('(a+b)^2')).toMatch(/<m:sSup><m:e><m:d><m:e>.*a\+b.*<\/m:e><\/m:d><\/m:e><m:sup>/u);
  });

  it('in an Arabic line, in the order it was written, its unit with it; numbers alone in a run Word orders from the left', async () => {
    const xml = body('احسب 3/4 − 1/2 kg ثم 12 − 5 = ؟', 'rtl');
    expect(equations(xml)).toEqual(['34 − 12 kg']);
    expect(xml).toMatch(/<w:r>(?:(?!<w:rtl\/>|<\/w:r>).)*12 − 5 =<\/w:t>/u);
    const [line] = await roundTrip(writingPaper({ paragraphs: ['احسب 3/4 − 1/2 kg ثم 12 − 5 = ؟'], layout: [{ index: 0, direction: 'rtl' }] }));
    expect(line).toBe('احسب 3/4 − 1/2 kg ثم 12 − 5 = ؟');
  });

  it('comes back the same, and the same again', async () => {
    const lines = ['Calcule 3/4 + (x+1)/(x−1) = ____', 'u_(n+1) = 2u_n + x_1^2', 'A = √((1)/(2)+x) × 2 1/3', '((x+1)/(2))^2 = ∛27', 'المقام: (x+1)/(x^2−1) = 2^(n+1)'];
    const once = await roundTrip(writingPaper({ paragraphs: lines }));
    expect(await roundTrip(writingPaper({ paragraphs: once }))).toEqual(once);
    expect(once.map((line) => spokenMath(line))).toEqual(lines.map((line) => spokenMath(line)));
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
