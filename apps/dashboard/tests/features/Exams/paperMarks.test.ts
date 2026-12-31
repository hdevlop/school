import { describe, expect, it } from 'bun:test';
import { freeTextFits, type ExamPaper, type ExamPaperPart, type ExamPaperQuestion, type FreeBlock, type FreeTableBlock, type FreeTextBlock } from '@sms/contracts';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { toOutput } from '@/features/Exams/paper/adapter/toOutput';
import { schoolParagraphMark } from '@/features/Exams/paper/adapter/schoolExtensions';
import { caretAfter } from '@/features/Exams/paper/components/markOnSheet';
import { rescaledPaper } from '@/features/Exams/paper/components/RescaleDialog';
import {
  addPart, addPartAfter, addQuestions, addSavedExercise, asksSeveral, copyQuestion, copySavedExercise, duplicatePart, removePart, correctChoicesAmong, createPart, createQuestion, emptyPaper, moveQuestionBy, normalizePaper, paperIssues, paperPoints, partScore, questionIssues, questionKey, removeQuestion,
  movePart, scalePaperPoints, scoredPoints, scoresOf, sectionScores, shownPoints, updatePart, updateQuestion, withScoreGroups,
} from '@/features/Exams/paper/config/examPaperModel';
import { importedQuestion } from '@/features/Exams/paper/config/paperImport';
import { wholeExercise } from '@/features/Exams/paper/config/paperReuse';
import type { CutQuestion } from '@/features/Exams/paper/config/paperImportPictures';
import { removeChoice, withCorrectChoice, withSeveralCorrect } from '@/features/Exams/paper/config/paperEdits';
import { withWrittenMarks } from '@/features/Exams/paper/config/paperFreeText';
import { markAt, readMark, rescaledMarks, withMark, writtenMarkAt } from '@/features/Exams/paper/config/paperMarks';
import { applyInstructionPoints, formatWriting, replaceWriting } from '@/features/Exams/paper/config/writingFormat';
import { convertSource, convertWriting, proposeQuestion } from '@/features/Exams/paper/config/writingQuestion';
import { initialChoices, readWrittenExercises, withWrittenExercises, type WrittenResult } from '@/features/Exams/paper/config/writtenExercises';

const asked = (id: string, points: number, more: Partial<ExamPaperQuestion> = {}) => ({ ...createQuestion('short_answer', { prompt: `Question ${id}`, points, ...more }), id });
const part = (id: string, questions: ExamPaperQuestion[], more: Partial<ExamPaperPart> = {}): ExamPaperPart => ({ ...createPart('', 0, questions), id, ...more });
const paperOf = (parts: ExamPaperPart[], header: Partial<ExamPaper['header']> = {}, freeBlocks?: FreeBlock[]): ExamPaper => {
  const base = emptyPaper({ header: { kind: 'continuous', totalPoints: 20, showPoints: true } });
  return { ...base, header: { ...base.header, ...header }, text: { ...base.text, none: true }, parts, ...(freeBlocks ? { freeBlocks } : {}) };
};
/** The SVT sample: five French exercises, then two Arabic ones, the first of three sub-questions. */
const svt = () => paperOf([
  part('fr', [3, 3, 3, 3, 8].map((points, at) => asked(`f${at + 1}`, points))),
  part('ar', [asked('a1', 0, { prompt: 'التمرين الأول' }), asked('a1a', 1, { sub: true, prompt: 'أذكر' }), asked('a1b', 1, { sub: true, prompt: 'أفسر' }), asked('a1c', 2, { sub: true, prompt: 'أستنتج' }), asked('a2', 6, { prompt: 'التمرين الثاني' })], { title: 'النشاط العلمي', planned: 10 }),
], { numbering: 'part', scoring: 'part' });
const at = (questionId: string) => ({ kind: 'question' as const, questionId });
const kinds = (paper: ExamPaper) => paperIssues(paper).map((issue) => issue.kind);
const writing = (paragraphs: string[], more: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs, ...more });

