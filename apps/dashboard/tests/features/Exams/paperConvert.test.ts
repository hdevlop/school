import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { freeTextFits, type ExamPaper, type ExamPaperImport, type FreeBlock, type ImportedQuestion } from '@sms/contracts';
import { emptyPaper, clearedPaper, createPart, createQuestion, partScore, questionNumbers, scalePaperPoints, scoredPoints, separateScores } from '@/features/Exams/paper/config/examPaperModel';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { slotsOf } from '@/features/Exams/paper/config/convertDrawings';
import { certainItems, convertWriting, readConversion, withConversion } from '@/features/Exams/paper/config/paperConvert';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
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

it('sends a framed exercise a line each, and a table’s rows as rows', () => {
  const { text: sent } = convertWriting(paperWith(table([['Exercice 1 : Le sol'], ['1. Cite un animal :\n……………\n\n2. Complète :\nLe   sol']]), table([['a\nb', 'c']])))!;
  expect(sent.split('\n')).toEqual(['Exercice 1 : Le sol', '1. Cite un animal :', '……………', '2. Complète :', 'Le sol', 'a b\tc']);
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
  it('are taken when all their words are kept, their name kept, their marks the question’s own', () => {
    const { conversion, next } = convert(paperWith(table([[cell], ['Le cerveau commande le corps.']])), answer({ questions: [question('Je complète\nLe cerveau commande le corps.', { points: 3 })] }));
    expect(conversion).toMatchObject({ hiddenPoints: true });
    expect(next.freeBlocks).toEqual([]);
    expect(next.parts[0].questions[0].points).toBe(3);
    expect(next.parts[0].questions[0].prompt).toBe('Exercice 1 : Je complète\nLe cerveau commande le corps.');
  });

  it('stay whole when a word would be lost', () => {
    const { order } = convert(paperWith(table([[cell], ['Le cerveau commande le corps entier.']])), answer({ questions: [question('Je complète\nLe cerveau commande le corps.', { points: 3 })] }));
    expect(order).toEqual(['table']);
  });

  it('go to their own table when two exercises begin alike', () => {
    const { order } = convert(
      paperWith(table([['Exercice 1 : Je complète'], ['Le mouvement volontaire naît au niveau du ………']]), table([['Exercice 5 : Je complète'], ['Le sang circule dans les ………']])),
      answer({ questions: [question('Je complète\nLe mouvement volontaire naît au niveau du ………', { type: 'fill_blank' })] }),
    );
    expect(order).toEqual(['Q Exercice 1 : Je complète\nLe mouvement volontaire naît au niveau du ………', 'table']);
  });

  it('do not print the same operations twice', () => {
    const { order } = convert(
      paperWith(text('Je pose et j’effectue :'), table([['437+48+149', '862-176'], ['', '']])),
      answer({ questions: [question('Je pose et j’effectue :', { type: 'operations', pairs: [{ left: '437 + 48 + 149', right: '' }, { left: '862 - 176', right: '' }] })] }),
    );
    expect(order).toEqual(['Q Je pose et j’effectue :']);
  });
});

