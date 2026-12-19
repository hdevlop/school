import { describe, expect, test } from 'bun:test';
import { EXAM_PAPER_LIMITS, type ExamPaper, type FreeBlock, type FreeTextBlock } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { BLOCK } from '@/features/Exams/paper/config/paperPages';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';
import {
  caretAt, copySpan, formatSpan, paperUnits, pasteSpan, pointOf, removeSpan, spanCounts, spanPieces, spanRange, spanReuse, spansUnits, spanState, stepSpan, wholeSpan,
  type PaperSpan, type SpanContent, type SpanPoint,
} from '@/features/Exams/paper/config/paperSpan';

const PIXEL = 'data:image/png;base64,iVBORw0KGgo=';
const text = (id: string, paragraphs: string[], place: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ id, kind: 'text', partId: 'p1', beforeQuestionId: null, paragraphs, ...place });
const table = (id: string, place: Partial<FreeBlock> = {}) => ({ id, kind: 'table', partId: 'p1', beforeQuestionId: null, rows: [['one', 'two'], ['three', '']], align: ['left', 'left'], header: true, ...place }) as FreeBlock;
const image = (id: string, place: Partial<FreeBlock> = {}) => ({ id, kind: 'image', partId: 'p1', beforeQuestionId: null, src: PIXEL, width: 50, ratio: 1, align: 'center', ...place }) as FreeBlock;
const lines = (id: string, place: Partial<FreeBlock> = {}) => ({ id, kind: 'lines', partId: 'p1', beforeQuestionId: null, count: 3, ruling: 'dotted', ...place }) as FreeBlock;
const question = (id: string, sub?: true) => ({ ...createQuestion('short_answer', { prompt: id }), id, ...(sub ? { sub } : {}) });

/** An opening, then a part with a text, a table, a picture, q1 (with q1b under it), a text, q2 and its closing words; then a second part. */
function paper(): ExamPaper {
  return {
    ...emptyPaper(),
    parts: [
      { ...createPart(), id: 'p1', title: 'First', questions: [question('q1'), question('q1b', true), question('q2')] },
      { ...createPart(), id: 'p2', title: 'Second', questions: [question('q3')] },
    ],
    freeBlocks: [
      text('open', ['Opening words'], { partId: null }),
      text('a', ['Alpha', 'Beta gamma'], { beforeQuestionId: 'q1' }), table('t', { beforeQuestionId: 'q1' }), image('i', { beforeQuestionId: 'q1' }), text('b', ['Delta epsilon', 'Zeta'], { beforeQuestionId: 'q1' }),
      text('c', ['Between'], { beforeQuestionId: 'q2' }),
      text('d', ['Closing'], {}), lines('l', {}),
    ],
  };
}
const at = (key: string, offset: number): SpanPoint => ({ key, offset });
const whole = (key: string): SpanPoint => ({ key, whole: true });
const span = (anchor: SpanPoint, focus: SpanPoint): PaperSpan => ({ anchor, focus });
const range = (of: ExamPaper, anchor: SpanPoint, focus: SpanPoint) => spanRange(of, span(anchor, focus))!;
/** The paper in one line: titles as #, questions by their words, texts by theirs. */
const read = (of: ExamPaper) => paperUnits(of).map((unit) => (unit.kind === 'title' ? `#${unit.part.title}` : unit.kind === 'question' ? `${unit.question.sub ? '-' : '?'}${unit.question.prompt}`
  : 'block' in unit && unit.block.kind === 'text' ? unit.block.paragraphs.join('|') : `[${unit.kind}]`));
const placed = (result: ReturnType<typeof pasteSpan>) => {
  if (result.outcome !== 'placed') throw new Error(result.outcome);
  return result;
};
const caretWords = (of: ExamPaper, caret: { id?: string; start: number }) => {
  const block = of.freeBlocks?.find((item) => item.id === caret.id);
  if (block?.kind !== 'text') return null;
  const value = freeValue(block);
  return `${value.slice(0, caret.start)}^${value.slice(caret.start)}`.replaceAll('\n', '|');
};

