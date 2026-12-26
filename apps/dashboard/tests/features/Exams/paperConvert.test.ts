import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperImport, FreeBlock, ImportedQuestion } from '@sms/contracts';
import { emptyPaper, clearedPaper, createPart, createQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { certainItems, convertWriting, readConversion, withConversion } from '@/features/Exams/paper/config/paperConvert';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';

const PICTURE = 'data:image/png;base64,AA==';
const gap = { partId: null, beforeQuestionId: null };
let ids = 0;
const text = (...paragraphs: string[]): FreeBlock => ({ kind: 'text', id: `w${++ids}`, ...gap, paragraphs });
const table = (rows: string[][]): FreeBlock => ({ kind: 'table', id: `w${++ids}`, ...gap, rows, align: rows[0].map(() => 'left' as const), header: false });
const image = (over = {}): FreeBlock => ({ kind: 'image', id: `w${++ids}`, ...gap, src: PICTURE, width: 40, ratio: 1, align: 'center', ...over });

const paperWith = (...freeBlocks: FreeBlock[]): ExamPaper => ({ ...clearedPaper(emptyPaper({ language: 'fr', header: { kind: 'continuous', totalPoints: 10, showPoints: false } })), freeBlocks });
const question = (prompt: string, over: Partial<ImportedQuestion> = {}): ImportedQuestion => ({
  type: 'short_answer', prompt, points: 0, choices: [], expected: '', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false,
  mark: 'underline', match: 'line', underline: [], order: [], chart: 'read', figure: null, picture: null, shape: null, review: null, ...over,
});
const answer = (...parts: { title?: string; questions: ImportedQuestion[] }[]): ExamPaperImport => ({ text: null, parts: parts.map((part) => ({ title: part.title ?? '', questions: part.questions })) });

function convert(paper: ExamPaper, read: ExamPaperImport) {
  const conversion = readConversion(convertWriting(paper)!, read);
  const next = withConversion(conversion, certainItems(conversion));
  if (typeof next === 'string') throw new Error(next);
  return { conversion, next, order: orderOf(next) };
}
it('gives converted questions the size and font of the words they were', () => {
  const written = 'Complète la phrase avec le bon mot';
  const { next } = convert(paperWith({ ...text(written), runs: [{ start: 0, end: written.length, pt: 16, font: 'calibri' }] } as FreeBlock), answer({ questions: [question(written)] }));
  expect(next.parts[0].questions[0].looks).toEqual([{ at: 'prompt', runs: [{ start: 0, end: written.length, pt: 16, font: 'calibri' }] }]);
});

/** The paper read from top to bottom: questions' instructions, titles, and what stayed written. */
const orderOf = (paper: ExamPaper) => paperUnits(paper).flatMap((unit) => {
  if (unit.kind === 'question') return [`Q ${unit.question.prompt}`];
  if (unit.kind === 'title') return unit.part.title ? [`T ${unit.part.title}`] : [];
  if (!('block' in unit)) return [];
  return [unit.block.kind === 'text' ? unit.block.paragraphs.join('|') : unit.block.kind];
});

describe('the writing as the AI is sent it', () => {
  it('marks its pictures in order, once each, and shows an answer area as dotted lines', () => {
    const writing = convertWriting(paperWith(text('1) Observe.'), image(), { kind: 'lines', id: 'l', ...gap, count: 2, ruling: 'dotted' } as FreeBlock, image()))!;
    expect(writing.text.split('\n')[1]).toBe('[picture 1]');
    expect(writing.text.match(/\.{20,}/gu)).toHaveLength(2);
    expect(writing.text.match(/\[picture 1\]/gu)).toHaveLength(2);
    expect(writing.pictures).toHaveLength(1);
  });

  it('has nothing to send from a paper with no writing', () => {
    expect(convertWriting(paperWith())).toBeNull();
    expect(convertWriting(paperWith(text('', '  ')))).toBeNull();
  });
});

describe('questions the AI read, put where their words stood', () => {
  it('takes their words and leaves everything else written, in its place', () => {
    const { order, conversion } = convert(
      paperWith(text('Lis bien avant de répondre.', '1) Quel est le titre du texte ?', '2) Qui est le héros de l’histoire ?', 'Bon courage !')),
      answer({ questions: [question('Quel est le titre du texte ?'), question('Qui est le héros de l’histoire ?')] }),
    );
    expect(conversion.items.map((item) => item.doubt)).toEqual([null, null]);
    expect(order).toEqual(['Lis bien avant de répondre.', 'Q Quel est le titre du texte ?', 'Q Qui est le héros de l’histoire ?', 'Bon courage !']);
  });

  it('shares the exam’s total between questions that print no marks', () => {
    const { next } = convert(paperWith(text('1) Nomme un arbre fruitier.', '2) Nomme un animal marin.')), answer({ questions: [question('Nomme un arbre fruitier.'), question('Nomme un animal marin.')] }));
    expect(next.parts[0].questions.map(({ points }) => points)).toEqual([5, 5]);
  });

  it('matches the same instruction twice in the paper’s order', () => {
    const { order } = convert(
      paperWith(text('1) Calcule.', 'Partie de géométrie plane', '2) Calcule.')),
      answer({ questions: [question('Calcule.'), question('Calcule.')] }),
    );
    expect(order).toEqual(['Q Calcule.', 'Partie de géométrie plane', 'Q Calcule.']);
  });

  it('makes a written title a part’s, and keeps the questions already on the paper', () => {
    const own = { ...createQuestion('short_answer', { prompt: 'Déjà là.' }), id: 'own' };
    const part = { ...createPart('Lecture', 0, [own]), id: 'p' };
    const paper: ExamPaper = { ...paperWith(), parts: [part], freeBlocks: [{ ...text('Écriture cursive', '1) Recopie la phrase entière.'), partId: 'p', beforeQuestionId: null }] };
    const { order } = convert(paper, answer({ title: 'Écriture cursive', questions: [question('Recopie la phrase entière.')] }));
    expect(order).toEqual(['T Lecture', 'Q Déjà là.', 'T Écriture cursive', 'Q Recopie la phrase entière.']);
  });
});

describe('what the AI is not sure of stays as it was', () => {
  it('a changed quantity', () => {
    const paper = paperWith(text('Lina a 19 billes rouges.'));
    const { conversion, order } = convert(paper, answer({ questions: [question('Lina a 12 billes rouges.')] }));
    expect(conversion.items[0].doubt).toBe('words');
    expect(order).toEqual(['Lina a 19 billes rouges.']);
  });

  it('a question it could not read, or has no type for', () => {
    for (const review of ['unclear', 'drawing', 'table', 'type', 'picture'] as const) {
      const { conversion, order } = convert(paperWith(text('Trace la droite verticale.')), answer({ questions: [question('Trace la droite verticale.', { review })] }));
      expect(conversion.items[0].doubt).toBe(review);
      expect(order).toEqual(['Trace la droite verticale.']);
    }
  });

  it('keeps its number beside those converted, and all that stands under it', () => {
    const { order, next } = convert(
      paperWith(text('1) Nomme un arbre fruitier.', '2) Trace la droite verticale.', 'Avec ta règle graduée'), image(), text('3) Nomme un animal marin.')),
      answer({ questions: [question('Nomme un arbre fruitier.'), question('Trace la droite verticale.', { review: 'drawing' }), question('Nomme un animal marin.')] }),
    );
    expect(order).toEqual(['Q Nomme un arbre fruitier.', 'Q Trace la droite verticale.', 'Avec ta règle graduée', 'image', 'Q Nomme un animal marin.']);
    expect(next.parts[0].questions[1]).toMatchObject({ type: 'short_answer', lines: 0 });
  });

  it('a picture or a table it did not place stays under its question', () => {
    const { order } = convert(
      paperWith(text('1) Observe le schéma du cœur.'), image(), table([['Prix', 'Quantité'], ['12 dh', '3']])),
      answer({ questions: [question('Observe le schéma du cœur.')] }),
    );
    expect(order).toEqual(['Q Observe le schéma du cœur.', 'image', 'table']);
  });

  it('changes nothing for a question that is nowhere in the writing', () => {
    const paper = paperWith(text('Nomme un arbre fruitier.'));
    const conversion = readConversion(convertWriting(paper)!, answer({ questions: [question('Conjugue le verbe finir au futur.')] }));
    expect(conversion).toMatchObject({ items: [], unplaced: 1 });
    expect(withConversion(conversion, new Set())).toMatchObject({ freeBlocks: paper.freeBlocks });
  });
});

describe('exercises laid out in tables', () => {
  const cell = 'Exercice 1 : Je complète (3 points)';
  it('are taken when all their words are kept, their name and marks being the question’s own', () => {
    const { conversion, next } = convert(paperWith(table([[cell], ['Le cerveau commande le corps.']])), answer({ questions: [question('Je complète\nLe cerveau commande le corps.', { points: 3 })] }));
    expect(conversion).toMatchObject({ hiddenPoints: true });
    expect(next.freeBlocks).toEqual([]);
    expect(next.parts[0].questions[0].points).toBe(3);
  });

  it('stay whole when a word would be lost', () => {
    const { order } = convert(paperWith(table([[cell], ['Le cerveau commande le corps entier.']])), answer({ questions: [question('Je complète\nLe cerveau commande le corps.', { points: 3 })] }));
    expect(order).toEqual(['table']);
  });

  it('do not print the same operations twice', () => {
    const { order } = convert(
      paperWith(text('Je pose et j’effectue :'), table([['437+48+149', '862-176'], ['', '']])),
      answer({ questions: [question('Je pose et j’effectue :', { type: 'operations', pairs: [{ left: '437 + 48 + 149', right: '' }, { left: '862 - 176', right: '' }] })] }),
    );
    expect(order).toEqual(['Q Je pose et j’effectue :']);
  });
});

describe('marks and numbers printed in the writing', () => {
  it('print on the paper once the questions have them', () => {
    const paper = paperWith(text('1) Nomme un arbre fruitier. (2 pts)'));
    const conversion = readConversion(convertWriting(paper)!, answer({ questions: [question('Nomme un arbre fruitier.', { points: 2 })] }));
    const chosen = certainItems(conversion);
    expect(withConversion(conversion, chosen, { showPoints: true })).toMatchObject({ header: { showPoints: true } });
    expect(withConversion(conversion, new Set(), { showPoints: true })).toMatchObject({ header: { showPoints: paper.header.showPoints } });
  });

  it('start again from 1 in each part when the paper’s did', () => {
    const { next } = convert(
      paperWith(text('Vocabulaire', '1) Nomme un arbre fruitier.', 'Grammaire', '1) Souligne le verbe conjugué.')),
      answer({ title: 'Vocabulaire', questions: [question('Nomme un arbre fruitier.')] }, { title: 'Grammaire', questions: [question('Souligne le verbe conjugué.')] }),
    );
    expect(next.header.numbering).toBe('part');
  });
});