describe('a drawing to complete, its picture beside numbered lines', () => {
  const dots = '……………………………';
  const names = [1, 2, 3, 4, 5].map((number) => `${number} : ${dots}`);
  const instruction = 'Écris le nom de chaque partie du système nerveux indiquée par un numéro :';
  const other = 'data:image/png;base64,BB==';
  const drawing = (): FreeBlock => ({
    ...table([['Exercice 5 : Je complète le schéma (8 points)', ''], [instruction, ''], ['', names.join('\n')]]), header: true, widths: [35.3, 64.7],
    merges: [{ row: 0, column: 0, rows: 1, columns: 2 }, { row: 1, column: 0, rows: 1, columns: 2 }],
    pictures: [{ row: 2, column: 0, src: PICTURE, width: 48, ratio: 0.55, align: 'center' }],
  } as FreeBlock);
  const prompt = `Je complète le schéma\n${instruction}`;
  const own = { pictures: [1], image: { src: PICTURE, width: 27 } };
  const answers: [string, Partial<ImportedQuestion>][] = [
    ['the picture without the lines', { type: 'label', ...own }],
    ['the picture and the lines', { type: 'label', prompt: `${prompt}\n${names.join('\n')}`, ...own }],
    ['the lines without the picture', { type: 'label', prompt: `${prompt}\n${names.join('\n')}`, review: 'picture' }],
    ['neither', { type: 'short_answer', lines: 5 }],
    ['the lines as rows', { type: 'table', table: { columns: [], rows: names.map((line) => [line]) } }],
    ['the lines as gaps', { type: 'fill_blank', prompt: `${prompt}\n${names.join('\n')}`, ...own }],
  ];
  for (const [what, over] of answers) {
    it(`keeps both as Word set them when the AI answers ${what}`, () => {
      const { conversion, next, order } = convert(paperWith(drawing()), answer({ questions: [question(prompt, { points: 8, ...over })] }));
      expect(conversion.items[0].doubt).toBeNull();
      expect(order).toEqual([`Q Exercice 5 : ${prompt}`, 'table']);
      const [made] = next.parts[0].questions;
      expect(made).toMatchObject({ type: 'short_answer', points: 8, lines: 0 });
      expect(made.image).toBeUndefined();
      expect(made.review).toBeUndefined();
      expect(next.freeBlocks).toMatchObject([{ rows: [['', names.join('\n')]], header: false, widths: [35.3, 64.7], pictures: [{ row: 0, column: 0, src: PICTURE, width: 48 }] }]);
    });
  }

  it('changes nothing until the teacher takes it', () => {
    const paper = paperWith(drawing());
    const conversion = readConversion(convertWriting(paper)!, answer({ questions: [question(prompt, { type: 'label' })] }));
    expect(withConversion(conversion, new Set())).toMatchObject({ freeBlocks: paper.freeBlocks });
  });

  it('gives a table’s picture to the question it stands with, and never another exercise’s', () => {
    const pictured = (heading: string, src: string) => ({ ...table([[heading], ['']]), pictures: [{ row: 1, column: 0, src, width: 60, ratio: 1 }] } as FreeBlock);
    const { conversion, next } = convert(
      paperWith(pictured('Décris la première scène', PICTURE), pictured('Raconte la seconde histoire', other)),
      answer({ questions: [question('Décris la première scène', { pictures: [2], image: { src: other, width: 30 } } as Partial<ImportedQuestion>), question('Raconte la seconde histoire', { review: 'picture' })] }),
    );
    expect(conversion.items.map((item) => item.doubt)).toEqual([null, null]);
    expect(next.parts[0].questions.map((made) => made.image?.src)).toEqual([PICTURE, other]);
    expect(next.freeBlocks).toEqual([]);
  });

  it('keeps on the paper a picture no question has a place for, even taken with a doubt', () => {
    const block = { ...table([['Compare les deux photos', ''], ['', '']]), pictures: [{ row: 1, column: 0, src: PICTURE, width: 40, ratio: 1 }, { row: 1, column: 1, src: other, width: 40, ratio: 1 }] } as FreeBlock;
    const conversion = readConversion(convertWriting(paperWith(block))!, answer({ questions: [question('Compare les deux photos', own as Partial<ImportedQuestion>)] }));
    expect(conversion.items[0].doubt).toBe('picture');
    const next = withConversion(conversion, new Set([conversion.items[0].key])) as ExamPaper;
    expect(next.parts[0].questions[0].image?.src).toBe(PICTURE);
    expect(next.freeBlocks).toMatchObject([{ kind: 'image', src: other, width: 21 }]);
  });

  it('keeps a picture when words would be lost and the teacher takes it all the same', () => {
    const block = { ...table([['Observe bien le schéma du cœur humain et sa légende'], ['']]), pictures: [{ row: 1, column: 0, src: PICTURE, width: 60, ratio: 1 }] } as FreeBlock;
    const conversion = readConversion(convertWriting(paperWith(block))!, answer({ questions: [question('Observe bien le schéma du cœur humain')] }));
    expect(conversion.items[0].doubt).toBe('words');
    const next = withConversion(conversion, new Set([conversion.items[0].key])) as ExamPaper;
    expect(next.parts[0].questions[0].image?.src).toBe(PICTURE);
  });

  it('leaves a picture laid over the words where it is', () => {
    const { next, order } = convert(paperWith(text('1) Observe la flèche.'), image({ over: 'front', inset: { left: 10, top: -5 } })), answer({ questions: [question('Observe la flèche.', own as Partial<ImportedQuestion>)] }));
    expect(order).toEqual(['Q Observe la flèche.', 'image']);
    expect(next.parts[0].questions[0].image).toBeUndefined();
    expect(next.freeBlocks).toMatchObject([{ over: 'front', inset: { left: 10, top: -5 } }]);
  });

  it('leaves the words a drawing stands over as written, and puts it under their question when they are taken', () => {
    const line = image({ over: 'front', inset: { left: 20, top: 1 }, width: 30.25, ratio: 20 });
    const conversion = readConversion(convertWriting(paperWith(text('1) Cite un arbre.'), line, text('2) Complète la flèche du dessin.', '', '3) Nomme un fruit.')))!,
      answer({ questions: ['Cite un arbre.', 'Complète la flèche du dessin.', 'Nomme un fruit.'].map((prompt) => question(prompt)) }));
    // Only the lines it reaches are its own.
    expect(conversion.items.map((item) => item.doubt)).toEqual([null, 'picture', null]);
    const all = withConversion(conversion, new Set(conversion.items.map((item) => item.key))) as ExamPaper;
    expect(orderOf(all).filter((each) => each.trim())).toEqual(['Q Cite un arbre.', 'Q Complète la flèche du dessin.', 'image', 'Q Nomme un fruit.']);
    const [alone] = all.freeBlocks!.filter((block) => block.kind === 'image');
    expect(alone).not.toHaveProperty('over');
    expect(alone).not.toHaveProperty('inset');
    expect(freeTextFits(all.freeBlocks!)).toBe(true);
  });

  it('puts a drawing that hangs from an instruction, over the blank lines below it, under its question', () => {
    const { conversion, next, order } = convert(paperWith(image({ over: 'front', inset: { left: 20, top: 8 }, ratio: 20 }), text('Trace le segment du dessin.', '', '', '', 'Nomme un fruit rouge.')),
      answer({ questions: [question('Trace le segment du dessin.'), question('Nomme un fruit rouge.')] }));
    expect(conversion.items.map((item) => item.doubt)).toEqual([null, null]);
    expect(order).toEqual(['Q Trace le segment du dessin.', 'image', 'Q Nomme un fruit rouge.']);
    expect(next.freeBlocks![0]).not.toHaveProperty('over');
  });

  it('leaves a drawing over words that stay as written over them', () => {
    const { conversion, next } = convert(paperWith(text('Cite un arbre.'), image({ over: 'behind', inset: { left: 20, top: 1 }, ratio: 20 }), text('Complète la flèche du dessin.')),
      answer({ questions: [question('Cite un arbre.'), question('Complète la flèche du dessin.')] }));
    expect(conversion.items.map((item) => item.doubt)).toEqual([null, 'picture']);
    expect(next.freeBlocks).toMatchObject([{ kind: 'image', over: 'behind', inset: { left: 20, top: 1 } }, { kind: 'text', paragraphs: ['Complète la flèche du dessin.'] }]);
  });

  it('keeps a drawing over the blank lines under a question where it was drawn', () => {
    const { next } = convert(paperWith(text('1) Trace un segment.'), image({ over: 'front', inset: { left: 20, top: 3 }, ratio: 20 }), text('', '', '', '')), answer({ questions: [question('Trace un segment.')] }));
    expect(next.parts[0].questions).toHaveLength(1);
    expect(next.freeBlocks).toMatchObject([{ kind: 'image', over: 'front', inset: { left: 20, top: 3 } }, { kind: 'text', paragraphs: ['', '', '', ''] }]);
  });

  it('keeps the paper’s picture rather than one the AI would draw again', () => {
    const shape = { kind: 'square', measures: {} } as unknown as ImportedQuestion['shape'];
    const { next, order } = convert(paperWith(text('1) Calcule le périmètre du carré.'), image()), answer({ questions: [question('Calcule le périmètre du carré.', { shape, review: 'shape' })] }));
    expect(order).toEqual(['Q Calcule le périmètre du carré.', 'image']);
    expect(next.parts[0].questions[0].shape).toBeUndefined();
  });
});

