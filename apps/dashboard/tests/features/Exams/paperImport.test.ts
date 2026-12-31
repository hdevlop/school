import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperImport, type ExamPaperQuestion, type ImportedQuestion } from '@sms/contracts';
import { addQuestions, classifyBank, createPart, createQuestion, emptyPaper, normalizePaper, printOrder, questionCount, questionIssues, shuffledOrder } from '@/features/Exams/paper/config/examPaperModel';
import { checkImportFiles, importedQuestion, readingProgress, withChosenFiles, withImportedPaper } from '@/features/Exams/paper/config/paperImport';
import { printedWidth, type CutQuestion } from '@/features/Exams/paper/config/paperImportPictures';

const read = (change: Partial<ImportedQuestion> = {}): ImportedQuestion => ({
  type: 'short_answer', prompt: 'Pourquoi ?', points: 2, choices: [], expected: '', lines: 0, sentences: [], pairs: [],
  table: { columns: [], rows: [] }, example: false, mark: 'underline', match: 'line', chart: 'read', figure: null, picture: null, shape: null, underline: [], order: [], review: null, ...change,
});

describe('an imported question', () => {
  it('gets ids, and the answer the paper marks when it marks one', () => {
    const one = importedQuestion(read({ type: 'mcq', choices: [{ text: 'en ville', correct: false }, { text: 'à la montagne', correct: true }] }));
    expect(one.choices.map((choice) => choice.text)).toEqual(['en ville', 'à la montagne']);
    expect(new Set(one.choices.map((choice) => choice.id)).size).toBe(2);
    expect(one.correctChoiceId).toBe(one.choices[1].id);
    // Two marked, or none: the teacher chooses.
    expect(importedQuestion(read({ type: 'mcq', choices: [{ text: 'a', correct: true }, { text: 'b', correct: true }] })).correctChoiceId).toBeNull();
    expect(importedQuestion(read({ type: 'mcq', choices: [{ text: 'a', correct: false }, { text: 'b', correct: false }] })).correctChoiceId).toBeNull();
    // A matching question to colour prints as a table; underlined labels come with the prompt.
    expect(importedQuestion(read({ type: 'matching', match: 'color' })).match).toBe('color');
    expect(importedQuestion(read({ type: 'matching' })).match).toBeUndefined();
    expect(importedQuestion(read({ type: 'fill_blank', prompt: 'a : b ...\nc : d ...', underline: [{ start: 10, end: 13 }] })).underline).toEqual([{ start: 10, end: 13 }]);
  });

  it('gives a lined answer printed without lines its usual room, and keeps what was read', () => {
    expect(importedQuestion(read()).lines).toBe(2);
    expect(importedQuestion(read({ lines: 5 })).lines).toBe(5);
    expect(importedQuestion(read({ type: 'writing' })).lines).toBe(8);
    const matching = importedQuestion(read({ type: 'matching', pairs: [{ left: 'تمارس', right: 'تزاول' }] }));
    expect(matching.pairs).toMatchObject([{ left: 'تمارس', right: 'تزاول' }]);
    expect(matching.pairs[0].id).toBeTruthy();
    const classify = importedQuestion(read({ type: 'classify', table: { columns: ['Nom', 'Verbe'], rows: [['chat', 'manger']] } }));
    expect(classify.table).toEqual({ columns: ['Nom', 'Verbe'], rows: [['chat', 'manger']] });
  });

  it('keeps how a « mark » question is marked, and gives no other type a mark', () => {
    expect(importedQuestion(read({ type: 'mark', prompt: 'Karim {marche}.', mark: 'circle' })).mark).toBe('circle');
    expect(importedQuestion(read({ mark: 'circle' })).mark).toBeUndefined();
  });
});

