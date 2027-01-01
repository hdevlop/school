import { describe, expect, it } from 'bun:test';
import { freeTextFits, type ExamPaper, type ExamPaperHeader, type FreeBlock, type FreeTextBlock } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper, newPaperId, paperPoints, questionNames } from '@/features/Exams/paper/config/examPaperModel';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';
import { leadingNumber } from '@/features/Exams/paper/config/writingQuestion';
import { writtenPoints } from '@/features/Exams/paper/config/writtenPoints';
import {
  framedExercises, initialChoices, readWrittenExercises, withWrittenExercises,
  type WrittenChoices, type WrittenExercise, type WrittenQuestion, type WrittenReading, type WrittenResult,
} from '@/features/Exams/paper/config/writtenExercises';

const gap = { partId: null, beforeQuestionId: null };
const text = (paragraphs: string[], extra: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ kind: 'text', id: newPaperId(), ...gap, paragraphs, ...extra });
const lines = (count: number, ruling: 'dotted' | 'seyes' | 'box' = 'dotted'): FreeBlock => ({ kind: 'lines', id: newPaperId(), ...gap, count, ruling });
const table = (rows: string[][], extra = {}): FreeBlock => ({ kind: 'table', id: newPaperId(), ...gap, rows, align: rows[0].map(() => 'left' as const), header: false, ...extra });
const paperWith = (blocks: FreeBlock[], header: Partial<ExamPaperHeader> = {}, parts: ExamPaper['parts'] = []): ExamPaper =>
  ({ ...emptyPaper({ header: { kind: 'continuous', showPoints: true, ...header } }), parts, freeBlocks: blocks });

const exercisesOf = (reading: WrittenReading) => reading.items.filter((item): item is WrittenExercise => item.kind === 'exercise');
const questionsOf = (reading: WrittenReading) => reading.items.filter((item): item is WrittenQuestion => item.kind === 'question');
function made(reading: WrittenReading, choices: WrittenChoices = initialChoices(reading), options = {}): WrittenResult {
  const result = withWrittenExercises(reading, choices, options);
  if (typeof result === 'string') throw new Error(result);
  expect(freeTextFits(result.paper.freeBlocks ?? [])).toBe(true);
  return result;
}
const read = (paragraphs: string[], header: Partial<ExamPaperHeader> = {}) => readWrittenExercises(paperWith([text(paragraphs)], header));
/** Each question as « 2b type points: words ». */
const shown = ({ paper }: WrittenResult) => {
  const names = questionNames(paper);
  return paper.parts.map((part) => [part.title, ...part.questions.map((q) => `${names.get(q.id)} ${q.type} ${q.points}: ${q.prompt.replaceAll('\n', ' / ')}`)]);
};
const writingOf = (paper: ExamPaper) => (paper.freeBlocks ?? []).map((block) => (block.kind === 'text' ? block.paragraphs.join(' / ') : block.kind));