describe('numbered lines to answer on', () => {
  it('stay when the AI leaves them out, in the place of its answer lines', () => {
    const lines = ['1) ……………………', '2) ……………………'];
    const { conversion, next, order } = convert(paperWith(text('Cite deux organes des sens :', ...lines)), answer({ questions: [question('Cite deux organes des sens :', { lines: 2 })] }));
    expect(conversion.items[0].doubt).toBeNull();
    expect(order).toEqual([`Q ${['Cite deux organes des sens :', ...lines].join('\n')}`]);
    expect(next.parts[0].questions[0].lines).toBe(0);
  });

  it('go to the question they stand under in a table that has two', () => {
    const { conversion, next } = convert(
      paperWith(table([['Cite deux organes'], ['a) ……………………\nb) ……………………'], ['Explique le rôle du cerveau'], ['……………………']])),
      answer({ questions: [question('Cite deux organes'), question('Explique le rôle du cerveau', { lines: 1 })] }),
    );
    expect(conversion.items[0].doubt).toBeNull();
    expect(next.parts[0].questions.map(({ prompt, lines }) => [prompt, lines])).toEqual([['Cite deux organes\na) ……………………\nb) ……………………', 0], ['Explique le rôle du cerveau', 1]]);
  });

  it('stay under the picture they name', () => {
    const { order } = convert(paperWith(text('Nomme les parties de la fleur :'), image(), text('1 : ……………………', '2 : ……………………')),
      answer({ questions: [question('Nomme les parties de la fleur :', { type: 'label', pictures: [1], image: { src: PICTURE, width: 40 } } as Partial<ImportedQuestion>)] }));
    expect(order).toEqual(['Q Nomme les parties de la fleur :', '1 : ……………………|2 : ……………………']);
  });

  it('are not a calculation, nor a sentence with a gap', () => {
    expect(['1 : ……', '2) ....', 'ب- ……………', '1 : ……   2 : ……', '12 ...... 15', '1) Le cœur ……', '3 + ....', '……………'].map((line) => slotsOf(line))).toEqual([['1'], ['2'], ['ب'], ['1', '2'], [], [], [], []]);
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

describe('exercises a table frames, in a paper of two languages', () => {
  const first = table([['Exercice 1 : Je complète (3 points)'], ['Le cerveau commande le ……………………']]);
  const second = table([['Exercice 2 : Je réponds (5 points)'], ['Cite deux organes des sens.\n……………………']]);
  const senses = { ...table([['التمرين 1 : أختبر فرضياتي  (4 ن)'], ['ألاحظ الوثيقة وأقرأ النص ثم أجيب عن الأسئلة:'], ['أ - أين تنشأ الرسالة العصبية؟ (1 ن)\n……………………\nب - كيف تنتقل الرسالة إلى المخ؟ (3 ن)\n……………………\n……………………']]), pictures: [{ row: 1, column: 0, src: PICTURE, width: 60, ratio: 1 }] } as FreeBlock;
  const sorted = table([['التمرين 2 : أذكر عادة صحية  (6 ن)'], ['……………………']]);
  const newPage = { ...text(''), layout: [{ index: 0, pageBreak: true }] } as FreeBlock;
  const paper = () => paperWith(first, second, newPage, table([['النقطة: ……… / 10', 'الاسم: ……………']]), senses, sorted);
  const french = [question('Je complète\nLe cerveau commande le ……………………', { points: 3 }), question('Je réponds\nCite deux organes des sens.', { points: 5, lines: 1 })];
  const where = question('أين تنشأ الرسالة العصبية؟', { lines: 1 });
  const how = question('كيف تنتقل الرسالة إلى المخ؟', { lines: 2 });
  const habit = question('أذكر عادة صحية', { lines: 1 });
  const intro = 'التمرين 1 : أختبر فرضياتي\nألاحظ الوثيقة وأقرأ النص ثم أجيب عن الأسئلة:';
  const arabicOf = (next: ExamPaper) => next.parts[1].questions.map(({ prompt, points, sub }) => [prompt, points, Boolean(sub)]);
  const wanted = [[intro, 0, false], [where.prompt, 1, true], [how.prompt, 3, true], [`التمرين 2 : ${habit.prompt}`, 6, false]];

  it('begins a part where they are numbered from 1 again, each with its own marks', () => {
    const { next, conversion } = convert(paper(), answer({ questions: [...french, question('ألاحظ الوثيقة وأقرأ النص ثم أجيب عن الأسئلة:'), { ...where, sub: true, points: 1 }, { ...how, sub: true, points: 3 }, { ...habit, points: 6 }] }));
    expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null, null, null, null]);
    expect(next.header.numbering).toBe('part');
    expect(next.parts.map((part) => part.questions.reduce((sum, { points }) => sum + points, 0))).toEqual([8, 10]);
    expect(next.parts.map(({ planned }) => planned)).toEqual([0, 0]);
    expect(arabicOf(next)).toEqual(wanted);
    // The new page and the pupil's name stay before it.
    expect(next.freeBlocks!.filter(({ partId }) => partId === next.parts[1].id)).toEqual([]);
  });

  it('gives back the words over the questions, their letters and their marks when the AI left them out', () => {
    const { next, conversion } = convert(paper(), answer({ questions: [...french, where, how, habit] }));
    expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null, null, null, null]);
    expect(arabicOf(next)).toEqual(wanted);
    expect(next.parts[1].questions[0].image).toBeTruthy();
  });

  it('takes an exercise’s heading for its own first line, not for a part of the paper', () => {
    const { next } = convert(paper(), answer({ questions: french }, { title: 'التمرين 1 : أختبر فرضياتي', questions: [where, how] }, { title: 'التمرين 2 : أذكر عادة صحية', questions: [habit] }));
    expect(next.parts.map(({ title }) => title)).toEqual(['', '']);
    expect(arabicOf(next)).toEqual(wanted);
  });

  it('prints a part’s whole score while one of its exercises stays written', () => {
    const { next } = convert(paper(), answer({ questions: [french[0], where, how, habit] }));
    expect(next.parts.map(({ planned }) => planned)).toEqual([8, 0]);
  });

  it('leaves a paper of one series in one part', () => {
    const { next } = convert(paperWith(first, second), answer({ questions: french }));
    expect(next.parts).toHaveLength(1);
    expect(next.header.numbering).toBeUndefined();
  });

  it('keeps the marks the AI read, for the teacher to check, when those printed do not add up', () => {
    const odd = table([['Exercice 1 : Observe (4 points)'], ['a) Nomme un fruit rouge. (1 point)\nb) Nomme un légume vert. (1 point)']]);
    const { items } = readConversion(convertWriting(paperWith(odd))!, answer({ questions: [question('Nomme un fruit rouge.', { points: 2 }), question('Nomme un légume vert.', { points: 2 })] }));
    expect(items[0].doubt).not.toBeNull();
    expect(items[0].questions.filter(({ sub }) => sub).map(({ points }) => points)).toEqual([2, 2]);
  });
});