describe('stable scales and proportional marks', () => {
  it('keeps French and Arabic totals after editing headings, moving parts and reopening a grouped paper', () => {
    const legacy = paperOf([4, 4, 3, 3, 6, 4, 6].map((points, index) => part(String(index), [asked('q' + index, points)],
      { title: index < 5 ? 'Exercice ' + (index + 1) : 'تمرين ' + (index - 4) })), { scoring: 'part' });
    for (const paper of [legacy, { ...legacy, parts: legacy.parts.map((each, index) => ({ ...each, scoreGroup: index < 5 ? 0 : 1 })) }]) {
      const renamed = updatePart(paper, '1', { title: 'Le sol est un milieu vivant' });
      const moved = movePart(paper, '1', 2);
      for (const changed of [renamed, moved, movePart(renamed, '5', 0)]) {
        const saved = normalizePaper(JSON.parse(JSON.stringify(changed)));
        expect(scoresOf(saved)).toEqual([20, 10]);
        expect(scoredPoints(saved)).toBe(20);
        expect(scoresOf(scalePaperPoints(saved, 15))).toEqual([15, 10]);
      }
    }
  });

  const twoScales = () => paperOf([4, 4, 3, 3, 6, 4, 6].map((points, index) => part(String(index), [asked('q' + index, points)],
    { title: index < 5 ? 'Exercice ' + (index + 1) : 'تمرين ' + (index - 4) })), { scoring: 'part' });
  const added = (title: string, points = 2) => part('new', points ? [asked('n', points)] : [], { title });
  const groups = (paper: ExamPaper) => paper.parts.map((each) => each.scoreGroup);
  /** A paper whose headings no longer tell its scores. */
  const kept = () => updatePart(twoScales(), '1', { title: 'Le sol' });

  it('keeps nothing on a paper whose headings tell its scores', () => {
    const paper = twoScales();
    const after = [
      updateQuestion(paper, 'q0', { prompt: 'corrigé' }), updateQuestion(paper, 'q6', { points: 5 }),
      addPartAfter(paper, added('Exercice 6'), '4'), updatePart(paper, '1', { title: 'Exercice 2 : le sol' }), removePart(paper, '2'),
    ];
    for (const next of after) expect(withScoreGroups(next, paper)).toBe(next);
  });

  it('puts a new exercise in the score its heading says, its title typed or given', () => {
    for (const paper of [twoScales(), kept()]) {
      const with6 = addPartAfter(paper, added('Exercice 6'), '4');
      expect(scoresOf(withScoreGroups(with6, paper))).toEqual([22, 10]);
      expect(scoresOf(withScoreGroups(addPart(paper, added('تمرين 3')), paper))).toEqual([20, 12]);
      expect(scoresOf(withScoreGroups(updatePart(with6, 'new', { title: 'La nutrition' }), with6))).toEqual([22, 10]);
      let typed = addPartAfter(paper, added('', 0), '4');
      for (const title of ['E', 'Exercice', 'Exercice 6']) typed = withScoreGroups(updatePart(typed, 'new', { title }), typed);
      typed = addQuestions(typed, 'new', [asked('n', 2)]);
      expect(scoresOf(typed)).toEqual([22, 10]);
    }
    const last = updatePart(twoScales(), '4', { title: 'La circulation' });
    expect(scoresOf(addPartAfter(last, added('Exercice 6'), '4'))).toEqual([22, 10]);
  });

  it('gives the copy of an exercise its score, and a new part before the first never the exam’s total', () => {
    for (const paper of [twoScales(), kept()]) {
      expect(scoresOf(duplicatePart(paper, '4').paper)).toEqual([26, 10]);
      const first = { ...paper, parts: [added('Lecture'), ...paper.parts] };
      expect(scoresOf(withScoreGroups(first, paper))).toEqual([20, 10, 2]);
    }
  });

  it('keeps scores apart whose new headings would follow one another, or whose first exercise goes', () => {
    const paper = paperOf([part('a', [asked('a1', 10)], { title: 'Français' }), part('b', [asked('b1', 10)], { title: 'Exercice 2' })], { scoring: 'part' });
    expect(scoresOf(updatePart(paper, 'a', { title: 'Exercice 1' }))).toEqual([10, 10]);
    const two = twoScales();
    const left = ['1', '2', '3', '4', '5'].reduce((next, id) => withScoreGroups(removePart(next, id), next), two);
    expect(scoresOf(left)).toEqual([4, 6]);
  });

  it('leaves the score of a saved exercise on the paper it comes from', () => {
    const saved = wholeExercise(kept(), kept().parts[6], null);
    expect('scoreGroup' in saved.part).toBe(false);
    const paper = twoScales();
    const copy = copySavedExercise(paper, { ...saved, part: { ...saved.part, scoreGroup: 1 } })!;
    const next = addSavedExercise(paper, copy, '6')!;
    expect(groups(next).every((group) => group === undefined)).toBe(true);
    expect(scoresOf(next).slice(0, 2)).toEqual([20, 10]);
  });

  it('warns about rounding even when only one mark changes', () => {
    const paper = paperOf([part('fr', [asked('a', 1), asked('b', 18)])]);
    expect(rescaledMarks(paper, scalePaperPoints(paper, 20), 20)).toEqual([
      { questionId: 'b', partIndex: 0, before: 18, after: 19, rounded: true },
    ]);
  });
});

