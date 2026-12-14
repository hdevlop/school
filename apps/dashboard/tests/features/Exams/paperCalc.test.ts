import { describe, expect, it } from 'bun:test';
import { createQuestion, newPaperId, questionIssues } from '@/features/Exams/paper/config/examPaperModel';
import { MATH_TEMPLATES } from '@/features/Exams/paper/config/mathTemplates';
import {
  correctedKey, hasWrongResult, keyStatus, operationChecks, printedSigns, promptCalculations, readCalculation, resultStatus, resultText, typedMatches,
} from '@/features/Exams/paper/config/paperCalc';

const result = (calculation: string, remainder = 'reste') => {
  const read = readCalculation(calculation);
  return read && resultText(read, remainder);
};

describe('the answer key works out a calculation exactly', () => {
  it('gives the provincial papers’ results: decimals with a comma, fractions in lowest terms', () => {
    expect(result('345 – (24,56 + 7,298)')).toBe('313,142');
    expect(result('483 × 7,09')).toBe('3424,47');
    expect(result('87,522 ÷ 174')).toBe('0,503');
    expect(result('(1 – 3/4) : (2/3 + 5/6) =')).toBe('1/6');
    expect(result('[7/3 - 5/6] x 3/8')).toBe('9/16');
    expect(result('75 000 × 6/100')).toBe('4500');
    expect(result('25 × 8 × 2,5 = ……')).toBe('500');
  });

  it('reads the bar before × and ÷, as the paper stacks it, and the usual order otherwise', () => {
    expect(result('1/4 : 3/2')).toBe('1/6');
    expect(result('6 : 3/2')).toBe('4');
    expect(result('2 + 3 × 4')).toBe('14');
    expect(result('(2 + 3) × 4')).toBe('20');
    expect(result('20 % × 150')).toBe('30');
  });

  it('groups a long result by three, and reads « 75 000 » as one number', () => {
    expect(result('12 000 + 49,9')).toBe('12 049,9');
    expect(result('1 000 000 - 1')).toBe('999 999');
  });

  it('gives a whole division its quotient and remainder, in the paper’s word', () => {
    expect(result('437 ÷ 12')).toBe('36 (reste 5)');
    expect(result('437 : 12', 'الباقي')).toBe('36 (الباقي 5)');
    expect(result('438 ÷ 12')).toBe('36,5');
    expect(result('7,5 ÷ 3,3')).toBeNull();
    expect(result('1/3 + 2,5')).toBe('17/6');
  });

  it('is no calculation for a lone number, a sentence, an answered one or a division by zero', () => {
    for (const text of ['3424,47', 'Calcule 3 + 4', '3 + 4 = 7', '5 ÷ 0', '272,6 kg 436 q = ____ t', '3 +', '(2 + 3', '']) {
      expect(readCalculation(text)).toBeNull();
    }
  });
});

describe('the answer key checks a typed result', () => {
  const calculation = (text: string) => readCalculation(text)!;

  it('reads the result after its working and leaves its unit out', () => {
    expect(typedMatches(calculation('(1 – 3/4) : (2/3 + 5/6)'), '1/4 : 3/2 = 1/6')).toBe(true);
    expect(typedMatches(calculation('(1 – 3/4) : (2/3 + 5/6)'), '2/12')).toBe(true);
    expect(typedMatches(calculation('(1 – 3/4) : (2/3 + 5/6)'), '1/4 : 3/2 = 1/5')).toBe(false);
    expect(typedMatches(calculation('75 000 × 6/100'), '4 500 dh')).toBe(true);
    expect(typedMatches(calculation('483 × 7,09'), '3424.47')).toBe(true);
    expect(typedMatches(calculation('483 × 7,09'), '3424,7')).toBe(false);
  });

  it('takes a result without an exact decimal cut or rounded, and a division’s quotient and remainder', () => {
    expect(typedMatches(calculation('7 ÷ 3'), '2,33')).toBe(true);
    expect(typedMatches(calculation('2 ÷ 3'), '0,67')).toBe(true);
    expect(typedMatches(calculation('2 ÷ 3'), '0,6')).toBe(true);
    expect(typedMatches(calculation('2 ÷ 3'), '0,7')).toBe(true);
    expect(typedMatches(calculation('2 ÷ 3'), '0,8')).toBe(false);
    expect(typedMatches(calculation('437 ÷ 12'), 'q = 36 ; r = 5')).toBe(true);
    expect(typedMatches(calculation('437 ÷ 12'), '36 (reste 5)')).toBe(true);
    expect(typedMatches(calculation('437 ÷ 12'), '437 ÷ 12 = 36 r 5')).toBe(true);
    expect(typedMatches(calculation('437 ÷ 12'), '36 reste 4')).toBe(false);
    expect(typedMatches(calculation('437 ÷ 12'), '36')).toBe(true);
    // An exact result is not rounded: 0,5 for 0,503 is a mistake.
    expect(typedMatches(calculation('87,522 ÷ 174'), '0,5')).toBe(false);
  });

  it('says nothing of words it cannot read', () => {
    expect(typedMatches(calculation('3 + 4'), 'sept')).toBeNull();
    expect(resultStatus(calculation('3 + 4'), '  ')).toBe('empty');
    expect(resultStatus(null, '7')).toBe('unknown');
  });
});