describe('exercises, questions and their points', () => {
  it('reads a French paper written freely', () => {
    const reading = read([
      'Lis bien les consignes.', '',
      'Exercice 1 : Calcul (6 pts)', '1) Calcule : (2 pts)', '245 + 378 = ……', '12 × 4 = ……', '2) Quelle est la capitale ? (4 pts)', 'a) Rabat *', 'b) Paris', 'c) Rome', '',
      'Exercice 2 (4 points)', '1) Complète : le chat ………… la souris.', '2) Explique pourquoi.', '………………………………', '………………………………', 'Bon courage !',
    ]);
    const choices = initialChoices(reading);
    const result = made(reading, choices);
    expect(shown(result)).toEqual([
      ['Exercice 1 : Calcul', '1 operations 2: Calcule :', '2 mcq 4: Quelle est la capitale ?'],
      ['Exercice 2', '3 fill_blank 2: Complète : le chat ………… la souris.', '4 short_answer 2: Explique pourquoi.'],
    ]);
    expect(result.paper.parts.map((part) => part.planned)).toEqual([6, 4]);
    const [calcul, capital, , why] = result.paper.parts.flatMap((part) => part.questions);
    expect(calcul.pairs.map((pair) => pair.left)).toEqual(['245 + 378', '12 × 4']);
    expect(capital.choices.map((choice) => choice.text)).toEqual(['Rabat', 'Paris', 'Rome']);
    expect(capital.correctChoiceId).toBe(capital.choices[0].id);
    expect(why.lines).toBe(2);
    // What is no question stays written, in its place; the empty lines that only kept things apart go.
    expect(writingOf(result.paper)).toEqual(['Lis bien les consignes.', 'Bon courage !']);
    expect(result.paper.freeBlocks!.at(-1)).toMatchObject({ partId: result.paper.parts[1].id, beforeQuestionId: null });
    expect(paperPoints(result.paper)).toBe(10);
    expect(reading.restarts).toBe(true);
    expect(questionNames(made(reading, choices, { restart: true }).paper).get(why.id)).toBe('2');
  });

  it('reads an Arabic paper', () => {
    const reading = read([
      'التمرين الأول : (٥ نقط)', '1- أكتب العدد ٤٥ بالحروف.', '2- أصنف الكلمات :', 'أ) ما جمع كلمة قلم ؟', 'ب) ما مفرد كلمة كتب ؟',
      'التَّمْرِينُ الثَّانِي', '1- أرتب الجمل :', 'بالتوفيق',
    ]);
    const { paper } = made(reading);
    expect(paper.parts.map((part) => [part.title, part.planned])).toEqual([['التمرين الأول', 5], ['التَّمْرِينُ الثَّانِي', 0]]);
    expect([...questionNames(paper).values()]).toEqual(['1', '2', '2أ', '2ب', '3']);
    // Five points among the question and the two lettered ones; the one over them has theirs.
    expect(paper.parts[0].questions.map((question) => question.points)).toEqual([1.5, 0, 1.5, 2]);
    expect(writingOf(paper)).toEqual(['بالتوفيق']);
  });

  it('gives a sub-question its letter, a head what is left of its points', () => {
    const { paper } = made(read(['1) Observe la carte. (5 pts)', 'a) Cite deux villes. (1 pt)', 'b) Explique leur place.', '2) Trace une droite et place 3 points']));
    expect(shown({ paper } as WrittenResult)).toEqual([['', '1 short_answer 0: Observe la carte.', '1a short_answer 1: Cite deux villes.', '1b short_answer 4: Explique leur place.', '2 short_answer 1: Trace une droite et place 3 points']]);
    expect(paper.parts[0].questions.map((question) => Boolean(question.sub))).toEqual([false, true, true, false]);
  });

  it.each([
    ['Calcule (2 pts)', 2], ['Calcule (/5)', 5], ['Calcule [1,5 point]', 1.5], ['احسب (٣ نقط)', 3], ['Note : ……… / 10', 10], ['Trouve : 2 pts', 2], ['Écris (sur 4)', 4],
  ])('reads the points of « %s »', (line, value) => expect(writtenPoints(line)?.value).toBe(value));
  it.each(['Écris ton nom /2', 'Que vaut x ? /2', 'Complète (voir le texte) /3', 'Exercice 1 – Grammaire /4', '245 + 378 = /2', 'ضع علامة مناسبة /٢'])(
    'reads a score after words, « %s »', (line) => expect(writtenPoints(line)).not.toBeNull());
  it.each([
    'Simplifie x/2', 'Simplifie x / 2', 'Calcule (x + 1)/3', 'Calcule (x + 1) / 3', 'احسب س/٢', 'احسب س / ٢', 'Simplifie x²/2', 'Simplifie √x / 2', 'Simplifie 2x / 3',
    'Simplifie ab / 2', 'Calcule sin(alpha) / 2', 'Calcule (longueur + largeur) / 2', 'Calcule base × hauteur / 2', 'Mesure ABC / 3', 'Simplifie 5! / 2', 'احسب (س + ١)/٣',
  ])('leaves a quotient whole, « %s »', (line) => {
    expect(writtenPoints(line)).toBeNull();
    const [question] = questionsOf(read([`1) ${line}`]));
    expect(question).toMatchObject({ points: 1, pointsFrom: 'usual', words: line });
    const { prompt } = made(read([`1) ${line} (2 pts)`])).paper.parts[0].questions[0];
    expect(prompt).toBe(line);
  });
  it.each(['Calcule 3 / 4', 'Place 3 points', 'Exercice (2)', 'La page 5', 'Écris (0 pt)', 'Trouve (1,3 pts)'])('finds none in « %s »', (line) => expect(writtenPoints(line)).toBeNull());
  it.each([['2) Calcule', 2, ')'], ['3- اكتب', 3, '-'], ['٤ – أكتب', 4, '-'], ['1/ Trace', 1, '/'], ['Question 4 : Lis', 4, 'question'], ['السؤال 2 : اقرأ', 2, 'question']])(
    'reads the number of « %s »', (line, value, style) => expect(leadingNumber(line)).toMatchObject({ value, style }));
  it.each(['3/4 de 12', '12 - 5 = 7', '3.5 kg', '2025-2026', '1)'])('finds no number before « %s »', (line) => expect(leadingNumber(line)).toBeNull());
});

describe('what names an exercise', () => {
  const titles = (paragraphs: string[]) => exercisesOf(read(paragraphs)).map((item) => [item.title, item.planned ?? null]);
  it.each([
    ['Exercice 3 : (4 pts)', 'Exercice 3'], ['Exercice n° 2', 'Exercice n° 2'], ['Partie II : Géométrie', 'Partie II : Géométrie'], ['Première partie :', 'Première partie'],
    ['2ème exercice', '2ème exercice'], ['Problème :', 'Problème'], ['Activity 1', 'Activity 1'], ['الوضعية الثانية', 'الوضعية الثانية'], ['تمرين رقم 3 :', 'تمرين رقم 3'], ['النشاط 2', 'النشاط 2'],
  ])('« %s »', (line, title) => expect(titles([line, '1) Lis.'])).toEqual([[title, line.includes('4 pts') ? 4 : null]]));
  it.each(['Partie de cartes entre amis', 'Les exercices sont faciles', 'Partons en voyage', 'Partie a compléter'])('not « %s »', (line) => expect(titles([line, 'Suite du texte.'])).toEqual([]));

  it('a series of numerals, never one alone', () => {
    expect(titles(['I- Lecture', '1) Lis.', 'II- Langue (6 pts)', '1) Écris.'])).toEqual([['I- Lecture', null], ['II- Langue', 6]]);
    expect(titles(['أولا : القراءة', '1) اقرأ', 'ثانيا : اللغة', '1) اكتب'])).toHaveLength(2);
    expect(titles(['V. Hugo', 'Un texte.'])).toEqual([]);
  });

  it('titles over numbered questions are ticked only when there are several', () => {
    const bold = (paragraphs: string[], titled: string[]) => {
      const block = text(paragraphs);
      const runs = titled.map((title) => { const start = freeValue(block).indexOf(title); return { start, end: start + title.length, bold: true as const }; });
      return readWrittenExercises(paperWith([{ ...block, runs }]));
    };
    const several = bold(['Grammaire (6 pts)', '1) Lis.', 'Lexique', '1) Écris.'], ['Lexique']);
    expect(made(several).paper.parts.map((part) => part.title)).toEqual(['Grammaire', 'Lexique']);
    const one = bold(['Contrôle de français', '1) Lis.', '2) Écris.'], ['Contrôle de français']);
    expect(exercisesOf(one)).toHaveLength(1);
    expect(writingOf(made(one).paper)).toEqual(['Contrôle de français']);
  });

  it('a problem with its statement is a question', () => {
    const { paper } = made(read(['1) Calcule 3 fois 4.', 'Problème : Sara a 12 dh.', 'Combien lui reste-t-il ?']));
    expect(paper.parts[0].questions.map((question) => question.prompt)).toEqual(['Calcule 3 fois 4.', 'Problème : Sara a 12 dh.\nCombien lui reste-t-il ?']);
  });
});

