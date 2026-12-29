import { describe, expect, it } from 'bun:test';
import { createQuestion, printOrder } from '@/features/Exams/paper/config/examPaperModel';
import { matchSeed, movePair, moveSentence, moveTableRow, pairBeside, printedMoved, together, withCell, withSentence } from '@/features/Exams/paper/config/paperEdits';
import { withLooksMoved } from '@/features/Exams/paper/config/questionLooks';

const pairs = (...list: [string, string][]) => list.map(([left, right], at) => ({ id: 'abcdef'[at], left, right }));
const ids = (question: { pairs: { id: string }[] }) => question.pairs.map(({ id }) => id).join('');

describe('a row moved', () => {
  it('takes its answer with it, and stays at the ends', () => {
    const truth = createQuestion('true_false', { pairs: pairs(['Un', 'true'], ['Deux', 'false'], ['Trois', 'true']) });
    const moved = movePair('b', -1)(truth);
    expect(moved.pairs.map(({ left, right }) => `${left} ${right}`)).toEqual(['Deux false', 'Un true', 'Trois true']);
    expect(movePair('a', -1)(truth)).toBe(truth);
    expect(movePair('c', 1)(truth)).toBe(truth);
    expect(movePair('zz', 1)(truth)).toBe(truth);
  });

  it('never puts another row in the place of a worked example, whose answer is printed', () => {
    const turned = createQuestion('transform', { example: true, pairs: pairs(['un', 'des'], ['le', 'les'], ['mon', 'mes']) });
    expect(pairBeside(turned, 'a', 1)).toBeNull();
    expect(pairBeside(turned, 'b', -1)).toBeNull();
    expect(ids(movePair('b', 1)(turned))).toBe('acb');
    expect(ids(movePair('b', -1)({ ...turned, example: false }))).toBe('bac');
  });

  it('leaves a problem’s answer boxes where they stand', () => {
    const [one, two] = pairs(['Combien ?', '3'], ['Que reste-t-il ?', '2']);
    const box = (id: string, lines: number) => ({ id, left: '', right: '', box: true as const, lines });
    const problem = createQuestion('problem', { pairs: [one, box('x', 2), two, box('y', 5)] });
    expect(ids(movePair('a', 1)(problem))).toBe('bxay');
    expect(ids(movePair('b', -1)(problem))).toBe('bxay');
    expect(movePair('x', 1)(problem)).toBe(problem);
    expect(movePair('b', 1)(problem)).toBe(problem);
  });

  it('leaves the second column of the copy as it was, unless every word would stand beside its own', () => {
    const matching = createQuestion('matching', { pairs: pairs(['chat', 'miaule'], ['chien', 'aboie'], ['coq', 'chante']), order: [2, 0, 1] });
    const said = (question: typeof matching) => printOrder(question, matchSeed(question), question.pairs.length).map((at) => question.pairs[at].right);
    const moved = movePair('a', 1)(matching);
    expect(ids(moved)).toBe('bac');
    expect(said(moved)).toEqual(said(matching));
    // Mixed by the paper itself, from the question's id: the same, written down; mixed again where the row would print every answer beside its own.
    const { order: _none, ...own } = matching;
    const kept = Array.from({ length: 40 }, (_, at) => {
      const question = { ...own, id: `match${at}` };
      const next = movePair('b', 1)(question);
      const solved = said(question).join() === next.pairs.map(({ right }) => right).join();
      if (solved) expect(next.order).toBeUndefined();
      else expect(said(next)).toEqual(said(question));
      expect(said(next)).not.toEqual(next.pairs.map(({ right }) => right));
      return !solved;
    });
    expect(new Set(kept).size).toBe(2);
    const two = createQuestion('matching', { pairs: pairs(['chat', 'miaule'], ['chien', 'aboie']), order: [1, 0] });
    const crossed = movePair('a', 1)(two);
    expect(crossed.order).toBeUndefined();
    expect(said(crossed)).toEqual(['miaule', 'aboie']);
    expect(crossed.pairs.map(({ right }) => right)).toEqual(['aboie', 'miaule']);
  });

  it('changes the right order of the sentences on the key, and only their printed order on the copy', () => {
    const order = createQuestion('reorder', { sentences: ['Un.', 'Deux.', 'Trois.'], order: [2, 0, 1] });
    const printed = (question: typeof order) => printOrder(question, question.id, 3).map((at) => question.sentences[at]);
    const moved = moveSentence(0, 1)(order);
    expect(moved.sentences).toEqual(['Deux.', 'Un.', 'Trois.']);
    expect(printed(moved)).toEqual(printed(order));
    expect(printedMoved(order, order.id, 3, 0, 1)).toEqual([0, 2, 1]);
    expect(printedMoved(order, order.id, 3, 0, -1)).toBeNull();
    // Every sentence in its right place would be the answer.
    expect(printedMoved({ order: [1, 0, 2] }, order.id, 3, 0, 1)).toBeNull();
  });

  it('takes the look of its words with it, and what was typed in it', () => {
    const red = [{ start: 0, end: 4, color: 'cc0000' }];
    const order = createQuestion('reorder', { sentences: ['Un.', 'Deux.', 'Trois.'], order: [2, 0, 1], looks: [{ at: 'sentence:1', runs: red }] });
    expect(withLooksMoved(order, moveSentence(1, 1)(order)).looks).toEqual([{ at: 'sentence:2', runs: red }]);
    expect(withLooksMoved(order, together(withSentence(1, 'Deux ici.'), moveSentence(1, -1))(order)).looks).toEqual([{ at: 'sentence:0', runs: [{ ...red[0], end: 8 }] }]);
    const table = createQuestion('table', { table: { columns: ['A', 'B'], rows: [['a', '{b}'], ['cinq', 'd']] }, looks: [{ at: 'cell:1:0', runs: red }] });
    const up = together(withCell(1, 0, 'cinq'), moveTableRow(1, -1))(table);
    expect(up.table.rows).toEqual([['cinq', 'd'], ['a', '{b}']]);
    expect(withLooksMoved(table, up).looks).toEqual([{ at: 'cell:0:0', runs: red }]);
    expect(moveTableRow(1, 1)(table)).toBe(table);
  });
});