describe('a mark as it is typed', () => {
  const own = { max: 100, zero: true, required: false };
  it('reads local separators and Arabic digits', () => {
    for (const typed of ['1,5', '1.5', ' ١٫٥ ', '١,٥', '۱'.replace('۱', '1,5')]) expect(readMark(typed, own)).toEqual({ value: 1.5 });
    expect(readMark('١٢', own)).toEqual({ value: 12 });
    expect(readMark(',5', own)).toEqual({ value: 0.5 });
  });
  it('tells nothing from zero, and keeps what is not a mark yet', () => {
    expect(readMark('', own)).toEqual({ value: null });
    expect(readMark('0', own)).toEqual({ value: 0 });
    for (const typed of ['1,', ',', 'x', '1,5,2', '-1']) expect(readMark(typed, own)).toEqual({ refused: 'number' });
    for (const typed of ['0,25', '0.25', '٠٫٢٥']) expect(readMark(typed, own)).toEqual({ value: 0.25 });
    expect(readMark('0,3', own)).toEqual({ refused: 'step' });
    expect(readMark('100,5', own)).toEqual({ refused: 'max' });
    expect(readMark('0', { ...own, zero: false })).toEqual({ refused: 'zero' });
    expect(readMark('', { ...own, required: true })).toEqual({ refused: 'required' });
  });
});