describe('an exercise without numbers', () => {
  it('is one question, its heading’s instruction taken', () => {
    expect(shown(made(read(['Exercice 1 (3 pts) — Entoure les verbes :', 'manger – table – courir'])))).toEqual([['', '1 short_answer 3: Exercice 1 — Entoure les verbes : / manger – table – courir']]);
    expect(shown(made(read(['Exercice 2 : Je coche les bonnes réponses (2 points)', '☐ Le soleil est une étoile.', '☐ La lune est une planète.'])))).toEqual([['', '2 mcq 2: Exercice 2 : Je coche les bonnes réponses']]);
  });
  it('keeps its own title when it asks nothing', () => {
    expect(shown(made(read(['Exercice 1 : Le sol (4 pts)', 'Cite deux sols : …………'])))).toEqual([['', '1 fill_blank 4: Exercice 1 : Le sol / Cite deux sols : …………']]);
  });
  it('has lettered questions numbered by the paper', () => {
    expect(shown(made(read(['Exercice 1 (4 pts)', 'a) Calcule le total.', 'b) Explique ton calcul.'])))).toEqual([['', '1 short_answer 0: Exercice 1', '1a short_answer 2: Calcule le total.', '1b short_answer 2: Explique ton calcul.']]);
  });
  it('leaves a reading text alone', () => {
    const story = Array.from({ length: 70 }, () => 'mot').join(' ');
    const result = made(read(['Exercice 1 : La lecture', story]));
    expect(result.questions.size).toBe(0);
    expect(writingOf(result.paper)).toEqual([story]);
  });
});

describe('numbers that are not questions', () => {
  it('operations numbered under an instruction', () => {
    const { paper } = made(read(['1) Pose et effectue :', '1) 245 + 378 =', '2) 12 × 4 =', '2) Trace un carré.']));
    expect(paper.parts[0].questions.map((question) => [question.type, question.pairs.map((pair) => pair.left)])).toEqual([['operations', ['245 + 378', '12 × 4']], ['short_answer', []]]);
  });
  it('another numbering inside a question', () => {
    expect(shown(made(read(['1) Range dans l’ordre :', '1. semer', '2. récolter', '2) Écris la suite.'])))[0]).toEqual(['', '1 short_answer 1: Range dans l’ordre : / 1. semer / 2. récolter', '2 short_answer 1: Écris la suite.']);
  });
  it('a numbering that goes back keeps going', () => {
    expect(questionsOf(read(['4- Lis.', '5- Écris.', '4 – Trace.', '5- Colorie.'])).map((item) => item.label)).toEqual(['4-', '5-', '4 –', '5-']);
  });
  it('Word’s own numbers, which are not in the words', () => {
    const block = text(['Lis le mot.', 'un exemple', 'Écris la date.'], { layout: [{ index: 0, list: 'number' }, { index: 1, list: 'bullet' }, { index: 2, list: 'number' }] });
    const reading = readWrittenExercises(paperWith([block]));
    expect(shown(made(reading))).toEqual([['', '1 short_answer 1: Lis le mot. / • un exemple', '2 short_answer 1: Écris la date.']]);
  });
});

describe('answers', () => {
  it('on one line', () => {
    const [question] = made(read(['1) Quelle est la couleur du ciel ?', 'a) bleu    b) vert    c) rouge'])).paper.parts[0].questions;
    expect(question.choices.map((choice) => choice.text)).toEqual(['bleu', 'vert', 'rouge']);
  });
  it('end their question: what follows them stays written', () => {
    const result = made(read(['1) Quelle est la couleur du ciel ?', 'a) bleu', 'b) vert', 'Justifie : ………………', '2) Lis.']));
    expect(result.paper.parts[0].questions[0].choices).toHaveLength(2);
    expect(writingOf(result.paper)).toEqual(['Justifie : ………………']);
    expect(result.paper.freeBlocks![0].beforeQuestionId).toBe(result.paper.parts[0].questions[1].id);
  });
  it('the last may go on to the next line, its mark with it', () => {
    const result = made(read(['1) Quelle est la capitale ?', 'a) Paris', 'b) Le', 'Caire *', '', 'Justifie.']));
    const [question] = result.paper.parts[0].questions;
    expect(question.choices.map((choice) => choice.text)).toEqual(['Paris', 'Le Caire']);
    expect(question.correctChoiceId).toBe(question.choices[1].id);
    expect(writingOf(result.paper)).toEqual(['Justifie.']);
  });
  it('the same two beside each sentence are not one question’s answers', () => {
    expect(questionsOf(read(['1) Vrai ou faux :', 'La lune brille. Vrai ☐ Faux ☐', 'Le feu gèle. Vrai ☐ Faux ☐']))[0].type).not.toBe('mcq');
  });
  it('dots between sentences stay between them', () => {
    const [question] = made(read(['1) Mets au pluriel :', 'Le chat dort.', '………………………', 'La fleur pousse.', '………………………'])).paper.parts[0].questions;
    expect([question.type, question.prompt]).toEqual(['fill_blank', 'Mets au pluriel :\nLe chat dort.\n………………………\nLa fleur pousse.\n………………………']);
  });
});

