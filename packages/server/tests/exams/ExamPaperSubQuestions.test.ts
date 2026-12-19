import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readImportedPaper } from '../../src/modules/exams/examPaperImport';

// A question as the model answers it: every field, the unused ones empty.
const question = (change: Record<string, unknown> = {}) => ({ type: 'short_answer', instruction: 'Pourquoi ?', points: 0, check: '', lines: [], answerLines: 2, ...change });
const read = (...questions: Record<string, unknown>[]) => readImportedPaper({ parts: [{ title: '', questions }] }).parts[0].questions;

describe('a numbered question read as its lettered sub-questions', () => {
  it('becomes a head with the instruction and sub-questions without their letters', () => {
    const questions = read(
      question({ instruction: 'Observe l’image.', lines: ['a) Combien de pommes vois-tu ?'], points: 1 }),
      question({ instruction: 'b) Quelle est leur couleur ?', points: 1 }),
      question({ instruction: 'c) Pourquoi tombent-elles ?', points: 2 }),
    );
    expect(questions.map((q) => [q.prompt, q.points, q.sub ?? false])).toEqual([
      ['Observe l’image.', 0, false],
      ['Combien de pommes vois-tu ?', 1, true],
      ['Quelle est leur couleur ?', 1, true],
      ['Pourquoi tombent-elles ?', 2, true],
    ]);
    // The head is an instruction alone: no answer lines of its own.
    expect(questions[0]).toMatchObject({ type: 'short_answer', lines: 0 });
  });

  it('reads Arabic letters, أ then ب', () => {
    const questions = read(
      question({ instruction: 'أجب عن الأسئلة التالية :', lines: ['أ) ما عنوان النص ؟'] }),
      question({ instruction: 'ب- من بطل القصة ؟' }),
    );
    expect(questions.map((q) => [q.prompt, q.sub ?? false])).toEqual([
      ['أجب عن الأسئلة التالية :', false], ['ما عنوان النص ؟', true], ['من بطل القصة ؟', true],
    ]);
  });

  it('keeps the sub-question’s own lines and type', () => {
    const questions = read(
      question({ instruction: 'Complète.', lines: ['a) Le chat .....', 'Le chien .....'], type: 'fill_blank' }),
      question({ instruction: 'b) Écris une phrase.', answerLines: 3 }),
    );
    expect(questions[1]).toMatchObject({ type: 'fill_blank', prompt: 'Le chat .....\nLe chien .....', sub: true });
    expect(questions[2]).toMatchObject({ prompt: 'Écris une phrase.', lines: 3, sub: true });
  });

  it('leaves a lone « a) » and letters out of order as they are', () => {
    const lone = read(question({ instruction: 'Réponds.', lines: ['a) Pourquoi ?'] }), question({ instruction: 'Explique.' }));
    expect(lone.map((q) => q.sub ?? false)).toEqual([false, false]);
    expect(lone[0].prompt).toBe('Réponds.\na) Pourquoi ?');
    const skipped = read(question({ instruction: 'Réponds.', lines: ['a) Pourquoi ?'] }), question({ instruction: 'c) Comment ?' }));
    expect(skipped.map((q) => q.sub ?? false)).toEqual([false, false]);
  });

  it('stops at the next numbered question', () => {
    const questions = read(
      question({ instruction: 'Réponds.', lines: ['a) Qui ?'] }),
      question({ instruction: 'b) Où ?' }),
      question({ instruction: 'Recopie la phrase.' }),
    );
    expect(questions.map((q) => q.sub ?? false)).toEqual([false, true, true, false]);
  });
});