describe('questions of several kinds in one exercise', () => {
  const title = 'L’alimentation et la santé';
  const tick = 'Je coche les aliments bons pour la santé :';
  const sentence = 'La malnutrition est due au manque de ……………………';
  const heading = `Exercice 4 : ${title}`;
  const frame = (...body: string[]) => table([[`Exercice 4 : ${title} (3 points)`], [body.join('\n')]]);
  const mixed = () => paperWith(frame(tick, '☐ Fruits     ☐ Bonbons     ☐ Poisson', sentence), table([['Exercice 5 : Je nomme un organe (2 points)'], ['……………………']]));
  const foods = { type: 'mcq' as const, choices: ['Fruits', 'Bonbons', 'Poisson'].map((text) => ({ text, correct: text !== 'Bonbons' })) };
  const organ = question('Je nomme un organe', { points: 2, lines: 1 });
  const wanted = [['short_answer', heading, 0, false], ['mcq', tick, 1.5, true], ['fill_blank', sentence, 1.5, true], ['short_answer', `Exercice 5 : ${organ.prompt}`, 2, false]];
  const found = (next: ExamPaper) => next.parts[0].questions.map(({ type, prompt, points, sub }) => [type, prompt, points, Boolean(sub)]);
  const gapped = (over = {}) => question(sentence, { type: 'fill_blank', ...over });

  const answers: [string, ImportedQuestion[]][] = [
    ['as questions of their own', [question(tick, foods), gapped()]],
    ['with the title on the first', [question(`${title}\n${tick}`, { ...foods, points: 3 }), gapped()]],
    ['with the title as a question', [question(title, { points: 3 }), question(tick, foods), gapped()]],
    ['with the sentence in the instruction, over the boxes', [question(`${tick}\n${sentence}`, { ...foods, points: 3 })]],
    ['without the sentence', [question(tick, { ...foods, points: 3 })]],
  ];
  for (const [how, given] of answers) {
    it(`stay under its number, in the writing’s order, read ${how}`, () => {
      const { next, conversion } = convert(mixed(), answer({ questions: [...given, organ] }));
      expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null, null]);
      expect(found(next)).toEqual(wanted);
      expect(next.parts[0].questions[0].lines).toBe(0);
    });
  }

  it('keep the marks the AI gave each when they make the exercise’s', () => {
    const { next } = convert(mixed(), answer({ questions: [question(tick, { ...foods, points: 2 }), gapped({ points: 1 }), organ] }));
    expect(next.parts[0].questions.map(({ points }) => points)).toEqual([0, 2, 1, 2]);
  });

  it('take a letter under its title where the writing numbers them', () => {
    const numbered = () => paperWith(frame(`1) ${tick}`, '☐ Fruits     ☐ Bonbons     ☐ Poisson', `2) ${sentence}`));
    for (const given of [
      [question(tick, foods), gapped()],
      [question(`1) ${tick}`, foods), question(`2) ${sentence}`, { type: 'fill_blank' })],
      [question(title), question(tick, { ...foods, sub: true }), gapped({ sub: true })],
      [question(tick, foods), gapped({ sub: true })],
    ]) {
      const { next, conversion } = convert(numbered(), answer({ questions: given }));
      expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null]);
      expect(found(next)).toEqual(wanted.slice(0, 3));
    }
  });

  it('keep the title of a paper’s exercises, their questions numbered inside each', () => {
    const soil = table([['Exercice 1 : Les constituants et les types de sol (/4)'], ['1. Cite deux constituants du sol :\n………………………… et …………………………\n\n2. Écris : sableux, argileux ou humifère.\nSol riche en humus : …………………………\nSol qui laisse passer l’eau vite : …………………………']]);
    const living = table([['Exercice 2 : Le sol est un milieu vivant (/4)'], ['1. Entoure les êtres vivants du sol :\nVer de terre   -   Caillou   -   Fourmi   -   Sable\n2. Complète :\nLes animaux mangent les …………… qui poussent dans le ……………']]);
    const { next, conversion } = convert(paperWith(soil, living), answer({ questions: [
      question('Cite deux constituants du sol :\n………………………… et …………………………', { type: 'fill_blank', points: 2 }),
      question('Écris : sableux, argileux ou humifère.\nSol riche en humus : …………………………\nSol qui laisse passer l’eau vite : …………………………', { type: 'fill_blank', points: 2 }),
      question('Entoure les êtres vivants du sol :\n{Ver de terre}   -   Caillou   -   {Fourmi}   -   Sable', { type: 'mark', mark: 'circle', points: 2 }),
      question('Complète :\nLes animaux mangent les …………… qui poussent dans le ……………', { type: 'fill_blank', points: 2 }),
    ] }));
    expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null, null]);
    expect(next.parts[0].questions.map(({ prompt, points, sub }) => [prompt.split('\n')[0], points, Boolean(sub)])).toEqual([
      ['Exercice 1 : Les constituants et les types de sol', 0, false], ['Cite deux constituants du sol :', 2, true], ['Écris : sableux, argileux ou humifère.', 2, true],
      ['Exercice 2 : Le sol est un milieu vivant', 0, false], ['Entoure les êtres vivants du sol :', 2, true], ['Complète :', 2, true],
    ]);
  });

  for (const [first, second] of [['1.', '2.'], ['1)', '2)'], ['1-', '2-'], ['1/', '2/'], ['١)', '٢)']]) {
    it(`are taken without a doubt numbered « ${first} »`, () => {
      const { next, conversion } = convert(paperWith(frame(`${first} ${tick}`, '☐ Fruits     ☐ Bonbons     ☐ Poisson', `${second} ${sentence}`)), answer({ questions: [question(tick, foods), gapped()] }));
      expect(conversion.items[0].doubt).toBeNull();
      expect(found(next)).toEqual(wanted.slice(0, 3));
    });
  }

  it('are made from the paper’s own lines when the AI ran them together, mixed their words or left one out', () => {
    const soil = () => paperWith(table([['Exercice 1 : Les types de sol (/4)'], ['1. Cite deux constituants du sol :\n………………… et …………………\n\n2. Écris : sableux, argileux ou humifère.\nSol riche en humus : …………………\nSol qui laisse passer l’eau vite : …………………']]));
    const mixed = question('Cite deux constituants du sol. Écris : sableux, argileux ou humifère.\nCite deux constituants du sol : ………………… et …………………\nSol riche en humus : …………………\nSol qui laisse passer l’eau vite : …………………', { type: 'fill_blank', points: 4 });
    for (const over of [{}, { review: 'type' as const }]) {
      const { next, conversion } = convert(soil(), answer({ questions: [{ ...mixed, ...over }] }));
      expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null]);
      expect(found(next)).toEqual([
        ['short_answer', 'Exercice 1 : Les types de sol', 0, false],
        ['fill_blank', 'Cite deux constituants du sol :\n………………… et …………………', 2, true],
        ['fill_blank', 'Écris : sableux, argileux ou humifère.\nSol riche en humus : …………………\nSol qui laisse passer l’eau vite : …………………', 2, true],
      ]);
    }
    // The one it did read as the paper has it stays the AI's; the other is the paper's.
    const living = paperWith(table([['Exercice 2 : Le sol vivant (/4)'], ['1. Entoure les êtres vivants :\nCaillou   -   Fourmi\n2. Cite un animal du sol :\n……………………']]));
    const { next } = convert(living, answer({ questions: [question('Entoure les êtres vivants :\nCaillou - {Fourmi}', { type: 'mark', mark: 'circle', points: 4 })] }));
    expect(found(next).slice(1).map(([type, prompt, points]) => [type, prompt, points])).toEqual([['mark', 'Entoure les êtres vivants :\nCaillou - {Fourmi}', 2], ['short_answer', 'Cite un animal du sol :', 2]]);
    expect(next.parts[0].questions[2].lines).toBe(1);
  });

  it('stay one question when the heading is their instruction and the numbers are its lines', () => {
    const one = (heading: string, body: string, over: Partial<ImportedQuestion>, prompt = heading) => found(convert(paperWith(table([[`${heading} (/4)`], [body]])), answer({ questions: [question(prompt, { points: 4, ...over })] })).next);
    const [truth, gaps, sums] = ['Exercice 2 : Réponds par vrai ou faux', 'Exercice 3 : Complète les phrases', 'Exercice 4 : Calcule'];
    const statements = ['Le ver de terre vit dans le sol.', 'Le caillou est vivant.'];
    const choices = statements.map((words, index) => ({ text: words, correct: index === 0 }));
    expect(one(truth, `1. ${statements[0]} ………\n2. ${statements[1]} ………`, { type: 'true_false', choices })).toEqual([['true_false', truth, 4, false]]);
    expect(one(truth, `1. ${statements[0]}\n☐ Vrai   ☐ Faux\n2. ${statements[1]}\n☐ Vrai   ☐ Faux`, { type: 'true_false', choices })).toEqual([['true_false', truth, 4, false]]);
    const sentences = `${gaps}\nLe ver de terre vit dans le ……………\nLe cœur pompe le ……………`;
    expect(one(gaps, '1. Le ver de terre vit dans le ……………\n2. Le cœur pompe le ……………', { type: 'fill_blank' }, sentences)).toEqual([['fill_blank', sentences, 4, false]]);
    const calculations = `${sums}\n12 + 5 = ……\n8 x 3 = ……`;
    expect(one(sums, '1. 12 + 5 = ……\n2. 8 x 3 = ……', { type: 'fill_blank' }, calculations)).toEqual([['fill_blank', calculations, 4, false]]);
  });

  it('stay one question when the AI says their instruction again over each of its lines', () => {
    const { next, conversion } = convert(paperWith(table([['Exercice 3 : L’importance du sol (/3)'], ['Complète :\n1. Les plantes ont besoin de ……………\n2. Un sol fertile donne de ……………']])), answer({ questions: [
      question('Complète :\nLes plantes ont besoin de ……………', { type: 'fill_blank', points: 2, expected: 'terre' }), question('Complète :\nUn sol fertile donne de ……………', { type: 'fill_blank', points: 1 }),
    ] }));
    expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null]);
    expect(found(next)).toEqual([['fill_blank', 'Exercice 3 : L’importance du sol\nComplète :\nLes plantes ont besoin de ……………\nUn sol fertile donne de ……………', 3, false]]);
    expect(next.parts[0].questions[0].expected).toBe('terre\n');
  });

  it('are left to check where only some are numbered, or where the AI alone could tell', () => {
    const some = convert(paperWith(frame(tick, '☐ Fruits     ☐ Bonbons     ☐ Poisson', `1) ${sentence}`)), answer({ questions: [question(tick, foods), gapped()] }));
    expect(some.conversion.items[0].questions.some(({ sub }) => sub)).toBe(false);
    expect(some.conversion.items[0].doubt).toBe('words');
    const unread = convert(paperWith(frame(`1) ${tick}`, '☐ Fruits     ☐ Bonbons     ☐ Poisson', '2) Observe.\na) Où vit la vache ?\nb) Que mange-t-elle ?', `3) ${sentence}`)), answer({ questions: [question(tick, foods), gapped()] }));
    expect(unread.conversion.items[0].doubt).toBe('words');
    // Taken all the same, the title is still there.
    expect(unread.conversion.items[0].questions[0].prompt).toBe(heading);
  });

  it('are not made of one question’s own instruction', () => {
    const { next } = convert(paperWith(frame(tick, 'Attention aux sucreries.', '☐ Fruits     ☐ Bonbons     ☐ Poisson')), answer({ questions: [question(`${tick}\nAttention aux sucreries.`, foods)] }));
    expect(next.parts[0].questions.map(({ prompt }) => prompt)).toEqual([`${heading}\n${tick}\nAttention aux sucreries.`]);
  });
});