describe('what is not words', () => {
  it('a table after the words stays under its question, without lines of its own', () => {
    const result = made(readWrittenExercises(paperWith([text(['1) Complète le tableau :']), table([['a', 'b'], ['', '']]), text(['2) Écris.'])])));
    const [first, second] = result.paper.parts[0].questions;
    expect([first.prompt, first.lines]).toEqual(['Complète le tableau :', 0]);
    expect(result.paper.freeBlocks).toMatchObject([{ kind: 'table', beforeQuestionId: second.id }]);
  });
  it('with words again after it, the question is its instruction alone', () => {
    const reading = readWrittenExercises(paperWith([text(['1) Complète :', '………… mange.']), table([['a']]), text(['………… dort.', '2) Écris.'])]));
    expect(questionsOf(reading)[0].whole).toBe(false);
    const result = made(reading);
    expect(writingOf(result.paper)).toEqual(['………… mange.', 'table', '………… dort.']);
  });
  it('an answer area becomes its lines, once', () => {
    const result = made(readWrittenExercises(paperWith([text(['1) Raconte.']), lines(6, 'seyes'), text(['2) Dessine.']), lines(8, 'box')])));
    expect(result.paper.parts[0].questions.map((question) => [question.lines, question.ruling])).toEqual([[6, 'seyes'], [0, undefined]]);
    expect(writingOf(result.paper)).toEqual(['lines']);
  });
  it('coloured words stay as they are, under the instruction', () => {
    const block = text(['1) Recopie :', 'le ciel bleu', '2) Lis.']);
    const start = freeValue(block).indexOf('bleu');
    const bright = (color: string) => questionsOf(readWrittenExercises(paperWith([{ ...block, runs: [{ start, end: start + 4, color }] }])))[0].whole;
    expect([bright('0000ff'), bright('1f2937')]).toEqual([false, true]);
  });
  it('keeps a page break and a paragraph’s own marks', () => {
    const block = text(['1) Lis.', '2) Écris.', 'Exercice 2', '1) Trace.'], { layout: [{ index: 0, points: 3 }, { index: 1, pageBreak: true }, { index: 2, pageBreak: true }] });
    const result = made(readWrittenExercises(paperWith([block])));
    const [one, two] = result.paper.parts[0].questions;
    expect([one.points, two.pageBreak]).toEqual([3, true]);
    expect(result.paper.freeBlocks).toMatchObject([{ paragraphs: [''], layout: [{ index: 0, pageBreak: true }], partId: result.paper.parts[0].id }]);
  });
});

it('an empty line with a page break or marks stays, around a question', () => {
  const block = text(['', '1) Lis.', '', '2) Écris.', ''], { layout: [{ index: 0, points: 2 }, { index: 2, pageBreak: true }, { index: 4, points: 1 }] });
  const { paper } = made(readWrittenExercises(paperWith([block])));
  expect(paper.freeBlocks!.map((item) => (item as FreeTextBlock).layout)).toEqual([[{ index: 0, points: 2 }], [{ index: 0, pageBreak: true }], [{ index: 0, points: 1 }]]);
  expect(paperPoints(paper)).toBe(5);
});

describe('exercises in a frame', () => {
  const grid = table([['Exercice 1 (2 pts) — Coche :', ''], ['Regarde bien.', ''], ['chat', '☐']], { header: true, merges: [{ row: 0, column: 0, rows: 1, columns: 2 }, { row: 1, column: 0, rows: 1, columns: 2 }] });
  const box = table([['Exercice 2 : Le sol (4 pts)'], ['1. Lis.\n2. Écris.']]);
  const paper = paperWith([grid, box, table([['Mot', 'Sens']])]);
  it('are counted, and left alone until asked', () => {
    expect(framedExercises(paper)).toBe(2);
    expect(readWrittenExercises(paper).items).toEqual([]);
  });
  it('come out with their words; a table inside stays one', () => {
    const result = made(readWrittenExercises(paper, { framed: true }));
    expect(shown(result)).toEqual([['Exercice 1', '1 short_answer 2: Coche : / Regarde bien.'], ['Exercice 2 : Le sol', '2 short_answer 2: Lis.', '3 short_answer 2: Écris.']]);
    expect(result.paper.freeBlocks).toMatchObject([{ kind: 'table', rows: [['chat', '☐']], header: false }, { kind: 'table', rows: [['Mot', 'Sens']] }]);
  });
});

