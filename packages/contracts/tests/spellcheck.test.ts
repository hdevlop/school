import { describe, expect, it } from 'bun:test';
import { SPELLCHECK_ISSUE_VALUES, SPELLCHECK_LANGUAGE_VALUES, spellcheckLanguage } from '../src/spellcheck';

describe('spellcheck values', () => {
  it('checks French, Arabic and English, and names three kinds of finding', () => {
    expect(SPELLCHECK_LANGUAGE_VALUES).toEqual(['fr', 'ar', 'en']);
    expect(SPELLCHECK_ISSUE_VALUES).toEqual(['spelling', 'grammar', 'typography']);
  });
});

describe('spellcheckLanguage', () => {
  it('reads Arabic letters as Arabic and anything else as the paper’s Latin language', () => {
    expect(spellcheckLanguage('ذهب الولد إلى المدرسة')).toBe('ar');
    expect(spellcheckLanguage('Les enfants vont à l’école.')).toBe('fr');
    expect(spellcheckLanguage('The children go to school.', 'en')).toBe('en');
  });

  it('follows the letters that outnumber the others in a mixed text', () => {
    expect(spellcheckLanguage('Complète avec : كتاب')).toBe('fr');
    expect(spellcheckLanguage('اقرأ النص ثم أجب عن الأسئلة (CE6)')).toBe('ar');
  });

  it('checks numbers and punctuation alone in the Latin language', () => {
    expect(spellcheckLanguage('345 + 27 = ……')).toBe('fr');
  });
});
