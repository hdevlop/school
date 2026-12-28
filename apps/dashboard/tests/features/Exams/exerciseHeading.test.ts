import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExamPaper, ExamPaperImport, FreeBlock, ImportedQuestion } from '@sms/contracts';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';
import { clearedPaper, createPart, createQuestion, emptyPaper, moveQuestionBy, paperIssues, questionNumbers } from '@/features/Exams/paper/config/examPaperModel';
import { PAPER_CSS } from '@/features/Exams/paper/config/paperDocument';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { certainItems, convertWriting, readConversion, withConversion } from '@/features/Exams/paper/config/paperConvert';
import { withImportedPaper } from '@/features/Exams/paper/config/paperImport';
import { applySavedTemplate, paperTemplate } from '@/features/Exams/paper/config/paperReuse';

const asked = (prompt: string, over: Partial<ImportedQuestion> = {}): ImportedQuestion => ({
  type: 'short_answer', prompt, points: 1, choices: [], expected: '', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false,
  mark: 'underline', match: 'line', underline: [], order: [], chart: 'read', figure: null, picture: null, shape: null, review: null, ...over,
});
const read = (...parts: { title?: string; questions: ImportedQuestion[] }[]): ExamPaperImport => ({ text: null, parts: parts.map((part) => ({ title: part.title ?? '', questions: part.questions })) });
const blank = (): ExamPaper => clearedPaper(emptyPaper({ language: 'fr', header: { kind: 'continuous', totalPoints: 10, showPoints: true } }));
const imported = (...parts: Parameters<typeof read>) => withImportedPaper(blank(), read(...parts)).paper;

const html = (paper: ExamPaper) => renderToStaticMarkup(createElement(PaperPreview, { paper, numbers: questionNumbers(paper), activeQuestionId: null, showKey: false, emptyText: '' }));
/** What each question prints before its words: the preview draws the paper twice, once to measure it. */
const marks = (paper: ExamPaper) => [...html(paper).matchAll(/<span (?:dir="[a-z]+" )?class="(num[^"]*)">([^<]*)<\/span>/gu)].map(([, kind, words]) => `${kind}: ${words}`).filter((_, at, all) => at < all.length / 2);
/** The Word copy's paragraphs. */
const paragraphs = (paper: ExamPaper) => (strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']).match(/<w:p[ >][^]*?<\/w:p>/gu) ?? [])
  .map((each) => [...each.matchAll(/<w:t[^>]*>([^<]*)/gu)].map(([, words]) => words).join('').trim()).filter(Boolean);

/** The words the Word copy underlines. */
const underlined = (paper: ExamPaper) => strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map(), title: 'T' }).bytes)['word/document.xml']).split('<w:r>').slice(1)
  .filter((run) => run.includes('<w:u w:val="single"/>')).map((run) => /<w:t[^>]*>([^<]*)/u.exec(run)?.[1]);

/** The first questions of « Exam 2 SVT CE6.pdf », numbered in circles, as the AI reads them. */
const paper = () => imported({ questions: [
  asked('Je complète\nLe mouvement réflexe est rapide et .....', { type: 'fill_blank' }),
  asked('L’alimentation et la santé', { points: 0 }),
  asked('Je coche les aliments bons pour la santé', { type: 'mcq', sub: true, choices: [{ text: 'Poisson', correct: false }, { text: 'Soda', correct: false }] }),
  asked('Cite deux aliments.', { lines: 1 }),
] });