describe('what a selection takes', () => {
  test('reads the paper in its printed order', () => {
    expect(read(paper())).toEqual(['Opening words', '#First', 'Alpha|Beta gamma', '[table]', '[image]', 'Delta epsilon|Zeta', '?q1', '-q1b', 'Between', '?q2', 'Closing', '[lines]', '#Second', '?q3']);
  });

  test('is the same forwards and backwards, and counts what it holds', () => {
    const there = range(paper(), at(BLOCK.free('a'), 6), at(BLOCK.free('b'), 5));
    const back = range(paper(), at(BLOCK.free('b'), 5), at(BLOCK.free('a'), 6));
    expect(there.from).toEqual(back.from);
    expect(there.to).toEqual(back.to);
    expect(spanPieces(there).map((piece) => [piece.unit.key, piece.start, piece.end])).toEqual([[BLOCK.free('a'), 6, 16], [BLOCK.table('t'), 0, 1], [BLOCK.image('i'), 0, 1], [BLOCK.free('b'), 0, 5]]);
    expect(spanCounts(there)).toEqual({ paragraphs: 2, tables: 1, images: 1, lines: 0, questions: 0 });
  });

  test('is none when what it stood on is gone, and none past one text alone', () => {
    expect(spanRange(paper(), span(at('free:zz', 0), at(BLOCK.free('a'), 1)))).toBeNull();
    expect(spansUnits(range(paper(), at(BLOCK.free('a'), 1), at(BLOCK.free('a'), 4)))).toBe(false);
    expect(spansUnits(range(paper(), at(BLOCK.free('a'), 16), at(BLOCK.table('t'), 0)))).toBe(false);
    expect(spansUnits(range(paper(), whole(BLOCK.table('t')), whole(BLOCK.table('t'))))).toBe(true);
  });

  test('takes a part’s title only with the whole part', () => {
    const titles = (of: ReturnType<typeof range>) => spanPieces(of).filter((piece) => piece.unit.kind === 'title').length;
    expect(titles(range(paper(), at(BLOCK.free('open'), 0), whole(BLOCK.question('q1'))))).toBe(0);
    expect(titles(range(paper(), at(BLOCK.free('open'), 3), whole(BLOCK.lines('l'))))).toBe(1);
    const all = wholeSpan(paper())!;
    expect(titles(spanRange(paper(), all)!)).toBe(2);
  });

  test('goes on by a character, a paragraph or a whole thing, and back', () => {
    let now = span(at(BLOCK.free('a'), 14), at(BLOCK.free('a'), 14));
    const step = (by: 'character' | 'block', direction: 1 | -1) => { now = stepSpan(paper(), now, by, direction); return now.focus; };
    expect(step('character', 1)).toEqual(at(BLOCK.free('a'), 15));
    expect(step('block', 1)).toEqual(at(BLOCK.free('a'), 16));
    expect(step('block', 1)).toEqual(whole(BLOCK.table('t')));
    expect(step('character', 1)).toEqual(whole(BLOCK.image('i')));
    expect(step('block', 1)).toEqual(at(BLOCK.free('b'), 13));
    expect(step('block', 1)).toEqual(at(BLOCK.free('b'), 18));
    expect(step('block', -1)).toEqual(at(BLOCK.free('b'), 14));
    expect(step('block', -1)).toEqual(at(BLOCK.free('b'), 0));
    // Each step lets go of one thing.
    expect(step('block', -1)).toEqual(at(BLOCK.image('i'), 0));
    expect(step('block', -1)).toEqual(at(BLOCK.table('t'), 0));
    expect(step('character', 1)).toEqual(at(BLOCK.table('t'), 1));
    expect(step('character', -1)).toEqual(at(BLOCK.table('t'), 0));
    expect(step('character', -1)).toEqual(at(BLOCK.free('a'), 15));
    // The ends of the paper: no further.
    const end = span(whole(BLOCK.question('q1')), whole(BLOCK.question('q3')));
    expect(stepSpan(paper(), end, 'block', 1)).toEqual(end);
  });

  test('a letter with its accents is one step', () => {
    const own = { ...paper(), freeBlocks: [text('x', ['e\u0301a'])] };
    expect(stepSpan(own, span(at('free:x', 0), at('free:x', 0)), 'character', 1).focus).toEqual(at('free:x', 2));
  });
});

