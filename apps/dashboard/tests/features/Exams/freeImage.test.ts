import { describe, expect, test } from 'bun:test';
import { EXAM_PAPER_LIMITS, freeImageMaxWidth, freeTextFits, paperPictureCount, type ExamPaper, type FreeTextBlock } from '@sms/contracts';
import { clearedPaper, createQuestion, emptyPaper, insertPaperQuestion, isPaperBlank, questionCount } from '@/features/Exams/paper/config/examPaperModel';
import { editImage, insertFreeImage, newFreeImage, updateFreeImage } from '@/features/Exams/paper/config/freeImage';
import { moveFreeBlock } from '@/features/Exams/paper/config/paperMove';
import { withWritingBlock, writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';

const src = 'data:image/png;base64,iVBORw0KGgo=';
const blank = clearedPaper(emptyPaper());
const gap = { partId: null, beforeQuestionId: null };
// "Cc" is bold: offsets count one unit per paragraph break.
const text: FreeTextBlock = { ...gap, id: 't', kind: 'text', paragraphs: ['Aa', 'Bb', 'Cc'], runs: [{ start: 6, end: 8, bold: true }] };
const picture = { ...newFreeImage(src, 1.5).image, id: 'pic' };
const withText = withWritingBlock(blank, text)!;
const atEnd = { ...gap, id: text.id, start: 8, end: 8 };
const base = insertFreeImage(withText, atEnd, picture)!;
const flow = (paper: ExamPaper, partId: string | null = null, before: string | null = null) =>
  writingAt(paper, partId, before).map((block) => (block.kind === 'image' ? '[pic]' : freeValue(block)));

describe('ordinary pictures', () => {
  test('go in at the caret, splitting the text and keeping its styles, without questions or points', () => {
    const middle = insertFreeImage(withText, { ...gap, id: text.id, start: 3, end: 3 }, picture)!;
    expect(flow(middle)).toEqual(['Aa', '[pic]', 'Bb\nCc']);
    expect(writingAt(middle, null)[2]).toMatchObject({ kind: 'text', runs: [{ start: 3, end: 5, bold: true }] });
    expect(flow(base)).toEqual(['Aa\nBb\nCc', '[pic]']);
    expect(questionCount(base)).toBe(0);
    expect(base.header).toEqual(blank.header);
    expect(isPaperBlank(insertFreeImage(blank, { ...gap, start: 0, end: 0 }, picture)!)).toBe(false);
  });

  test('never print taller than a page: a tall picture is reduced, and resizing stops at its limit', () => {
    expect(newFreeImage(src, 1.5)).toMatchObject({ reduced: false, image: { width: 70, align: 'center' } });
    const tall = newFreeImage(src, 0.3);
    expect(tall.reduced).toBe(true);
    expect(tall.image.width).toBe(freeImageMaxWidth(0.3));
    expect(editImage(tall.image, 'larger').width).toBe(tall.image.width);
    let small = picture;
    for (let i = 0; i < 10; i++) small = editImage(small, 'smaller');
    expect(small.width).toBe(EXAM_PAPER_LIMITS.imageWidthMin);
    expect(editImage(picture, 'right').align).toBe('right');
    expect(freeTextFits([{ kind: 'image', width: 80, ratio: 0.3 }])).toBe(false);
    expect(freeTextFits([{ kind: 'image', width: 80, ratio: 1 }])).toBe(true);
  });

  test('share the paper\'s picture budget with question pictures', () => {
    let paper = blank;
    for (let i = 0; i < EXAM_PAPER_LIMITS.images; i++) {
      paper = insertFreeImage(paper, { ...gap, start: 0, end: 0 }, { ...picture, id: 'p' + i })!;
    }
    expect(paperPictureCount(paper)).toBe(EXAM_PAPER_LIMITS.images);
    expect(insertFreeImage(paper, { ...gap, start: 0, end: 0 }, { ...picture, id: 'over' })).toBeNull();
  });

  test('move a paragraph at a time, and back to the same text and styles', () => {
    const up = moveFreeBlock(base, 'pic', 'up')!;
    expect(flow(up)).toEqual(['Aa\nBb', '[pic]', 'Cc']);
    const top = moveFreeBlock(moveFreeBlock(up, 'pic', 'up')!, 'pic', 'up')!;
    expect(flow(top)).toEqual(['[pic]', 'Aa\nBb\nCc']);
    expect(moveFreeBlock(top, 'pic', 'up')).toBeNull();
    let back = top;
    for (let i = 0; i < 3; i++) back = moveFreeBlock(back, 'pic', 'down')!;
    expect(back.freeBlocks).toEqual(base.freeBlocks);
    expect(moveFreeBlock(back, 'pic', 'down')).toBeNull();
  });

  test('cross a question into the next gap, before it and then after it', () => {
    const paper = insertPaperQuestion(base, null, createQuestion('writing'));
    const part = paper.parts[0];
    const question = part.questions[0].id;
    const before = moveFreeBlock(paper, 'pic', 'down')!;
    expect(flow(before)).toEqual(['Aa\nBb\nCc']);
    expect(flow(before, part.id, question)).toEqual(['[pic]']);
    const after = moveFreeBlock(before, 'pic', 'down')!;
    expect(flow(after, part.id, null)).toEqual(['[pic]']);
    expect(moveFreeBlock(moveFreeBlock(after, 'pic', 'up')!, 'pic', 'up')!.freeBlocks).toEqual(paper.freeBlocks);
  });

  test('removing a picture leaves the text around it', () => {
    const middle = insertFreeImage(withText, { ...gap, id: text.id, start: 3, end: 3 }, picture)!;
    expect(flow(updateFreeImage(middle, 'pic', null)!)).toEqual(['Aa', 'Bb\nCc']);
    expect(updateFreeImage(middle, 'missing', null)).toBeNull();
  });
});