describe('an exercise’s own name', () => {
  it('stays on a line of the writing, given back over the question', () => {
    const { order } = convert(paperWith(text('Exercice 1 : Je complète (3 points)', 'Le cerveau commande le ……………')), answer({ questions: [question('Je complète\nLe cerveau commande le ……………', { type: 'fill_blank', points: 3 })] }));
    expect(order).toEqual(['Q Exercice 1 : Je complète\nLe cerveau commande le ……………']);
  });

  it('is written once, whether the AI gave it, its title alone, or neither', () => {
    const framed = () => paperWith(table([['Exercice 3 : L’importance du sol (3 points)'], ['Complète :\nUn sol fertile donne de bonnes ……………']]));
    for (const over of ['Exercice 3 : L’importance du sol\n', 'L’importance du sol\n', '']) {
      const { order } = convert(framed(), answer({ questions: [question(`${over}Complète :\nUn sol fertile donne de bonnes ……………`, { type: 'fill_blank', points: 3 })] }));
      expect(order).toEqual(['Q Exercice 3 : L’importance du sol\nComplète :\nUn sol fertile donne de bonnes ……………']);
    }
  });

  it('is printed in place of the number, on the paper and in Word, and the next question goes on from it', () => {
    const paper = clearedPaper(emptyPaper({ language: 'fr' }));
    paper.parts = [createPart('', 0, [createQuestion('short_answer', { prompt: 'Exercice 3 : Je réponds' }), createQuestion('short_answer', { prompt: 'Nomme un arbre.' })])];
    const numbers = questionNumbers(paper);
    expect([...numbers.values()]).toEqual([3, 4]);
    const html = renderToStaticMarkup(createElement(PaperPreview, { paper, numbers, activeQuestionId: null, showKey: false, emptyText: '' }));
    expect(html).not.toContain('<span class="num">3</span>');
    expect(html).toContain('<span class="num">4</span>');
    const word = strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']);
    expect(word).not.toContain('3. ');
    expect(word).toContain('4. ');
  });
});

