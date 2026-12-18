import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { withWordLeftovers } from '@/features/Exams/paper/config/paperImportMerge';
import type { WordItem } from '@/features/Exams/paper/config/paperWordImport';

const text = (...paragraphs: string[]): WordItem => ({ kind: 'text', fragment: { paragraphs } });
const PICTURE = 'data:image/png;base64,AA==';

/** The paper as the AI reading left it: one part, these questions. */
function read(...questions: ReturnType<typeof createQuestion>[]): { paper: ExamPaper; added: string[] } {
  const part = { ...createPart('', 0, questions), id: 'p' };
  return { paper: { ...emptyPaper({ header: { kind: 'continuous' } }), parts: [part] }, added: ['p'] };
}

describe('what the AI left out of a Word file', () => {
  const q1 = { ...createQuestion('short_answer', { prompt: 'Quel est le titre du texte ?' }), id: 'q1' };
  const q2 = { ...createQuestion('short_answer', { prompt: 'Qui est le héros de l’histoire ?' }), id: 'q2' };
  const items: WordItem[] = [
    text('1) Quel est le titre du texte ? (1 pt)', 'Lis bien la consigne avant de répondre aux questions suivantes.', '2) Qui est le héros de l’histoire ?', 'Bon courage !'),
  ];

  it('is put back where it stood, before the question after it', () => {
    const { paper, added } = read(q1, q2);
    const merged = withWordLeftovers(paper, added, items);
    expect(merged.kept).toEqual({ paragraphs: 1, tables: 0, pictures: 0 });
    const [block] = merged.paper.freeBlocks as FreeTextBlock[];
    expect(block.paragraphs).toEqual(['Lis bien la consigne avant de répondre aux questions suivantes.']);
    expect(block).toMatchObject({ partId: 'p', beforeQuestionId: 'q2' });
  });

  it('leaves the closing wish, the points and the numbers to the paper', () => {
    const { paper, added } = read(q1, q2);
    const merged = withWordLeftovers(paper, added, [text('1) Quel est le titre du texte ? (1 pt)', '2) Qui est le héros de l’histoire ?', 'Bon courage !')]);
    expect(merged.paper.freeBlocks ?? []).toEqual([]);
    expect(merged.flagged).toBe(0);
  });

  it('marks a question whose words were partly left out', () => {
    const short = { ...createQuestion('short_answer', { prompt: 'Quel est le titre ?' }), id: 'q1' };
    const { paper, added } = read(short, q2);
    const merged = withWordLeftovers(paper, added, [text('Quel est le titre exact du texte entier ?', '2) Qui est le héros de l’histoire ?')]);
    expect(merged.flagged).toBe(1);
    expect(merged.paper.parts[0].questions[0].review).toBe('missing');
    expect(merged.paper.parts[0].questions[1].review).toBeUndefined();
  });

  it('does not count the reading text as the question that quotes a few of its words', () => {
    const titled = { ...createQuestion('mcq', { prompt: 'Choisis le titre du texte.' }), id: 'q1' };
    const named = { ...createQuestion('short_answer', { prompt: 'Où se trouve le jardin de grand-père ?' }), id: 'q2' };
    const { paper, added } = read(titled, named);
    const withText = { ...paper, text: { ...paper.text, body: 'Le jardin de grand-père est plein de fleurs, de fruits et de chants d’oiseaux au printemps.' } };
    const merged = withWordLeftovers(withText, added, [
      text('Lecture et compréhension :', 'Le jardin de grand-père est plein de fleurs, de fruits et de chants d’oiseaux au printemps.', '1) Choisis le titre du texte.', '2) Où se trouve le jardin de grand-père ?'),
    ]);
    expect(merged.paper.freeBlocks?.[0]).toMatchObject({ beforeQuestionId: 'q1', paragraphs: ['Lecture et compréhension :'] });
  });

  it('puts a whole question the AI dropped at the end when nothing follows it', () => {
    const { paper, added } = read(q1);
    const merged = withWordLeftovers(paper, added, [text('Quel est le titre du texte ?', 'Écris une phrase qui résume le texte.')]);
    const [block] = merged.paper.freeBlocks as FreeTextBlock[];
    expect(block).toMatchObject({ partId: 'p', beforeQuestionId: null, paragraphs: ['Écris une phrase qui résume le texte.'] });
  });
});