describe('an imported maths question', () => {
  const picture = { src: 'data:image/png;base64,iVBORw0KGgo=', width: 43 };

  it('keeps a chart the pupil draws, a figure’s shapes and a picture cut from the page', () => {
    expect(importedQuestion(read({ type: 'chart', chart: 'draw', pairs: [{ left: 'يناير', right: '30' }] })).chart).toBe('draw');
    expect(importedQuestion(read({ type: 'chart' })).chart).toBeUndefined();
    expect(importedQuestion(read({ chart: 'draw' })).chart).toBeUndefined();
    const figure = { grid: false, columns: 32, rows: 11, axis: null, shapes: 'E 2,9 F 10,9' };
    expect(importedQuestion(read({ type: 'figure', figure })).figure).toEqual(figure);
    expect(importedQuestion(read()).figure).toEqual(createQuestion('short_answer').figure);
    const cut: CutQuestion = { ...read({ type: 'problem', review: 'cropped' }), image: picture };
    expect(importedQuestion(cut)).toMatchObject({ image: picture, review: 'cropped' });
  });

  it('prints a picture cut out as wide as it was on the page, within the paper’s limits', () => {
    // A third of the page, its margins included, is about 43% of the writing width.
    expect(printedWidth({ left: 62, right: 94 })).toBe(43);
    expect(printedWidth({ left: 0, right: 100 })).toBe(EXAM_PAPER_LIMITS.imageWidthMax);
    expect(printedWidth({ left: 50, right: 52 })).toBe(EXAM_PAPER_LIMITS.imageWidthMin);
  });

  it('adds the pictures cut out while the paper has room, and asks for the others to be added', () => {
    const start = emptyPaper();
    const pictured = Array.from({ length: EXAM_PAPER_LIMITS.images - 1 }, () => ({ ...createQuestion('label'), image: picture }));
    const almostFull = addQuestions(start, start.parts[0].id, pictured);
    const two: CutQuestion[] = [{ ...read({ review: 'cropped' }), image: picture }, { ...read({ review: 'cropped' }), image: picture }];
    const outcome = withImportedPaper(almostFull, { text: null, parts: [{ title: 'Géométrie', questions: two }] });
    const [first, second] = outcome.paper.parts.at(-1)!.questions;
    expect(first).toMatchObject({ image: picture, review: 'cropped' });
    expect(second.image).toBeUndefined();
    expect(second.review).toBe('picture');
  });
});

describe('an imported question to check, printed as the paper printed it', () => {
  it('keeps the printed order while one place per item holds, then mixes them itself', () => {
    expect(printOrder({ order: [2, 0, 1] }, 'q', 3)).toEqual([2, 0, 1]);
    // An item added or removed, or an order that is not one place per item: the paper's own mix.
    expect(printOrder({ order: [2, 0, 1] }, 'q', 4)).toEqual(shuffledOrder('q', 4));
    expect(printOrder({ order: [0, 0, 1] }, 'q', 3)).toEqual(shuffledOrder('q', 3));
    expect(printOrder({}, 'q', 3)).toEqual(shuffledOrder('q', 3));
  });

  it('prints a classify question’s word list in the order read', () => {
    const question = importedQuestion(read({ type: 'classify', table: { columns: ['Nom', 'Verbe'], rows: [['chat', 'manger'], ['table', '']] }, order: [1, 2, 0] }));
    expect(question.order).toEqual([1, 2, 0]);
    expect(classifyBank(question)).toEqual(['table', 'manger', 'chat']);
  });

  it('marks a question with its reason to check until the teacher clears it', () => {
    expect(importedQuestion(read()).review).toBeUndefined();
    expect(importedQuestion(read({ order: [] })).order).toBeUndefined();
    const noted = importedQuestion(read({ review: 'picture' }));
    expect(noted.review).toBe('picture');
    expect(questionIssues(noted)).toContain('review');
    const { review: _review, ...checked } = noted;
    expect(questionIssues(checked)).not.toContain('review');
  });

  it('reads a note the first AI import wrote in its own words as "unclear"', () => {
    const question = { ...importedQuestion(read()), review: 'Tableau reconstitué' } as unknown as ExamPaperQuestion;
    const saved: ExamPaper = { ...emptyPaper({ language: 'ar' }), parts: [createPart('', 0, [question, { ...question, id: 'q2', review: 'table' }])] };
    expect(normalizePaper(saved).parts[0].questions.map((q) => q.review)).toEqual(['unclear', 'table']);
  });
});