describe('the teacher’s choices', () => {
  const reading = read(['Exercice 1', '1) Lis.', 'Le texte est court.', 'a) Que dit-il ?', 'b) Pourquoi ?', '2) Écris.']);
  const start = initialChoices(reading);
  const off = (...keys: string[]) => ({ ...start, ...Object.fromEntries(keys.map((key) => [key, { ...start[key], on: false }])) });
  const [exercise] = exercisesOf(reading);
  const [lis, , , ecris] = questionsOf(reading);

  it('nothing ticked leaves the paper as written', () => {
    const result = made(reading, off(...reading.items.map((item) => item.key)));
    expect([result.paper.parts, writingOf(result.paper)]).toEqual([[], writingOf(reading.paper)]);
  });
  it('an unticked title or question stays in its place', () => {
    expect(writingOf(made(reading, off(exercise.key)).paper)).toEqual(['Exercice 1']);
    const result = made(reading, off(ecris.key));
    expect(writingOf(result.paper)).toEqual(['2) Écris.']);
  });
  it('a sub-question whose question is not taken stands alone', () => {
    const { paper } = made(reading, off(lis.key));
    expect([...questionNames(paper).values()]).toEqual(['1', '2', '3']);
    expect(writingOf(paper)).toEqual(['1) Lis. / Le texte est court.']);
  });
  it('type, points and words are the teacher’s; its question keeps its id while the choice stands', () => {
    const choices = { ...start, [lis.key]: { on: true, type: 'fill_blank' as const, whole: false, points: 2.5 } };
    const first = made(reading, choices).paper.parts[0].questions;
    expect(first[0]).toMatchObject({ type: 'fill_blank', prompt: 'Lis.', points: 2.5 });
    expect(made(reading, { ...choices, [ecris.key]: { ...start[ecris.key], points: 4 } }).paper.parts[0].questions[0].id).toBe(first[0].id);
  });
});

describe('letters in capitals', () => {
  it('are sub-questions', () => {
    const reading = read(['Exercice 1', '1) Réponds aux questions.', 'A) Explique pourquoi.', 'B) Calcule le total.']);
    expect(questionsOf(reading).map((item) => [item.label, item.words])).toEqual([['1)', 'Réponds aux questions.'], ['A)', 'Explique pourquoi.'], ['B)', 'Calcule le total.']]);
    expect(shown(made(reading))).toEqual([['Exercice 1', '1 short_answer 0: Réponds aux questions.', '1a short_answer 1: Explique pourquoi.', '1b short_answer 1: Calcule le total.']]);
  });
  it.each([['A.', 'B.'], ['A -', 'B -'], ['A–', 'B–'], ['A)', 'B)']])('written « %s »', (a, b) => {
    const { paper } = made(read(['Exercice 1', `${a} Explique pourquoi.`, `${b} Calcule le total.`]));
    expect(paper.parts[0].questions.map((question) => question.prompt)).toEqual(['Exercice 1', 'Explique pourquoi.', 'Calcule le total.']);
  });
  it('are answers when short, over answers of their own in small letters too', () => {
    expect(shown(made(read(['1) Quelle est la capitale ?', 'A) Rabat', 'B) Paris'])))).toEqual([['', '1 mcq 1: Quelle est la capitale ?']]);
    const { paper } = made(read(['1) Réponds.', 'A) Quelle est la capitale ?', 'a) Rabat *', 'b) Paris', 'B) Explique ton choix.']));
    expect(shown({ paper } as WrittenResult)).toEqual([['', '1 short_answer 0: Réponds.', '1a mcq 1: Quelle est la capitale ?', '1b short_answer 1: Explique ton choix.']]);
    expect(paper.parts[0].questions[1].choices.map((choice) => choice.text)).toEqual(['Rabat', 'Paris']);
  });
  it('are not a name’s initial', () => {
    expect(shown(made(read(['Exercice 1', 'A. Dumas est un auteur.', 'Cite un roman.'])))).toEqual([['', '1 short_answer 1: Exercice 1 / A. Dumas est un auteur. / Cite un roman.']]);
  });
});

describe('a question made another type', () => {
  const asType = (paragraphs: string[], type: WrittenQuestion['type']) => {
    const reading = read(paragraphs);
    const [item] = questionsOf(reading);
    const start = initialChoices(reading);
    return made(reading, { ...start, [item.key]: { ...start[item.key], type } }).paper;
  };
  it.each(['short_answer', 'fill_blank', 'operations'] as const)('%s never shows which answer is right', (type) => {
    for (const answers of [['a) Rabat *', 'b) Paris'], ['a)Rabat *', 'b)Paris'], ['a) Rabat **', 'b) Paris'], ['a) Rabat *    b) Paris'], ['☐ Rabat * ☐ Paris'], ['a) Paris', 'b) Le', 'Caire *'], ['a) Rabat * (2 pts)', 'b) Paris'], ['A) Rabat *', 'B) Paris']]) {
      const paper = asType(['1) Quelle est la capitale ?', ...answers], type);
      const [{ prompt }] = paper.parts[0].questions;
      expect(prompt).not.toContain('*');
      expect(prompt.match(/\p{L}{3,}/gu)).toEqual(['1) Quelle est la capitale ?', ...answers].join(' ').replace('(2 pts)', '').match(/\p{L}{3,}/gu));
    }
  });
  it('keeps the stars that mark no answer', () => {
    expect(asType(['1) Calcule 3 * 4 *', 'et explique *'], 'fill_blank').parts[0].questions[0].prompt).toBe('Calcule 3 * 4 *\net explique *');
  });
});