describe('a paper the AI import read', () => {
  it('names each question « Exercice 1 : », and leaves its words as they were', () => {
    expect(marks(paper())).toEqual(['num name: Exercice 1 :', 'num name: Exercice 2 :', 'num letter: a)', 'num name: Exercice 3 :']);
    expect(paper().parts[0].questions.map(({ prompt }) => prompt.split('\n')[0])).toEqual(['Je complète', 'L’alimentation et la santé', 'Je coche les aliments bons pour la santé', 'Cite deux aliments.']);
  });

  it('prints it on a line of its own in the Word copy too, the points with the question’s words', () => {
    const lines = paragraphs(paper());
    const at = lines.indexOf('Exercice 1 :');
    expect(lines[at + 1]).toStartWith('Je complète');
    expect(lines[at + 1]).toContain('(1p)');
    expect(lines[lines.indexOf('Exercice 3 :') + 1]).toStartWith('Cite deux aliments.');
    expect(lines.some((line) => /^\d\. /u.test(line))).toBe(false);
  });

  it('underlines the exercise’s name, never the question under it', () => {
    expect(underlined(paper())).toEqual(['Exercice 1 :', 'Exercice 2 :', 'Exercice 3 :']);
    expect(PAPER_CSS).toMatch(/\.exam-paper \.num\.name\{[^}]*text-decoration:underline\}/u);
    expect(PAPER_CSS).toContain('.q-head:not(.named) .prompt::first-line{text-decoration:underline}');
    // In circles, a class test underlines the questions, as before.
    const { numberStyle: _style, ...header } = paper().header;
    expect(underlined({ ...paper(), header })).toEqual(['Je complète', 'L’alimentation et la santé', 'Cite deux aliments.']);
  });

  it('leaves no lines to answer on under a title over sub-questions', () => {
    expect(paper().parts[0].questions.map(({ lines }) => lines)).toEqual([0, 0, 0, 1]);
    // Its own printed lines stay, and a question alone gets the usual room.
    expect(imported({ questions: [asked('Observe.', { lines: 3 }), asked('Combien ?', { sub: true }), asked('Cite un os.')] }).parts[0].questions.map(({ lines }) => lines)).toEqual([3, 2, 2]);
  });

  it('says it in the question’s language, numbered on across the paper', () => {
    const both = imported({ questions: [asked('Cite un os.'), asked('أذكر عظما واحدا')] });
    expect(marks(both)).toEqual(['num name: Exercice 1 :', 'num name: التمرين 2 :']);
  });

  it('numbers them again as they are moved, and those added after', () => {
    const [first] = paper().parts[0].questions;
    const base = paper();
    const moved = moveQuestionBy(base, base.parts[0].questions[0].id, 1);
    expect(moved.parts[0].questions[2].prompt).toBe(first.prompt);
    expect(marks(moved).filter((mark) => mark.startsWith('num name'))).toEqual(['num name: Exercice 1 :', 'num name: Exercice 2 :', 'num name: Exercice 3 :']);
    const added = { ...base, parts: [{ ...base.parts[0], questions: [...base.parts[0].questions, createQuestion('short_answer', { prompt: 'Encore' })] }] };
    expect(marks(added).at(-1)).toBe('num name: Exercice 4 :');
  });

  it('never names twice: a question that names itself, and those of a part called « Exercice 1 »', () => {
    expect(marks(imported({ questions: [asked('Exercice 1 : Je complète'), asked('Cite un os.')] }))).toEqual(['num name: Exercice 2 :']);
    expect(marks(imported({ title: 'Exercice 1', questions: [asked('Je complète'), asked('Cite un os.')] }))).toEqual(['num: 1', 'num: 2']);
    expect(marks(imported({ title: 'Lecture', questions: [asked('Cite un os.')] }))).toEqual(['num name: Exercice 1 :']);
  });

  it('keeps the numbers of a paper that had questions already', () => {
    const own = { ...blank(), parts: [createPart('', 0, [createQuestion('short_answer', { prompt: 'À moi' })])] };
    expect(marks(withImportedPaper(own, read({ questions: [asked('Cite un os.')] })).paper)).toEqual(['num: 1', 'num: 2']);
  });
});

describe('the title over sub-questions, erased', () => {
  const erased = (from: ExamPaper, at: number) => ({ ...from, parts: [{ ...from.parts[0], questions: from.parts[0].questions.map((question, index) => (index === at ? { ...question, prompt: '' } : question)) }] });
  const dots = '……………………';

  it('leaves the exercise’s name with its points, and its sub-questions right under it', () => {
    const next = erased(paper(), 1);
    expect(marks(next)).toEqual(marks(paper()));
    expect(html(next)).toContain('class="q-head named untitled"');
    expect(html(next)).not.toContain(dots);
    const lines = paragraphs(next);
    const at = lines.findIndex((line) => line.startsWith('Exercice 2 :'));
    expect(lines[at]).toBe('Exercice 2 : (1p)');
    expect(lines[at + 1]).toStartWith('a) Je coche les aliments');
    expect(underlined(next)).toEqual(['Exercice 1 :', 'Exercice 2 :', 'Exercice 3 :']);
  });

  it('is not asked for again, when a question alone still is', () => {
    const missing = (from: ExamPaper) => paperIssues(from).filter((issue) => issue.kind === 'question' && issue.issues.includes('prompt')).length;
    expect(missing(erased(paper(), 1))).toBe(0);
    expect(missing(erased(paper(), 3))).toBe(1);
    expect(html(erased(paper(), 3))).toContain(dots);
  });

  it('leaves the number alone on a paper in circles', () => {
    const { numberStyle: _style, ...header } = paper().header;
    const next = { ...erased(paper(), 1), header };
    expect(marks(next)).toEqual(['num: 1', 'num: 2', 'num letter: a)', 'num: 3']);
    expect(html(next)).not.toContain(dots);
    expect(paragraphs(next)).toContain('2. (1p)');
  });
});