describe('a question’s calculations and its key', () => {
  it('finds the calculation lines of a question’s text, not its instruction', () => {
    const calculations = promptCalculations('Calcule et simplifie si possible :\na) 3/4 + 1/2 =\nb) (5/2 − 7/6) ÷ 2 =');
    expect(calculations.map((calculation) => resultText(calculation, 'reste'))).toEqual(['5/4', '2/3']);
    expect(promptCalculations('أحسب ثم اختزل إن أمكن:\n(1 – 3/4) : (2/3 + 5/6) =')).toHaveLength(1);
    expect(promptCalculations('Un terrain mesure 56 m sur 32 m.')).toEqual([]);
  });

  it('checks each result of the key in order, and only when it gives one per calculation', () => {
    const calculations = promptCalculations('a) 3/4 + 1/2 =\nb) 1 - 1/3 =');
    expect(keyStatus(calculations, '5/4 ; 2/3')).toBe('match');
    expect(keyStatus(calculations, '5/4 ; 1/3')).toBe('mismatch');
    expect(keyStatus(calculations, '5/4')).toBe('unknown');
    expect(keyStatus(calculations, '')).toBe('empty');
  });

  it('corrects a key’s results and keeps its working, units and separators', () => {
    expect(correctedKey('1/4 : 3/2 = 1/5', ['1/6'])).toBe('1/4 : 3/2 = 1/6');
    expect(correctedKey('75 000 × 6/100 = 4 600 dh', ['4500'])).toBe('75 000 × 6/100 = 4500 dh');
    expect(correctedKey('5/4 ؛ 1/3', ['5/4', '2/3'])).toBe('5/4 ؛ 2/3');
    expect(correctedKey('je ne sais pas', ['5/4', '2/3'])).toBe('5/4 ; 2/3');
  });

  it('marks an operation, or a calculation in the text, whose key is wrong', () => {
    const pairs = (rows: Array<[string, string]>) => rows.map(([left, right]) => ({ id: newPaperId(), left, right }));
    const operations = createQuestion('operations', { prompt: 'Pose et effectue :', points: 3, pairs: pairs([['483 × 7,09', '3424,47'], ['87,522 ÷ 174', '0,53'], ['12 + 5', '']]) });
    expect(operationChecks(operations).map((check) => check.status)).toEqual(['match', 'mismatch', 'empty']);
    expect(questionIssues(operations)).toContain('result');
    const short = createQuestion('short_answer', { prompt: 'Calcule :\n(1 – 3/4) : (2/3 + 5/6) =', points: 2, expected: '1/4 : 3/2 = 1/6' });
    expect(hasWrongResult(short)).toBe(false);
    expect(questionIssues({ ...short, expected: '1/4 : 3/2 = 1/5' })).toContain('result');
  });

  it('finds every key of the CE6 templates right', () => {
    for (const template of Object.values(MATH_TEMPLATES)) {
      for (const question of template().parts.flatMap((part) => part.questions)) expect(hasWrongResult(question)).toBe(false);
    }
  });
});

describe('the signs the paper prints', () => {
  it('prints a keyboard’s x and * between numbers as ×, and - as − in an operation', () => {
    expect(printedSigns('483 x 7,09')).toBe('483 × 7,09');
    expect(printedSigns('(2 + 3)*4')).toBe('(2 + 3)×4');
    expect(printedSigns('345 - 24', true)).toBe('345 − 24');
    expect(printedSigns('345 - 24')).toBe('345 - 24');
    for (const text of ['x + 3 = 7', 'max 4', 'le 2021-06-12']) expect(printedSigns(text)).toBe(text);
  });
});