describe('an exercise worth quarter points a question', () => {
  // Two exercises, so that each stays a part of its own.
  const other = ['Exercice 2 (2 pts)', '1) Écris la date.'];
  const asked = (points: string, count: number) => read([`Exercice 1 (${points})   [0,25 × ${count}]`, ...Array.from({ length: count }, (_, index) => `${index + 1}) Nomme l’organe ${'ABCD'[index]}.`), ...other]);
  it.each([['1 pt', 3, [0.25, 0.25, 0.5], 'uneven'], ['0,5 pt', 2, [0.25, 0.25], 'shared'], ['1 pt', 4, [0.25, 0.25, 0.25, 0.25], 'shared'], ['0,5 pt', 3, [0, 0.25, 0.25], 'usual']])('shares exactly what it is worth, never more: %s for %i', (points, count, shares, from) => {
    const reading = asked(points as string, count as number);
    const own = questionsOf(reading).slice(0, count as number);
    expect(own.map((question) => question.points)).toEqual(shares as number[]);
    expect(own.every((question) => question.pointsFrom === from)).toBe(true);
    const { paper } = made(reading);
    expect(paper.parts[0].questions.map((question) => question.points)).toEqual(shares as number[]);
    expect(paperPoints(paper)).toBe(paper.parts[0].planned + 2);
  });
  it('reads a quarter written beside a question, and shares the rest', () => {
    const reading = read(['Exercice 1 (1 pt)', '1) Nomme A. (0,25 pt)', '2) Nomme B.', '3) Nomme C. (0,25 pt)', ...other]);
    const { paper } = made(reading);
    expect(paper.parts[0].questions.map(({ prompt, points }) => [prompt, points])).toEqual([['Nomme A.', 0.25], ['Nomme B.', 0.5], ['Nomme C.', 0.25]]);
  });
  it('shares it exactly again once enough questions are left out', () => {
    const reading = asked('1 pt', 3);
    const [first] = questionsOf(reading);
    const choices = initialChoices(reading);
    const { paper } = made(reading, { ...choices, [first.key]: { ...choices[first.key], on: false } });
    expect(paper.parts[0].questions.map((question) => question.points)).toEqual([0.5, 0.5]);
  });
  it('keeps the questions under a line in bold that is not ticked as a title', () => {
    const chain = 'Plantes → insectes → grenouilles';
    const paragraphs = ['Exercice 1 (4 pts)', chain, '1) Nomme un insecte.', '2) Nomme une plante.', ...other];
    const start = paragraphs[0].length + 1;
    const reading = readWrittenExercises(paperWith([text(paragraphs, { runs: [{ start, end: start + chain.length, bold: true }] })]));
    const line = exercisesOf(reading).find((item) => !item.sure)!;
    expect(line.title).toBe(chain);
    const choices = initialChoices(reading);
    expect(choices[line.key].on).toBe(false);
    expect(made(reading).paper.parts.map((part) => part.questions.map((question) => question.points))).toEqual([[2, 2], [2]]);
    // Ticked, it is an exercise of its own, without marks.
    const { paper } = made(reading, { ...choices, [line.key]: { ...choices[line.key], on: true } });
    expect(paper.parts.map((part) => part.questions.map((question) => question.points))).toEqual([[], [1, 1], [2]]);
  });
});

describe('a long title', () => {
  const sentence = `Lis le texte suivant puis ${'observe attentivement chaque image de la page '.repeat(6)}avant de commencer (5 pts)`;
  it('is the exercise’s name; every other word stays written under it', () => {
    const reading = read([`Exercice 1 : ${sentence}`, '1) Écris.']);
    expect(exercisesOf(reading)[0]).toMatchObject({ title: 'Exercice 1', planned: 5 });
    const { paper } = made(reading);
    expect([paper.parts[0].title, writingOf(paper), paper.parts[0].questions[0].points]).toEqual(['Exercice 1', [sentence], 5]);
    expect(paper.freeBlocks![0].beforeQuestionId).toBe(paper.parts[0].questions[0].id);
  });
  it('keeps its marks and page break once, its formatting on its words', () => {
    const heading = `Exercice 1 : ${sentence}`;
    const bold = { start: heading.indexOf('avant'), end: heading.indexOf('avant') + 5, bold: true as const };
    const block = text([heading, '1) Écris.'], { layout: [{ index: 0, points: 5, pageBreak: true }], runs: [bold] });
    const { paper } = made(readWrittenExercises(paperWith([block])));
    const blocks = paper.freeBlocks as FreeTextBlock[];
    expect(blocks.filter((item) => item.layout?.some((style) => style.pageBreak))).toHaveLength(1);
    expect(blocks.some((item) => item.layout?.some((style) => style.points))).toBe(false);
    expect(blocks.at(-1)!.runs).toEqual([{ start: sentence.indexOf('avant'), end: sentence.indexOf('avant') + 5, bold: true }]);
    expect(paperPoints(paper)).toBe(5);
  });
  it('of 200 characters is kept as it is', () => {
    const title = `Exercice 1 : ${'mot '.repeat(60)}`.slice(0, 199) + 'x';
    expect(made(read([title, '1) Lis.'])).paper.parts[0].title).toBe(title);
  });
});

