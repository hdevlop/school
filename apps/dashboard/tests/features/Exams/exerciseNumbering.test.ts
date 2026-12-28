import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeBlock } from '@sms/contracts';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { createPart, createQuestion, duplicatePart, duplicateQuestion, emptyPaper, headingLanguage, insertPaperQuestion, moveQuestion, moveQuestionBy, removeQuestion, scalePaperPoints, updateQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { withExercisesNumbered } from '@/features/Exams/paper/config/exerciseNumbering';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';
import { withScoreBoxes } from '@/features/Exams/paper/config/scoreBox';

const asked = (id: string, prompt: string, over = {}) => createQuestion('short_answer', { id, prompt, ...over });
const part = (id: string, ...prompts: string[]) => ({ ...createPart('', 0, prompts.map((prompt, index) => asked(`${id}${index + 1}`, prompt))), id });
const paperOf = (parts: ExamPaper['parts'], freeBlocks: FreeBlock[] = [], numbering: 'part' | 'paper' = 'paper'): ExamPaper => {
  const base = emptyPaper({ header: { numbering } });
  return { ...base, text: { ...base.text, none: true }, parts, freeBlocks };
};
const framed = (id: string, heading: string, partId: string | null, beforeQuestionId: string | null = null): FreeBlock =>
  ({ kind: 'table', id, partId, beforeQuestionId, rows: [[heading], ['……………………']], align: ['left'], header: false });
/** Each heading as it prints, down to its colon. */
const names = (paper: ExamPaper) => paperUnits(paper).flatMap((unit) => {
  const line = unit.kind === 'question' ? unit.question.prompt : unit.kind === 'title' ? unit.part.title : !('block' in unit) ? '' : unit.block.kind === 'table' ? unit.block.rows[0][0] : unit.block.kind === 'text' ? unit.block.paragraphs[0] : '';
  return line ? [line.split(' :')[0]] : [];
});
const french = () => part('f', 'Exercice 1 : Je lis', 'Exercice 2 : Je coche', 'Exercice 3 : Vrai ou faux', 'Exercice 4 : Je relie', 'Exercice 5 : Je complète');
const arabic = () => part('a', 'التمرين 1 : أختبر', 'التمرين 2 : أصنف');
const count = (from: string, to: number) => Array.from({ length: to }, (_, index) => `${from} ${index + 1}`);

describe('exercises that name themselves', () => {
  it('are numbered in order again once one is copied, moved, added or taken away', () => {
    const paper = paperOf([french(), arabic()], [], 'part');
    const after = (next: ExamPaper) => withExercisesNumbered(paper, next);
    const two = count('التمرين', 2);
    const copied = after(duplicateQuestion(paper, 'f2').paper);
    expect(names(copied)).toEqual([...count('Exercice', 6), ...two]);
    expect(copied.parts[0].questions.map(({ prompt }) => prompt.split(': ')[1])).toEqual(['Je lis', 'Je coche', 'Je coche', 'Vrai ou faux', 'Je relie', 'Je complète']);
    const moved = after(moveQuestionBy(paper, 'f2', 1));
    expect(names(moved)).toEqual([...count('Exercice', 5), ...two]);
    expect(moved.parts[0].questions.map(({ id }) => id)).toEqual(['f1', 'f3', 'f2', 'f4', 'f5']);
    expect(names(after(removeQuestion(paper, 'f1')))).toEqual([...count('Exercice', 4), ...two]);
    expect(names(after(duplicateQuestion(paper, 'a1').paper))).toEqual([...count('Exercice', 5), ...count('التمرين', 3)]);
    // One brought from another paper takes the number of its place.
    expect(names(after(insertPaperQuestion(paper, 'f', asked('new', 'Exercice 7 : Je dessine'), 'f1')))).toEqual([...count('Exercice', 6), ...two]);
    // Past the end of its part, an Arabic exercise is still counted with the Arabic ones.
    expect(names(after(moveQuestion(paper, 'f5', 'a', 0)))).toEqual([...count('Exercice', 4), 'Exercice 1', ...two]);
  });

  it('follow the way the paper is numbered when it changes', () => {
    const paper = paperOf([part('f', 'Exercice 1 : Je lis', 'Exercice 2 : Je coche'), part('g', 'Exercice 3 : Je relie', 'Exercice 4 : Je nomme')]);
    const numbered = (on: ExamPaper, numbering: 'part' | 'paper') => withExercisesNumbered(on, { ...on, header: { ...on.header, numbering } });
    const own = numbered(paper, 'part');
    expect(names(own)).toEqual([...count('Exercice', 2), ...count('Exercice', 2)]);
    expect(names(numbered(own, 'paper'))).toEqual(count('Exercice', 4));
    // Numbers of the teacher's own stay.
    const chosen = paperOf([part('f', 'Exercice 3 : Je lis', 'Exercice 7 : Je coche'), part('g', 'Exercice 1 : Je relie')]);
    expect(names(numbered(chosen, 'part'))).toEqual(names(chosen));
  });

  it('keep the numbers the teacher set, and those of a change that moves nothing', () => {
    const chosen = paperOf([part('f', 'Exercice 3 : Je lis', 'Exercice 7 : Je coche')]);
    const copied = duplicateQuestion(chosen, 'f1').paper;
    expect(withExercisesNumbered(chosen, copied)).toBe(copied);
    const paper = paperOf([french()]);
    const typed = updateQuestion(paper, 'f2', { prompt: 'Exercice 9 : Je coche' });
    expect(withExercisesNumbered(paper, typed)).toBe(typed);
    const plain = paperOf([part('f', 'Cite un arbre.', 'Cite un fruit.')]);
    const swapped = moveQuestionBy(plain, 'f1', 1);
    expect(withExercisesNumbered(plain, swapped)).toBe(swapped);
  });

  it('count the questions without a name, and the exercises left as written', () => {
    const mixed = paperOf([part('f', 'Cite un arbre.', 'Exercice 2 : Je coche', 'Cite un fruit.')]);
    expect(names(withExercisesNumbered(mixed, duplicateQuestion(mixed, 'f1').paper))).toEqual(['Cite un arbre.', 'Cite un arbre.', 'Exercice 3', 'Cite un fruit.']);
    const written = paperOf([part('f', 'Exercice 1 : Je lis', 'Exercice 3 : Je relie')], [framed('t', 'Exercice 2 : Je coche (3 points)', 'f', 'f2')]);
    const next = withExercisesNumbered(written, duplicateQuestion(written, 'f1').paper);
    expect(names(next)).toEqual(count('Exercice', 4));
    expect(next.freeBlocks![0]).toMatchObject({ rows: [['Exercice 3 : Je coche (3 points)'], ['……………………']] });
    // A line of the text that only speaks of an exercise is not one.
    const spoken = paperOf([part('f', 'Exercice 1 : Je lis', 'Exercice 2 : Je relie')], [{ kind: 'text', id: 'x', partId: null, beforeQuestionId: null, paragraphs: ['Exercice 2 de la page 14.'] }]);
    expect(names(withExercisesNumbered(spoken, duplicateQuestion(spoken, 'f1').paper))).toEqual(['Exercice 2 de la page 14.', ...count('Exercice', 3)]);
  });

  it('number a copied part, its titles and its lines', () => {
    const titled = paperOf([{ ...part('p', 'Lis.'), title: 'Exercice 1 : Lecture' }, { ...part('q', 'Écris.'), title: 'Exercice 2 : Écriture' }]);
    expect(withExercisesNumbered(titled, duplicatePart(titled, 'p').paper).parts.map(({ title }) => title)).toEqual(['Exercice 1 : Lecture', 'Exercice 2 : Lecture', 'Exercice 3 : Écriture']);
    const lined = (id: string, partId: string, line: string): FreeBlock => ({ kind: 'text', id, partId, beforeQuestionId: null, paragraphs: [line], runs: [{ start: 0, end: line.length, bold: true }] });
    const lines = paperOf([part('p', 'Lis.'), part('q', 'Écris.')], [lined('l1', 'p', 'Exercice 1 : Lecture'), lined('l2', 'q', 'Exercice 2 : Écriture')]);
    const next = withExercisesNumbered(lines, duplicatePart(lines, 'p').paper);
    expect(names(next).filter((name) => name.startsWith('Exercice'))).toEqual(count('Exercice', 3));
    expect(next.freeBlocks!.every((block) => block.kind === 'text' && block.runs?.length === 1 && block.runs[0].bold)).toBe(true);
  });

  it('write the number as it was written, the words after it keeping their look', () => {
    const paper = paperOf([{ ...part('f', 'التمرين الأول : أقرأ', 'التمرين الثاني : أكتب'), questions: [asked('f1', 'التمرين الأول : أقرأ'), asked('f2', 'التمرين الثاني : أكتب', { bold: [{ start: 17, end: 21 }] })] }]);
    const next = withExercisesNumbered(paper, duplicateQuestion(paper, 'f1').paper);
    expect(names(next)).toEqual(['التمرين الأول', 'التمرين الثاني', 'التمرين الثالث']);
    const last = next.parts[0].questions[2];
    expect(last.bold!.map(({ start, end }) => last.prompt.slice(start, end))).toEqual(['أكتب']);
  });

  it('follow what najm-editor moves and takes away on the sheet', () => {
    const paper = paperOf([french()]);
    const document = toDocument(paper);
    const at = document.blocks.findIndex((block) => block.kind === 'extension' && (block.data as { questionId?: string }).questionId === 'f2');
    const blocks = [...document.blocks];
    const [moving] = blocks.splice(at, 1);
    const change = (made: typeof blocks) => {
      const result = applyDocumentChange({ owner: 'exams:1', paper }, { document: { ...document, blocks: made }, from: { owner: 'exams:1', paper } });
      if (result.status !== 'done') throw new Error(result.detail);
      return result.paper;
    };
    expect(names(change(blocks))).toEqual(count('Exercice', 4));
    const moved = change(blocks.toSpliced(at + 1, 0, moving));
    expect([names(moved), moved.parts[0].questions.map(({ id }) => id)]).toEqual([count('Exercice', 5), ['f1', 'f3', 'f2', 'f4', 'f5']]);
  });
});

describe('a score written over a part', () => {
  const half = (value: number) => (value === 10 ? 6.5 : value);
  const line = (text: string): FreeBlock => ({ kind: 'text', id: 'n', partId: null, beforeQuestionId: null, paragraphs: [text] });
  const said = (text: string) => { const block = withScoreBoxes(line(text), half); return block.kind === 'text' ? block.paragraphs[0] : ''; };

  it('is told from any other amount', () => {
    expect(said('Note : ……… / 10')).toBe('Note : ……… / 6,5');
    expect(said('Note sur 10')).toBe('Note sur 6,5');
    expect(said('النقطة: ……… / ١٠')).toBe('النقطة: ……… / ٦٫٥');
    for (const kept of ['Note : ……… / 20', 'Note : ……… / 100', 'Calcule 5 / 10', 'Je réponds …… / 10', 'Le notaire / 10']) expect(said(kept)).toBe(kept);
    const cells = withScoreBoxes({ kind: 'table', id: 't', partId: null, beforeQuestionId: null, rows: [['Note', '…… / 10', '5 / 10']], align: ['left', 'left', 'left'], header: false }, half);
    expect(cells).toMatchObject({ rows: [['Note', '…… / 6,5', '5 / 10']] });
  });

  it('is told by a total or by room for the mark alone, never in a date', () => {
    expect(said('Total ...... /10')).toBe('Total ...... /6,5');
    expect(said('المجموع : …… / 10')).toBe('المجموع : …… / 6.5');
    expect(said('…… / 10')).toBe('…… / 6,5');
    for (const kept of ['Note : …… / 10/2026', 'Total : 4 + 6 / 10', 'Le total sur 10', '/ 10', '3 …… / 10']) expect(said(kept)).toBe(kept);
  });

  it('is the exam’s own before every part, and each part’s in it', () => {
    const paper = paperOf([{ ...part('p'), questions: [asked('p1', 'Cite.', { points: 20 })] }, { ...part('q'), questions: [asked('q1', 'Cite.', { points: 10 })] }],
      [line('Note : …… / 30'), { ...line('Note : …… / 10'), id: 'm', partId: 'q', beforeQuestionId: 'q1' }]);
    const after = scalePaperPoints(paper, 15);
    expect(after.freeBlocks!.map((block) => block.kind === 'text' && block.paragraphs[0])).toEqual(['Note : …… / 15', 'Note : …… / 5']);
  });

  it('follows the paper’s total, when it says it', () => {
    const paper = paperOf([{ ...part('p'), questions: [asked('p1', 'Cite.', { points: 20 })] }], [line('Note : …… / 20')]);
    expect(scalePaperPoints(paper, 10).freeBlocks![0]).toMatchObject({ paragraphs: ['Note : …… / 10'] });
  });
});

it('heads a part left as written in the language of its words', () => {
  const paper = paperOf([french(), part('a')], [framed('t', 'التمرين 1 : أذكر نبتة', 'a')]);
  expect(paper.language).toBe('fr');
  expect(paper.parts.map((each) => headingLanguage(paper, each))).toEqual(['fr', 'ar']);
  expect(headingLanguage({ ...paper, freeBlocks: [] }, paper.parts[1])).toBe('fr');
});