describe('the marks of questions', () => {
  it('count each graded question once, whatever is done to them, on every copy', () => {
    const paper = svt();
    const totals = (of: ExamPaper) => {
      const copies = [of, ...(['pupil', 'key'] as const).map((audience) => { const out = toOutput(of, audience, { canSeeKey: true }); return out.status === 'done' ? out.paper : of; }), normalizePaper(JSON.parse(JSON.stringify(of)))];
      const each = copies.map((copy) => sectionScores(copy)!.map(({ score, scale }) => [score, scale]));
      for (const other of each) expect(other).toEqual(each[0]);
      return each[0];
    };
    expect(totals(paper)).toEqual([[20, 20], [10, 10]]);
    expect(shownPoints(paper.parts[1], 0)).toBe(4);
    const typed = withMark(paper, at('a1a'), 1.5);
    expect(totals(typed)).toEqual([[20, 20], [10.5, 10]]);
    const moved = moveQuestionBy(typed, 'a1a', 1);
    expect(moved).not.toBe(typed);
    expect(totals(moved)).toEqual([[20, 20], [10.5, 10]]);
    expect(totals(removeQuestion(moved, 'f5'))).toEqual([[12, 20], [10.5, 10]]);
    // The paper before each is as it was: an undo gives its totals back.
    expect(totals(paper)).toEqual([[20, 20], [10, 10]]);
  });

  it('tell a mark still to give from one worth nothing on purpose', () => {
    const paper = paperOf([part('p', [asked('q', 2)])]);
    const [none, zero] = [withMark(paper, at('q'), null), withMark(paper, at('q'), 0)];
    expect(markAt(none, at('q'))!.value).toBeNull();
    expect(markAt(zero, at('q'))!.value).toBe(0);
    expect(questionIssues(none.parts[0].questions[0])).toContain('points');
    expect(questionIssues(zero.parts[0].questions[0])).not.toContain('points');
    expect([shownPoints(none.parts[0], 0), shownPoints(zero.parts[0], 0)]).toEqual([null, 0]);
    // Given points any other way, it is worth something again.
    expect(updateQuestion(zero, 'q', { points: 3 }).parts[0].questions[0]).not.toHaveProperty('ungraded');
    expect(withMark(zero, at('q'), null).parts[0].questions[0]).not.toHaveProperty('ungraded');
    expect(withMark(paper, at('q'), 2)).toBe(paper);
  });

  it('keep an exercise’s target beside what its questions add up to, and warn while they differ', () => {
    const paper = svt();
    expect(markAt(paper, at('a1'))).toMatchObject({ value: null, sum: 4, of: [{ points: 1 }, { points: 1 }, { points: 2 }] });
    const aimed = withMark(paper, at('a1'), 5);
    expect(aimed.parts[1].questions[0]).toMatchObject({ points: 0, planned: 5 });
    expect(shownPoints(aimed.parts[1], 0)).toBe(5);
    expect(partScore(aimed, aimed.parts[1])).toBe(10);
    expect(paperIssues(aimed).find((issue) => issue.kind === 'group')).toMatchObject({ questionId: 'a1', number: 1, points: 4, planned: 5 });
    expect(kinds(withMark(aimed, at('a1c'), 3))).not.toContain('group');
    expect(withMark(aimed, at('a1'), null).parts[1].questions[0]).not.toHaveProperty('planned');
    expect(kinds(paper)).not.toContain('group');
    // Without sub-questions it is a question, whose target says nothing.
    const alone = ['a1a', 'a1b', 'a1c'].reduce(removeQuestion, aimed);
    expect(markAt(alone, at('a1'))!.sum).toBeUndefined();
    expect(kinds(alone)).not.toContain('group');
  });

  it('stay out of sight on a class test that hides them, and are still counted', () => {
    const hidden = paperOf([part('p', [asked('q', 8), asked('r', 12)])], { showPoints: false });
    expect(scoredPoints(hidden)).toBe(20);
    expect(schoolParagraphMark(hidden)).toBeUndefined();
  });

  it('set a part’s planned points beside its sum', () => {
    const next = withMark(svt(), { kind: 'part', partId: 'ar' }, 12);
    expect(markAt(next, { kind: 'part', partId: 'ar' })).toMatchObject({ value: 12, sum: 10 });
    expect(sectionScores(next)!.map(({ score, scale }) => [score, scale])).toEqual([[20, 20], [10, 12]]);
    expect(withMark(next, { kind: 'part', partId: 'ar' }, null).parts[1].planned).toBe(0);
  });
});

