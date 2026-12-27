import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, type ExamPaper, type FreeBlock, type FreeImageBlock, type FreeTextBlock } from '@sms/contracts';
import {
  addSavedExercise, clearedPaper, copySavedExercise, createPart, createQuestion, emptyPaper, exercisePictureExcess, isPaperBlank, paperPoints, questionNames,
} from '@/features/Exams/paper/config/examPaperModel';
import { insertFreeBlock } from '@/features/Exams/paper/config/freeTable';
import { writingAt, type FreeSelection } from '@/features/Exams/paper/config/paperFreeText';
import { placeWordItems } from '@/features/Exams/paper/config/paperWordImport';
import {
  applySavedTemplate, exerciseKeys, isLookOnly, paperTemplate, placeAfterQuestion, placeSelection, reuseContent, reuseItems, selectedKeys, wholeExercise,
} from '@/features/Exams/paper/config/paperReuse';

type Placed = { partId?: string | null; beforeQuestionId?: string | null };
const place = ({ partId = null, beforeQuestionId = null }: Placed = {}) => ({ partId, beforeQuestionId });
const text = (id: string, paragraphs: string[], rest: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ kind: 'text', id, ...place(), paragraphs, ...rest });
const table = (id: string, at?: Placed): FreeBlock => ({ kind: 'table', id, ...place(at), rows: [['5', '7']], align: ['center', 'center'], header: false, widths: [40, 60] });
const lines = (id: string, at?: Placed): FreeBlock => ({ kind: 'lines', id, ...place(at), count: 3, ruling: 'dotted' });
const image = (id: string, at?: Placed): FreeImageBlock => ({ kind: 'image', id, ...place(at), src: 'data:image/png;base64,AAAA', width: 50, ratio: 1, align: 'center' });
const blank = (freeBlocks: FreeBlock[] = []): ExamPaper => ({ ...clearedPaper(emptyPaper()), freeBlocks });
const at = (id: string | undefined, start: number, end = start, gap?: Placed): FreeSelection => ({ ...place(gap), id, start, end });
const words = (paper: ExamPaper, partId: string | null = null, before: string | null = null): (string | string[])[] =>
  writingAt(paper, partId, before).map((block) => (block.kind === 'text' ? block.paragraphs : block.kind));

/** Two exercises written freely, the first with a table and an answer area. */
const written = blank([
  text('a', ['Exercice 1 : Calcule', 'Complète le tableau.'], { runs: [{ start: 21, end: 29, bold: true }], layout: [{ index: 1, points: 2 }] }),
  table('t'),
  lines('l'),
  text('b', ['', 'Exercice 2 : Écris', 'Une phrase.'], { layout: [{ index: 2, points: 3 }] }),
]);
const ids = (paper: ExamPaper) => [
  ...paper.parts.flatMap((part) => [part.id, ...part.questions.flatMap((question) => [question.id, ...question.choices.map((choice) => choice.id)])]),
  ...(paper.freeBlocks ?? []).map((block) => block.id),
];