describe('taken away', () => {
  const remove = (anchor: SpanPoint, focus: SpanPoint, typed?: string) => removeSpan(paper(), range(paper(), anchor, focus), typed);

  test('the words left on both sides make one paragraph, the caret between', () => {
    const { paper: next, at: caret } = remove(at(BLOCK.free('a'), 11), at(BLOCK.free('b'), 6));
    expect(read(next).slice(2, 4)).toEqual(['Alpha|Beta epsilon|Zeta', '?q1']);
    expect(caretWords(next, caret)).toBe('Alpha|Beta ^epsilon|Zeta');
  });

  test('whole paragraphs go with their lines', () => {
    const { paper: next, at: caret } = remove(at(BLOCK.free('a'), 6), at(BLOCK.free('b'), 13));
    expect(read(next).slice(2, 4)).toEqual(['Alpha|Zeta', '?q1']);
    expect(caretWords(next, caret)).toBe('Alpha|^Zeta');
  });

  test('a table alone, the texts around it coming together', () => {
    const own = { ...paper(), freeBlocks: [text('a', ['One']), table('t'), text('b', ['Two'])] };
    const { paper: next, at: caret } = removeSpan(own, range(own, whole(BLOCK.table('t')), whole(BLOCK.table('t'))));
    expect(read(next)).toContain('One|Two');
    expect(caretWords(next, caret)).toBe('One|^Two');
  });

  test('a question goes with the words around it, and its sub-question takes its place', () => {
    const { paper: next } = remove(at(BLOCK.free('b'), 13), whole(BLOCK.question('q1')));
    expect(read(next).slice(2, 8)).toEqual(['Alpha|Beta gamma', '[table]', '[image]', 'Delta epsilon', '?q1b', 'Between']);
    // The texts of the place it left go before the next question.
    expect(writingAt(next, 'p1', 'q1b').map((block) => block.id)).toEqual(['a', 't', 'i', 'b']);
  });

  test('across a part: its title stays with what is left of it, else goes', () => {
    expect(read(remove(at(BLOCK.free('c'), 0), whole(BLOCK.question('q3'))).paper)).toEqual(['Opening words', '#First', 'Alpha|Beta gamma', '[table]', '[image]', 'Delta epsilon|Zeta', '?q1', '-q1b']);
    const { paper: next } = remove(at(BLOCK.free('open'), 7), whole(BLOCK.question('q1b')));
    expect(read(next)).toEqual(['Opening', '#First', 'Between', '?q2', 'Closing', '[lines]', '#Second', '?q3']);
  });

  test('everything: a paper with nothing on it, the caret at its start', () => {
    const own = paper();
    const { paper: next, at: caret } = removeSpan(own, spanRange(own, wholeSpan(own)!)!);
    expect(next.parts).toEqual([]);
    expect(next.freeBlocks).toEqual([]);
    expect(next.header).toBe(own.header);
    expect(caret).toEqual({ partId: null, beforeQuestionId: null, start: 0, end: 0 });
  });

  test('typed words take its place, in the paragraph it began in or in one of their own', () => {
    const joined = remove(at(BLOCK.free('a'), 11), at(BLOCK.free('b'), 6), 'x');
    expect(caretWords(joined.paper, joined.at)).toBe('Alpha|Beta x^epsilon|Zeta');
    const own = { ...paper(), freeBlocks: [table('t'), image('i')] };
    const alone = removeSpan(own, range(own, whole(BLOCK.table('t')), whole(BLOCK.image('i'))), 'y');
    expect(caretWords(alone.paper, alone.at)).toBe('y^');
    expect(alone.at.partId).toBe('p1');
  });

  test('the paragraph it began in keeps its points, the others’ go with their words', () => {
    const own: ExamPaper = { ...paper(), freeBlocks: [
      text('a', ['One more'], { layout: [{ index: 0, points: 2 }] }), table('t'), text('b', ['Two more'], { layout: [{ index: 0, points: 3 }] }),
    ] };
    const { paper: next } = removeSpan(own, range(own, at(BLOCK.free('a'), 4), at(BLOCK.free('b'), 4)));
    const [block] = next.freeBlocks as FreeTextBlock[];
    expect(block.paragraphs).toEqual(['One more']);
    expect(block.layout).toEqual([{ index: 0, points: 2 }]);
  });

  test('the formatting of the words left is where they are', () => {
    const own: ExamPaper = { ...paper(), freeBlocks: [text('a', ['One more'], { runs: [{ start: 0, end: 3, bold: true }] }), table('t'), text('b', ['Two more'], { runs: [{ start: 4, end: 8, italic: true }] })] };
    const [block] = removeSpan(own, range(own, at(BLOCK.free('a'), 4), at(BLOCK.free('b'), 4))).paper.freeBlocks as FreeTextBlock[];
    expect(block.runs).toEqual([{ start: 0, end: 3, bold: true }, { start: 4, end: 8, italic: true }]);
  });
});

