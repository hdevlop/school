import { describe, expect, it } from 'bun:test';
import { SPELLCHECK_LIMITS } from '@sms/contracts';
import { batchMatches, spellcheckBatches, spellcheckIssue } from '../../src/modules/exams/ExamSpellcheckService';
import { examSpellcheckDto } from '../../src/modules/exams/ExamSpellcheckDto';

describe('spellcheckBatches', () => {
  it('joins texts of one language by blank lines and keeps where each starts', () => {
    const [batch] = spellcheckBatches([{ language: 'fr', text: 'Les enfant' }, { language: 'fr', text: 'a l’ecole' }]);
    expect(batch.text).toBe('Les enfant\n\na l’ecole');
    expect(batch.entries).toEqual([{ index: 0, start: 0, length: 10 }, { index: 1, start: 12, length: 9 }]);
  });

  it('sends each language apart and leaves blank texts out', () => {
    const batches = spellcheckBatches([
      { language: 'fr', text: 'Bonjour' },
      { language: 'ar', text: 'مرحبا' },
      { language: 'fr', text: '   ' },
      { language: 'fr', text: 'Merci' },
    ]);
    expect(batches.map((batch) => [batch.language, batch.entries.map((entry) => entry.index)])).toEqual([['fr', [0, 3]], ['ar', [1]]]);
  });

  it('starts a new request past the size limit, never cutting a text', () => {
    const batches = spellcheckBatches([{ language: 'fr', text: 'a'.repeat(6) }, { language: 'fr', text: 'b'.repeat(6) }, { language: 'fr', text: 'c'.repeat(20) }], 15);
    expect(batches.map((batch) => batch.text)).toEqual(['aaaaaa\n\nbbbbbb', 'c'.repeat(20)]);
  });
});

describe('batchMatches', () => {
  const [batch] = spellcheckBatches([{ language: 'fr', text: 'Les enfant' }, { language: 'fr', text: 'a l’ecole' }]);

  it('places each finding in the text it falls in, with its first suggestions', () => {
    const matches = batchMatches(batch, [
      { offset: 0, length: 10, message: 'accord', replacements: [{ value: 'Les enfants' }], rule: { issueType: 'grammar' } },
      { offset: 16, length: 5, message: 'faute', replacements: 'abcdefg'.split('').map((value) => ({ value })), rule: { issueType: 'misspelling' } },
    ]);
    expect(matches).toEqual([
      { index: 0, offset: 0, length: 10, issue: 'grammar', message: 'accord', replacements: ['Les enfants'] },
      { index: 1, offset: 4, length: 5, issue: 'spelling', message: 'faute', replacements: ['a', 'b', 'c', 'd', 'e'] },
    ]);
    expect(matches[1].replacements).toHaveLength(SPELLCHECK_LIMITS.replacements);
  });

  it('drops a finding across two texts, in the separator, or that is style advice', () => {
    expect(batchMatches(batch, [
      { offset: 8, length: 6, message: 'across', rule: { issueType: 'grammar' } },
      { offset: 10, length: 2, message: 'separator', rule: { issueType: 'whitespace' } },
      { offset: 0, length: 3, message: 'style', rule: { issueType: 'style' } },
    ])).toEqual([]);
  });
});

describe('spellcheckIssue', () => {
  it('sorts LanguageTool’s issue types into spelling, grammar and typography', () => {
    expect(spellcheckIssue('misspelling')).toBe('spelling');
    expect(spellcheckIssue('grammar')).toBe('grammar');
    expect(spellcheckIssue('duplication')).toBe('grammar');
    expect(spellcheckIssue(undefined)).toBe('grammar');
    expect(spellcheckIssue('typographical')).toBe('typography');
    expect(spellcheckIssue('whitespace')).toBe('typography');
    expect(spellcheckIssue('style')).toBeNull();
    expect(spellcheckIssue('locale-violation')).toBeNull();
  });
});

describe('examSpellcheckDto', () => {
  it('accepts texts in the three languages', () => {
    expect(examSpellcheckDto.safeParse({ texts: [{ language: 'fr', text: 'Bonjour' }, { language: 'ar', text: 'مرحبا' }, { language: 'en', text: 'Hello' }] }).success).toBe(true);
  });

  it('refuses another language, an extra field, a text too long or too much text', () => {
    expect(examSpellcheckDto.safeParse({ texts: [{ language: 'de', text: 'Hallo' }] }).success).toBe(false);
    expect(examSpellcheckDto.safeParse({ texts: [{ language: 'fr', text: 'a', extra: 1 }] }).success).toBe(false);
    expect(examSpellcheckDto.safeParse({ texts: [{ language: 'fr', text: 'a'.repeat(SPELLCHECK_LIMITS.text + 1) }] }).success).toBe(false);
    const many = Array.from({ length: Math.ceil(SPELLCHECK_LIMITS.total / SPELLCHECK_LIMITS.text) + 1 }, () => ({ language: 'fr', text: 'a'.repeat(SPELLCHECK_LIMITS.text) }));
    expect(examSpellcheckDto.safeParse({ texts: many }).success).toBe(false);
  });
});
