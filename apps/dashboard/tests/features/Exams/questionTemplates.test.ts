import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { EXAM_QUESTION_TYPE_VALUES, type ExamPaper, type FreeTextBlock } from '@sms/contracts';
import { createQuestion, emptyPaper, insertPaperQuestion, paperPoints } from '@/features/Exams/paper/config/examPaperModel';
import { afterSelection, withWrittenMarks, type FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { findInPaper } from '@/features/Exams/paper/config/paperFind';
import { convertSource, convertWriting, proposeQuestion, readsAs } from '@/features/Exams/paper/config/writingQuestion';

const gap = { partId: null, beforeQuestionId: null };
const words = (paragraphs: string[], more: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ id: 'w', kind: 'text', ...gap, paragraphs, ...more });
const paperWith = (block: FreeTextBlock, more: ExamPaper['freeBlocks'] = []): ExamPaper =>
  ({ ...emptyPaper({ header: { kind: 'continuous', showPoints: true } }), parts: [], freeBlocks: [block, ...more] });
const at = (start: number, end = start): FreeSelection => ({ ...gap, id: 'w', start, end });
const texts = (paper: ExamPaper) => paper.freeBlocks!.filter((block): block is FreeTextBlock => block.kind === 'text');
const insert = (paper: ExamPaper, place: FreeSelection) =>
  withWrittenMarks(paper, insertPaperQuestion(paper, null, createQuestion('mcq', { prompt: 'Q' }), undefined, place));

describe('a template put in the writing', () => {
  it('keeps both halves of a styled paragraph, and the answer lines after it', () => {
    const lines = { id: 'l', kind: 'lines' as const, ...gap, count: 3, ruling: 'dotted' as const };
    const paper = paperWith(words(['Un', 'Lis bien le texte', 'Fin'], {
      runs: [{ start: 3, end: 20, bold: true, color: 'c00000' }],
      layout: [{ index: 1, align: 'center', direction: 'rtl', list: 'bullet' }, { index: 2, list: 'bullet' }],
    }), [lines]);
    const next = insert(paper, at(11));
    const [before, after] = texts(next);
    expect(before.paragraphs).toEqual(['Un', 'Lis bien']);
    expect(after.paragraphs).toEqual([' le texte', 'Fin']);
    expect(before.runs).toEqual([{ start: 3, end: 11, bold: true, color: 'c00000' }]);
    expect(after.runs).toEqual([{ start: 0, end: 9, bold: true, color: 'c00000' }]);
    expect(before.layout).toEqual([{ index: 1, align: 'center', direction: 'rtl', list: 'bullet' }]);
    // One list item cut in two is still one item.
    expect(after.layout).toEqual([{ index: 0, align: 'center', direction: 'rtl' }, { index: 1, list: 'bullet' }]);
    expect(next.freeBlocks!.at(-1)).toMatchObject({ id: 'l', count: 3 });
    expect(texts(paper)[0].paragraphs).toHaveLength(3);
  });

  it('adds no blank line at a paragraph\'s edge, and takes the place of an empty one', () => {
    const lines = (paragraphs: string[], place: number) => texts(insert(paperWith(words(paragraphs)), at(place))).map((block) => block.paragraphs);
    expect(lines(['Un', 'Deux'], 3)).toEqual([['Un'], ['Deux']]);
    expect(lines(['Un', 'Deux'], 2)).toEqual([['Un'], ['Deux']]);
    expect(lines(['Un', '', 'Deux'], 3)).toEqual([['Un'], ['Deux']]);
  });

  it('begins the page its empty paragraph began', () => {
    const next = insert(paperWith(words(['Un', '', 'Deux'], { layout: [{ index: 1, pageBreak: true }] })), at(3));
    expect(next.parts[0].questions[0].pageBreak).toBe(true);
  });

  it('never cuts written marks in two, and leaves them with their words', () => {
    const paper = paperWith(words(['Un', 'Calcule (2 pts) puis relis'], { layout: [{ index: 1, points: 2, pointsWritten: true }] }));
    for (const place of [3, 7, 10, 11, 12, 14, 18, 24, 29]) expect(paperPoints(insert(paper, at(place)))).toBe(paperPoints(paper) + 1);
    expect(texts(insert(paper, at(14))).map((block) => block.paragraphs)).toEqual([['Un', 'Calcule (2 pts)'], [' puis relis']]);
    expect(texts(insert(paper, at(10)))[1].layout).toEqual([{ index: 0, points: 2, pointsWritten: true }]);
  });

  it('goes after the words selected, which stay', () => {
    const next = insert(paperWith(words(['Un deux trois'])), afterSelection(at(3, 7)));
    expect(texts(next).map((block) => block.paragraphs)).toEqual([['Un deux'], [' trois']]);
  });
});

describe('a template applied to selected words', () => {
  const paper = paperWith(words(['Avant', 'Relie les mots', 'Après'], { runs: [{ start: 6, end: 11, bold: true }] }));
  const source = convertSource(paper, at(6, 20))!;

  it.each([...EXAM_QUESTION_TYPE_VALUES])('%s takes them as its instruction, their look with them', (type) => {
    const proposal = proposeQuestion(source, type, { recognise: true });
    const next = convertWriting(paper, source, proposal)!;
    const [question] = next.parts[0].questions;
    expect(question).toMatchObject({ type, prompt: 'Relie les mots', bold: [{ start: 0, end: 5 }] });
    const empty = createQuestion(type);
    expect([question.choices.length, question.pairs.length, question.sentences.length, question.table.rows.length])
      .toEqual([empty.choices.length, empty.pairs.length, empty.sentences.length, empty.table.rows.length]);
    expect(texts(next).map((block) => block.paragraphs)).toEqual([['Avant'], ['Après']]);
  });

  it('reads what they hold of the template chosen, and takes the lines after them once', () => {
    const answers = convertSource(paperWith(words(['Capitale ?', 'a) Rabat', 'b) Fès'])), at(0, 26))!;
    expect([readsAs(answers, 'mcq'), readsAs(answers, 'operations'), readsAs(answers, 'table')]).toEqual([true, false, false]);
    const lined = paperWith(words(['Raconte ta journée']), [{ id: 'l', kind: 'lines', ...gap, count: 9, ruling: 'dotted' }]);
    const taken = convertSource(lined, at(0, 18))!;
    const next = convertWriting(lined, taken, proposeQuestion(taken, 'writing', { recognise: false }))!;
    expect(next.parts[0].questions[0].lines).toBe(9);
    expect(next.freeBlocks).toEqual([]);
  });
});

describe('a template not filled in yet', () => {
  it.each([...EXAM_QUESTION_TYPE_VALUES])('%s exports its instruction and blanks, no hint, and search finds only the instruction', (type) => {
    const paper = insertPaperQuestion({ ...emptyPaper({}), parts: [] }, null, createQuestion(type, { prompt: 'PROMPT' }));
    const xml = strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map(), title: '' }).bytes)['word/document.xml']).replace(/<[^>]+>/g, ' ');
    // The words a template prints by itself: a problem's two headings, and what is ticked in true or false.
    const left = xml.slice(xml.indexOf('PROMPT') + 6).replace(/Opérations|Réponse|Vrai|Faux/g, '').replace(/\(\s*1\s*p(oint)?\s*\)/g, '');
    expect(left).not.toMatch(/\p{L}/u);
    expect(findInPaper(paper, 'PROMPT', 'copy').matches).toHaveLength(1);
    for (const hint of ['titre', 'ex.', 'réponse', 'Nom']) expect(findInPaper(paper, hint, 'copy').matches).toHaveLength(0);
  });
});
