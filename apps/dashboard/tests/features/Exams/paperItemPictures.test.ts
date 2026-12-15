import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EXAM_PAPER_LIMITS, type ExamPaper } from '@sms/contracts';
import {
  createPart, createQuestion, duplicateQuestion, emptyPaper, moveLinePictures, questionIssues, updateQuestion, withLinePicture,
} from '@/features/Exams/paper/config/examPaperModel';
import { paperItemPictureCount, withoutItemPictures } from '@/features/Exams/paper/config/paperImage';
import { readUndoSteps, writeUndoSteps } from '@/features/Exams/paper/config/paperUndoStore';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';

const CAT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RUG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z';

/** « أصل كل صورة باسمها »: the words in order, the pictures to join them to. */
const matching = () => createQuestion('matching', {
  prompt: 'أصل كل صورة باسمها :',
  points: 2,
  pairs: [
    { id: 'r1', left: 'ذنب', right: '', rightPicture: CAT },
    { id: 'r2', left: 'بساط', right: '', rightPicture: RUG },
  ],
});

/** « ألون الجواب الصحيح »: pictures, one of them right. */
const pictureChoice = () => createQuestion('mcq', {
  prompt: 'ألون الجواب الصحيح :',
  points: 1,
  choices: [{ id: 'a', text: '', picture: CAT }, { id: 'b', text: 'أتوضأ بماء عذب', picture: RUG }],
  correctChoiceId: 'a',
});

const paperOf = (...questions: ReturnType<typeof createQuestion>[]): ExamPaper => ({ ...emptyPaper(), parts: [createPart('I', 0, questions)] });

describe('pictures on choices and matching rows', () => {
  test('a side or a choice that is only a picture is complete', () => {
    expect(questionIssues(matching())).toEqual([]);
    expect(questionIssues(pictureChoice())).toEqual([]);
    // Neither words nor a picture: still a row short, still no right answer.
    expect(questionIssues({ ...matching(), pairs: [...matching().pairs.slice(0, 1), { id: 'r2', left: 'بساط', right: '' }] })).toEqual(['pairs']);
    expect(questionIssues({ ...pictureChoice(), choices: [{ id: 'a', text: '' }, { id: 'b', text: 'x', picture: RUG }] })).toEqual(['choices', 'correct']);
  });

  test('are counted on the paper and can be taken away', () => {
    const paper = paperOf(matching(), pictureChoice());
    expect(paperItemPictureCount(paper)).toBe(4);
    const bare = withoutItemPictures(matching());
    expect(bare.pairs.map((pair) => Object.keys(pair).sort())).toEqual([['id', 'left', 'right'], ['id', 'left', 'right']]);
  });

  test('a copy keeps its pictures while the paper has room, and goes without them past it', () => {
    const roomy = paperOf(matching());
    const copied = duplicateQuestion(roomy, roomy.parts[0].questions[0].id);
    expect(paperItemPictureCount(copied.paper)).toBe(4);

    // A paper already holding as many as it may: the copy keeps its words only.
    const rows = Array.from({ length: EXAM_PAPER_LIMITS.itemPictures / 2 }, (_, index) => ({ id: `f${index}`, left: `${index}`, right: '', leftPicture: CAT, rightPicture: RUG }));
    const full = paperOf(createQuestion('matching', { prompt: 'x', pairs: rows }), matching());
    const second = full.parts[0].questions[1];
    const result = duplicateQuestion(full, second.id);
    const copy = result.paper.parts[0].questions.find((question) => question.id === result.id);
    expect(copy?.pairs.map((pair) => pair.left)).toEqual(['ذنب', 'بساط']);
    expect(copy?.pairs.some((pair) => pair.rightPicture)).toBe(false);
  });

  test('undo steps kept across a reload keep them, each stored once', () => {
    const items = new Map<string, string>();
    const storage = {
      get length() { return items.size; },
      key: (index: number) => [...items.keys()][index] ?? null,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => { items.set(key, value); },
      removeItem: (key: string) => { items.delete(key); },
    };
    const steps = [paperOf(matching()), paperOf(matching(), pictureChoice())];
    writeUndoSteps(storage, 'exam1', 'v1', steps);
    const kept = [...items.values()][0];
    // CAT is on three items over the two steps, RUG on three: each is kept once.
    expect(kept.split(CAT).length - 1).toBe(1);
    expect(kept.split(RUG).length - 1).toBe(1);
    const back = readUndoSteps(storage, 'exam1', 'v1');
    expect(back[1].parts[0].questions[0].pairs.map((pair) => pair.rightPicture)).toEqual([CAT, RUG]);
    expect(back[1].parts[0].questions[1].choices.map((choice) => choice.picture)).toEqual([CAT, RUG]);
  });
});