describe('a paper converted in part', () => {
  const framed = (number: number, words: string) => table([[`Exercice ${number} : ${words} (2 points)`], ['……………………']]);
  const names = ['Je nomme un arbre', 'Je nomme un fruit', 'Je nomme un animal'];
  const read = () => answer({ questions: names.map((prompt) => question(prompt, { points: 2, lines: 1 })) });
  const numbersOf = (next: ExamPaper) => { const numbers = questionNumbers(next); return next.parts.flatMap((part) => part.questions.map(({ id, prompt }) => [prompt, numbers.get(id)])); };
  const converted = (paper: ExamPaper, given: ExamPaperImport, off: number[]) => {
    const conversion = readConversion(convertWriting(paper)!, given);
    const next = withConversion(conversion, new Set(conversion.items.filter((_, index) => !off.includes(index)).map(({ key }) => key)));
    if (typeof next === 'string') throw new Error(next);
    return next;
  };

  it('keeps the number of an exercise left as written for it alone', () => {
    const paper = () => paperWith(...names.map((words, index) => framed(index + 1, words)));
    const named = names.map((words, index) => `Exercice ${index + 1} : ${words}`);
    expect(numbersOf(converted(paper(), read(), [1]))).toEqual([[named[0], 1], [named[2], 3]]);
    expect(numbersOf(converted(paper(), read(), [0]))).toEqual([[named[1], 2], [named[2], 3]]);
    expect(numbersOf(converted(paper(), read(), []))).toEqual([[named[0], 1], [named[1], 2], [named[2], 3]]);
  });

  it('gives no number to a heading over the questions, nor to a table that names no exercise', () => {
    const paper = { ...paperWith(text('Exercice 1 : Les nombres'), table([['Nom', '……………………']])), parts: [createPart('', 0, [createQuestion('short_answer', { prompt: 'Compte.' })])] };
    expect([...questionNumbers(paper).values()]).toEqual([1]);
  });
});

