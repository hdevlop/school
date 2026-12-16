import { describe, expect, test } from 'bun:test';
import { FREE_LINES, freeTextFits, type ExamPaper, type FreeBlock, type FreeLinesBlock, type FreeTextBlock } from '@sms/contracts';
import { clearedPaper, createQuestion, emptyPaper, insertPaperQuestion, questionCount } from '@/features/Exams/paper/config/examPaperModel';
import { editLines, insertFreeLines, moveFreeLines, moveFreeParagraphs, newFreeLines, updateFreeLines } from '@/features/Exams/paper/config/freeLines';
import { withWritingBlock, writingAt, type FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
import { BLOCK, paginate } from '@/features/Exams/paper/config/paperPages';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';

const blank = clearedPaper(emptyPaper());
const gap = { partId: null, beforeQuestionId: null };
const describeBlock = (block: FreeBlock) => (block.kind === 'lines' ? `[${block.count} ${block.ruling}]` : block.kind === 'text' ? freeValue(block) : `[${block.kind}]`);
const flow = (paper: ExamPaper, partId: string | null = null, before: string | null = null) => writingAt(paper, partId, before).map(describeBlock);
const write = (paragraphs: string[], extra: Partial<FreeTextBlock> = {}) =>
  withWritingBlock(blank, { ...gap, id: 't', kind: 'text', paragraphs, ...extra })!;
const lines = (id: string) => ({ ...newFreeLines(), id });
const caret = (paper: ExamPaper, index: number, start: number, end = start): FreeSelection => {
  const block = writingAt(paper, null)[index];
  return { ...gap, id: block.id, start, end };
};

describe('answer lines', () => {
  test('go under the caret\'s instruction, three dotted lines with no number or points', () => {
    const paper = write(['Exercice 1', 'Calcule 3 + 4.', 'Exercice 2']);
    // The caret inside "Calcule": the instruction stays whole, the lines go under it.
    const added = insertFreeLines(paper, caret(paper, 0, 15), lines('a'))!;
    expect(flow(added)).toEqual(['Exercice 1\nCalcule 3 + 4.', `[${FREE_LINES.initial} dotted]`, 'Exercice 2']);
    expect(questionCount(added)).toBe(0);
    // In the empty paragraph after an instruction, they take that paragraph's place.
    const typed = write(['Calcule.', '']);
    expect(flow(insertFreeLines(typed, caret(typed, 0, 9), lines('b'))!)).toEqual(['Calcule.', '[3 dotted]']);
    // On an empty paper they are the paper's first block.
    expect(flow(insertFreeLines(blank, { ...gap, start: 0, end: 0 }, lines('c'))!)).toEqual(['[3 dotted]']);
  });

  test('take 1 to 30 lines, the paper\'s rulings or an empty box', () => {
    const area = lines('a');
    let many = area;
    for (let i = 0; i < 40; i++) many = editLines(many, 'more');
    expect(many.count).toBe(FREE_LINES.max);
    let few = area;
    for (let i = 0; i < 5; i++) few = editLines(few, 'fewer');
    expect(few.count).toBe(FREE_LINES.min);
    expect(editLines(area, 'seyes').ruling).toBe('seyes');
    expect(editLines(area, 'box').ruling).toBe('box');
    expect(freeTextFits([{ kind: 'lines', count: 30 }])).toBe(true);
    for (const count of [0, 31, 2.5]) expect(freeTextFits([{ kind: 'lines', count }])).toBe(false);
  });

  test('follow their instruction when the exercise moves, and move back to the same paper', () => {
    // Exercise 1 with six lines, then exercise 2 typed below with its own three.
    let paper = write(['Exercice 1', 'Range les nombres.'], { runs: [{ start: 0, end: 10, bold: true }] });
    paper = insertFreeLines(paper, caret(paper, 0, 12), lines('one'))!;
    paper = updateFreeLines(paper, 'one', { ...writingAt(paper, null)[1] as FreeLinesBlock, count: 6 })!;
    paper = withWritingBlock(paper, { ...gap, id: 'u', kind: 'text', paragraphs: ['Exercice 2', 'Calcule.'] })!;
    paper = insertFreeLines(paper, caret(paper, 2, 12), lines('two'))!;
    const start = paper;
    expect(flow(start)).toEqual(['Exercice 1\nRange les nombres.', '[6 dotted]', 'Exercice 2\nCalcule.', '[3 dotted]']);

    // Both paragraphs of exercise 1 selected, moved down one paragraph, then past exercise 2's instruction and lines.
    const once = moveFreeParagraphs(start, caret(start, 0, 0, 29), 'down')!;
    expect(flow(once.paper)).toEqual(['Exercice 2\nExercice 1\nRange les nombres.', '[6 dotted]', 'Calcule.', '[3 dotted]']);
    const twice = moveFreeParagraphs(once.paper, once.at, 'down')!;
    expect(flow(twice.paper)).toEqual(['Exercice 2\nCalcule.', '[3 dotted]', 'Exercice 1\nRange les nombres.', '[6 dotted]']);
    // The selection is still on the moved words, and their styles went with them.
    const moved = writingAt(twice.paper, null).find((block) => block.id === twice.at.id) as FreeTextBlock;
    expect(freeValue(moved).slice(twice.at.start, twice.at.end)).toBe('Exercice 1\nRange les nombres.');
    expect(moved.runs).toEqual([{ start: 0, end: 10, bold: true }]);
    expect(moveFreeParagraphs(twice.paper, twice.at, 'down')).toBeNull();

    const back = moveFreeParagraphs(moveFreeParagraphs(twice.paper, twice.at, 'up')!.paper, moveFreeParagraphs(twice.paper, twice.at, 'up')!.at, 'up')!;
    expect(back.paper.freeBlocks).toEqual(start.freeBlocks);
  });

  test('move with their instruction from their own tools; alone once the instruction is deleted', () => {
    let paper = write(['Titre', 'Consigne.']);
    paper = insertFreeLines(paper, caret(paper, 0, 6), lines('a'))!;
    expect(flow(moveFreeLines(paper, 'a', 'up')!)).toEqual(['Consigne.', '[3 dotted]', 'Titre']);
    expect(moveFreeLines(paper, 'a', 'down')).toBeNull();
    // The instruction deleted: the lines stay, still editable; with no paragraph above them, they move on their own.
    let alone = write(['Consigne.', 'Suite.']);
    alone = insertFreeLines(alone, caret(alone, 0, 2), lines('b'))!;
    const instruction = writingAt(alone, null)[0] as FreeTextBlock;
    alone = withWritingBlock(alone, { ...instruction, paragraphs: [''] })!;
    expect(flow(alone)).toEqual(['[3 dotted]', 'Suite.']);
    expect(flow(moveFreeLines(alone, 'b', 'down')!)).toEqual(['Suite.', '[3 dotted]']);
    expect(flow(updateFreeLines(alone, 'b', { ...writingAt(alone, null)[0] as FreeLinesBlock, ruling: 'box', count: 6 })!)).toEqual(['[6 box]', 'Suite.']);
  });

  test('cross a question with their instruction, and removing them joins the text again', () => {
    let paper = write(['Consigne.', 'Fin.']);
    paper = insertFreeLines(paper, caret(paper, 0, 3), lines('a'))!;
    paper = insertPaperQuestion(paper, null, createQuestion('writing'));
    const part = paper.parts[0];
    const question = part.questions[0].id;
    const at = caret(paper, 0, 0);
    const down = moveFreeParagraphs(paper, at, 'down')!;
    expect(flow(down.paper)).toEqual(['Fin.\nConsigne.', '[3 dotted]']);
    // Past the end of the opening text: under the part's heading, before its question; then after the question.
    const into = moveFreeParagraphs(down.paper, down.at, 'down')!;
    expect(flow(into.paper)).toEqual(['Fin.']);
    expect(flow(into.paper, part.id, question)).toEqual(['Consigne.', '[3 dotted]']);
    const after = moveFreeParagraphs(into.paper, into.at, 'down')!;
    expect(flow(after.paper, part.id, question)).toEqual([]);
    expect(flow(after.paper, part.id, null)).toEqual(['Consigne.', '[3 dotted]']);
    expect(moveFreeParagraphs(after.paper, after.at, 'down')).toBeNull();
    let home = after;
    for (let i = 0; i < 3; i++) home = moveFreeParagraphs(home.paper, home.at, 'up')!;
    expect(flow(home.paper)).toEqual(flow(paper));
    expect(flow(home.paper, part.id, null)).toEqual([]);
    expect(flow(updateFreeLines(paper, 'a', null)!)).toEqual(['Consigne.\nFin.']);
  });

  test('print the first answer line on the instruction\'s page, breaking between lines after it', () => {
    const rows = (count: number, from = 0) => Array.from({ length: count }, (_, i) => ({ top: from + i * 10, bottom: from + i * 10 + 10 }));
    const area = (top: number) => ({ key: BLOCK.lines('a'), top, bottom: top + 30, rows: rows(3, top) });
    // Room for the instruction and one answer line: the rest of the lines continue on the next page.
    expect(paginate([{ key: BLOCK.free('t'), top: 0, bottom: 80, rows: rows(8), keep: 92 }, area(82)], 100))
      .toEqual([[BLOCK.free('t'), BLOCK.lines('a') + '@0-1'], [BLOCK.lines('a') + '@1-']]);
    // No room for an answer line: the instruction's last line goes over with the lines.
    expect(paginate([{ key: BLOCK.free('t'), top: 0, bottom: 90, rows: rows(9), keep: 102 }, area(92)], 100))
      .toEqual([[BLOCK.free('t') + '@0-8'], [BLOCK.free('t') + '@8-', BLOCK.lines('a')]]);
  });
});