describe('copied and put somewhere', () => {
  const copy = (anchor: SpanPoint, focus: SpanPoint): SpanContent => copySpan(range(paper(), anchor, focus))!;
  const gap = (partId: string | null, beforeQuestionId: string | null) => ({ partId, beforeQuestionId, start: 0, end: 0 });
  const ids = (of: ExamPaper) => [...of.parts.flatMap((part) => [part.id, ...part.questions.flatMap((item) => [item.id, ...item.choices.map((choice) => choice.id)])]), ...(of.freeBlocks ?? []).map((block) => block.id)];

  test('gives copies, in order, with ids of their own', () => {
    const content = copy(at(BLOCK.free('a'), 11), whole(BLOCK.question('q1b')));
    const result = placed(pasteSpan(paper(), gap('p2', null), content));
    expect(read(result.paper).slice(-8)).toEqual(['#Second', '?q3', 'gamma', '[table]', '[image]', 'Delta epsilon|Zeta', '?q1', '-q1b']);
    expect(new Set(ids(result.paper)).size).toBe(ids(result.paper).length);
  });

  test('cut then put back where it was: the same paper', () => {
    for (const [anchor, focus] of [
      [at(BLOCK.free('a'), 11), at(BLOCK.free('b'), 6)], [at(BLOCK.free('a'), 2), at(BLOCK.free('b'), 18)],
      [at(BLOCK.free('a'), 8), at(BLOCK.free('b'), 3)], [whole(BLOCK.table('t')), whole(BLOCK.image('i'))],
    ] as const) {
      const own = paper();
      const chosen = range(own, anchor, focus);
      const content = copySpan(chosen)!;
      const gone = removeSpan(own, chosen);
      expect(read(placed(pasteSpan(gone.paper, gone.at, content)).paper)).toEqual(read(own));
    }
  });

  test('every selection: a sound paper left, and the same one once put back', () => {
    const own = paper();
    const points = paperUnits(own).flatMap((unit): SpanPoint[] => ('block' in unit && unit.block.kind === 'text'
      ? [...new Set([0, 3, freeValue(unit.block).indexOf('\n'), freeValue(unit.block).indexOf('\n') + 1, freeValue(unit.block).length])].filter((offset) => offset >= 0).map((offset) => at(unit.key, offset))
      : [at(unit.key, 0), at(unit.key, 1)]));
    const wrong: string[] = [];
    points.forEach((anchor, index) => points.slice(index + 1).forEach((focus) => {
      const chosen = range(own, anchor, focus);
      const content = copySpan(chosen);
      if (!content || !spansUnits(chosen)) return;
      const gone = removeSpan(own, chosen);
      const name = `${anchor.key}:${anchor.offset} → ${focus.key}:${focus.offset}`;
      for (const block of gone.paper.freeBlocks ?? []) {
        const part = gone.paper.parts.find((item) => item.id === block.partId);
        if (block.partId ? !part || (block.beforeQuestionId && !part.questions.some((item) => item.id === block.beforeQuestionId)) : block.beforeQuestionId) wrong.push(`${name}: ${block.id} lost`);
      }
      if (gone.at.id && !gone.paper.freeBlocks?.some((block) => block.id === gone.at.id)) wrong.push(`${name}: caret lost`);
      const back = pasteSpan(gone.paper, gone.at, content);
      if (back.outcome !== 'placed') { wrong.push(`${name}: ${back.outcome}`); return; }
      // A sub-question left without its question became one of its own.
      const [was, now] = [read(own), read(back.paper)].map((units) => units.map((unit) => unit.replace(/^-/u, '?')).join(' / '));
      // A title that stays, part of its part being left, keeps its place between the words around it.
      const pieces = spanPieces(chosen);
      const kept = chosen.units.slice(chosen.from.index, chosen.to.index + 1).some((unit) => unit.kind === 'title' && !pieces.some((piece) => piece.unit === unit));
      if (!kept && was !== now) wrong.push(`${name}\n  was ${was}\n  now ${now}`);
    }));
    expect(wrong).toEqual([]);
  });

  test('words cut from a paragraph go on with the ones beside the caret', () => {
    const content = copy(at(BLOCK.free('a'), 11), at(BLOCK.free('b'), 5));
    const result = placed(pasteSpan(paper(), { ...gap('p1', 'q2'), id: 'c', start: 3, end: 3 }, content));
    expect(read(result.paper)).toContain('Betgamma');
    expect(read(result.paper)).toContain('Deltaween');
    expect(caretWords(result.paper, result.at)).toBe('Delta^ween');
  });

  test('a question on the opening begins a part; one between a question and its sub-questions is one of them', () => {
    const content = copy(whole(BLOCK.question('q2')), whole(BLOCK.question('q2')));
    const opening = placed(pasteSpan(paper(), { ...gap(null, null), id: 'open', start: 13, end: 13 }, content)).paper;
    expect(opening.parts).toHaveLength(3);
    expect(read(opening).slice(0, 4)).toEqual(['Opening words', '#', '?q2', '#First']);
    expect(read(placed(pasteSpan(paper(), gap('p1', 'q1b'), content)).paper).slice(6, 9)).toEqual(['?q1', '-q2', '-q1b']);
  });

  test('a sub-question copied alone is a question of its own', () => {
    const content = copy(whole(BLOCK.question('q1b')), whole(BLOCK.question('q1b')));
    expect(read(placed(pasteSpan(paper(), gap('p2', null), content)).paper).at(-1)).toBe('?q1b');
  });

  test('whole parts go after the part of the caret', () => {
    const own = paper();
    const content = copySpan(spanRange(own, wholeSpan(own)!)!)!;
    const result = placed(pasteSpan(own, { ...gap('p1', 'q1'), id: 'a', start: 0, end: 0 }, content)).paper;
    expect(result.parts.map((part) => part.title)).toEqual(['First', 'First', 'Second', 'Second']);
    expect(read(result)[2]).toBe('Opening words|Alpha|Beta gamma');
  });

  test('in a table’s cell, or on a picture: after it', () => {
    const content = copy(whole(BLOCK.image('i')), whole(BLOCK.image('i')));
    const own = { ...paper(), freeBlocks: [table('t'), text('b', ['After'])] };
    expect(read(placed(pasteSpan(own, { ...gap('p1', null), id: 't:0:1', start: 1, end: 1 }, content)).paper).slice(4, 7)).toEqual(['[table]', '[image]', 'After']);
  });

  test('is refused whole past what a paper holds, or where the caret’s place is gone', () => {
    const picture = copy(whole(BLOCK.image('i')), whole(BLOCK.image('i')));
    const full = { ...paper(), freeBlocks: Array.from({ length: EXAM_PAPER_LIMITS.images }, (_, index) => image(`i${index}`)) };
    expect(pasteSpan(full, gap('p1', null), picture).outcome).toBe('pictures');
    const asked = copy(whole(BLOCK.question('q2')), whole(BLOCK.question('q2')));
    const many = { ...paper(), freeBlocks: [], parts: [{ ...createPart(), id: 'p1', questions: Array.from({ length: EXAM_PAPER_LIMITS.questions }, (_, index) => question(`n${index}`)) }] };
    expect(pasteSpan(many, gap('p1', null), asked).outcome).toBe('limit');
    expect(pasteSpan(paper(), gap('gone', null), asked).outcome).toBe('caret');
    expect(pasteSpan(paper(), gap('p1', 'gone'), asked).outcome).toBe('caret');
  });
});

