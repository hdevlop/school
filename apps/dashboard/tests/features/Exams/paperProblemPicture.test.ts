import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EXAM_PAPER_IMAGE_PATTERN, EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperQuestion } from '@sms/contracts';
import {
  addLabel, changeQuestionType, createPart, createQuestion, duplicatePart, duplicateQuestion, emptyPaper, MATH_QUESTION_TYPES,
  problemLettered, problemRows, questionIssues, questionLanguage,
} from '@/features/Exams/paper/config/examPaperModel';
import { fitImage, paperImageCount } from '@/features/Exams/paper/config/paperImage';
import { spellFields } from '@/features/Exams/paper/config/paperSpelling';
import { readUndoSteps, writeUndoSteps } from '@/features/Exams/paper/config/paperUndoStore';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';

/** A one-pixel PNG, as the builder keeps a picture. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const paperWith = (...questions: ExamPaperQuestion[]): ExamPaper => ({ ...emptyPaper(), parts: [createPart('I', 0, questions)] });

/** The paper's markup: laid out twice, the sheets and the hidden flow measured for the pages. */
const render = (paper: ExamPaper, showKey = false) => renderToStaticMarkup(createElement(PaperPreview, {
  paper, numbers: new Map(paper.parts.flatMap((part) => part.questions).map((question, index) => [question.id, index + 1])),
  activeQuestionId: null, showKey, emptyText: '',
}));

describe('a problem', () => {
  it('starts with one question to its box and five lines, and is a mathematics type', () => {
    const question = createQuestion('problem');
    // A question and its box.
    expect(question.pairs.map((pair) => pair.box ?? false)).toEqual([false, true]);
    expect(question.lines).toBe(5);
    expect(MATH_QUESTION_TYPES).toContain('problem');
  });

  it('prints one box with no question of its own when the statement asks it, lettered boxes for several', () => {
    const alone = createQuestion('problem', { prompt: 'Résous :\nAli achète 3 cahiers à 12 DH.' });
    // Its question left empty prints nothing: the box alone, unlettered.
    expect(problemRows(alone).map((row) => row.box ?? false)).toEqual([false, true]);
    expect(problemLettered(problemRows(alone))).toBe(false);
    const several = { ...alone, pairs: [{ id: 'a', left: 'Combien paie-t-il ?', right: '36 DH' }, { id: 'b', left: '', right: '' }, { id: 'c', left: 'Combien lui reste-t-il ?', right: '14 DH' }] };
    expect(problemRows(several).map((row) => row.id)).toEqual(['a', 'c']);
    expect(problemLettered(problemRows(several))).toBe(true);
  });

  it('prints Opérations beside Réponse, and the answer key writes each answer and the working', () => {
    const question = createQuestion('problem', {
      prompt: 'Résous le problème :\nAli achète 3 cahiers à 12 DH.',
      pairs: [{ id: 'a', left: 'Combien paie-t-il ?', right: 'Il paie 36 DH.' }, { id: 'b', left: 'Et 5 cahiers ?', right: '60 DH' }],
      expected: '3 × 12 = 36',
      lines: 3,
    });
    const paper = paperWith(question);
    const pupil = render(paper);
    expect(pupil.match(/class="pb-box"/g)).toHaveLength(2 * 2);
    expect(pupil).toContain('Opérations');
    expect(pupil).toContain('<b>a) </b>');
    expect(pupil).not.toContain('Il paie 36 DH.');
    expect(pupil).not.toContain('3 × 12 = 36');
    const key = render(paper, true);
    expect(key).toContain('Il paie 36 DH.');
    expect(key).toContain('Solution : 3 × 12 = 36');
    // An Arabic paper heads the columns in Arabic.
    expect(render({ ...paper, language: 'ar', parts: [createPart('', 0, [{ ...question, prompt: 'أحل المسألة', pairs: [] }])] })).toContain('العمليات');
  });

  it('keeps its questions when it becomes a problem from another type, and offers them to the spelling check', () => {
    const matching = createQuestion('matching');
    expect(changeQuestionType(matching, 'problem').pairs).toBe(matching.pairs);
    const problem = createQuestion('problem', { pairs: [{ id: 'a', left: 'Combien paie-t-il ?', right: 'Il paie trente dirhams.' }] });
    const keys = spellFields(paperWith(problem)).map((field) => field.key);
    expect(keys).toContain(`q:${problem.id}:pair:a:left`);
    expect(keys).toContain(`q:${problem.id}:pair:a:right`);
  });
});

