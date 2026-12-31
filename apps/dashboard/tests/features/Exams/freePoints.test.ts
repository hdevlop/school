import { describe, expect, test } from 'bun:test';
import { freeTextFits, writingPoints, type ExamPaper, type FreeTextBlock } from '@sms/contracts';
import {
  clearedPaper, createQuestion, emptyPaper, insertPaperQuestion, paperIssues, paperPoints, partTotal, pointsLeft, scalePaperPoints, spreadPartPoints,
} from '@/features/Exams/paper/config/examPaperModel';
import { moveFreeParagraphs } from '@/features/Exams/paper/config/freeLines';
import { withWritingBlock, writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { applyInstructionPoints, formatWriting, freeValue, replaceWriting, typedPoints, writingState } from '@/features/Exams/paper/config/writingFormat';

const gap = { partId: null, beforeQuestionId: null };
const text = (paragraphs: string[], extra: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ ...gap, id: 't', kind: 'text', paragraphs, ...extra });
const marked = (block: FreeTextBlock) => (block.layout ?? []).filter((item) => item.points).map((item) => [block.paragraphs[item.index], item.points]);
const at = (offset: number, end = offset) => ({ start: offset, end });
const withText = (paper: ExamPaper, block: FreeTextBlock) => withWritingBlock(paper, block)!;
const scored = (total = 5) => clearedPaper(emptyPaper({ header: { kind: 'continuous', showPoints: true, totalPoints: total } }));