describe('the points of a paper read', () => {
  const unpriced = (count: number): ExamPaperImport => ({ text: null, parts: [{ title: '', questions: Array.from({ length: count }, () => read({ points: 0 })) }] });
  const withTotal = (total: number) => { const paper = emptyPaper(); return { ...paper, header: { ...paper.header, totalPoints: total } }; };
  const points = (outcome: ReturnType<typeof withImportedPaper>) => outcome.paper.parts.flatMap((part) => part.questions.map((question) => question.points));

  it('shares the exam’s total among the questions printed without points, in half points', () => {
    const outcome = withImportedPaper(withTotal(10), unpriced(3));
    expect(points(outcome)).toEqual([3, 3.5, 3.5]);
    expect(outcome.spread).toEqual({ points: 10, count: 3 });
  });

  it('keeps printed points, and shares only what they and the paper’s own leave', () => {
    const read2: ExamPaperImport = { text: null, parts: [{ title: '', questions: [read({ points: 4 }), read({ points: 0 }), read({ points: 0 })] }] };
    const outcome = withImportedPaper(withTotal(10), read2);
    expect(points(outcome)).toEqual([4, 3, 3]);
    expect(outcome.spread).toEqual({ points: 6, count: 2 });
  });

  it('shares quarters when there is no half point for each; gives 1 each when nothing is left to share, and says nothing of it', () => {
    expect(points(withImportedPaper(withTotal(1), unpriced(3)))).toEqual([0.25, 0.25, 0.5]);
    const outcome = withImportedPaper(withTotal(0.5), unpriced(3));
    expect(points(outcome)).toEqual([1, 1, 1]);
    expect(outcome.spread).toBeNull();
    expect(withImportedPaper(withTotal(10), { text: null, parts: [{ title: '', questions: [read()] }] }).spread).toBeNull();
  });
});

describe('a paper read, added to the builder’s', () => {
  const twoParts: ExamPaperImport = {
    text: { title: 'Le village', body: 'Karim habitait un village.' },
    parts: [
      { title: 'I. Lecture', questions: [read(), read({ type: 'writing' })] },
      { title: 'II. Grammaire', questions: [read({ type: 'mark', prompt: 'Karim {marche}.' })] },
    ],
  };

  it('replaces the empty part of a new paper, and fills its empty reading text', () => {
    const outcome = withImportedPaper(emptyPaper(), twoParts);
    expect(outcome.paper.parts.map((part) => part.title)).toEqual(['I. Lecture', 'II. Grammaire']);
    expect(outcome.paper.text).toMatchObject({ none: false, title: 'Le village', body: 'Karim habitait un village.' });
    expect(outcome).toMatchObject({ questions: 3, text: 'added', cut: false, firstPartId: outcome.paper.parts[0].id });
  });

  it('keeps a template’s titled parts first while it has no question', () => {
    const template = { ...emptyPaper(), parts: [createPart('Compréhension'), createPart()] };
    const outcome = withImportedPaper(template, twoParts);
    expect(outcome.paper.parts.map((part) => part.title)).toEqual(['Compréhension', 'I. Lecture', 'II. Grammaire']);
  });

  it('follows a written paper’s own parts, and keeps a reading text already written', () => {
    const start = emptyPaper();
    const written = { ...addQuestions(start, start.parts[0].id, [createQuestion('short_answer')]), text: { none: false, title: '', body: 'Mon texte.' } };
    const outcome = withImportedPaper(written, twoParts);
    expect(outcome.paper.parts).toHaveLength(3);
    expect(outcome.paper.parts[0]).toBe(written.parts[0]);
    expect(outcome.paper.text.body).toBe('Mon texte.');
    expect(outcome.text).toBe('kept');
  });

  it('adds no more parts or questions than a paper holds, and says so', () => {
    const start = emptyPaper();
    const full = addQuestions(start, start.parts[0].id, Array.from({ length: EXAM_PAPER_LIMITS.questions - 2 }, () => createQuestion('short_answer')));
    const outcome = withImportedPaper(full, twoParts);
    expect(questionCount(outcome.paper)).toBe(EXAM_PAPER_LIMITS.questions);
    expect(outcome).toMatchObject({ questions: 2, cut: true });
  });

  it('adds only the reading text when no question was read', () => {
    const outcome = withImportedPaper(emptyPaper(), { text: { title: '', body: 'Un texte.' }, parts: [] });
    expect(outcome.paper.parts).toHaveLength(1);
    expect(outcome).toMatchObject({ questions: 0, text: 'added', firstPartId: null });
  });
});