describe('what a teacher keeps of a paper', () => {
  it('is the exercise the caret is in, its table and answer area with it, up to the next heading', () => {
    expect(reuseItems(written, null).map((item) => item.kind)).toEqual(['paragraph', 'paragraph', 'table', 'lines', 'paragraph', 'paragraph']);
    expect(exerciseKeys(written, at('a', 25))).toEqual(['a:0', 'a:1', 't', 'l']);
    expect(exerciseKeys(written, at('b', 5))).toEqual(['b:1', 'b:2']);
    // Beside the table, where there is no text.
    expect(exerciseKeys(written, { ...place(), beforeBlockId: 'l', start: 0, end: 0 })).toEqual(['a:0', 'a:1', 't', 'l']);
  });

  it('or the paragraphs the selection goes through, whole', () => {
    expect(selectedKeys(written, at('a', 5))).toEqual([]);
    expect(selectedKeys(written, at('a', 5, 12))).toEqual(['a:0']);
    expect(selectedKeys(written, at('a', 30, 5))).toEqual(['a:0', 'a:1']);
    // Up to the next paragraph's start, as a triple click selects: that one is not in it.
    expect(selectedKeys(written, at('a', 0, 21))).toEqual(['a:0']);
  });

  it('keeps formatting, points, the table and the answer area, under ids of its own, and changes nothing on the paper', () => {
    const before = structuredClone(written);
    const content = reuseContent(written, null, new Set(exerciseKeys(written, at('a', 0))));
    if (!content || !('selection' in content)) throw new Error('a selection');
    const [first, grid, area] = content.selection.blocks;
    expect(first).toMatchObject({ paragraphs: ['Exercice 1 : Calcule', 'Complète le tableau.'], runs: [{ start: 21, end: 29, bold: true }], layout: [{ index: 1, points: 2 }] });
    expect(grid).toMatchObject({ rows: [['5', '7']], widths: [40, 60] });
    expect(area).toMatchObject({ count: 3 });
    expect(content.selection.blocks.some((block) => ids(written).includes(block.id))).toBe(false);
    expect(written).toEqual(before);
    expect(reuseContent(written, null, new Set())).toBeNull();
    // A part's title alone: the server has nothing to keep under it.
    const question = createQuestion('short_answer', { prompt: 'Calcule' });
    const part = createPart('Calcul', 0, [question]);
    const titled = { ...blank(), parts: [part] };
    expect(reuseContent(titled, part.id, new Set([part.id]))).toBeNull();
    expect(reuseContent(titled, part.id, new Set([part.id, question.id]))).toMatchObject({ exercise: { part: { title: 'Calcul' } } });
  });

  it('keeps an empty paragraph only between two kept ones, and no page break at its start', () => {
    const paper = blank([text('a', ['Un', '', 'Deux', '', 'Trois'], { layout: [{ index: 0, pageBreak: true, points: 1 }, { index: 2, pageBreak: true }] })]);
    const kept = (keys: string[]) => {
      const content = reuseContent(paper, null, new Set(keys));
      return content && 'selection' in content ? content.selection.blocks[0] as FreeTextBlock : null;
    };
    expect(kept(['a:0', 'a:2'])?.paragraphs).toEqual(['Un', '', 'Deux']);
    expect(kept(['a:0', 'a:2'])?.layout).toEqual([{ index: 0, points: 1 }, { index: 2, pageBreak: true }]);
    expect(kept(['a:0', 'a:4'])?.paragraphs).toEqual(['Un', 'Trois']);
  });

  it('with a question is a part of its own, its writing around the same question', () => {
    const [head, sub, last] = [createQuestion('short_answer', { prompt: 'Un', points: 2 }), createQuestion('short_answer', { prompt: 'a', sub: true }), createQuestion('short_answer', { prompt: 'Deux' })];
    const part = createPart('Lecture', 6, [head, sub, last]);
    const paper: ExamPaper = { ...blank([text('x', ['Observe.'], { partId: part.id, beforeQuestionId: sub.id }), lines('l', { partId: part.id })]), parts: [part] };
    const content = reuseContent(paper, part.id, new Set(['x:0', sub.id, 'l']));
    if (!content || !('exercise' in content)) throw new Error('an exercise');
    expect(content.exercise.part).toMatchObject({ title: '', planned: 0 });
    expect(content.exercise.part.questions).toHaveLength(1);
    expect(content.exercise.part.questions[0].sub).toBeUndefined();
    expect(content.exercise.blocks?.map((block) => [block.kind, block.partId === content.exercise.part.id, block.beforeQuestionId])).toEqual([['text', true, sub.id], ['lines', true, null]]);
    const whole = reuseContent(paper, part.id, new Set(reuseItems(paper, part.id).map((item) => item.key)));
    expect(whole && 'exercise' in whole && whole.exercise.part).toMatchObject({ title: 'Lecture', planned: 6 });
  });
});

describe('sub-questions kept without all of their group', () => {
  const ask = (prompt: string, sub = false) => createQuestion('short_answer', { prompt, points: 1, ...(sub ? { sub: true } : {}) });
  const [alpha, alphaA, beta, betaA, betaB] = [ask('Alpha'), ask('Alpha a', true), ask('Beta'), ask('Beta a', true), ask('Beta b', true)];
  const part = createPart('', 0, [alpha, alphaA, beta, betaA, betaB]);
  const paper: ExamPaper = { ...blank(), parts: [part] };
  /** Each question kept, and the number it prints under. */
  const kept = (...questions: { id: string }[]) => {
    const content = reuseContent(paper, part.id, new Set(questions.map((question) => question.id)));
    if (!content || !('exercise' in content)) throw new Error('an exercise');
    const names = questionNames({ ...blank(), parts: [content.exercise.part] });
    return content.exercise.part.questions.map((question) => `${names.get(question.id)} ${question.prompt}`);
  };

  it('never go under the question kept before them', () => {
    expect(kept(alpha, betaA)).toEqual(['1 Alpha', '2 Beta a']);
    expect(kept(alpha, betaA, betaB)).toEqual(['1 Alpha', '2 Beta a', '3 Beta b']);
    expect(kept(alphaA, betaB)).toEqual(['1 Alpha a', '2 Beta b']);
  });

  it('stay under their own question, whatever else is left out', () => {
    expect(kept(alpha, alphaA, beta, betaB)).toEqual(['1 Alpha', '1a Alpha a', '2 Beta', '2a Beta b']);
    expect(kept(alphaA, beta, betaA)).toEqual(['1 Alpha a', '2 Beta', '2a Beta a']);
  });
});