describe('tables and pictures', () => {
  const q1 = createQuestion('short_answer', { id: 'q1' });
  const q2 = createQuestion('short_answer', { id: 'q2' });

  it('keeps a table the AI left out, not the answer room a question prints itself', () => {
    const problem = { ...createQuestion('problem', { prompt: 'Titrit a 275 dh dans sa tirelire.' }), id: 'q1' };
    const { paper, added } = read(problem);
    const merged = withWordLeftovers(paper, added, [
      text('Titrit a 275 dh dans sa tirelire.'),
      { kind: 'table', rows: [['Opérations', 'Solution'], ['', '']], align: ['left', 'left'], header: true, rightToLeft: false },
      { kind: 'table', rows: [['Prix', 'Quantité'], ['12 dh', '3']], align: ['left', 'left'], header: true, rightToLeft: false },
    ]);
    expect(merged.kept.tables).toBe(1);
    expect(merged.paper.freeBlocks?.[0]).toMatchObject({ kind: 'table', rows: [['Prix', 'Quantité'], ['12 dh', '3']] });
  });

  it('keeps omitted operations and numeric cells even when the question has the same numbers', () => {
    const { paper, added } = read({ ...q1, prompt: 'Calcule 2 + 3 =' });
    const merged = withWordLeftovers(paper, added, [
      text('Calcule 2 + 3 =', '2 - 3 =', '7 × 8 ='),
      { kind: 'table', rows: [['2', '3'], ['3', '2']], align: ['left', 'left'], header: false, rightToLeft: false },
    ]);
    expect(merged.kept).toEqual({ paragraphs: 2, tables: 1, pictures: 0 });
    expect(merged.paper.freeBlocks?.[0]).toMatchObject({ paragraphs: ['2 - 3 =', '7 × 8 ='] });
  });

  it('matches calculations already present in operation rows', () => {
    const ops = createQuestion('operations', { prompt: 'Calcule.', pairs: [{ id: 'a', left: '2 × 3', right: '' }] });
    const { paper, added } = read(ops);
    expect(withWordLeftovers(paper, added, [text('1) Calcule.', '2 x 3 =')]).kept.paragraphs).toBe(0);
  });

  it('flags a changed quantity even if it appears elsewhere', () => {
    const { paper, added } = read({ ...q1, prompt: 'Lina a 12 billes.' }, { ...q2, prompt: 'Dessine 19 triangles.' });
    const result = withWordLeftovers(paper, added, [text('Lina a 19 billes.', 'Dessine 19 triangles.')]);
    expect(result.paper.parts[0].questions[0].review).toBe('missing');
  });

  it('matches repeated prompts in document order', () => {
    const { paper, added } = read({ ...q1, prompt: 'Calcule.' }, { ...q2, prompt: 'Calcule.' });
    const result = withWordLeftovers(paper, added, [text('Calcule.', 'Nouvelle partie de géométrie', 'Calcule.')]);
    expect(result.paper.freeBlocks?.[0]).toMatchObject({ beforeQuestionId: 'q2', paragraphs: ['Nouvelle partie de géométrie'] });
  });

  it('only skips a wide picture at the handwriting exercise', () => {
    const { paper, added } = read({ ...q1, prompt: 'Observe le schéma.' }, { ...q2, prompt: 'Recopie la phrase.', ruling: 'seyes' });
    const image = { kind: 'image', src: PICTURE, width: 90, ratio: 2, align: 'center' } as const;
    const result = withWordLeftovers(paper, added, [
      text('Observe le schéma.'), image, text('Recopie la phrase.'), { ...image, src: 'data:image/png;base64,AQ==' },
    ]);
    expect(result.kept.pictures).toBe(1);
    expect(result.paper.freeBlocks?.[0]).toMatchObject({ beforeQuestionId: 'q2', src: PICTURE });
  });

  it('keeps a picture left out, but not handwriting lines the AI made Seyès lines', () => {
    const writing = { ...createQuestion('writing', { prompt: 'Recopie la phrase.', ruling: 'seyes' }), id: 'q1' };
    const { paper, added } = read(writing);
    const merged = withWordLeftovers(paper, added, [
      text('Recopie la phrase.'),
      { kind: 'image', src: PICTURE, width: 100, ratio: 2.2, align: 'center' },
      { kind: 'image', src: PICTURE, width: 50, ratio: 1, align: 'center' },
    ]);
    expect(merged.kept.pictures).toBe(1);
    expect(merged.paper.freeBlocks?.[0]).toMatchObject({ kind: 'image', width: 50 });
  });
});

describe('a reading that found nothing', () => {
  it('keeps the whole file as writing', () => {
    const paper = emptyPaper({ header: { kind: 'continuous' } });
    const merged = withWordLeftovers(paper, [], [text('Une consigne.', 'Une autre.')]);
    expect((merged.paper.freeBlocks as FreeTextBlock[])[0]).toMatchObject({ partId: null, paragraphs: ['Une consigne.', 'Une autre.'] });
  });
});