describe('the files the import sends', () => {
  const pdf = (size = 1000) => ({ type: 'application/pdf', size });
  const photo = { type: 'image/jpeg', size: 4_000_000 };

  it('takes one PDF, or photos of the pages, however large the photos (they are made smaller)', () => {
    expect(checkImportFiles([pdf()])).toBeNull();
    expect(checkImportFiles([photo, photo, { type: 'image/png', size: 10 }, { type: 'image/webp', size: 10 }])).toBeNull();
  });

  it('refuses other kinds, a PDF with other files, too many photos and a PDF over the limit', () => {
    expect(checkImportFiles([{ type: 'image/svg+xml', size: 10 }])).toBe('kind');
    expect(checkImportFiles([pdf(), photo])).toBe('onePdf');
    expect(checkImportFiles([pdf(), pdf()])).toBe('onePdf');
    expect(checkImportFiles(Array.from({ length: 7 }, () => photo))).toBe('tooMany');
    expect(checkImportFiles([pdf(9 * 1024 * 1024)])).toBe('tooLarge');
  });
});

describe('the files chosen in the import dialog', () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });
  const pdf = file('paper.pdf', 'application/pdf');
  const word = file('paper.docx', '');
  const photo = (n: number) => file(`page-${n}.jpg`, 'image/jpeg');

  it('keeps one PDF or Word file alone, replacing what was chosen before', () => {
    expect(withChosenFiles([photo(1), photo(2)], [pdf])).toEqual({ files: [pdf], problem: null });
    expect(withChosenFiles([pdf], [word])).toEqual({ files: [word], problem: null });
  });

  it('adds photos after the pages already chosen, and drops a PDF chosen before', () => {
    expect(withChosenFiles([photo(1)], [photo(2), photo(3)]).files).toEqual([photo(1), photo(2), photo(3)]);
    expect(withChosenFiles([pdf], [photo(1)]).files).toEqual([photo(1)]);
  });

  it('refuses a mix, another kind, a seventh photo or a large file, and keeps the choice', () => {
    const six = [1, 2, 3, 4, 5, 6].map(photo);
    expect(withChosenFiles([photo(1)], [pdf, photo(2)])).toEqual({ files: [photo(1)], problem: 'onePdf' });
    expect(withChosenFiles([], [file('notes.txt', 'text/plain')])).toEqual({ files: [], problem: 'kind' });
    expect(withChosenFiles(six, [photo(7)])).toEqual({ files: six, problem: 'tooMany' });
    expect(withChosenFiles([], [file('big.pdf', 'application/pdf', 9_000_000)]).problem).toBe('tooLarge');
    expect(withChosenFiles([], [file('big.docx', '', 12_000_000)]).problem).toBe('tooLarge');
  });
});

describe('the progress bar while the model reads', () => {
  it('moves on fast, then slower, and never fills before the answer', () => {
    const at = [0, 5, 10, 20, 60, 600].map(readingProgress);
    expect(at[0]).toBe(10);
    for (let i = 1; i < at.length; i += 1) expect(at[i]).toBeGreaterThanOrEqual(at[i - 1]);
    expect(Math.round(at[2])).toBeGreaterThanOrEqual(50);
    expect(at[5]).toBeLessThanOrEqual(92);
    expect(readingProgress(-3)).toBe(10);
  });
});
