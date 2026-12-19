import { describe, expect, it } from 'bun:test';
import type { FreeTextBlock } from '@sms/contracts';
import {
  addBrackets, addStructure, addWords, equationAt, equationProblem, eraseBefore, placeEquation, readEquation, typeWords, writeEquation,
  type EquationPath, type EquationRow, type EquationState,
} from '@/features/Exams/paper/config/equation';

const start = (text = ''): EquationState => {
  const row = readEquation(text);
  const end = (row.at(-1) as string).length;
  return { row, at: { path: [row.length - 1], start: end, end } };
};
const wordsAt = (row: EquationRow, path: EquationPath): string => (path.length < 2 ? row[path[0]] as string
  : wordsAt((row[path[0]] as Exclude<EquationRow[number], string>).slots[path[1]], path.slice(2)));
/** Typed one key after another, as the keyboard does: « ← » erases, « → » goes out to the words after the structure. */
const type = (state: EquationState, keys: string) => [...keys].reduce((now, key) => {
  const { path, start, end } = now.at;
  const words = wordsAt(now.row, path);
  if (key === '→') return { ...now, at: { path: [...path.slice(0, -3), path.at(-3)! + 1], start: 0, end: 0 } };
  if (key === '←') return start ? typeWords(now, words.slice(0, start - 1) + words.slice(end), start - 1) : eraseBefore(now) ?? now;
  return typeWords(now, words.slice(0, start) + key + words.slice(end), start + 1);
}, state);
const written = (state: EquationState) => writeEquation(state.row);

describe('an equation read and written', () => {
  it('gives back what it read, one structure inside another', () => {
    for (const text of ['3/4 + 1/2 = ____', '(x+1)/(x−1)', 'x^2', '10^−3', 'u_(n+1) = 2u_n', '√((x+1)/2)', '2 1/3', 'x_1^2', '∛27', '((x+1)/2)^2', '٣/٤ + ١/٢']) {
      const row = readEquation(text);
      expect(writeEquation(row)).toBe(text);
      expect(equationProblem(row)).toBeNull();
    }
  });

  it('keeps two pieces apart where written together they would change', () => {
    const whole = type(addStructure(start('2'), 'fraction'), '1');
    expect(written(type({ ...whole, at: { path: [1, 1, 0], start: 0, end: 0 } }, '3'))).toBe('2 1/3');
    expect(written(type(start('x'), '^1.5→2'))).toBe('x^1.5 2');
    // Raised characters, typed or imported before, become powers to edit.
    expect(writeEquation(readEquation('x² + 10⁻³'))).toBe('x^2 + 10^−3');
  });

  it('says what it cannot put on the paper', () => {
    expect(equationProblem(start().row)).toBe('empty');
    expect(equationProblem(type(start(), '3/').row)).toBe('empty');
    expect(equationProblem(type(start(), '(x/2').row)).toBeNull();
    expect(equationProblem(type(addStructure(start(), 'fraction'), '(x').row)).toBe('empty');
    expect(equationProblem(type(addStructure(start(), 'root'), '(x').row)).toBe('unclear');
  });
});

describe('an equation typed', () => {
  it('makes a fraction of what stands before the bar, its brackets taken off', () => {
    expect(written(type(start(), '1+3/4'))).toBe('1+3/4');
    expect(written(type(start(), '(x+1)/2'))).toBe('(x+1)/2');
    expect(written(type(start(), '2x/3'))).toBe('(2x)/3');
    expect(written(type(start(), '(a)(b)/3'))).toBe('((a)(b))/3');
    expect(written(type(start(), 'x^2→/3'))).toBe('(x^2)/3');
    expect(type(start(), '3/').at).toEqual({ path: [1, 1, 0], start: 0, end: 0 });
    expect(type(start(), '/').at).toEqual({ path: [1, 0, 0], start: 0, end: 0 });
  });

  it('raises, lowers and roots, and leaves the room for an answer alone', () => {
    expect(written(type(start(), 'u_n→+x^2'))).toBe('u_n+x^2');
    expect(written(type(start(), '√16→=____'))).toBe('√16=____');
    expect(written(type(start(), '5 = ____'))).toBe('5 = ____');
  });

  it('puts what is selected in the structure, and reads mathematics pasted whole', () => {
    const { row } = start('x+1');
    expect(written(addStructure({ row, at: { path: [0], start: 0, end: 3 } }, 'fraction'))).toBe('(x+1)/()');
    expect(written(addStructure({ row, at: { path: [0], start: 0, end: 3 } }, 'root', '∛'))).toBe('∛(x+1)');
    expect(written(addBrackets({ row, at: { path: [0], start: 2, end: 3 } }))).toBe('x+(1)');
    const pasted = addWords(start('A = '), '3/4 + x²');
    expect(written(pasted)).toBe('A = 3/4 + x^2');
    expect(wordsAt(pasted.row, pasted.at.path)).toBe('');
  });

  it('erases an empty structure, and goes into a filled one', () => {
    expect(written(type(start('x'), '^←'))).toBe('x');
    expect(written(type(start(), '3/←'))).toBe('3/()');
    expect(written(type(start(), '3/←←←'))).toBe('');
    expect(eraseBefore(start())).toBeNull();
  });
});

describe('an equation on the paper', () => {
  const block = (paragraph: string, rest: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: [paragraph], ...rest });
  const at = (offset: number, end = offset) => ({ start: offset, end });

  it('finds the one the caret is in, on its own line', () => {
    const value = 'Bonjour\nاحسب (x+1)/(2) + x^2 = ؟\nFin';
    const found = equationAt(value, at(value.indexOf('2)')));
    expect(found.text).toBe('(x+1)/(2) + x^2 =');
    expect(value.slice(found.start, found.end)).toBe(found.text);
    expect(equationAt(value, at(2))).toEqual({ start: 2, end: 2, text: '' });
    expect(equationAt('Soit x ici', at(5, 6)).text).toBe('x');
    // On an empty first line, not the equation of the next one.
    expect(equationAt('\nx = 3/4', at(0))).toEqual({ start: 0, end: 0, text: '' });
  });

  it('changes a denominator and an exponent of an Arabic instruction, and nothing else', () => {
    const line = 'احسب (x+1)/2 + x^2 ثم علّل';
    const written = block(line, { runs: [{ start: 0, end: 4, bold: true }, { start: 6, end: 9, color: 'c00000' }], layout: [{ index: 0, points: 2, direction: 'rtl' }] });
    const found = equationAt(line, at(8));
    const { block: next, caret } = placeEquation(written, found, '(x+1)/5 + x^(n+3)');
    expect(next.paragraphs).toEqual(['احسب (x+1)/5 + x^(n+3) ثم علّل']);
    expect(next.runs).toEqual(written.runs!);
    expect(next.layout).toEqual(written.layout!);
    expect(next.paragraphs[0].slice(0, caret)).toBe('احسب (x+1)/5 + x^(n+3)');
  });

  it('sets a new one apart from the words on its sides', () => {
    expect(placeEquation(block('Calcule.'), { ...at(7), text: '' }, '3/4').block.paragraphs).toEqual(['Calcule 3/4.']);
    expect(placeEquation(block('Calcule puis'), { ...at(8), text: '' }, '3/4').block.paragraphs).toEqual(['Calcule 3/4 puis']);
    expect(placeEquation(block('2'), { ...at(1), text: '' }, '1/3').block.paragraphs).toEqual(['2 1/3']);
    expect(placeEquation(block(''), { ...at(0), text: '' }, 'x^2')).toMatchObject({ block: { paragraphs: ['x^2'] }, caret: 3 });
  });
});