describe('a picture the AI gave to the wrong question', () => {
  const other = 'data:image/png;base64,AQ==';
  const pictured = (heading: string, src: string) => ({ ...table([[heading], ['']]), pictures: [{ row: 1, column: 0, src, width: 60, ratio: 1 }] } as FreeBlock);
  const given = (number: number, src: string) => ({ pictures: [number], image: { src, width: 30 } });
  const printed = (next: ExamPaper) => JSON.stringify(next).match(/data:image/gu)?.length;
  const figure = (shapes = '') => ({ grid: true, columns: 32, rows: 10, axis: null, shapes });

  it('is what the pupil draws on: no empty frame is added under it, whatever the AI says of it', () => {
    const arrows = 'Trace les flèches : en rouge le sang qui part du cœur.';
    const heart = () => ({ ...table([['Exercice 5 : Le cœur (/4)'], [`1. ${arrows}\n2. Complète :\nLe cœur pompe le ……………`]]), pictures: [{ row: 1, column: 0, src: PICTURE, width: 80, ratio: 1 }] } as FreeBlock);
    const read = (over: Partial<ImportedQuestion>) => answer({ questions: [question(arrows, { type: 'figure', figure: figure(), ...over }), question('Complète :\nLe cœur pompe le ……………', { type: 'fill_blank' })] });
    // Left out, left to check, copied as its own, or set small beside its line.
    const beside = { linePictures: [1], itemPictures: { 1: PICTURE } } as Partial<ImportedQuestion>;
    for (const over of [{}, { review: 'drawing' }, { review: 'picture' }, { pictures: [1], image: { src: PICTURE, width: 47 } }, beside, { ...beside, review: 'drawing' }, { ...beside, prompt: `1. ${arrows}` }] as Partial<ImportedQuestion>[]) {
      const { conversion, next } = convert(paperWith(heart()), read(over));
      expect(conversion.items.map(({ doubt }) => doubt)).toEqual([null]);
      const drawn = next.parts[0].questions[1];
      expect([drawn.type, drawn.prompt, drawn.lines, drawn.points, drawn.sub, drawn.image?.src, drawn.linePictures]).toEqual(['short_answer', arrows, 0, 2, true, PICTURE, undefined]);
      expect(printed(next)).toBe(1);
    }
    // A picture under the words, on its own, stays there: no frame either.
    const under = convert(paperWith(text(arrows), image()), answer({ questions: [question(arrows, { type: 'figure', figure: figure() })] }));
    expect([under.next.parts[0].questions[0].type, printed(under.next)]).toEqual(['short_answer', 1]);
  });

  it('leaves the frame of a figure with no picture, or with something given to draw from', () => {
    const built = 'Construis un triangle EFG.';
    const typeOf = (block: FreeBlock, shapes: string) => convert(paperWith(block), answer({ questions: [question(built, { type: 'figure', figure: { grid: true, columns: 32, rows: 10, axis: null, shapes } })] })).next.parts[0].questions[0].type;
    expect(typeOf(text(built), '')).toBe('figure');
    expect(typeOf({ ...table([[built]]), pictures: [{ row: 0, column: 0, src: PICTURE, width: 60, ratio: 1 }] } as FreeBlock, 'E 2,9 F 10,9')).toBe('figure');
  });

  it('takes no frame from a figure to draw when it stands under other words', () => {
    const built = 'Construis un triangle ABC sur le quadrillage.';
    const read = (over: Partial<ImportedQuestion> = {}) => answer({ questions: [question(built, { type: 'figure', figure: figure(), ...over })] });
    const typeOf = (paper: ExamPaper, over?: Partial<ImportedQuestion>) => {
      const conversion = readConversion(convertWriting(paper)!, read(over));
      const next = withConversion(conversion, new Set(conversion.items.map(({ key }) => key))) as ExamPaper;
      return [next.parts[0].questions[0].type, next.parts[0].questions[0].image?.src, printed(next)];
    };
    const observe = 'Observe la photographie du système nerveux.';
    // Under the next question, which the AI did not read; also when it gave this one the picture.
    expect(typeOf(paperWith(text(`1) ${built}`, `2) ${observe}`), image()))).toEqual(['figure', undefined, 1]);
    expect(typeOf(paperWith(text(`1) ${built}`, `2) ${observe}`), image()), { pictures: [1], image: { src: PICTURE, width: 40 } } as Partial<ImportedQuestion>)).toEqual(['figure', undefined, 1]);
    expect(typeOf(paperWith(text(built, observe), image()))).toEqual(['figure', undefined, 1]);
    expect(typeOf(paperWith(text(built), text('Exercice 2 : Le corps', observe), image()))).toEqual(['figure', undefined, 1]);
    // In one table, a row lower.
    const rows = { ...table([[built], [observe]]), pictures: [{ row: 1, column: 0, src: PICTURE, width: 60, ratio: 1 }] } as FreeBlock;
    expect(typeOf(paperWith(rows))[0]).toBe('figure');
    // Its own picture, only named between them: drawn on, with no frame.
    expect(typeOf(paperWith(text(built, 'Document 1 : le quadrillage'), image()))[0]).toBe('short_answer');
  });

  it('takes no frame from a figure to draw for a picture at the foot of the page', () => {
    const built = 'Construis un triangle ABC sur le quadrillage.';
    const made = (over: Partial<ImportedQuestion>, ...blocks: FreeBlock[]) => {
      const { next } = convert(paperWith(text(built), ...blocks), answer({ questions: [question(built, { type: 'figure', figure: figure(), ...over })] }));
      const [drawn] = next.parts[0].questions;
      return [drawn.type, drawn.image, next.freeBlocks!.filter((block) => block.kind === 'image').length];
    };
    const foot = () => image({ foot: true, width: 80 });
    // Left out by the AI, given to the question as its own, or set beside its line.
    expect(made({}, foot())).toEqual(['figure', undefined, 1]);
    expect(made(given(1, PICTURE) as Partial<ImportedQuestion>, foot())).toEqual(['figure', undefined, 1]);
    expect(made({ linePictures: [1], itemPictures: { 1: PICTURE } } as Partial<ImportedQuestion>, foot())).toEqual(['figure', undefined, 1]);
    // Nor the lines ruled to write on.
    const ruled = convert(paperWith(text('Raconte ta journée au bord de la mer.'), foot()), answer({ questions: [question('Raconte ta journée au bord de la mer.', { type: 'writing', lines: 6, ruling: 'seyes' } as Partial<ImportedQuestion>)] }));
    expect(ruled.next.parts[0].questions[0].lines).toBe(6);
    // One under the words is still what the pupil draws on, with another at the foot.
    expect(made({}, image({ src: other }), foot())).toEqual(['short_answer', undefined, 2]);
  });

  it('stays in its own exercise, printed once, even when that one was not read', () => {
    const paper = paperWith(pictured('Exercice 1 : Je décris la plante', PICTURE), pictured('Exercice 2 : Je décris le cerveau', other));
    const { next, conversion } = convert(paper, answer({ questions: [question('Je décris la plante', given(2, other) as Partial<ImportedQuestion>)] }));
    expect(conversion.items[0].doubt).toBeNull();
    expect(next.parts[0].questions[0].image?.src).toBe(PICTURE);
    expect(printed(next)).toBe(2);
  });

  it('is not taken from after the next question', () => {
    const { next } = convert(paperWith(text('1) Nomme un arbre fruitier.', '2) Que montre cette image ?'), image()),
      answer({ questions: [question('Nomme un arbre fruitier.', given(1, PICTURE) as Partial<ImportedQuestion>), question('Que montre cette image ?')] }));
    expect(next.parts[0].questions[0].image).toBeUndefined();
    expect(printed(next)).toBe(1);
  });
});

describe('a question answered on the drawing under it', () => {
  const kept = (paper: ExamPaper) => toDocument(paper).blocks.map((block) => Boolean(block.kind === 'extension' && (block.data as { keep?: boolean }).keep));
  const asks = (over = {}) => createPart('', 0, [createQuestion('short_answer', { prompt: 'Je complète le schéma', lines: 0, ...over })]);
  const under = (part: ReturnType<typeof createPart>, block: FreeBlock): ExamPaper => ({ ...paperWith({ ...block, partId: part.id } as FreeBlock), parts: [part] });

  it('stays on its page, unless it has room of its own or another exercise follows', () => {
    const drawing = table([['', '1 : ……………………']]);
    expect(kept(under(asks(), drawing)).some(Boolean)).toBe(true);
    expect(kept(under(asks(), image())).some(Boolean)).toBe(true);
    expect(kept(under(asks({ lines: 2 }), drawing)).some(Boolean)).toBe(false);
    expect(kept(under(asks(), table([['Exercice 2 : Je réponds'], ['……………………']]))).some(Boolean)).toBe(false);
    expect(kept(under(asks(), text('Bon courage !'))).some(Boolean)).toBe(false);
  });
});