/** « أضع الأسلوب مكان النقط »: four sentences, each with its picture, as the Word paper sets them. */
const sentences = () => createQuestion('fill_blank', {
  prompt: 'أضع الأسلوب ( متى – هل – أين – لماذا ) مكان النقط :\n..... ذهب التلاميذ إلى الرحلة ؟\n..... يعيش الذئب ؟\n..... لم تنجز واجباتك ؟',
  points: 2,
  linePictures: ['', CAT, RUG, CAT],
});

const render = (paper: ExamPaper) => renderToStaticMarkup(createElement(PaperPreview, {
  paper, numbers: new Map(paper.parts.flatMap((part) => part.questions).map((question, index) => [question.id, index + 1])),
  activeQuestionId: null, showKey: false, emptyText: '',
}));

describe('pictures beside the lines', () => {
  test('stay with their line when lines are typed in or taken out', () => {
    const before = 'A\nB\nC';
    // A line changed in place keeps its picture.
    expect(moveLinePictures(before, 'A\nB!\nC', ['', CAT, RUG])).toEqual(['', CAT, RUG]);
    // A line typed in: the ones after it move down.
    expect(moveLinePictures(before, 'A\nnew\nB\nC', ['', CAT, RUG])).toEqual(['', '', CAT, RUG]);
    // A line taken out: its picture goes, the ones after it move up.
    expect(moveLinePictures(before, 'A\nC', ['', CAT, RUG])).toEqual(['', RUG]);
    // Enter in a line: its picture stays on the first half.
    expect(moveLinePictures(before, 'A\nB1\nB2\nC', ['', CAT, RUG])).toEqual(['', CAT, '', RUG]);
    // No picture left: none kept.
    expect(moveLinePictures(before, 'A\nC', ['', CAT])).toBeUndefined();
  });

  test('move with the prompt when the question changes, unless the change sets them', () => {
    const question = sentences();
    const paper = paperOf(question);
    const lines = question.prompt.split('\n');
    const shorter = updateQuestion(paper, question.id, { prompt: [lines[0], lines[2], lines[3]].join('\n') });
    expect(shorter.parts[0]!.questions[0]!.linePictures).toEqual(['', RUG, CAT]);
    const set = updateQuestion(paper, question.id, (current) => ({ ...current, ...withLinePicture(current, 1, undefined) }));
    expect(set.parts[0]!.questions[0]!.linePictures).toEqual(['', '', RUG, CAT]);
    expect(withLinePicture({}, 2, CAT)).toEqual({ linePictures: ['', '', CAT] });
    expect(withLinePicture({ linePictures: ['', '', CAT] }, 2, undefined)).toEqual({ linePictures: undefined });
  });

  test('are counted, taken away with the others, and kept once by the undo steps', () => {
    const paper = paperOf(sentences());
    expect(paperItemPictureCount(paper)).toBe(3);
    expect(withoutItemPictures(sentences()).linePictures).toBeUndefined();
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); }, key: (index: number) => [...store.keys()][index] ?? null, get length() { return store.size; },
    };
    writeUndoSteps(storage, 'exam1', 'v1', [paper]);
    // CAT is beside two lines: kept once.
    expect([...store.values()][0].split(CAT).length - 1).toBe(1);
    expect(readUndoSteps(storage, 'exam1', 'v1')[0].parts[0].questions[0].linePictures).toEqual(['', CAT, RUG, CAT]);
  });

  test('print at the end of their line, the instruction still bold, and beside a statement or a row', () => {
    // Laid out twice: the sheet, and the hidden flow measured for the pages.
    const html = render(paperOf(sentences()));
    expect(html.match(/class="pl has-pic"/g)).toHaveLength(2 * 3);
    expect(html.match(/class="line-pic"/g)).toHaveLength(2 * 3);
    // The instruction has no picture: it stays a plain line, bold as the prompt's first line.
    expect(html).toContain('<span class="pl">أضع الأسلوب');
    const statements = createQuestion('true_false', { prompt: 'أضع علامة :', pairs: [{ id: 'a', left: 'أتوضأ بماء ملوث', right: '', leftPicture: CAT }, { id: 'b', left: '', right: '', leftPicture: RUG }] });
    expect(render(paperOf(statements)).match(/class="row-pic"/g)).toHaveLength(2 * 2);
    const naming = createQuestion('transform', { prompt: 'أكتب اسم كل صورة :', pairs: [{ id: 'a', left: '', right: '', leftPicture: CAT }, { id: 'b', left: '', right: '', leftPicture: RUG }] });
    expect(questionIssues(naming)).toEqual([]);
    expect(render(paperOf(naming)).match(/class="row-pic"/g)).toHaveLength(2 * 2);
  });
});