describe('a picture to label', () => {
  it('asks for a picture, then a name for each point', () => {
    const question = createQuestion('label', { prompt: 'Légende le schéma :' });
    expect(questionIssues(question)).toEqual(['image']);
    const pictured = { ...question, image: { src: PIXEL, width: 70 } };
    expect(questionIssues(pictured)).toEqual([]);
    const placed = addLabel(pictured, 12.345, 140)!;
    expect(placed.question.labels).toEqual([{ id: placed.id, x: 12.3, y: 100, text: '' }]);
    expect(questionIssues(placed.question)).toEqual(['labels']);
  });

  it('takes no more points than it may', () => {
    let question: ExamPaperQuestion = { ...createQuestion('label'), image: { src: PIXEL, width: 70 } };
    for (let index = 0; index < EXAM_PAPER_LIMITS.labels; index++) question = addLabel(question, index, index)!.question;
    expect(addLabel(question, 50, 50)).toBeNull();
  });

  it('prints the numbers on the picture and a line for each; the answer key writes the names', () => {
    const question: ExamPaperQuestion = {
      ...createQuestion('label', { prompt: 'Légende la plante :' }),
      image: { src: PIXEL, width: 60 },
      labels: [{ id: 'p1', x: 25, y: 40, text: 'la tige' }, { id: 'p2', x: 70, y: 90, text: 'les racines' }],
    };
    const pupil = render(paperWith(question));
    expect(pupil).toContain(`src="${PIXEL}"`);
    expect(pupil).toContain('width:60%');
    expect(pupil).toContain('left:25%;top:40%');
    expect(pupil.match(/class="pic-no"/g)).toHaveLength(2 * 2);
    expect(pupil).not.toContain('la tige');
    expect(render(paperWith(question), true)).toContain('les racines');
  });

  it('reads its language from its names too, and sends them to the spelling check', () => {
    const question: ExamPaperQuestion = { ...createQuestion('label'), image: { src: PIXEL, width: 70 }, labels: [{ id: 'p1', x: 1, y: 1, text: 'الساق والجذور' }] };
    expect(questionLanguage(question, 'fr')).toBe('ar');
    expect(spellFields(paperWith(question)).map((field) => field.key)).toContain(`q:${question.id}:label:p1`);
  });

  it('copies its picture and points with new ids, but never past the pictures a paper takes', () => {
    const pictured: ExamPaperQuestion = { ...createQuestion('label'), image: { src: PIXEL, width: 70 }, labels: [{ id: 'p1', x: 1, y: 1, text: 'a' }] };
    const { paper, id } = duplicateQuestion(paperWith(pictured), pictured.id);
    const copy = paper.parts[0].questions.find((question) => question.id === id)!;
    expect(copy.image).toEqual(pictured.image);
    expect(copy.labels![0].id).not.toBe('p1');
    expect(paperImageCount(paper)).toBe(2);

    const full = paperWith(...Array.from({ length: EXAM_PAPER_LIMITS.images }, () => ({ ...pictured, id: crypto.randomUUID().slice(0, 8) })));
    const again = duplicateQuestion(full, full.parts[0].questions[0].id);
    expect(paperImageCount(again.paper)).toBe(EXAM_PAPER_LIMITS.images);
    expect(again.paper.parts[0].questions.find((question) => question.id === again.id)!.image).toBeUndefined();
    expect(paperImageCount(duplicatePart(full, full.parts[0].id).paper)).toBe(EXAM_PAPER_LIMITS.images);
  });

  it('keeps PNG, JPEG and WebP pictures only', () => {
    expect(EXAM_PAPER_IMAGE_PATTERN.test(PIXEL)).toBe(true);
    expect(EXAM_PAPER_IMAGE_PATTERN.test('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(EXAM_PAPER_IMAGE_PATTERN.test('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(EXAM_PAPER_IMAGE_PATTERN.test('https://example.com/a.png')).toBe(false);
    expect(EXAM_PAPER_IMAGE_PATTERN.test(`${PIXEL}"onerror="x`)).toBe(false);
  });

  it('is made smaller to its longest side, never larger', () => {
    expect(fitImage(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fitImage(900, 2700, 1200)).toEqual({ width: 400, height: 1200 });
    expect(fitImage(300, 200, 1600)).toEqual({ width: 300, height: 200 });
  });
});

describe('undo steps with pictures', () => {
  it('store each picture once, and bring it back in every step', () => {
    const items = new Map<string, string>();
    const storage = {
      get length() { return items.size; },
      key: (index: number) => [...items.keys()][index] ?? null,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => { items.set(key, value); },
      removeItem: (key: string) => { items.delete(key); },
    };
    const big = `data:image/png;base64,${'A'.repeat(50_000)}`;
    const question: ExamPaperQuestion = { ...createQuestion('label'), image: { src: big, width: 70 } };
    const steps = Array.from({ length: 10 }, (_, index) => paperWith({ ...question, prompt: `step ${index}` }));
    writeUndoSteps(storage, 'exam', 'v1', steps);
    expect(items.get('sms.examPaper.undo.exam')!.length).toBeLessThan(big.length * 2);
    const back = readUndoSteps(storage, 'exam', 'v1');
    expect(back).toHaveLength(10);
    expect(back.every((step) => step.parts[0].questions[0].image?.src === big)).toBe(true);
    expect(back[3].parts[0].questions[0].prompt).toBe('step 3');
  });
});