describe('saved writing put on a second paper', () => {
  const content = reuseContent(written, null, new Set(exerciseKeys(written, at('a', 0))));
  const saved = content && 'selection' in content ? content.selection : { blocks: [] };
  const put = (paper: ExamPaper, caret: FreeSelection, selection = saved) => {
    const placed = placeSelection(paper, selection, caret);
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    return placed;
  };
  const exercise = [['Exercice 1 : Calcule', 'Complète le tableau.'], 'table', 'lines'];

  it('goes between paragraphs, in an empty one when the caret is there', () => {
    const paper = blank([text('p', ['Avant', '', 'Après'])]);
    const merged = [['Avant', 'Exercice 1 : Calcule', 'Complète le tableau.'], 'table', 'lines'];
    expect(words(put(paper, at('p', 6)).paper)).toEqual([...merged, ['Après']]);
    expect(words(put(paper, at('p', 3)).paper)).toEqual([...merged, ['', 'Après']]);
    expect(words(put(paper, at('p', 7)).paper)).toEqual([['Avant', '', 'Exercice 1 : Calcule', 'Complète le tableau.'], 'table', 'lines', ['Après']]);
    // A selection is never replaced by it.
    expect(words(put(paper, at('p', 0, 3)).paper)).toEqual([...merged, ['', 'Après']]);
    expect(words(put(blank(), at(undefined, 0)).paper)).toEqual(exercise);
  });

  it('takes the page break of the empty paragraph it stands in', () => {
    const paper = blank([text('p', ['Avant', ''], { layout: [{ index: 1, pageBreak: true }] })]);
    const [block] = put(paper, at('p', 6)).paper.freeBlocks as FreeTextBlock[];
    expect(block.layout?.find((item) => item.pageBreak)?.index).toBe(1);
    expect(block.paragraphs[1]).toBe('Exercice 1 : Calcule');
    const onlyTable = put(paper, at('p', 6), { blocks: [table('t')] }).paper.freeBlocks!;
    expect(onlyTable[0]).toMatchObject({ paragraphs: ['Avant', ''], layout: [{ index: 1, pageBreak: true }] });
  });

  it('leaves an empty paragraph that carries points where it is, its points and page break with it', () => {
    const scored = { index: 1, points: 2, pageBreak: true as const };
    for (const paragraphs of [['Avant', '', 'Après'], ['Avant', '', ''], ['Avant', '']]) {
      const placed = put(blank([text('p', paragraphs, { layout: [scored] })]), at('p', 6));
      expect(paperPoints(placed.paper)).toBe(4);
      const [first, ...others] = placed.paper.freeBlocks as FreeTextBlock[];
      expect(first.paragraphs).toEqual(['Avant', '', 'Exercice 1 : Calcule', 'Complète le tableau.']);
      expect(first.layout).toEqual([scored, { index: 3, points: 2 }]);
      const rest = others.filter((block) => block.kind === 'text').flatMap((block) => block.paragraphs);
      expect(rest).toEqual(paragraphs.slice(2));
    }
    // The only thing on the paper, or the first of its text.
    expect(paperPoints(put(blank([text('p', [''], { layout: [{ index: 0, points: 2 }] })]), at('p', 0)).paper)).toBe(4);
    expect(paperPoints(put(blank([text('p', ['', 'Après'], { layout: [{ index: 0, points: 2 }, { index: 1, points: 3 }] })]), at('p', 0)).paper)).toBe(7);
  });

  it('words from Word put in an empty paragraph that carries points take them', () => {
    const paper = blank([text('p', ['Avant', '', 'Après'], { layout: [{ index: 1, points: 2 }] })]);
    const placed = placeWordItems(paper, [{ kind: 'text', fragment: { paragraphs: ['Un', 'Deux'], layout: [{ index: 0, align: 'center' }] } }], 'caret', at('p', 6), () => 'new');
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    expect(placed.paper.freeBlocks).toEqual([text('p', ['Avant', 'Un', 'Deux', 'Après'], { layout: [{ index: 1, align: 'center', points: 2 }] })]);
    expect(paper.freeBlocks![0]).toMatchObject({ layout: [{ index: 1, points: 2 }] });
  });

  it('a table put in an empty paragraph that carries points leaves them too', () => {
    const paper = blank([text('p', ['Avant', '', 'Après'], { layout: [{ index: 1, points: 2 }] })]);
    const next = insertFreeBlock(paper, at('p', 6), { ...table('t') })!;
    expect(words(next)).toEqual([['Avant', ''], 'table', ['Après']]);
    expect(paperPoints(next)).toBe(2);
    // Without points, the table still takes its place.
    expect(words(insertFreeBlock(blank([text('p', ['Avant', '', 'Après'])]), at('p', 6), { ...table('t') })!)).toEqual([['Avant'], 'table', ['Après']]);
  });

  it('goes right after the table, the picture or the answer area chosen on the paper', () => {
    for (const block of [table('b'), image('b'), lines('b')]) {
      const between = blank([text('p', ['Avant']), block, text('n', ['Après'])]);
      expect(words(put(between, at('b', 0)).paper)).toEqual([['Avant'], block.kind, ...exercise, ['Après']]);
      const last = blank([text('p', ['Avant']), block]);
      expect(words(put(last, at('b', 0)).paper)).toEqual([['Avant'], block.kind, ...exercise]);
    }
  });

  it('is an independent copy, its points counted once each time it is put', () => {
    const source = structuredClone(saved);
    const first = put(blank([text('p', ['Avant'])]), at('p', 5));
    expect(paperPoints(first.paper)).toBe(2);
    const second = put(first.paper, first.focus);
    expect(paperPoints(second.paper)).toBe(4);
    expect(new Set(ids(second.paper)).size).toBe(ids(second.paper).length);
    // Editing a copy changes neither what was saved nor the paper it came from.
    const grid = second.paper.freeBlocks!.find((block) => block.kind === 'table')!;
    if (grid.kind === 'table') grid.rows[0][0] = '99';
    const marked = second.paper.freeBlocks!.find((block): block is FreeTextBlock => block.kind === 'text' && Boolean(block.layout))!;
    marked.layout![0].points = 9;
    expect(saved).toEqual(source);
    expect(paperPoints(written)).toBe(5);
  });

  it('goes right after a question, before the writing that follows it', () => {
    const part = createPart('', 0, [createQuestion('short_answer'), createQuestion('short_answer')]);
    const [one, two] = part.questions;
    const paper: ExamPaper = { ...blank([text('x', ['Suite'], { partId: part.id, beforeQuestionId: two.id })]), parts: [part] };
    const placed = put(paper, placeAfterQuestion(paper, part.id, one.id));
    expect(words(placed.paper, part.id, two.id)).toEqual([...exercise, ['Suite']]);
    expect(words(put(paper, placeAfterQuestion(paper, part.id)).paper, part.id)).toEqual(exercise);
  });

  it('is refused whole when the paper has no room, or the place is gone', () => {
    const full = blank(Array.from({ length: EXAM_PAPER_LIMITS.images }, (_, index) => image(`i${index}`)));
    expect(placeSelection(full, { blocks: [image('n')] }, at(undefined, 0))).toEqual({ outcome: 'pictures', count: 1, room: 0 });
    const long = blank([text('p', ['x'.repeat(EXAM_PAPER_LIMITS.freeCharacters)])]);
    expect(placeSelection(long, saved, at('p', 0)).outcome).toBe('limit');
    expect(placeSelection(blank(), saved, at('gone', 0))).toEqual({ outcome: 'caret' });
  });
});