describe('marks the paper’s own words give', () => {
  const line = 'Calcule 3 + 4. (2 pts)';
  const linked = () => applyInstructionPoints(writing([line, 'Après'], { runs: [{ start: 15, end: 22, bold: true, color: 'red' }] }), { start: 3, end: 3 }).block;

  it('stay prose until they are linked, then change where they stand, in their look', () => {
    expect(paperPoints(paperOf([], {}, [writing([line])]))).toBe(0);
    const block = linked();
    expect(block).toMatchObject({ paragraphs: [line, 'Après'], layout: [{ index: 0, points: 2, pointsWritten: true }] });
    const paper = paperOf([], {}, [block]);
    expect(paperPoints(paper)).toBe(2);
    const next = withMark(paper, { kind: 'writing', blockId: 'w', paragraph: 0 }, 1.5).freeBlocks![0] as FreeTextBlock;
    expect(next.paragraphs).toEqual(['Calcule 3 + 4. (1,5 pts)', 'Après']);
    expect(next.runs).toEqual([{ start: 15, end: 24, bold: true, color: 'red' }]);
    expect(next.layout).toEqual([{ index: 0, points: 1.5, pointsWritten: true }]);
    // Taken away, they are words again.
    const plain = withMark(paper, { kind: 'writing', blockId: 'w', paragraph: 0 }, null).freeBlocks![0] as FreeTextBlock;
    expect([plain.paragraphs[0], plain.layout]).toEqual([line, undefined]);
  });

  it('keep Arabic digits and their separator', () => {
    const arabic = applyInstructionPoints(writing(['أحسب (٢ ن)']), { start: 0, end: 0 }, 1.5).block;
    expect(arabic).toMatchObject({ paragraphs: ['أحسب (١٫٥ ن)'], layout: [{ points: 1.5, pointsWritten: true }] });
  });

  it('follow the words as they are typed again, and say when they give none', () => {
    const before = paperOf([], {}, [linked()]);
    const typed = (from: ExamPaper, start: number, end: number, words: string) => {
      const block = replaceWriting(from.freeBlocks![0] as FreeTextBlock, { start, end }, words);
      return withWrittenMarks(from, { ...from, freeBlocks: [block] });
    };
    expect(paperPoints(typed(before, 16, 17, '4'))).toBe(4);
    const empty = typed(before, 16, 17, '');
    expect(paperPoints(empty)).toBe(0);
    expect(paperIssues(empty).find((issue) => issue.kind === 'mark')).toMatchObject({ blockId: 'w', start: 0 });
    expect(paperPoints(typed(empty, 16, 16, '3'))).toBe(3);
    // Cut from its instruction by Enter, then joined again: always the same marks, once.
    const cut = typed(before, 14, 15, '\n');
    expect((cut.freeBlocks![0] as FreeTextBlock).layout).toEqual([{ index: 1, points: 2, pointsWritten: true }]);
    const joined = typed(cut, 14, 15, ' ');
    expect((joined.freeBlocks![0] as FreeTextBlock).layout).toEqual([{ index: 0, points: 2, pointsWritten: true }]);
  });

  it('never link other marks typed beside them', () => {
    const before = paperOf([], {}, [writing(['Un (2 pts)', 'Deux (2 pts)'], { layout: [{ index: 0, points: 2, pointsWritten: true }] })]);
    const gone = replaceWriting(before.freeBlocks![0] as FreeTextBlock, { start: 3, end: 10 }, '');
    const after = withWrittenMarks(before, { ...before, freeBlocks: [gone] });
    expect(paperPoints(after)).toBe(0);
    expect((after.freeBlocks![0] as FreeTextBlock).layout).toEqual([{ index: 0, pointsWritten: true }]);
  });

  it('are printed once: by the words, not beside them', () => {
    const paper = paperOf([], {}, [linked()]);
    const block = toDocument(paper).blocks.find((item) => item.kind === 'text')!;
    const { annotations } = (block as { layout: { annotations: Record<string, unknown> }[] }).layout[0];
    expect(schoolParagraphMark(paper)!(annotations, { blockId: block.id })).toBeUndefined();
    expect(schoolParagraphMark(paper)!({ 'school.points': 2 }, { blockId: block.id })).toBe('(2p)');
    // The document gives them back as they were.
    const back = applyDocumentChange({ owner: 'exams:1', paper }, { document: toDocument(paper), from: { owner: 'exams:1', paper } });
    expect(back.status === 'refused' ? null : back.paper.freeBlocks).toEqual(paper.freeBlocks);
  });

  it('are found under a click, and only once linked', () => {
    const paper = paperOf([], {}, [linked()]);
    expect(writtenMarkAt(paper, { blockId: 'w', start: 17 })).toEqual({ kind: 'writing', blockId: 'w', paragraph: 0 });
    expect(writtenMarkAt(paper, { blockId: 'w', start: 5 })).toBeNull();
    expect(writtenMarkAt(paperOf([], {}, [writing([line])]), { blockId: 'w', start: 17 })).toBeNull();
  });

  it('of an exercise a table frames change in its heading', () => {
    const table = { id: 't', kind: 'table', partId: 'p', beforeQuestionId: null, rows: [['Exercice 2 : Relie (3 points)'], ['……………']], align: ['left'], header: false } as FreeTableBlock;
    const paper = paperOf([part('p', [asked('q', 7)])], { totalPoints: 10 }, [table]);
    expect(scoredPoints(paper)).toBe(10);
    const next = withMark(paper, { kind: 'framed', blockId: 't' }, 2.5);
    expect((next.freeBlocks![0] as FreeTableBlock).rows[0][0]).toBe('Exercice 2 : Relie (2,5 points)');
    expect(scoredPoints(next)).toBe(9.5);
    expect(writtenMarkAt(paper, { blockId: 't', start: 21, cell: { row: 0, column: 0 } })).toEqual({ kind: 'framed', blockId: 't' });
    expect(writtenMarkAt(paper, { blockId: 't', start: 2, cell: { row: 1, column: 0 } })).toBeNull();
  });

  it('leave a paper without any mark as it is, and one that fits', () => {
    const plain = paperOf([], {}, [writing(['Un texte libre.'])]);
    expect(kinds(plain)).toEqual([]);
    expect(withWrittenMarks(plain, plain)).toBe(plain);
    expect(freeTextFits([linked()])).toBe(true);
    expect(formatWriting(linked(), { start: 0, end: 0 }, { points: 2 }).paragraphs[0]).toBe(line);
  });
});