describe('a French paper and an Arabic one in the same file', () => {
  const dots = '……………………';
  const box = { ...table([['النقطة: ……… / 10', `الاسم: ${dots}`]]), align: ['center', 'right'] } as FreeBlock;
  const paper = () => {
    const written = paperWith(
      table([['Exercice 1 : Je cite un organe (12 points)'], [dots]]), table([['Exercice 2 : Je nomme un nerf (8 points)'], [dots]]), text(''), box,
      table([['التمرين 1 : أذكر عضوا (4 ن)'], [dots]]), table([['التمرين 2 : أسمي عصبا (6 ن)'], [dots]]),
    );
    return { ...written, header: { ...written.header, totalPoints: 20, showPoints: true } };
  };
  const asks = ['Je cite un organe', 'Je nomme un nerf', 'أذكر عضوا', 'أسمي عصبا'].map((prompt) => question(prompt, { lines: 1 }));
  const read = answer({ questions: asks });
  const taking = (...at: number[]) => {
    const conversion = readConversion(convertWriting(paper())!, read);
    expect(conversion.items).toHaveLength(4);
    return withConversion(conversion, new Set(at.map((index) => conversion.items[index].key))) as ExamPaper;
  };
  const shapeOf = (next: ExamPaper) => next.parts.map((part) => [part.questions.length, partScore(next, part)]);
  const boxOf = (next: ExamPaper) => next.freeBlocks!.flatMap((block) => (block.kind === 'table' ? block.rows.flat() : [])).find((cell) => cell.includes('النقطة'));

  it('stay two parts, each with its score, whichever the teacher converts', () => {
    for (const [taken, shape] of [
      [[0, 1, 2, 3], [[2, 20], [2, 10]]], [[0, 1], [[2, 20], [0, 10]]], [[2, 3], [[0, 20], [2, 10]]], [[1], [[1, 20], [0, 10]]], [[1, 2], [[1, 20], [1, 10]]],
    ] as [number[], number[][]][]) {
      const next = taking(...taken);
      expect(shapeOf(next)).toEqual(shape);
      expect(next.header.numbering).toBe('part');
      expect(separateScores(next)).toEqual([20, 10]);
      expect(scoredPoints({ ...next, header: { ...next.header, scoring: 'part' } })).toBe(20);
    }
    // The part left as written says what it is worth, in its own language, in Word as on the sheet.
    const half = taking(0, 1);
    const word = strFromU8(unzipSync(paperDocx({ ...half, header: { ...half.header, kind: 'local' } }, { key: false, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']);
    const worth = [...word.replace(/<[^>]+>/gu, '').matchAll(/(I|ثانيا|2)\. …+ \((\d+)([^)]*)/gu)].map((found) => found.slice(1).map((each) => each.trim()));
    expect(worth).toEqual([['I', '20', 'p'], ['ثانيا', '10', 'ن']]);
    // Nothing taken: the paper as it was.
    expect(taking().parts).toEqual([]);
  });

  it('stay two parts, each with its score, when the AI reads a title over either or both', () => {
    const [french, arabic] = ['Sciences de la vie', 'علوم الحياة والأرض'];
    for (const [over, under] of [['', arabic], [french, ''], [french, arabic]]) {
      const base = paper();
      const blocks = base.freeBlocks!;
      const written = { ...base, freeBlocks: [...(over ? [text(over)] : []), ...blocks.slice(0, 4), ...(under ? [text(under)] : []), ...blocks.slice(4)] };
      const conversion = readConversion(convertWriting(written)!, answer({ title: over, questions: asks.slice(0, 2) }, { title: under, questions: asks.slice(2) }));
      const own = conversion.items.filter((item) => item.questions.length);
      expect(own).toHaveLength(4);
      for (const taken of [[0, 1, 2, 3], [0, 1], [2, 3], [1], [2], [0, 3], [1, 2]]) {
        const next = withConversion(conversion, new Set(taken.map((index) => own[index].key))) as ExamPaper;
        const said = `${over} / ${under}, ${taken}`;
        expect([said, next.parts.length, next.parts.map((part) => partScore(next, part)), next.header.numbering, separateScores(next)]).toEqual([said, 2, [20, 10], 'part', [20, 10]]);
        expect(scoredPoints({ ...next, header: { ...next.header, scoring: 'part' } })).toBe(20);
        // Each title once, over its own exercises: its part's when a question under it is taken, else as written.
        [over, under].forEach((title, index) => {
          if (!title) return;
          expect(JSON.stringify(next).split(title)).toHaveLength(2);
          const part = next.parts[index];
          const written = next.freeBlocks!.some((block) => block.kind === 'text' && block.paragraphs.includes(title) && (block.partId ?? next.parts[0].id) === part.id);
          expect(part.title === title || written).toBe(true);
          if (taken.some((at) => (at < 2 ? 0 : 1) === index)) expect(part.title).toBe(title);
        });
      }
    }
  });

  it('are numbered on, not again, where a title stands among one series’ exercises', () => {
    const written = paperWith(text('Lecture'), table([['Exercice 1 : Je cite un organe (6 points)'], [dots]]), text('Écriture'), table([['Exercice 2 : Je nomme un nerf (4 points)'], [dots]]));
    const { next } = convert(written, answer({ title: 'Lecture', questions: [asks[0]] }, { title: 'Écriture', questions: [asks[1]] }));
    expect(next.parts.map(({ title, planned }) => [title, planned])).toEqual([['Lecture', 0], ['Écriture', 0]]);
    expect(next.header.numbering).toBeUndefined();
  });

  it('say the same score in the box over the Arabic part once they make one', () => {
    const next = taking(0, 1, 2, 3);
    expect(boxOf(next)).toBe('النقطة: ……… / 10');
    const together = scalePaperPoints(next, 20);
    expect([scoredPoints(together), shapeOf(together)]).toEqual([20, [[2, 13.5], [2, 6.5]]]);
    expect(boxOf(together)).toBe('النقطة: ……… / 6.5');
    const word = strFromU8(unzipSync(paperDocx(together, { key: false, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']);
    expect(word).toContain('/ 6.5');
    expect(word).not.toContain('/ 10');
    // Left as written, its marks stay, and its box with them.
    const french = scalePaperPoints(taking(0, 1), 20);
    expect([shapeOf(french), boxOf(french)]).toEqual([[[2, 10], [0, 10]], 'النقطة: ……… / 10']);
  });
});