describe('an Arabic exercise on a French paper', () => {
  const both = () => imported({ questions: [
    asked('Explique comment le cerveau commande un mouvement volontaire, puis donne deux exemples de mouvements de la vie de tous les jours.'),
    asked('ألاحظ الوثيقة ثم أجيب عن الأسئلة', { points: 0 }), asked('أين تنشأ الرسالة؟', { sub: true }), asked('345 + 27', { sub: true }),
    asked('Observe le document.', { points: 0 }), asked('Où naît le message ?', { sub: true }),
  ] });
  const lettered = ['num name: Exercice 1 :', 'num name: التمرين 2 :', 'num letter: أ)', 'num letter: ب)', 'num name: Exercice 3 :', 'num letter: a)'];

  it('letters its questions أ, ب, on the sheet and in the Word copy', () => {
    expect(marks(both())).toEqual(lettered);
    expect(paragraphs(both()).some((line) => line.startsWith('أ) أين'))).toBe(true);
  });

  it('stays Arabic with its title erased', () => {
    const base = both();
    const [first, , ...rest] = base.parts[0].questions;
    expect(marks({ ...base, parts: [{ ...base.parts[0], questions: [first, { ...base.parts[0].questions[1], prompt: '' }, ...rest] }] })).toEqual(lettered);
  });
});

describe('a paper the AI converted in the editor', () => {
  const written = (...lines: string[]): ExamPaper => ({ ...blank(), freeBlocks: [{ kind: 'text', id: 'w', partId: null, beforeQuestionId: null, paragraphs: lines } as FreeBlock] });
  const converted = (from: ExamPaper, ...questions: ImportedQuestion[]) => {
    const conversion = readConversion(convertWriting(from)!, read({ questions }));
    const next = withConversion(conversion, certainItems(conversion));
    if (typeof next === 'string') throw new Error(next);
    return next;
  };

  it('names the questions the paper only numbered', () => {
    expect(marks(converted(written('1) Cite deux os du corps.', '2) Explique la digestion.'), asked('Cite deux os du corps.'), asked('Explique la digestion.')))).toEqual(['num name: Exercice 1 :', 'num name: Exercice 2 :']);
  });

  it('leaves no lines to answer on under a title over sub-questions', () => {
    const next = converted(written('1) L’alimentation et la santé', 'a) Cite deux aliments.', 'b) Explique la malnutrition.'),
      asked('L’alimentation et la santé', { points: 0 }), asked('Cite deux aliments.', { sub: true }), asked('Explique la malnutrition.', { sub: true }));
    expect(next.parts.flatMap((part) => part.questions).map(({ prompt, sub, lines }) => [prompt, sub ?? false, lines])).toEqual([
      ['L’alimentation et la santé', false, 0], ['Cite deux aliments.', true, 2], ['Explique la malnutrition.', true, 2],
    ]);
  });

  it('adds no second name where a line left as written names the exercise over its questions', () => {
    const next = converted(written('Exercice 1 : Le corps', '1) Cite deux os du corps.', '2) Explique la digestion.'), asked('Cite deux os du corps.'), asked('Explique la digestion.'));
    expect(marks(next)).toEqual(['num: 1', 'num: 2']);
  });
});

describe('a paper as it was', () => {
  it('keeps its circles until the teacher chooses, and a template brings its own choice', () => {
    const { numberStyle, ...header } = paper().header;
    expect(numberStyle).toBe('exercise');
    const old = { ...paper(), header };
    expect(marks(old)).toEqual(['num: 1', 'num: 2', 'num letter: a)', 'num: 3']);
    expect(applySavedTemplate(old, paperTemplate(paper(), false)).paper.header.numberStyle).toBe('exercise');
    expect(applySavedTemplate(paper(), paperTemplate(old, false)).paper.header.numberStyle).toBeUndefined();
  });
});