describe('formatted', () => {
  const chosen = (of: ExamPaper) => range(of, at(BLOCK.free('a'), 11), at(BLOCK.free('b'), 5));

  test('words and table cells together, on for all then off for all', () => {
    const own = paper();
    const bold = formatSpan(own, chosen(own), { toggle: 'bold' });
    const block = (of: ExamPaper, id: string) => of.freeBlocks!.find((item) => item.id === id)!;
    expect((block(bold, 'a') as FreeTextBlock).runs).toEqual([{ start: 11, end: 16, bold: true }]);
    expect((block(bold, 'b') as FreeTextBlock).runs).toEqual([{ start: 0, end: 5, bold: true }]);
    expect(JSON.stringify(block(bold, 't'))).toContain('"bold":true');
    expect(block(bold, 'i')).toBe(block(own, 'i'));
    expect(spanState(chosen(bold)).style.bold).toBe(true);
    const plain = formatSpan(bold, chosen(bold), { toggle: 'bold' });
    expect(spanState(chosen(plain)).style.bold).toBeUndefined();
  });

  test('bold for some only becomes bold for all', () => {
    const own = paper();
    const some = { ...own, freeBlocks: own.freeBlocks!.map((block) => (block.id === 'a' ? { ...block, runs: [{ start: 0, end: 16, bold: true }] } as FreeTextBlock : block)) };
    expect(spanState(chosen(some)).style.bold).toBeUndefined();
    expect(spanState(chosen(formatSpan(some, chosen(some), { toggle: 'bold' }))).style.bold).toBe(true);
  });

  test('paragraph settings reach the paragraphs it touches; points never', () => {
    const own = paper();
    const centred = formatSpan(own, chosen(own), { paragraph: { align: 'center' } });
    expect((centred.freeBlocks!.find((item) => item.id === 'a') as FreeTextBlock).layout).toEqual([{ index: 1, align: 'center' }]);
    expect((centred.freeBlocks!.find((item) => item.id === 'b') as FreeTextBlock).layout).toEqual([{ index: 0, align: 'center' }]);
    expect(formatSpan(own, chosen(own), { points: 2 })).toBe(own);
  });
});