describe('a part saved with its free writing', () => {
  const mcq = createQuestion('mcq', { prompt: 'Choisis', points: 3 });
  const part = createPart('Exercice', 5, [mcq]);
  const paper: ExamPaper = { ...blank([
    text('x', ['Observe.'], { partId: part.id, beforeQuestionId: mcq.id, layout: [{ index: 0, points: 2 }] }), image('i', { partId: part.id }), text('o', ['Ailleurs']),
  ]), parts: [part] };
  const exercise = wholeExercise(paper, part, null);

  it('comes back whole, around its own question, its points counted once, and edits stay in the copy', () => {
    expect(exercise.blocks?.map((block) => block.id)).toEqual(['x', 'i']);
    const before = structuredClone(exercise);
    const other: ExamPaper = { ...blank(), parts: [createPart('I', 0, [createQuestion('short_answer', { points: 1 })])] };
    const next = addSavedExercise(other, copySavedExercise(other, exercise)!, other.parts[0].id)!;
    expect(paperPoints(next)).toBe(6);
    const copy = next.parts[1];
    expect(writingAt(next, copy.id, copy.questions[0].id).map((block) => block.kind)).toEqual(['text']);
    expect(writingAt(next, copy.id).map((block) => block.kind)).toEqual(['image']);
    expect(ids(next).some((id) => ids(paper).includes(id))).toBe(false);
    copy.questions[0].points = 10;
    (next.freeBlocks![0] as FreeTextBlock).layout![0].points = 8;
    expect(exercise).toEqual(before);
    expect(paperPoints(paper)).toBe(5);
  });

  it('saved before its writing was kept comes back as it did', () => {
    const { blocks: _blocks, ...old } = exercise;
    const next = addSavedExercise(blank(), copySavedExercise(blank(), old)!)!;
    expect(next.parts).toHaveLength(1);
    expect(next.freeBlocks).toEqual([]);
  });

  it('is refused when its writing’s pictures have no room, rather than losing them', () => {
    const full = blank(Array.from({ length: EXAM_PAPER_LIMITS.images }, (_, index) => image(`i${index}`)));
    expect(copySavedExercise(full, exercise)).toBeNull();
  });

  it('is refused when one of its questions would lose a picture, under it or on its answers', () => {
    const figure = { src: 'data:image/png;base64,AAAA', width: 50 };
    const saved = { part: createPart('', 0, [createQuestion('short_answer', { prompt: 'Observe la figure', image: figure })]), text: null };
    const withPictures = (count: number) => blank(Array.from({ length: count }, (_, index) => image(`i${index}`)));
    const full = withPictures(EXAM_PAPER_LIMITS.images);
    const before = structuredClone(full);
    expect(copySavedExercise(full, saved)).toBeNull();
    expect(exercisePictureExcess(full, saved)).toEqual({ count: 1, room: 0 });
    expect(full).toEqual(before);
    // Its writing's pictures and its questions' are counted together: room for one is not room for two.
    const both = { ...saved, blocks: [image('x', { partId: saved.part.id })] };
    expect(exercisePictureExcess(withPictures(EXAM_PAPER_LIMITS.images - 1), both)).toEqual({ count: 2, room: 1 });
    expect(copySavedExercise(withPictures(EXAM_PAPER_LIMITS.images - 1), saved)?.part.questions[0].image).toEqual(figure);

    const choices = (count: number) => Array.from({ length: count }, () => {
      const question = createQuestion('mcq');
      return { ...question, choices: question.choices.slice(0, 2).map((choice) => ({ ...choice, picture: figure.src })) };
    });
    const pictured = { part: createPart('', 0, choices(1)), text: null };
    const crowded = { ...blank(), parts: [createPart('', 0, choices(EXAM_PAPER_LIMITS.itemPictures / 2))] };
    expect(exercisePictureExcess(crowded, pictured)).toEqual({ count: 2, room: 0 });
    expect(copySavedExercise(crowded, pictured)).toBeNull();
  });
});