describe('points follow what is ticked', () => {
  const pointsAfter = (paragraphs: string[], labels: string[], more: (choices: WrittenChoices, items: WrittenQuestion[]) => WrittenChoices = (choices) => choices) => {
    const reading = read(paragraphs);
    const start = initialChoices(reading);
    const items = questionsOf(reading);
    const off = Object.fromEntries(items.filter((item) => labels.includes(item.label)).map((item) => [item.key, { ...start[item.key], on: false }]));
    return made(reading, more({ ...start, ...off }, items)).paper.parts.flatMap((part) => part.questions.map((question) => question.points));
  };
  const group = ['1) Observe la carte. (4 pts)', 'a) Cite deux villes.', 'b) Explique leur place.'];
  it.each([[[], [0, 2, 2]], [['a)'], [0, 4]], [['a)', 'b)'], [4]], [['1)'], [2, 2]]])('a question’s, shared among its sub-questions but %p', (labels, points) => {
    expect(pointsAfter(group, labels)).toEqual(points);
  });
  it('what a left sub-question had goes to its question', () => {
    const written = ['1) Observe la carte. (4 pts)', 'a) Cite deux villes. (1 pt)', 'b) Explique leur place. (3 pts)'];
    expect(pointsAfter(written, ['a)'])).toEqual([1, 3]);
    expect(pointsAfter(written, ['a)', 'b)'])).toEqual([4]);
    expect(pointsAfter(['1) Observe la carte.', ...written.slice(1)], ['a)', 'b)'])).toEqual([4]);
  });
  it('an exercise’s, among the questions kept; marks still written on the paper are not given twice', () => {
    expect(pointsAfter(['Exercice 1 (6 pts)', '1) Lis.', '2) Écris.', '3) Trace.'], ['2)'])).toEqual([3, 3]);
    expect(pointsAfter(['Exercice 1 (6 pts)', '1) Lis. (2 pts)', '2) Écris.', '3) Trace.'], ['1)'])).toEqual([2, 2]);
  });
  it('never over those the teacher gave', () => {
    expect(pointsAfter(group, ['b)'], (choices, [, first]) => ({ ...choices, [first.key]: { ...choices[first.key], points: 3 } }))).toEqual([0, 3]);
    // The proposed number typed again is the teacher's too.
    expect(pointsAfter(group, ['b)'], (choices, [, first]) => ({ ...choices, [first.key]: { ...choices[first.key], points: 2, typed: true } }))).toEqual([0, 2]);
  });
});

describe('writing between a question and its sub-questions', () => {
  const head = createQuestion('short_answer', { prompt: 'Observe la carte.', points: 0 });
  const sub = { ...createQuestion('short_answer', { prompt: 'Cite deux pays.', points: 3 }), sub: true };
  const inside = (paragraphs: string[], after: string[] = []) => readWrittenExercises(paperWith([
    { ...text(paragraphs), partId: 'p', beforeQuestionId: sub.id }, ...(after.length ? [{ ...text(after), partId: 'p' }] : []),
  ], {}, [{ ...createPart('', 0, [head, sub]), id: 'p' }]));
  it('makes sub-questions of that question, which keeps its own', () => {
    expect(shown(made(inside(['2) Calcule 3 + 4.'], ['2) Trace un carré.'])))).toEqual([[
      '', '1 short_answer 0: Observe la carte.', '1a short_answer 1: Calcule 3 + 4.', '1b short_answer 3: Cite deux pays.', '2 short_answer 1: Trace un carré.',
    ]]);
  });
  it('leaves written what cannot stand there: an instruction over letters, an exercise', () => {
    const lettered = made(inside(['2) Lis le texte. (4 pts)', 'a) Explique le titre.', 'b) Cite un nom.']));
    expect(shown(lettered)).toEqual([['', '1 short_answer 0: Observe la carte.', '1a short_answer 2: Explique le titre.', '1b short_answer 2: Cite un nom.', '1c short_answer 3: Cite deux pays.']]);
    expect(writingOf(lettered.paper)).toEqual(['2) Lis le texte. (4 pts)']);
    const exercise = inside(['2) Calcule 3 + 4.', 'Exercice 2 (5 pts)', '1) Écris.']);
    expect(questionsOf(exercise).map((item) => item.words)).toEqual(['Calcule 3 + 4.']);
    expect(writingOf(made(exercise).paper)).toEqual(['Exercice 2 (5 pts) / 1) Écris.']);
  });
  it('gives an instruction ticked there points of its own', () => {
    const reading = inside(['2) Lis le texte. (4 pts)', 'a) Explique le titre.', 'b) Cite un nom.']);
    const start = initialChoices(reading);
    const { paper } = made(reading, { ...start, [questionsOf(reading)[0].key]: { ...start[questionsOf(reading)[0].key], on: true } });
    expect(paper.parts[0].questions.map((question) => [question.points, Boolean(question.sub)])).toEqual([[0, false], [1, true], [1.5, true], [1.5, true], [3, true]]);
  });
});

describe('a paper with questions already', () => {
  const known = createQuestion('short_answer', { prompt: 'Déjà là' });
  it('puts the new ones around them, and an exercise takes the questions after it', () => {
    const part = { ...createPart('Début', 0, [known]), id: 'p' };
    const before = { ...text(['1) Lis.', 'Exercice 2']), partId: 'p', beforeQuestionId: known.id };
    const after = { ...text(['3) Écris.']), partId: 'p' };
    expect(shown(made(readWrittenExercises(paperWith([before, after], {}, [part]))))).toEqual([
      ['Début', '1 short_answer 1: Lis.'], ['Exercice 2', '2 short_answer 1: Déjà là', '3 short_answer 1: Écris.'],
    ]);
  });
  it('an empty untitled part is used, not left behind', () => {
    expect(made(readWrittenExercises(paperWith([text(['Exercice 1', '1) Lis.'])], {}, [createPart()]))).paper.parts).toHaveLength(1);
    const inside = { ...text(['Exercice 1', '1) Lis.']), partId: 'p' };
    const { parts } = made(readWrittenExercises(paperWith([inside], {}, [{ ...createPart(), id: 'p' }]))).paper;
    expect(parts.map((part) => [part.id, part.title])).toEqual([['p', 'Exercice 1']]);
  });
});

describe('limits', () => {
  it('says what there is too much of', () => {
    const many = read(Array.from({ length: 21 }, (_, index) => [`Exercice ${index + 1}`, '1) Lis.']).flat());
    expect(withWrittenExercises(many, initialChoices(many))).toBe('parts');
    const questions = read(Array.from({ length: 99 }, (_, index) => `${index + 1}) Lis.`));
    expect(questions.items).toHaveLength(99);
  });
  it('says when the paper would hide the points taken from the words', () => {
    expect(read(['1) Lis. (2 pts)'], { showPoints: false }).hiddenPoints).toBe(true);
    expect(read(['1) Lis.'], { showPoints: false }).hiddenPoints).toBe(false);
    expect(made(read(['1) Lis. (2 pts)'], { showPoints: false }), undefined, { showPoints: true }).paper.header.showPoints).toBe(true);
  });
});

