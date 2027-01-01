import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExamPaper, FreeBlock, FreeLinesBlock } from '@sms/contracts';
import { directedRuns } from '@/features/Exams/paper/config/docxPackage';
import { docxWritingFrom, groupDocxNotes, readDocxWriting, type DocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { createPart, createQuestion, emptyPaper, paperPoints } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { placeWordItems, resolveDocxPictures } from '@/features/Exams/paper/config/paperWordImport';
import { openingHeader } from '@/features/Exams/paper/config/wordHeader';
import { PICTURE, pictures, SECRET, wordPaper } from './word/papers';

/**
 * A paper to Word and back: as exported, and after a teacher changed it in
 * Word (word/word.ps1 did, in Word itself). What comes back is the paper with
 * those changes and nothing else, what the paper cannot hold told where it
 * stands, and the key's answers never in the pupils' file.
 */

const LANGUAGES = ['fr', 'ar'] as const;
const pupil = (paper: ExamPaper, key = false) => paperDocx(paper, { key, pictures, title: 'Contrôle' }).bytes;
const bare = ({ id: _id, partId: _part, beforeQuestionId: _before, ...block }: FreeBlock) => block;

/** A file put on an empty paper of the same language, without the school's header, with Word's page. */
async function imported(read: DocxWriting, language: 'fr' | 'ar') {
  const { items, notes } = await resolveDocxPictures(read, async () => ({ src: PICTURE, ratio: 2 }));
  const blank = { ...emptyPaper({ header: { ...wordPaper(language).header, page: undefined } }), language, parts: [] };
  let id = 0;
  const placed = placeWordItems(blank, openingHeader(items, 20)!.items, 'replace', null, () => `n${id++}`, read.page ?? null);
  if (placed.outcome !== 'placed') throw new Error(placed.outcome);
  return { paper: placed.paper, notes };
}

describe('a paper to Word and back', () => {
  for (const language of LANGUAGES) {
    it(`gives back all its writing, its points, answer lines and page (${language})`, async () => {
      const paper = wordPaper(language);
      const { paper: back, notes } = await imported(readDocxWriting(pupil(paper)), language);
      const direction = language === 'ar' ? { direction: 'rtl' as const } : {};
      const [text, table, picture, after, lines] = paper.freeBlocks!.map(bare);
      // A heading is bold by itself, and an Arabic paragraph says its direction.
      const words = (block: typeof text) => (block.kind === 'text' ? {
        ...block,
        ...(block.runs && { runs: block.runs.map(({ bold, ...run }, index) => (index === 0 || !bold ? run : { ...run, bold })) }),
        layout: block.paragraphs.flatMap((_, index) => { const own = { ...block.layout?.find((item) => item.index === index), index, ...direction }; return Object.keys(own).length > 1 ? [own] : []; }),
      } : block);
      expect(back.freeBlocks!.slice(0, 5).map(bare)).toEqual([words(text), table, picture, words(after), lines]);
      expect(paperPoints(back)).toBe(paperPoints(paper));
      expect(back.header.page).toEqual(paper.header.page!);
      expect(notes.map((note) => note.kind).filter((kind) => !['header', 'footer', 'pageLayout', 'headerLike'].includes(kind))).toEqual(['mathConverted']);
    });

    it(`comes back the same the second time (${language})`, async () => {
      const once = (await imported(readDocxWriting(pupil(wordPaper(language))), language)).paper;
      const twice = (await imported(readDocxWriting(pupil(once)), language)).paper;
      expect(twice.freeBlocks!.map(bare)).toEqual(once.freeBlocks!.map(bare));
    });

    it(`brings what a teacher changed in Word, in its place, and nothing else (${language})`, async () => {
      const file = new Uint8Array(readFileSync(new URL(`./word/${language}-word.docx`, import.meta.url)));
      const before = (await imported(readDocxWriting(pupil(wordPaper(language))), language)).paper.freeBlocks!.map(bare);
      const { paper, notes } = await imported(readDocxWriting(file), language);
      const after = paper.freeBlocks!.map(bare);
      const say = language === 'fr'
        ? { find: 'avec soin', by: 'au crayon', added: 'Une ligne de plus, écrite dans Word.', row: 'quinze', sum: 'Somme :' }
        : { find: 'بعناية', by: 'بقلم الرصاص', added: 'سطر أضيف في وورد.', row: 'خمسة عشر', sum: 'المجموع:' };
      expect(after.map((block) => block.kind)).toEqual(['text', 'table', 'image', 'text', 'lines', 'text', 'lines']);

      const [text, table, picture, next, lines, questions] = after;
      const [oldText, oldTable, oldPicture, oldNext, , oldQuestions] = before;
      if (text.kind !== 'text' || oldText.kind !== 'text' || table.kind !== 'table' || oldTable.kind !== 'table' || next.kind !== 'text' || oldNext.kind !== 'text') throw new Error('kinds');
      // The paragraph, its points kept; the equation's denominator and exponent.
      expect(text.paragraphs).toEqual(oldText.paragraphs.map((line) => line.replace(say.find, say.by).replace('(x+1)/2 − x^2', '(x+1)/5 − x^3')));
      expect(text.layout).toEqual(oldText.layout!);
      const value = text.paragraphs.join('\n');
      const inked = text.runs!.find((run) => run.color === '0070c0')!;
      expect(value.slice(inked.start, inked.end)).toBe(say.by);
      expect(text.runs!.filter((run) => run !== inked).map(({ start: _start, end: _end, ...style }) => style)).toEqual(oldText.runs!.map(({ start: _start, end: _end, ...style }) => style));
      // The joined cell's words and the row added under it, joined as it is.
      expect(table).toEqual({
        ...oldTable, rows: [...oldTable.rows.slice(0, 2), ['9 × 4', ...oldTable.rows[2].slice(1)], [say.row, '', '']],
        // Word wrote the Arabic row's new paragraph from left to right.
        ...(language === 'ar' ? { formats: [{ row: 3, column: 0, layout: [{ index: 0, direction: 'ltr' }] }] } : {}),
        heights: [null, 12, null, null], merges: [...oldTable.merges!, { row: 3, column: 0, rows: 1, columns: 2 }],
      });
      expect(picture).toEqual(oldPicture);
      // The lines typed after an instruction are not its points; the sum the paper cannot draw is told where it stands.
      expect(next.paragraphs.map((line) => line.replace(/[\uE000-\uE004]/gu, '…').trim())).toEqual([oldNext.paragraphs[0], say.added, `${say.sum} …`, oldNext.paragraphs[1]]);
      expect(next.layout!.filter((item) => item.points)).toEqual(oldNext.layout!.filter((item) => item.points));
      expect(next.layout!.filter((item) => item.pageBreak).map((item) => item.index)).toEqual([3]);
      expect(next.runs).toBeUndefined();
      expect(lines).toEqual({ kind: 'lines', ruling: 'dotted', count: 5 });
      // These Word fixtures predate tagged guided marks. Their printed scores remain ordinary bold words.
      if (oldQuestions.kind !== 'text') throw new Error('questions');
      const paragraphs = oldQuestions.paragraphs.map((line, index) => {
        const score = oldQuestions.layout?.find((item) => item.index === index)?.points;
        return score ? `${line} (${score}${language === 'fr' ? 'p' : ' ن'})` : line;
      });
      const runs = [0, 1, 3].map((index) => {
        const start = paragraphs.slice(0, index).reduce((offset, line) => offset + line.length + 1, 0);
        return { start, end: start + paragraphs[index].length, bold: true as const };
      });
      expect(questions).toEqual({ kind: 'text', paragraphs, runs, layout: oldQuestions.layout?.map(({ points: _points, ...item }) => item) });
      expect(notes.filter((note) => note.kind === 'equation')).toEqual([{ kind: 'equation', near: `${say.sum} …` }]);
    });

    it(`keeps the answers out of every part of the pupils’ file, and says when a file is the key (${language})`, () => {
      const words = (bytes: Uint8Array) => Object.values(unzipSync(bytes)).map((part) => strFromU8(part)).join('\n');
      const paper = wordPaper(language);
      const open = words(pupil(paper));
      expect(open).not.toContain(SECRET[language]);
      expect(open).not.toContain('☑');
      expect(open).not.toContain('ExamPaperKey');
      // The same file whichever answer is right.
      const other = structuredClone(paper);
      other.parts[0].questions[0].correctChoiceId = 'c0';
      other.parts[0].questions[1].expected = '';
      expect(strFromU8(unzipSync(pupil(other))['word/document.xml'])).toBe(strFromU8(unzipSync(pupil(paper))['word/document.xml']));
      const key = pupil(paper, true);
      expect(words(key)).toContain(SECRET[language]);
      expect(groupDocxNotes(readDocxWriting(key).notes)[0].kind).toBe('answerKey');
      expect(readDocxWriting(pupil(paper)).notes.some((note) => note.kind === 'answerKey')).toBe(false);
    });
  }
});

describe('what only the paper has, through Word', () => {
  const gap = { partId: null, beforeQuestionId: null };
  const paperOf = (freeBlocks: FreeBlock[]): ExamPaper => ({ ...emptyPaper({ header: { kind: 'continuous', showPoints: true } }), parts: [], freeBlocks });
  const text = (id: string, paragraph: string, points?: number): FreeBlock => ({ id, kind: 'text', ...gap, paragraphs: [paragraph], ...(points ? { layout: [{ index: 0, points }] } : {}) });
  const read = (bytes: Uint8Array) => readDocxWriting(bytes).items.slice(2);
  const changed = (bytes: Uint8Array, change: (xml: string) => string) => {
    const files = unzipSync(bytes);
    files['word/document.xml'] = strToU8(change(strFromU8(files['word/document.xml'])));
    return zipSync(files);
  };

  it('keeps each answer area’s ruling, height and place on its page', () => {
    const areas: Omit<FreeLinesBlock, 'id' | 'partId' | 'beforeQuestionId'>[] = [
      { kind: 'lines', count: 4, ruling: 'seyes' }, { kind: 'lines', count: 2, ruling: 'seyes_large' }, { kind: 'lines', count: 6, ruling: 'box' },
      { kind: 'lines', count: 30, ruling: 'dotted', keep: true }, { kind: 'lines', count: 1, ruling: 'box', keep: true },
    ];
    const bytes = pupil(paperOf(areas.flatMap((area, index) => [text(`t${index}`, `Question ${index}`), { ...area, id: `l${index}`, ...gap }])));
    expect(read(bytes).filter((item) => item.kind === 'lines')).toEqual(areas);
  });

  it('imports a picture placed inside an otherwise blank answer box', () => {
    const paper = paperOf([
      text('t', 'Observe.'),
      { id: 'box', kind: 'lines', ...gap, count: 4, ruling: 'box' },
      { id: 'diagram', kind: 'image', ...gap, src: PICTURE, width: 40, ratio: 2, align: 'center' },
    ]);
    const bytes = changed(pupil(paper), (xml) => {
      const drawing = xml.match(/<w:drawing>[\s\S]*?<\/w:drawing>/u)![0];
      return xml.replace(drawing, '').replace(/(ExamPaperAnswerBox.*?<\/w:pPr>)/u, `$1<w:r>${drawing}</w:r>`);
    });
    expect(read(bytes)).toMatchObject([{ kind: 'text' }, { kind: 'picture', picture: 0 }]);
  });

  for (const headPoints of [0, 1, 100]) {
    it(`counts guided, grouped and free-writing points only once with a ${headPoints}-point group head`, async () => {
      const paper = paperOf([text('t', 'Calcule.', 2)]);
      paper.parts = [createPart('Partie', 0, [
        createQuestion('short_answer', { prompt: 'Explique.', points: 3, lines: 2 }),
        createQuestion('short_answer', { prompt: 'Observe.', points: headPoints, lines: 0 }),
        { ...createQuestion('short_answer', { prompt: 'Compare.', points: 1 }), sub: true },
        { ...createQuestion('short_answer', { prompt: 'Justifie.', points: 2 }), sub: true },
      ])];
      const { paper: back } = await imported(readDocxWriting(pupil(paper)), 'fr');
      expect(paperPoints(back)).toBe(8 + headPoints);
      const changedScore = changed(pupil(paper), (xml) => xml.replace(' (3p)', ' (3,5p)'));
      expect(paperPoints((await imported(readDocxWriting(changedScore), 'fr')).paper)).toBe(8.5 + headPoints);
    });
  }

  it('reads a line a pupil or a teacher wrote on as words, the others as lines still', () => {
    const bytes = changed(pupil(paperOf([text('t', 'Réponds.'), { id: 'l', kind: 'lines', ...gap, count: 3, ruling: 'dotted' }])), (xml) => {
      const lines = xml.split('<w:p>');
      const second = lines.findIndex((line) => line.includes('ExamPaperAnswerDotted')) + 1;
      lines[second] = lines[second].replace('</w:pPr>', '</w:pPr><w:r><w:t>Un modèle</w:t></w:r>');
      return lines.join('<w:p>');
    });
    expect(read(bytes)).toEqual([
      { kind: 'text', fragment: { paragraphs: ['Réponds.'] } }, { kind: 'lines', ruling: 'dotted', count: 1 },
      { kind: 'text', fragment: { paragraphs: ['Un modèle'] } }, { kind: 'lines', ruling: 'dotted', count: 1 },
    ]);
  });

  it('takes the points a teacher changed in Word, and leaves those they made into words', () => {
    const bytes = pupil(paperOf([text('t', 'Calcule.', 2)]));
    const points = (by: string) => { const [item] = read(changed(bytes, (xml) => xml.replace('(2p)', by))); return item.kind === 'text' ? { words: item.fragment.paragraphs[0], points: item.fragment.layout?.[0].points } : null; };
    expect(points('(2p)')).toEqual({ words: 'Calcule.', points: 2 });
    expect(points('(3,5p)')).toEqual({ words: 'Calcule.', points: 3.5 });
    expect(points('(2p) puis vérifie.')).toEqual({ words: 'Calcule. puis vérifie.', points: 2 });
    expect(points('sur deux points')).toEqual({ words: 'Calcule. sur deux points', points: undefined });
    // « (1 pt) » typed as words before them stays words.
    const typed = read(pupil(paperOf([text('t', 'Calcule (1 pt) et vérifie', 2)])))[0];
    expect(typed).toEqual({ kind: 'text', fragment: { paragraphs: ['Calcule (1 pt) et vérifie'], layout: [{ index: 0, points: 2 }] } });
  });

  it('keeps Times chosen for Arabic words, and a number with the Latin letter it is written against', () => {
    const font = { id: 't', kind: 'text' as const, ...gap, paragraphs: ['كلمة أخرى'], runs: [{ start: 0, end: 4, font: 'times' as const }] };
    expect(read(pupil(paperOf([font])))[0]).toMatchObject({ fragment: { runs: font.runs } });
    const pieces = (words: string) => directedRuns([{ text: words, rtl: true }], true).map((run) => ('text' in run ? `${run.rtl ? 'R' : 'L'}:${run.text}` : ''));
    expect(pieces('المدة : 1h30')).toEqual(['R:المدة : ', 'L:1h30']);
    expect(pieces('طوله 3,5cm فقط')).toEqual(['R:طوله ', 'L:3,5cm', 'R: فقط']);
    expect(pieces('العدد 12 ثم')).toEqual(['R:العدد 12 ثم']);
  });
});

describe('changes in Word the paper does not keep are told where they stand', () => {
  const read = (body: string) => docxWritingFrom(`<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`);
  const run = (text: string, props = '') => `<w:r>${props && `<w:rPr>${props}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const near = (body: string, kind: string) => read(body).notes.filter((note) => note.kind === kind).map((note) => note.near);

  it('tracked changes, read as accepted', () => {
    const body = `<w:p>${run('Lis ')}<w:del><w:r><w:delText>vite </w:delText></w:r></w:del><w:ins>${run('bien ')}</w:ins>${run('le texte.')}</w:p>`;
    expect(read(body).items).toEqual([{ kind: 'text', fragment: { paragraphs: ['Lis bien le texte.'], layout: [{ index: 0, spacing: 'compact' }] } }]);
    expect([...new Set(near(body, 'tracked'))]).toEqual(['Lis bien le texte.']);
    const row = (text: string, deleted = false) => `<w:tr>${deleted ? '<w:trPr><w:del/></w:trPr>' : ''}<w:tc><w:p>${run(text)}</w:p></w:tc><w:tc><w:p>${run('x')}</w:p></w:tc></w:tr>`;
    const [table] = read(`<w:tbl>${row('a')}${row('b', true)}${row('c')}</w:tbl>`).items;
    expect(table).toMatchObject({ rows: [['a', 'x'], ['c', 'x']] });
  });

  it('comments, while words struck through are kept', () => {
    expect(near(`<w:p>${run('Calcule.')}<w:r><w:commentReference w:id="0"/></w:r></w:p>`, 'comment')).toEqual(['Calcule.']);
    const struck = `<w:p>${run('Choisis ')}${run('faux', '<w:strike/>')}</w:p>`;
    expect(near(struck, 'strike')).toEqual([]);
    expect(read(struck).items).toEqual([{ kind: 'text', fragment: { paragraphs: ['Choisis faux'], runs: [{ start: 8, end: 12, strike: true }], layout: [{ index: 0, spacing: 'compact' }] } }]);
  });
});