describe('parts with a score each', () => {
  it('read what another part is out of from its own box, when nothing is planned', () => {
    const paper = svt();
    paper.parts[1].planned = 0;
    const box: FreeBlock = writing(['النقطة: ……… / 10'], { partId: 'fr' });
    expect(sectionScores(paper)!.map(({ scale }) => scale)).toEqual([20, null]);
    expect(sectionScores({ ...paper, freeBlocks: [box] })!.map(({ scale }) => scale)).toEqual([20, 10]);
    expect(sectionScores({ ...paper, header: { ...paper.header, scoring: undefined } })).toBeNull();
  });

  it('become one score only by the total asked for, each rounded mark told', () => {
    const paper = svt();
    const kept = rescaledPaper(paper, 'combine', 20, true);
    expect([kept.header.scoring, scoredPoints(kept)]).toEqual([undefined, 30]);
    const brought = rescaledPaper(paper, 'combine', 20);
    expect(scoredPoints(brought)).toBe(20);
    const rows = rescaledMarks(kept, brought, 20);
    expect(rows.find((row) => row.questionId === 'f1')).toMatchObject({ before: 3, after: 2, rounded: false });
    expect(rows.some((row) => row.rounded)).toBe(true);
    expect(rows.reduce((sum, row) => sum + row.after, 0)).toBe(20);
    expect(scoredPoints(paper)).toBe(20);
  });

  it('bring an exercise’s target along with its questions', () => {
    const paper = paperOf([part('p', [asked('h', 0, { planned: 4 }), asked('s', 2, { sub: true }), asked('u', 2, { sub: true }), asked('q', 6)])], { totalPoints: 10 });
    const scaled = scalePaperPoints(paper, 20);
    expect(scaled.parts[0].questions.map((question) => question.points)).toEqual([0, 4, 4, 12]);
    expect(scaled.parts[0].questions[0].planned).toBe(8);
  });
});

