import { describe, expect, it } from 'bun:test';
import { addQuestion, createQuestion, emptyPaper, findQuestion, unmarkBlanks, updateQuestion } from '@/features/Exams/paper/config/examPaperModel';
import {
  printedSentences, promptSource, typedText, withCell, withChoice, withPair, withPrompt, withSentence,
} from '@/features/Exams/paper/config/paperEdits';

/** A paper with one question, and that question read back after `edit`. */
function edited(question: ReturnType<typeof createQuestion>, edit: Parameters<typeof updateQuestion>[2]) {
  const paper = emptyPaper();
  const start = addQuestion(paper, paper.parts[0].id, question);
  return findQuestion(updateQuestion(start, question.id, edit), question.id)!.question;
}

describe('typing on the paper', () => {
  it('edits a fill-in question with its answers in braces, as its editor field does', () => {
    const question = { ...createQuestion('fill_blank'), ...unmarkBlanks('Le chat {saute} sur le {mur}.') };
    expect(promptSource(question)).toBe('Le chat {saute} sur le {mur}.');

    const changed = edited(question, withPrompt('Le chien {court} dans le {jardin}.'));
    expect(changed.prompt).not.toContain('{');
    expect(promptSource(changed)).toBe('Le chien {court} dans le {jardin}.');
  });

  it('keeps a plain question\'s words as typed, its underlined words moving with them', () => {
    const question = { ...createQuestion('short_answer'), prompt: 'Relève le mot souligné.', underline: [{ start: 14, end: 22 }] };
    expect(promptSource(question)).toBe(question.prompt);

    const changed = edited(question, withPrompt('Relève dans le texte le mot souligné.'));
    expect(changed.prompt).toBe('Relève dans le texte le mot souligné.');
    expect(changed.underline).toEqual([{ start: 28, end: 36 }]);
    expect(changed.prompt.slice(28, 36)).toBe('souligné');
  });

  it('changes the one choice, statement or row typed in', () => {
    const mcq = createQuestion('mcq');
    const [first, second] = mcq.choices;
    const choices = edited(mcq, withChoice(second.id, 'Rabat')).choices;
    expect(choices.find((choice) => choice.id === second.id)?.text).toBe('Rabat');
    expect(choices.find((choice) => choice.id === first.id)?.text).toBe(first.text);

    const matching = { ...createQuestion('matching'), pairs: [{ id: 'a', left: 'chat', right: 'miaule' }, { id: 'b', left: 'chien', right: 'aboie' }] };
    expect(edited(matching, withPair('b', 'right', 'jappe')).pairs).toEqual([
      { id: 'a', left: 'chat', right: 'miaule' },
      { id: 'b', left: 'chien', right: 'jappe' },
    ]);
  });

  it('finds a reorder question\'s printed sentence where it is stored, past the empty ones', () => {
    const question = { ...createQuestion('reorder'), sentences: ['Il se lève.', '', 'Il part à l\'école.'] };
    const stored = printedSentences(question);
    expect(stored).toEqual([0, 2]);
    // The second printed sentence is the third stored.
    expect(edited(question, withSentence(stored[1], 'Il prend le bus.')).sentences).toEqual(['Il se lève.', '', 'Il prend le bus.']);
  });

  it('changes a table\'s header or cell, filling out a short row to it', () => {
    const question = { ...createQuestion('table'), table: { columns: ['Singulier', 'Pluriel'], rows: [['un œil']] } };
    expect(edited(question, withCell(null, 1, 'Au pluriel')).table.columns).toEqual(['Singulier', 'Au pluriel']);
    expect(edited(question, withCell(0, 1, '{des yeux}')).table.rows).toEqual([['un œil', '{des yeux}']]);
  });

  it('reads what was typed as the field keeps it', () => {
    // A field of one line: a pasted or typed break is a space, the edges trimmed.
    expect(typedText('  Partie\nun  ', false)).toBe('Partie un');
    // Several lines: the breaks kept, the browser's trailing break and spaces dropped.
    expect(typedText('Complète :\r\nLe chat {saute}.\n\n', true)).toBe('Complète :\nLe chat {saute}.');
    // The paper's own non-breaking space before a colon stays.
    expect(typedText('Complète :', false)).toBe('Complète :');
  });
});