describe('a teacher’s own template', () => {
  const part = createPart('Exercice', 10, [createQuestion('short_answer', { prompt: 'Un', points: 4 }), createQuestion('short_answer', { prompt: 'Deux', points: 6 })]);
  const source: ExamPaper = {
    ...emptyPaper({ title: 'Contrôle 3', language: 'ar', header: {
      school: 'École A', subject: 'Maths', level: 'CE1', session: 'Mai', direction: 'X', coefficient: '2', duration: '1h', component: 'Calcul', totalPoints: 10,
      textSize: 'large', numbering: 'part', page: { orientation: 'landscape', footer: 'Bon travail' },
    } }),
    text: { none: true, title: '', body: '' }, parts: [part], freeBlocks: [text('x', ['Observe.'], { partId: part.id, beforeQuestionId: part.questions[1].id })],
  };
  const mine = emptyPaper({ title: 'Examen', header: { school: 'École B', subject: 'Français', level: 'CE6', session: 'Juin', totalPoints: 20, spacing: 'airy' } });

  it('leaves this exam’s own facts behind', () => {
    const template = paperTemplate(source, true);
    expect(template.title).toBe('');
    expect(template.header).toMatchObject({ school: '', subject: '', level: '', session: '', direction: '', textSize: 'large', page: { orientation: 'landscape', footer: 'Bon travail' } });
    expect(template.header.coefficient).toBeUndefined();
    expect(ids(template).some((id) => ids(source).includes(id))).toBe(false);
  });

  it('brings what the exam’s total is for with its parts, and drops this paper’s own', () => {
    const second = createPart('التمرين', 0, [createQuestion('short_answer', { prompt: 'واحد', points: 5 })]);
    const two: ExamPaper = { ...source, header: { ...source.header, scoring: 'part' }, parts: [part, second] };
    const { paper: next } = applySavedTemplate(mine, paperTemplate(two, true));
    expect(next.header.scoring).toBe('part');
    expect(next.parts.map((item) => item.questions.map((question) => question.points))).toEqual([[8, 12], [5]]);
    expect(applySavedTemplate({ ...mine, header: { ...mine.header, scoring: 'part' } }, paperTemplate(source, true)).paper.header.scoring).toBeUndefined();
  });

  it('gives a paper its content and look, as a copy, the exam keeping its name and mark', () => {
    const template = paperTemplate(source, true);
    const before = structuredClone(template);
    const { paper: next, pointsKept } = applySavedTemplate(mine, template);
    expect(pointsKept).toBeNull();
    expect(next).toMatchObject({ title: 'Examen', language: 'ar', header: { school: 'École B', subject: 'Français', level: 'CE6', totalPoints: 20, textSize: 'large', numbering: 'part', component: 'Calcul', duration: '1h' } });
    expect(next.header.spacing).toBeUndefined();
    // Out of 10, then out of 20: in proportion, and once.
    expect(next.parts[0].questions.map((question) => question.points)).toEqual([8, 12]);
    expect(writingAt(next, next.parts[0].id, next.parts[0].questions[1].id)).toHaveLength(1);
    next.parts[0].questions[0].points = 1;
    next.header.page!.footer = 'Autre';
    expect(template).toEqual(before);
    // A half-written template keeps its share of the mark, not all of it.
    const { paper: half } = applySavedTemplate(mine, { ...template, header: { ...template.header, totalPoints: 20 } });
    expect(paperPoints(half)).toBe(10);
  });

  it('keeps its own points when, in proportion, a question would pass the most one may carry', () => {
    const marked = (...points: number[]) => {
      const questions = points.map((value) => createQuestion('short_answer', { prompt: 'Calcule', points: value }));
      const total = points.reduce((sum, value) => sum + value, 0);
      return paperTemplate({ ...blank(), header: { ...blank().header, totalPoints: 20 }, parts: [createPart('', total, questions)] }, true);
    };
    const points = (paper: ExamPaper) => paper.parts[0].questions.map((question) => question.points);
    const apply = (template: ExamPaper, total: number) => applySavedTemplate(mine, template, total);
    const past = apply(marked(15, 5), 200);
    expect(past.pointsKept).toBe('question');
    expect(points(past.paper)).toEqual([15, 5]);
    expect(past.paper.parts[0].planned).toBe(20);
    // Up to the most, and no further.
    expect(points(apply(marked(10, 10), 200).paper)).toEqual([EXAM_PAPER_LIMITS.points, EXAM_PAPER_LIMITS.points]);
    expect(apply(marked(10, 10), 200).pointsKept).toBeNull();
    expect(apply(marked(10, 10), 201).pointsKept).toBe('question');
    // Marked out of 20 with 44 points given: every question stays within its most, their part would not.
    const over = apply(marked(...Array.from({ length: 22 }, () => 2)), 500);
    expect(over.pointsKept).toBe('part');
    expect(over.paper.parts[0].planned).toBe(44);
  });

  it('of the look alone changes the page and keeps what is written', () => {
    const look = paperTemplate(source, false);
    expect(isLookOnly(look)).toBe(true);
    expect(isPaperBlank(look)).toBe(true);
    const full: ExamPaper = { ...written, title: 'Examen' };
    const { paper: next } = applySavedTemplate(full, look);
    expect(next.freeBlocks).toBe(full.freeBlocks!);
    expect(next.language).toBe(full.language);
    expect(next.header.page?.orientation).toBe('landscape');
  });
});