describe('several right answers', () => {
  const choices = ['a', 'b', 'c'].map((id) => ({ id, text: id }));
  const mcq = (prompt: string, more: Partial<ExamPaperQuestion> = {}) => ({ ...createQuestion('mcq', { prompt, points: 1, choices }), ...more });

  it('are never made one: asked for in the words, each tick joins the others', () => {
    for (const prompt of ['Je coche les bonnes réponses', 'Coche les réponses correctes', 'أختار الأجوبة الصحيحة', 'Tick all that apply']) expect(asksSeveral(prompt)).toBe(true);
    for (const prompt of ['Je coche la bonne réponse', 'أختار الجواب الصحيح']) expect(asksSeveral(prompt)).toBe(false);
    const question = mcq('Je coche les bonnes réponses');
    expect(questionIssues(question)).toContain('correct');
    const both = withCorrectChoice('a', true)(withCorrectChoice('c', true)(question));
    expect(both).toMatchObject({ correctChoiceId: null, correctChoiceIds: ['a', 'c'] });
    expect(questionIssues(both)).not.toContain('correct');
    expect(questionKey(both).state).toBe('complete');
    expect(withCorrectChoice('a', false)(both).correctChoiceIds).toEqual(['c']);
    expect(removeChoice('a')(both).correctChoiceIds).toEqual(['c']);
    expect(withCorrectChoice('b', true)(withCorrectChoice('a', true)(mcq('Je coche la bonne réponse')))).toMatchObject({ correctChoiceId: 'b' });
  });

  it('are never read as one from a paper that marks one alone', () => {
    const [asksMany, asksOne] = ['Je coche les bonnes réponses.', 'Je coche la bonne réponse.'];
    const cut = (prompt: string): CutQuestion => ({ type: 'mcq', prompt, points: 1, choices: [{ text: 'a', correct: true }, { text: 'b', correct: false }], expected: '', lines: 0, sentences: [], pairs: [], underline: [], order: [], table: { columns: [], rows: [] } } as unknown as CutQuestion);
    const typed = (prompt: string) => {
      const paper = paperOf([], {}, [writing([prompt, '☐ Rabat *', '☐ Fès'])]);
      const source = convertSource(paper, { partId: null, beforeQuestionId: null, id: 'w', start: 0, end: `${prompt}\n☐ Rabat *\n☐ Fès`.length })!;
      return proposeQuestion(source, 'mcq', { recognise: true }).question;
    };
    for (const read of [(prompt: string) => importedQuestion(cut(prompt)), typed]) {
      expect(read(asksMany)).toMatchObject({ correctChoiceId: null, correctChoiceIds: [] });
      expect(questionIssues(read(asksMany))).toContain('correct');
      const one = read(asksOne);
      expect(one.correctChoiceId).toBe(one.choices[0].id);
      expect(one).not.toHaveProperty('correctChoiceIds');
    }
  });

  it('go back to one only when one is left', () => {
    const both = mcq('Coche', { correctChoiceIds: ['a', 'b'] });
    expect(withSeveralCorrect(false)(both)).toMatchObject({ correctChoiceId: null });
    expect(withSeveralCorrect(false)(both)).not.toHaveProperty('correctChoiceIds');
    expect(withSeveralCorrect(false)({ ...both, correctChoiceIds: ['b'] }).correctChoiceId).toBe('b');
    expect(withSeveralCorrect(true)(mcq('Coche', { correctChoiceId: 'c' }))).toMatchObject({ correctChoiceId: null, correctChoiceIds: ['c'] });
  });

  it('follow a copy, are kept from the pupils, and are read as they were marked', () => {
    const both = mcq('Coche', { correctChoiceIds: ['a', 'c'] });
    const copy = copyQuestion(both);
    expect(copy.correctChoiceIds).toEqual([copy.choices[0].id, copy.choices[2].id]);
    const pupil = toOutput(paperOf([part('p', [both])]), 'pupil', { canSeeKey: false });
    expect(JSON.stringify(pupil)).not.toContain('correctChoiceIds');
    expect(correctChoicesAmong([{ id: 'a', correct: true }, { id: 'b' }, { id: 'c', correct: true }], 'Coche')).toEqual({ correctChoiceId: null, correctChoiceIds: ['a', 'c'] });
    expect(correctChoicesAmong([{ id: 'a' }], 'Coche')).toEqual({ correctChoiceId: null });
  });
});

it('a caret stays by its words as a mark before it changes', () => {
  expect(caretAfter('Un (2 pts) deux', 'Un (1,5 pts) deux', 12)).toBe(14);
  expect(caretAfter('Un (2 pts) deux', 'Un (1,5 pts) deux', 2)).toBe(2);
  expect(caretAfter('abc', 'abc', 3)).toBe(3);
});

describe('writing whose marks are linked, made into questions', () => {
  const scored = applyInstructionPoints(writing(['Exercice 1 : Calcul', '1) Explique pourquoi. (2 pts)', '2) Quelle est la capitale ?']), { start: 25, end: 25 }).block;

  it('gives its question the marks, and no words that say them again', () => {
    const paper = paperOf([], { showPoints: true }, [scored]);
    expect(paperPoints(paper)).toBe(2);
    const source = convertSource(paper, { partId: null, beforeQuestionId: null, id: 'w', start: 25, end: 25 })!;
    const made = convertWriting(paper, source, proposeQuestion(source, 'short_answer', { recognise: true }))!;
    expect(made.parts[0].questions.map(({ prompt, points }) => [prompt.includes('pts'), points])).toEqual([[false, 2]]);
    expect(paperPoints(made)).toBe(2);
  });

  it('is counted once by the exercises proposed', () => {
    const paper = paperOf([], { showPoints: true }, [scored]);
    const reading = readWrittenExercises(paper);
    const result = withWrittenExercises(reading, initialChoices(reading)) as WrittenResult;
    const questions = result.paper.parts.flatMap((item) => item.questions);
    expect(questions.map(({ prompt, points }) => [prompt, points])).toEqual([['Explique pourquoi.', 2], ['Quelle est la capitale ?', 1]]);
    expect(paperPoints(result.paper)).toBe(3);
  });
});