it('never loses a word, whatever is ticked', () => {
  const lettersOf = (paper: ExamPaper) => {
    const parts = paper.parts.flatMap((part) => [part.title, ...part.questions.flatMap((q) => [q.prompt, ...(q.type === 'mcq' ? q.choices.map((choice) => choice.text) : []), ...(q.type === 'operations' ? q.pairs.map((pair) => pair.left) : [])])]);
    const blocks = (paper.freeBlocks ?? []).flatMap((block) => (block.kind === 'text' ? block.paragraphs : block.kind === 'table' ? block.rows.flat() : []));
    return [...parts, ...blocks].join(' ').match(/\p{L}{3,}/gu)!.sort();
  };
  const paper = paperWith([
    text(['Consigne générale', 'Exercice 1 : Nombres (5 pts)', 'Observe ceci', '1) Calcule : (2 pts)', '12 + 5 =', '2) Choisis la bonne couleur', 'a) rouge', 'b) verte', 'puis explique ton choix : ……', '', '', 'Suite libre']),
    table([['cellule', 'autre']]), text(['après tableau', '3) Regarde bien', 'a) Cite trois animaux', 'b) Décris leur habitat', '………………']), lines(3),
    text(['Exercice 2 — Souligne les verbes', 'courir manger table', 'Bon courage']), table([['Exercice 3 : Plantes'], ['1. Nomme cette plante.\n2. Dessine une feuille.']]),
  ]);
  const words = lettersOf(paper).filter((word) => word !== 'pts');
  for (const framed of [false, true]) {
    const reading = readWrittenExercises(paper, { framed });
    const start = initialChoices(reading);
    for (const skipped of [null, ...reading.items]) {
      const choices = skipped ? { ...start, [skipped.key]: { ...start[skipped.key], on: false } } : start;
      expect(lettersOf(made(reading, choices).paper).filter((word) => word !== 'pts')).toEqual(words);
    }
  }
});

describe('the room to answer a Word file draws with a tab', () => {
  const dots = (index: number) => ({ index, tabs: [{ at: 180, kind: 'end' as const, leader: 'dot' as const }] });
  const drawn = (paragraphs: string[], extra: Partial<FreeTextBlock> = {}) =>
    readWrittenExercises(paperWith([text(paragraphs, { layout: paragraphs.flatMap((words, index) => (words.includes('\t') ? [dots(index)] : [])), ...extra })]));
  const asked = (reading: WrittenReading) => made(reading).paper.parts.flatMap((part) => part.questions.map(({ type, prompt, lines: count }) => [type, prompt, count]));

  it('stays under each question, as many lines as the teacher left', () => {
    const reading = drawn(['Exercice 1 (1,5 pts)', '1) Pourquoi ? \t', '2) Donne deux conseils : \t', '\t', '3) Cite un gaz.']);
    expect(asked(reading)).toEqual([['short_answer', 'Pourquoi ?', 1], ['short_answer', 'Donne deux conseils :', 2], ['short_answer', 'Cite un gaz.', 0]]);
    expect(writingOf(made(reading).paper)).toEqual([]);
  });
  it('is a blank to complete where words follow it', () => {
    const [[type, prompt]] = asked(drawn(['Exercice 1 (1 pt)', '1) Complète : le chat \t la souris.']));
    expect(type).toBe('fill_blank');
    expect(prompt).toMatch(/^Complète : le chat +\.{30} +la souris\.$/u);
  });
  it('is not seen in a plain tab', () => {
    expect(asked(readWrittenExercises(paperWith([text(['Exercice 1 (1 pt)', '1) Pourquoi ?\t'])])))).toEqual([['short_answer', 'Pourquoi ?', 0]]);
  });
});

describe('a line in bold among an exercise’s own words', () => {
  it('makes no question of the words before it', () => {
    const chain = 'نباتات ← حشرات ← ضفادع';
    const paragraphs = ['التمرين 11 (1 ن)', 'لاحظ السلسلة الغذائية التالية في الحقل:', chain, '1) اذكر حيوانا.', '2) اذكر نباتا.'];
    const start = paragraphs.slice(0, 2).join('\n').length + 1;
    const { paper } = made(readWrittenExercises(paperWith([text(paragraphs, { runs: [{ start, end: start + chain.length, bold: true }] })])));
    expect(paper.parts.map((part) => part.questions.map(({ prompt, points }) => [prompt, points]))).toEqual([[['اذكر حيوانا.', 0.5], ['اذكر نباتا.', 0.5]]]);
    expect(writingOf(paper)).toEqual([`${paragraphs[1]} / ${chain}`]);
  });
});

describe('writing set tight', () => {
  const tight = ['Exercice 1 (1 pt)', '1) Pourquoi ?', '2) Comment ?'];
  const layout = tight.map((_, index) => ({ index, spacing: 'compact' as const }));
  const spacing = (blocks: FreeBlock[], header = {}) => made(readWrittenExercises(paperWith(blocks, header))).paper.header.spacing;
  it('makes questions as tight, or they would take more pages', () => {
    expect(spacing([text(tight, { layout })])).toBe('compact');
    expect(spacing([text(tight, { layout: layout.slice(0, 1) })])).toBeUndefined();
    expect(spacing([text(tight, { layout })], { spacing: 'airy' })).toBe('airy');
  });
});