describe('points on an instruction', () => {
  test('go on the instruction the caret or the selection ends in, never on several', () => {
    const block = text(['Exercice 1', 'Calcule 3 + 4.', 'Bon courage']);
    const one = formatWriting(block, at(14), { points: 2 });
    expect(marked(one)).toEqual([['Calcule 3 + 4.', 2]]);
    // A selection from the title into the instruction: the instruction, where it ends.
    expect(marked(formatWriting(block, at(0, 15), { points: 1 }))).toEqual([['Calcule 3 + 4.', 1]]);
    expect(writingState(one, at(12)).points).toBe(2);
    expect(writingState(one, at(2)).points).toBeUndefined();
    const changed = formatWriting(one, at(12), { points: 1.5 });
    expect(marked(changed)).toEqual([['Calcule 3 + 4.', 1.5]]);
    const removed = formatWriting(changed, at(12), { points: null });
    expect(removed.layout).toBeUndefined();
    // Other paragraph settings stay when the points go.
    const centred = formatWriting(formatWriting(one, at(12), { paragraph: { align: 'center' } }), at(12), { points: null });
    expect(centred.layout).toEqual([{ index: 1, align: 'center' }]);
  });

  test('add up with guided questions once: 2 + 3 = 5, then 1.5 + 3, then 3', () => {
    let paper = insertPaperQuestion(scored(), null, createQuestion('short_answer', { points: 3 }));
    const part = paper.parts[0];
    paper = withWritingBlock(paper, { ...text(['Consigne libre.'], { layout: [{ index: 0, points: 2 }] }), partId: part.id })!;
    expect(paperPoints(paper)).toBe(5);
    expect(partTotal(paper, paper.parts[0])).toBe(5);
    expect(paperIssues(paper).some((issue) => issue.kind === 'total')).toBe(false);
    const block = writingAt(paper, part.id)[0] as FreeTextBlock;
    paper = withText(paper, formatWriting(block, at(0), { points: 1.5 }));
    expect(paperPoints(paper)).toBe(4.5);
    expect(paperIssues(paper).find((issue) => issue.kind === 'total')).toMatchObject({ points: 4.5, expected: 5 });
    expect(pointsLeft(paper, part.id)).toBe(0.5);
    paper = withText(paper, formatWriting(writingAt(paper, part.id)[0] as FreeTextBlock, at(0), { points: null }));
    expect(paperPoints(paper)).toBe(3);
  });

  test('keep a worksheet without points valid, and check one whose instructions alone carry them', () => {
    const sheet = withText(scored(10), text(['Lis le texte.', 'Réponds.']));
    expect(paperIssues(sheet).map((issue) => issue.kind)).toEqual([]);
    const pointed = withText(scored(10), text(['Lis le texte.', 'Réponds.'], { layout: [{ index: 1, points: 4 }] }));
    expect(paperIssues(pointed).find((issue) => issue.kind === 'total')).toMatchObject({ points: 4, expected: 10 });
    // Text typed as « (2 pts) » stays text: no points come from it.
    expect(writingPoints(withText(scored(), text(['Calcule. (2 pts)'])).freeBlocks)).toBe(0);
  });

  test('stay with their words through Enter, paste and a move', () => {
    const block = text(['Calcule 3 + 4.'], { layout: [{ index: 0, points: 2, align: 'center' }] });
    // Enter at the end: the new paragraph takes the alignment, not the points.
    const after = replaceWriting(block, at(14), '\n');
    expect(marked(after)).toEqual([['Calcule 3 + 4.', 2]]);
    expect(after.layout).toEqual([{ index: 0, points: 2, align: 'center' }, { index: 1, align: 'center' }]);
    // Enter at its start: the points go down with the words; the block's own layout is untouched.
    const before = replaceWriting(block, at(0), '\n');
    expect(marked(before)).toEqual([['Calcule 3 + 4.', 2]]);
    expect(block.layout).toEqual([{ index: 0, points: 2, align: 'center' }]);
    // Two paragraphs pasted in the middle: the points stay once, on the half before.
    const pasted = replaceWriting(block, at(7), { paragraphs: [' X', 'Y '] });
    expect(pasted.paragraphs).toEqual(['Calcule X', 'Y  3 + 4.']);
    expect(writingPoints([pasted])).toBe(2);
    // A move carries them.
    let paper = withText(scored(), text(['Calcule.', 'Range.'], { layout: [{ index: 0, points: 2 }] }));
    const moved = moveFreeParagraphs(paper, { ...gap, id: 't', start: 0, end: 0 }, 'down')!;
    paper = moved.paper;
    expect(marked(writingAt(paper, null)[0] as FreeTextBlock)).toEqual([['Calcule.', 2]]);
    expect(freeValue(writingAt(paper, null)[0])).toBe('Range.\nCalcule.');
  });

  test('are never redistributed: fitting or spreading points shares only what the questions get', () => {
    let paper = insertPaperQuestion(scored(20), null, createQuestion('short_answer', { points: 3 }));
    paper = insertPaperQuestion(paper, paper.parts[0].id, createQuestion('short_answer', { points: 1 }));
    paper = withWritingBlock(paper, { ...text(['Consigne.'], { layout: [{ index: 0, points: 4 }] }), partId: paper.parts[0].id })!;
    const fitted = scalePaperPoints(paper, 20);
    expect(writingPoints(fitted.freeBlocks)).toBe(4);
    expect(fitted.parts[0].questions.map((question) => question.points)).toEqual([12, 4]);
    expect(paperPoints(fitted)).toBe(20);
    const planned = { ...paper, parts: [{ ...paper.parts[0], planned: 10 }] };
    expect(spreadPartPoints(planned, planned.parts[0].id)!.parts[0].questions.map((question) => question.points)).toEqual([3, 3]);
    expect(pointsLeft(planned, planned.parts[0].id)).toBe(2);
  });

  test('are quarter points, above 0, at most 100', () => {
    for (const points of [0.25, 0.5, 1, 2.5, 100]) expect(freeTextFits([text(['A'], { layout: [{ index: 0, points }] })])).toBe(true);
    for (const points of [0, -1, 0.3, 101]) expect(freeTextFits([text(['A'], { layout: [{ index: 0, points }] })])).toBe(false);
  });

  test('accepting or changing typed points keeps the caret and the score on the instruction', () => {
    const instruction = 'Cite deux fruits.';
    const typed = instruction + ' (4 pts)';
    const block = text([typed, 'Après'], { layout: [{ index: 1, points: 2 }] });
    for (const score of [4, 3, 1.5]) {
      const result = applyInstructionPoints(block, at(typed.length), score);
      const words = `${instruction} (${String(score).replace('.', ',')} pts)`;
      expect(result.caret).toEqual(at(words.length));
      expect(marked(result.block)).toEqual([[words, score], ['Après', 2]]);
      expect(writingPoints([result.block])).toBe(score + 2);
    }
  });

  test('typed « (2 pts) » stays text until the author converts it, in one change', () => {
    const block = text(['Exercice 1', 'Calcule 3 + 4. (2 pts)', 'Bon courage']);
    // Nothing is inferred: the text alone gives no points.
    expect(writingPoints([block])).toBe(0);
    expect(writingState(block, at(12)).typed).toEqual({ start: 26, end: 33, text: '(2 pts)', value: 2 });
    expect(writingState(block, at(2)).typed).toBeUndefined();
    const converted = formatWriting(block, at(12), { typedPoints: true });
    // They stay where they are written, and are counted.
    expect(converted.paragraphs).toEqual(block.paragraphs);
    expect(converted.layout).toEqual([{ index: 1, points: 2, pointsWritten: true }]);
    // Once it has points, nothing more is offered.
    expect(writingState(converted, at(12)).typed).toBeUndefined();
    // The other ways it is typed; the last mark when there are two.
    const value = (paragraph: string) => typedPoints(text([paragraph]), at(0))?.value;
    expect(value('(1,5 point) Complète.')).toBe(1.5);
    expect(value('Complète (2p)')).toBe(2);
    expect(value('أكمل الجدول (2 ن)')).toBe(2);
    expect(value('أكمل (١٫٥ نقطة)')).toBe(1.5);
    expect(value('a (1 pt) puis b (3 pts)')).toBe(3);
    expect(value('Complète (0,25 pt)')).toBe(0.25);
    // Not points: finer than a quarter, nothing, a number in brackets, a page.
    for (const paragraph of ['Complète (0,3 pt)', 'Complète (0 pt)', 'Calcule (3 + 4)', 'Voir (p. 12)']) expect(value(paragraph)).toBeUndefined();
    expect(formatWriting(text(['(1 pt) Complète.']), at(3), { typedPoints: true }).paragraphs).toEqual(['(1 pt) Complète.']);
  });
});