describe('places', () => {
  test('the caret as a place and back', () => {
    const own = paper();
    expect(pointOf(own, { partId: 'p1', beforeQuestionId: 'q1', id: 'a', start: 4, end: 4 })).toEqual(at(BLOCK.free('a'), 4));
    expect(pointOf(own, { partId: 'p1', beforeQuestionId: 'q1', id: 't:0:1', start: 0, end: 0 })).toEqual(whole(BLOCK.table('t')));
    expect(pointOf(own, { partId: 'p1', beforeQuestionId: 'q1b', start: 0, end: 0 })).toEqual(at(BLOCK.question('q1b'), 0));
    expect(pointOf(own, { partId: 'p2', beforeQuestionId: null, start: 0, end: 0 })).toEqual(at(BLOCK.question('q3'), 1));
    expect(caretAt(own, { index: 6, offset: 0 })).toMatchObject({ id: 'b', start: 18 });
    expect(caretAt(own, { index: 13, offset: 1 })).toEqual({ partId: 'p2', beforeQuestionId: null, start: 0, end: 0 });
  });

  test('for the bank: what is chosen in the part it begins in', () => {
    const own = paper();
    expect(spanReuse(range(own, at(BLOCK.free('a'), 8), whole(BLOCK.question('q3'))))).toEqual({ partId: 'p1', keys: ['a:1', 't', 'i', 'b:0', 'b:1', 'q1', 'q1b', 'c:0', 'q2', 'd:0', 'l'] });
  });
});
