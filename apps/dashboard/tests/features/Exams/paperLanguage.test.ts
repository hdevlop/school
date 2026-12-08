import { describe, expect, it, test } from 'bun:test';
import { createPart, createQuestion, partLanguage, questionLanguage, textLanguage, typedDirection } from '@/features/Exams/paper/config/examPaperModel';

// A mixed paper: each part and question prints in the language it is written in.
describe('textLanguage', () => {
  it('reads the language from the letters, the fallback when there are none', () => {
    expect(textLanguage('أحسب محيط المربع.', 'fr')).toBe('ar');
    expect(textLanguage('Calcule le périmètre du carré.', 'ar')).toBe('fr');
    expect(textLanguage('345 + 27 = ……', 'ar')).toBe('ar');
    expect(textLanguage('', 'fr')).toBe('fr');
    // An Arabic sentence quoting a French word stays Arabic.
    expect(textLanguage('ترجم كلمة maison إلى العربية', 'fr')).toBe('ar');
  });
});

describe('questionLanguage', () => {
  it('follows the instruction, then the answers, then the part', () => {
    const arabic = { ...createQuestion('true_false'), prompt: 'أجب بصحيح أو خطأ' };
    expect(questionLanguage(arabic, 'fr')).toBe('ar');
    const formula = { ...createQuestion('mcq'), prompt: '12 × 4 = ?', choices: [{ id: 'a', text: 'quarante-huit' }, { id: 'b', text: '48' }] };
    expect(questionLanguage(formula, 'ar')).toBe('fr');
    expect(questionLanguage({ ...createQuestion('operations'), prompt: '345 + 27' }, 'ar')).toBe('ar');
  });
});

describe('partLanguage', () => {
  it('follows its title, else its questions, else the paper', () => {
    expect(partLanguage({ ...createPart(), title: 'ثانيا: الشكل' }, 'fr')).toBe('ar');
    const untitled = { ...createPart(), title: '', questions: [{ ...createQuestion('short_answer'), prompt: 'Lis le texte.' }] };
    expect(partLanguage(untitled, 'ar')).toBe('fr');
    expect(partLanguage({ ...createPart(), title: '' }, 'ar')).toBe('ar');
  });
});

describe('typedDirection', () => {
  test('Arabic text keeps a new empty line on the right', () => {
    expect(typedDirection('اختر عنوانا مناسبا للنص.\n')).toBe('rtl');
  });
  test('French text types left to right, a French word in Arabic does not flip it', () => {
    expect(typedDirection('Complète la phrase')).toBe('ltr');
    expect(typedDirection('اكتب الكلمة bonjour في الفراغ')).toBe('rtl');
  });
  test('no letters yet leaves it to the browser', () => {
    expect(typedDirection('')).toBe('auto');
    expect(typedDirection('3/4 = 0,75')).toBe('auto');
  });
});
