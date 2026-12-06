import { describe, expect, it } from 'bun:test';
import { withExamScale } from '@sms/contracts';
import { emptyPaper, paperIssues, partPoints } from '@/features/Exams/paper/config/examPaperModel';
import { applyTemplate } from '@/features/Exams/paper/config/examPaperTemplates';
import { parsePastedPaper } from '@/features/Exams/paper/config/pasteQuestions';

describe('the French CE6 template, after the provincial papers', () => {
  const paper = applyTemplate(withExamScale(emptyPaper(), 40), 'ce6-fr');
  const questions = paper.parts.flatMap((part) => part.questions);

  it('keeps the papers’ six parts and their points, with nothing to fix', () => {
    expect(paper.parts.map((part) => part.title)).toEqual(['Compréhension de l’écrit', 'Lexique', 'Grammaire', 'Conjugaison', 'Orthographe', 'Production de l’écrit']);
    expect(paper.parts.map(partPoints)).toEqual([15, 3, 6, 6, 3, 7]);
    expect(paperIssues(paper)).toEqual([]);
  });

  it('asks its true/false as statements under one instruction, each answered for the key', () => {
    const trueFalse = questions.find((question) => question.type === 'true_false')!;
    expect(trueFalse.prompt).toBe('Réponds par « vrai » ou « faux ».');
    expect(trueFalse.pairs.map((pair) => pair.right)).toEqual(['true', 'false', 'true']);
  });

  it('ends with sentences to number and guided writing', () => {
    const last = paper.parts[paper.parts.length - 1].questions;
    expect(last.map((question) => question.type)).toEqual(['reorder', 'writing']);
    expect(last[1].prompt).toContain('➢');
  });
});

describe('a French paper pasted from Word', () => {
  it('reads "Réponds par « vrai » ou « faux »" over statements as one question', () => {
    const { questions } = parsePastedPaper([
      '5) Réponds par « vrai » ou « faux ». (3pts)',
      '- Les enfants n’ont pas de droits. ………………………',
      '- La convention a été adoptée en 1989. …………………',
      '- La convention énonce les droits des adultes. …………..….',
      '6) Propose un titre convenable au texte ? (2 pts)',
      '……………………………………………………………',
    ].join('\n'));
    expect(questions.map((question) => question.type)).toEqual(['true_false', 'short_answer']);
    expect(questions[0]).toMatchObject({ prompt: 'Réponds par « vrai » ou « faux ».', points: 3 });
    expect(questions[0].pairs.map((pair) => pair.left)).toEqual([
      'Les enfants n’ont pas de droits', 'La convention a été adoptée en 1989', 'La convention énonce les droits des adultes',
    ]);
  });

  it('keeps a single "Vrai ou faux :" statement as before', () => {
    const { questions } = parsePastedPaper('1) Vrai ou faux : Le texte parle de l’eau. (1p)');
    expect(questions[0]).toMatchObject({ type: 'true_false', prompt: 'Le texte parle de l’eau.', pairs: [] });
  });

  it('turns boxes to tick into answers, on one line or one per line', () => {
    const { questions } = parsePastedPaper([
      '1) Quel est le type du texte ? Coche la bonne réponse. (2 pts)',
      'Narratif ☐ Injonctif ☐ Informatif ☐',
      '4) Quel est le devoir des citoyens ? Coche la bonne réponse. (2 pts)',
      '• Les violer ☐',
      '• Les protéger ☐',
      '• Les ignorer ☐',
    ].join('\n'));
    expect(questions.map((question) => question.type)).toEqual(['mcq', 'mcq']);
    expect(questions[0].choices.map((choice) => choice.text)).toEqual(['Narratif', 'Injonctif', 'Informatif']);
    expect(questions[1].choices.map((choice) => choice.text)).toEqual(['Les violer', 'Les protéger', 'Les ignorer']);
    expect(questions[1].points).toBe(2);
  });
});
