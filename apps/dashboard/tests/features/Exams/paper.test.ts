import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, EXAM_QUESTION_TYPE_VALUES, type ExamPaper, type ExamPaperQuestion, type FreeTextBlock } from '@sms/contracts';
import { examPaperStatus, withExamScale } from '@sms/contracts';
import {
  addPartAfter, addQuestion, changeQuestionType, checkGroups, ensurePart, openedPaper, copySavedExercise, copySavedQuestion, createPart, createQuestion, duplicateQuestion, durationLabel, emptyPaper, exerciseTextClash, formatPoints, isPaperBlank,
  moveQuestion, moveQuestionBy, movePart, nextPaperIssue, normalizePaper, orderKey, paperExamLabel, paperIssueKey, paperIssues, paperKeyCount, paperKeyIssues, paperPoints, partPoints, questionCount, questionIssues, questionNumbers,
  problemFlows, problemLettered, problemRows, questionKey, questionKeyState, removePart, scalePaperPoints, scalingLimit, shuffledOrder, splitBlanks, tabIssueCounts, wordCount, ADVISED_WORDS,
} from '@/features/Exams/paper/config/examPaperModel';
import { applyTemplate, CLASS_TEST_TEMPLATES, classTestTitle, SUGGESTED_TITLE } from '@/features/Exams/paper/config/examPaperTemplates';
import { parsePastedPaper, parsePastedQuestions } from '@/features/Exams/paper/config/pasteQuestions';
import { defaultPrompt } from '@/features/Exams/paper/config/paperPrompts';

const ids = (paper: ExamPaper) => paper.parts.map((part) => part.questions.map((question) => question.prompt));

function paperOf(...parts: Array<Array<string>>): ExamPaper {
  return {
    ...emptyPaper(),
    parts: parts.map((prompts) => createPart('', 0, prompts.map((prompt) => createQuestion('short_answer', { prompt, points: 1 })))),
  };
}

describe('the exam builder model', () => {
  it('numbers questions across the whole paper and adds points by the half point', () => {
    const paper = paperOf(['a', 'b'], ['c']);
    paper.parts[1].questions[0].points = 1.5;
    expect([...questionNumbers(paper).values()]).toEqual([1, 2, 3]);
    expect(paperPoints(paper)).toBe(3.5);
    expect(partPoints(paper.parts[1])).toBe(1.5);
    expect(questionCount(paper)).toBe(3);
  });

  it('finds what a question lacks, type by type', () => {
    expect(questionIssues(createQuestion('short_answer'))).toEqual(['prompt']);
    expect(questionIssues(createQuestion('short_answer', { prompt: 'x', points: 0 }))).toEqual(['points']);
    // A new multiple-choice question starts with two answers; a third is added here.
    expect(createQuestion('mcq').choices).toHaveLength(2);
    const mcq = createQuestion('mcq', { prompt: 'x', choices: [{ id: 'a', text: '' }, { id: 'b', text: '' }, { id: 'c', text: '' }] });
    expect(questionIssues(mcq)).toEqual(['choices', 'correct']);
    const answered = { ...mcq, choices: mcq.choices.map((choice, index) => ({ ...choice, text: `c${index}` })), correctChoiceId: mcq.choices[1].id };
    expect(questionIssues(answered)).toEqual([]);
    // A correct answer whose text was emptied is not chosen.
    expect(questionIssues({ ...answered, choices: answered.choices.map((choice, index) => (index === 1 ? { ...choice, text: ' ' } : choice)) })).toEqual(['correct']);
    expect(questionIssues(createQuestion('fill_blank', { prompt: 'no blank' }))).toEqual(['blank']);
    expect(questionIssues(createQuestion('fill_blank', { prompt: 'a ___ b' }))).toEqual([]);
    expect(questionIssues(createQuestion('fill_blank', { prompt: 'a .... b' }))).toEqual([]);
    expect(questionIssues(createQuestion('reorder', { prompt: 'x', sentences: ['one', ''] }))).toEqual(['sentences']);
  });

  it('warns about the total, each part against its plan, the text and incomplete questions', () => {
    const paper = paperOf(['a', ''], ['c']);
    paper.header.subject = 'Français';
    paper.parts[0].planned = 3;
    const issues = paperIssues(paper);
    expect(issues.map((issue) => issue.kind)).toEqual(['text', 'total', 'part', 'question']);
    expect(issues[1]).toMatchObject({ kind: 'total', points: 3, expected: 20 });
    expect(issues[2]).toMatchObject({ kind: 'part', points: 2, planned: 3 });
    expect(issues[3]).toMatchObject({ kind: 'question', number: 2, issues: ['prompt'] });
    // The reading text is a card in the Questions tab: an empty one counts there.
    // The total marks are set in Infos: that is where their warning sends the teacher.
    expect(tabIssueCounts(issues)).toEqual({ infos: 1, questions: 3 });
    // A paper with no question says so, and has no total to compare.
    expect(paperIssues({ ...emptyPaper(), text: { none: true, title: '', body: '' } }).map((issue) => issue.kind)).toEqual(['empty']);
  });

  it('names the exam in the header: its subject, a title that says more, its class and sections', () => {
    const french = { id: 'F', name: 'Français', nameAr: 'اللغة الفرنسية' };
    expect(paperExamLabel({ title: 'Lexique', subject: french }, 'CE2 - A', 'fr')).toBe('Français · Lexique · CE2 - A');
    // A title that only repeats the subject is said once.
    expect(paperExamLabel({ title: 'Mathématiques', subject: { id: 'M', name: 'Mathématiques', nameAr: null } }, 'CE1 - A, B', 'fr')).toBe('Mathématiques · CE1 - A, B');
    expect(paperExamLabel({ title: ' français ', subject: french }, '', 'fr')).toBe('Français');
    // An Arabic screen names the subject in Arabic where it can.
    expect(paperExamLabel({ title: 'Lexique', subject: french }, 'CE2', 'ar')).toBe('اللغة الفرنسية · Lexique · CE2');
    expect(paperExamLabel({ title: 'Contrôle', subject: null }, '', 'fr')).toBe('Contrôle');
  });

  it('puts a question from the bank on the paper as a copy of its own, its pictures while there is room', () => {
    const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const saved = createQuestion('mcq', { prompt: 'Choisis', image: { src: PIXEL, width: 60 } });
    saved.correctChoiceId = saved.choices[1].id;
    const paper = paperOf(['a']);
    const { question, lostPictures } = copySavedQuestion(paper, saved);
    // New ids, the right answer following its choice.
    expect(question.id).not.toBe(saved.id);
    expect(question.choices.map((choice) => choice.id)).not.toEqual(saved.choices.map((choice) => choice.id));
    expect(question.correctChoiceId).toBe(question.choices[1].id);
    expect(question.image?.src).toBe(PIXEL);
    expect(lostPictures).toBe(false);
    // Saved before tables and figures existed: read with the fields it lacks.
    const { pairs: _pairs, table: _table, figure: _figure, ...old } = createQuestion('short_answer', { prompt: 'Ancienne' });
    const read = copySavedQuestion(paper, old as ExamPaperQuestion).question;
    expect(read.pairs).toEqual([]);
    expect(read.table).toEqual({ columns: [], rows: [] });
    expect(read.figure).toBeDefined();
    // A paper with no room left for a picture takes the question without it, and says so.
    const full = paperOf(Array.from({ length: EXAM_PAPER_LIMITS.images }, (_, index) => `q${index}`));
    full.parts[0].questions = full.parts[0].questions.map((item) => ({ ...item, image: { src: PIXEL, width: 50 } }));
    const crowded = copySavedQuestion(full, saved);
    expect(crowded.question.image).toBeUndefined();
    expect(crowded.lostPictures).toBe(true);
  });

  it('puts an exercise from the bank on the paper as a new part, with its reading text when the paper has none', () => {
    const saved = createPart('Compréhension', 4, [createQuestion('short_answer', { prompt: 'Qui ?' }), createQuestion('short_answer', { prompt: 'Où ?' })]);
    const text = { none: false, title: '', body: 'Le chat dort sur le mur.', source: '' };
    const paper = { ...paperOf(['a'], ['b']), text: { none: true, title: '', body: '', source: '' } };
    const copy = copySavedExercise(paper, { part: saved, text })!;
    expect(copy.part.id).not.toBe(saved.id);
    expect(copy.part.questions.map((question) => question.prompt)).toEqual(['Qui ?', 'Où ?']);
    expect(copy.part.questions.map((question) => question.id)).not.toEqual(saved.questions.map((question) => question.id));
    expect(copy.part).toMatchObject({ title: 'Compréhension', planned: 4 });
    expect(copy.text?.body).toBe(text.body);
    expect(copy.textKept).toBe(false);
    // After the part it was taken into, not at the end.
    const placed = addPartAfter(paper, copy.part, paper.parts[0].id);
    expect(placed.parts.map((part) => part.title)).toEqual(['', 'Compréhension', '']);
    // A paper with its own text: the teacher is asked. Kept, the paper's stays, and the toast says so.
    const withText = { ...paper, text: { ...text, body: 'Un autre texte.' } };
    expect(exerciseTextClash(withText, { part: saved, text })).toBe(true);
    expect(exerciseTextClash(paper, { part: saved, text })).toBe(false);
    expect(exerciseTextClash(withText, { part: saved, text: null })).toBe(false);
    const kept = copySavedExercise(withText, { part: saved, text }, { text: 'keep' })!;
    expect(kept.text).toBeNull();
    expect(kept).toMatchObject({ textKept: true, textReplaced: false });
    // Replaced, the part's questions find their own text on the paper.
    const replaced = copySavedExercise(withText, { part: saved, text }, { text: 'replace' })!;
    expect(replaced.text?.body).toBe(text.body);
    expect(replaced).toMatchObject({ textKept: false, textReplaced: true });
    // A paper with no room for another part takes none.
    const full = paperOf(...Array.from({ length: EXAM_PAPER_LIMITS.parts }, () => ['x']));
    expect(copySavedExercise(full, { part: saved, text: null })).toBeNull();
  });

  it('goes on to the next warning, past the ones that open no question', () => {
    const paper = paperOf(['a', ''], ['c']);
    paper.header.subject = 'Français';
    paper.parts[0].planned = 3;
    const issues = paperIssues(paper);
    const kinds: string[] = [];
    let from = null as ReturnType<typeof nextPaperIssue> | null;
    for (let step = 0; step < 5; step += 1) {
      from = nextPaperIssue(issues, from?.place ?? null);
      kinds.push(from!.issue.kind);
    }
    // The text, the total and the part open no question: each still moves on, and the last goes round to the first.
    expect(kinds).toEqual(['text', 'total', 'part', 'question', 'text']);
    // From the open question's warning.
    const question = issues.findIndex((issue) => issue.kind === 'question');
    expect(nextPaperIssue(issues, { key: paperIssueKey(issues[question]), index: question })!.issue.kind).toBe('text');
    // The total fixed, it is gone from the list: the part, which took its place, comes next.
    const fixed = issues.filter((issue) => issue.kind !== 'total');
    expect(nextPaperIssue(fixed, { key: 'total', index: 1 })!.issue.kind).toBe('part');
    expect(nextPaperIssue([], null)).toBeNull();
  });

  it('keeps everything typed when a question changes type, adding only what the new type needs', () => {
    const short = createQuestion('short_answer', { prompt: 'Why?', expected: 'Because' });
    const mcq = changeQuestionType(short, 'mcq');
    expect(mcq).toMatchObject({ prompt: 'Why?', expected: 'Because', type: 'mcq' });
    expect(mcq.choices).toHaveLength(2);
    const back = changeQuestionType(mcq, 'short_answer');
    expect(back.choices).toHaveLength(2);
    expect(changeQuestionType(createQuestion('true_false'), 'writing').lines).toBe(8);
  });

  it('moves questions within and across parts, and parts among themselves', () => {
    const paper = paperOf(['a', 'b', 'c'], ['d']);
    const [a, , c] = paper.parts[0].questions;
    expect(ids(moveQuestion(paper, c.id, paper.parts[0].id, 0))).toEqual([['c', 'a', 'b'], ['d']]);
    expect(ids(moveQuestion(paper, a.id, paper.parts[1].id, 1))).toEqual([['b', 'c'], ['d', 'a']]);
    // Alt + ↓ on a part's last question goes to the start of the next part; Alt + ↑ on the first stays.
    expect(ids(moveQuestionBy(paper, c.id, 1))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(moveQuestionBy(paper, a.id, -1)).toBe(paper);
    expect(movePart(paper, paper.parts[1].id, 0).parts.map((part) => part.questions.length)).toEqual([1, 3]);
    expect(removePart(paper, paper.parts[0].id).parts).toHaveLength(1);
  });

  it('duplicates a question right after it, with new ids and the same correct answer', () => {
    const question = createQuestion('mcq', { prompt: 'x' });
    const marked = { ...question, correctChoiceId: question.choices[1].id };
    const paper = addQuestion(paperOf([]), emptyPaper().parts[0].id, marked);
    const start = { ...paper, parts: [createPart('', 0, [marked])] };
    const { paper: next, id } = duplicateQuestion(start, marked.id);
    const copy = next.parts[0].questions[1];
    expect(copy.id).toBe(id!);
    expect(copy.id).not.toBe(marked.id);
    expect(copy.choices.map((choice) => choice.id)).not.toEqual(marked.choices.map((choice) => choice.id));
    expect(copy.correctChoiceId).toBe(copy.choices[1].id);
  });

  it('shuffles reorder sentences the same way every time, never in the right order, and keys the order', () => {
    for (const count of [2, 3, 4, 6]) {
      const order = shuffledOrder('q1', count);
      expect(order).toEqual(shuffledOrder('q1', count));
      expect([...order].sort()).toEqual(Array.from({ length: count }, (_, index) => index));
      expect(order.every((value, index) => value === index)).toBe(false);
    }
    // Printed c), a), b): the right order reads b, c, a.
    expect(orderKey([2, 0, 1], 'fr')).toEqual(['b', 'c', 'a']);
    expect(orderKey([1, 0], 'ar')).toEqual(['ب', 'أ']);
  });

  it('reads blanks, words, points and durations as the paper prints them', () => {
    expect(splitBlanks('Les ___ et les .... ici')).toEqual(['Les ', ' et les ', ' ici']);
    expect(wordCount('  Un  deux\ntrois ')).toBe(3);
    expect(formatPoints(1.5, 'fr')).toBe('1,5');
    expect(formatPoints(1.5, 'ar')).toBe('1.5');
    expect([durationLabel(90), durationLabel(60), durationLabel(45), durationLabel(0)]).toEqual(['1h30', '1h', '45 min', '']);
  });
});

describe('the CE6 templates', () => {
  // An exam marked out of 40: the templates' own total.
  const base = withExamScale(emptyPaper({ header: { school: 'École Al Amal', direction: 'Agadir', session: 'juin 2027' } }), 40);

  for (const [template, language, planned] of [['ce6-fr', 'fr', [15, 3, 6, 6, 3, 7]], ['ce6-ar', 'ar', [20, 6, 6, 3, 5]]] as const) {
    it(`${template}: 40 points, each part as planned, and nothing to fix`, () => {
      const paper = applyTemplate(base, template);
      expect(paper.language).toBe(language);
      expect(paper.title).toBe(SUGGESTED_TITLE[language]);
      expect(paper.parts.map((part) => part.planned)).toEqual([...planned]);
      expect(paper.parts.map(partPoints)).toEqual([...planned]);
      expect(paperPoints(paper)).toBe(40);
      expect(paper.header).toMatchObject({ totalPoints: 40, finalScale: 40, school: 'École Al Amal', direction: 'Agadir', session: 'juin 2027' });
      expect(paperIssues(paper)).toEqual([]);
    });

    it(`${template}: brought to an exam marked out of 20, still with nothing to fix`, () => {
      const paper = applyTemplate(withExamScale(base, 20), template);
      expect(paper.header).toMatchObject({ totalPoints: 20, finalScale: 20 });
      expect(paperPoints(paper)).toBe(20);
      expect(paper.parts.map((part) => part.planned)).toEqual(paper.parts.map(partPoints));
      expect(paperIssues(paper)).toEqual([]);
    });

    it(`${template}: out of 10, every question keeps a half point, and a total passed is flagged`, () => {
      const paper = applyTemplate(withExamScale(base, 10), template);
      const points = paper.parts.flatMap((part) => part.questions.map((question) => question.points));
      expect(points.every((value) => value >= 0.5 && Number.isInteger(value * 2))).toBe(true);
      expect(paperPoints(paper)).toBe(Math.max(10, points.length / 2));
      expect(paperIssues(paper).map((issue) => issue.kind)).toEqual(paperPoints(paper) > 10 ? ['total'] : []);
    });
  }

  it('marks the paper out of the exam’s total, with no conversion, and leaves it when the exam has none', () => {
    const paper = emptyPaper();
    expect(withExamScale(paper, 20).header).toMatchObject({ totalPoints: 20, finalScale: 20 });
    expect(withExamScale(paper, 0)).toBe(paper);
    expect(withExamScale(withExamScale(paper, 20), 20).header.totalPoints).toBe(20);
  });

  it('scales points by their share and keeps the total exact', () => {
    const paper = paperOf(['a', 'b', 'c']);
    const scaled = scalePaperPoints(paper, 10);
    expect(paperPoints(scaled)).toBe(10);
    expect(scalePaperPoints(paper, 3)).toBe(paper);
    // All or none: never a question past what one may carry, which the server refuses.
    expect(scalePaperPoints(paper, 3 * EXAM_PAPER_LIMITS.points + 1)).toBe(paper);
    expect([scalingLimit(paper, 300), scalingLimit(paper, 301)]).toEqual([null, 'question']);
    const planned = { ...paper, parts: [{ ...paper.parts[0], planned: 900 }] };
    expect(scalePaperPoints(planned, 300)).toBe(planned);
    expect([scalingLimit(planned, 3), scalingLimit(planned, 300)]).toEqual([null, 'part']);
  });

  it('never brings a part past the most points the server lets it plan, its questions all within theirs', () => {
    const part = createPart('Calcul', 22, Array.from({ length: 11 }, () => createQuestion('short_answer', { prompt: 'Calcule', points: 2 })));
    const paper = { ...emptyPaper(), parts: [part] };
    expect(scalePaperPoints(paper, 1000).parts[0].planned).toBe(1000);
    expect(scalePaperPoints(paper, 1100)).toBe(paper);
    expect(scalingLimit(paper, 1100)).toBe('part');
  });

  it('drops a class test’s line from the session when an exam template replaces it', () => {
    const classTest = applyTemplate(base, 'ce3-ar-reading');
    expect(applyTemplate(classTest, 'ce6-fr').header.session).toBe('');
    expect(applyTemplate(base, 'ce6-fr').header.session).toBe('juin 2027');
  });

  it('gives a French reading text of the advised length, and fresh ids on every load', () => {
    const one = applyTemplate(base, 'ce6-fr'), two = applyTemplate(base, 'ce6-fr');
    const words = wordCount(one.text.body);
    expect(words).toBeGreaterThanOrEqual(ADVISED_WORDS.min);
    expect(words).toBeLessThanOrEqual(ADVISED_WORDS.max);
    expect(one.parts[0].questions[0].id).not.toBe(two.parts[0].questions[0].id);
  });

  it('keeps a name the teacher typed, replaces one another template suggested, and empties all of it', () => {
    expect(applyTemplate({ ...base, title: 'Mon examen' }, 'ce6-ar').title).toBe('Mon examen');
    expect(applyTemplate(applyTemplate(base, 'ce6-fr'), 'ce6-ar').title).toBe(SUGGESTED_TITLE.ar);
    const blank = applyTemplate(applyTemplate(base, 'ce6-fr'), 'blank');
    expect(isPaperBlank(blank)).toBe(true);
    // No part and no reading text: the paper is empty, as a new one.
    expect(blank.parts).toHaveLength(0);
    expect(blank.text.none).toBe(true);
  });

  it('makes an empty paper’s first part with its first question, not before', () => {
    const empty = openedPaper(emptyPaper());
    const into = ensurePart(empty, null);
    expect(into.paper.parts.map((part) => part.id)).toEqual([into.partId]);
    expect(empty.parts).toHaveLength(0);
    // A part that is there is used as it is.
    expect(ensurePart(into.paper, into.partId).paper).toBe(into.paper);
  });

  it('opens a paper with nothing written in it as a new one: no part, no reading text', () => {
    const saved = emptyPaper({ header: { school: 'École Al Amal' } });
    expect(saved.parts).toHaveLength(1);
    expect(saved.text.none).toBe(false);
    const opened = openedPaper(saved);
    expect(opened.parts).toHaveLength(0);
    expect(opened.text.none).toBe(true);
    expect(opened.header.school).toBe('École Al Amal');
    // Something written in it, a part's title or a text, and it opens as it is.
    const titled = { ...saved, parts: [{ ...saved.parts[0], title: 'Compréhension' }] };
    expect(openedPaper(titled)).toBe(titled);
    const withText = { ...saved, text: { ...saved.text, body: 'Le chat dort.' } };
    expect(openedPaper(withText)).toBe(withText);
    const textTitle = { ...saved, text: { ...saved.text, title: 'Le chat' } };
    expect(openedPaper(textTitle)).toBe(textTitle);
    const planned = { ...saved, parts: [{ ...saved.parts[0], planned: 5 }] };
    expect(openedPaper(planned)).toBe(planned);
  });

  it('opens a paper with its points, or its page break, when no words were typed yet', () => {
    const paper = (layout?: NonNullable<FreeTextBlock['layout']>): ExamPaper => ({
      ...openedPaper(emptyPaper()), freeBlocks: [{ kind: 'text', id: 'w', partId: null, beforeQuestionId: null, paragraphs: ['', ''], ...(layout && { layout }) }],
    });
    for (const layout of [[{ index: 0, points: 2 }], [{ index: 1, pageBreak: true as const }]]) {
      const kept = paper(layout);
      expect(isPaperBlank(kept)).toBe(false);
      expect(openedPaper(kept)).toBe(kept);
    }
    expect(isPaperBlank(paper())).toBe(true);
    expect(isPaperBlank(paper([{ index: 0, align: 'center' }]))).toBe(true);
  });
});

describe('pasted questions', () => {
  it('reads numbers, points, answers, true/false and blanks by the window’s rules', () => {
    const questions = parsePastedQuestions([
      '1) Qui organise la fête ? (2p)',
      'a) les parents',
      'b) l’école *',
      'c) la mairie',
      '2. Vrai ou faux : Les élèves arrivent en retard. (1 pts)',
      '3- Complète : Les enfants ______ des arbres. (1,5 pts)',
      '4) Pourquoi les arbres sont-ils utiles ?',
      'Donne deux raisons.',
      '5) صحيح أم خطأ: وصل التلاميذ متأخرين. (2ن)',
      '6) اختر الجواب الصحيح:',
      'أ) الحديقة',
      'ب) المكتبة *',
    ].join('\n'));
    expect(questions.map((question) => [question.type, question.points])).toEqual([
      ['mcq', 2], ['true_false', 1], ['fill_blank', 1.5], ['short_answer', 1], ['true_false', 2], ['mcq', 1],
    ]);
    const [mcq, trueFalse, , short, , arabic] = questions;
    expect(mcq.prompt).toBe('Qui organise la fête ?');
    expect(mcq.choices.map((choice) => choice.text)).toEqual(['les parents', 'l’école', 'la mairie']);
    expect(mcq.choices.find((choice) => choice.id === mcq.correctChoiceId)?.text).toBe('l’école');
    expect(trueFalse.prompt).toBe('Les élèves arrivent en retard.');
    expect(short.prompt).toBe('Pourquoi les arbres sont-ils utiles ?\nDonne deux raisons.');
    expect(arabic.choices.find((choice) => choice.id === arabic.correctChoiceId)?.text).toBe('المكتبة');
    expect(parsePastedQuestions('  \n\n')).toEqual([]);
  });
});

describe('a paper’s status', () => {
  it('is a draft until published, and modified once saved after publishing', () => {
    expect(examPaperStatus({ hasDraft: false, hasPublished: false, updatedAt: null, publishedAt: null })).toBe('none');
    expect(examPaperStatus({ hasDraft: true, hasPublished: false, updatedAt: '2026-12-06 10:00:00', publishedAt: null })).toBe('draft');
    expect(examPaperStatus({ hasDraft: true, hasPublished: true, updatedAt: '2026-12-06 10:00:00', publishedAt: '2026-12-06 10:00:00' })).toBe('published');
    expect(examPaperStatus({ hasDraft: true, hasPublished: true, updatedAt: '2026-12-06 10:05:00', publishedAt: '2026-12-06 10:00:00' })).toBe('modified');
  });
});

describe('class tests and the new exercise types', () => {
  const classTest = (paper: ExamPaper): ExamPaper => ({ ...paper, header: { ...paper.header, kind: 'continuous', showPoints: false } });

  it('check no points on a class test that prints none, but their total once they have some, and every point once it prints them', () => {
    const paper = classTest(paperOf(['a', 'b']));
    paper.text = { none: true, title: '', body: '' };
    paper.parts[0].questions[0].points = 0;
    // The paper prints « / 20 » all the same: points given that do not make it are wrong.
    expect(paperIssues(paper).map((issue) => issue.kind)).toEqual(['total']);
    const unpointed = { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map((question) => ({ ...question, points: 0 })) })) };
    expect(paperIssues(unpointed)).toEqual([]);
    const pointed = { ...paper, header: { ...paper.header, showPoints: true } };
    expect(paperIssues(pointed).map((issue) => issue.kind)).toEqual(['total', 'question']);
  });

  it('need two matched pairs, two rows to transform besides the example, and a table with a heading and a row', () => {
    const matching = createQuestion('matching', { prompt: 'صل بخط' });
    expect(questionIssues(matching)).toEqual(['pairs']);
    expect(questionIssues({ ...matching, pairs: [{ id: 'a', left: 'شاهد', right: 'رأى' }, { id: 'b', left: 'أسرابا', right: 'صفوفا' }] })).toEqual([]);
    // A worked example is the teacher's choice: a new transform has none.
    expect(createQuestion('transform').example).toBe(false);
    const transform = createQuestion('transform', { prompt: 'أحول', example: true, pairs: [{ id: 'a', left: 'الفتى', right: 'فتى' }, { id: 'b', left: 'المرعى', right: '' }] });
    expect(questionIssues(transform)).toEqual(['pairs']);
    expect(questionIssues({ ...transform, example: false })).toEqual([]);
    const table = createQuestion('table', { prompt: 'أتمم الجدول' });
    expect(questionIssues(table)).toEqual(['table']);
    expect(questionIssues({ ...table, table: { columns: ['الكلمات', 'ال'], rows: [['مدير', '']] } })).toEqual([]);
  });

  it('keep pairs and tables through a type change and a copy, with new ids', () => {
    const matching = createQuestion('matching', { prompt: 'x', pairs: [{ id: 'p1', left: 'a', right: 'b' }] });
    expect(changeQuestionType(matching, 'transform').pairs).toEqual(matching.pairs);
    const start = { ...emptyPaper(), parts: [createPart('', 0, [matching])] };
    const copy = duplicateQuestion(start, matching.id).paper.parts[0].questions[1];
    expect(copy.pairs.map((pair) => pair.left)).toEqual(['a']);
    expect(copy.pairs[0].id).not.toBe('p1');
  });

  it('fill a paper saved before these types with their empty fields', () => {
    const old = emptyPaper();
    const legacy = JSON.parse(JSON.stringify(old));
    delete legacy.header.component;
    delete legacy.header.showPoints;
    legacy.parts[0].questions = [{ ...createQuestion('short_answer', { prompt: 'x' }), pairs: undefined, table: undefined, example: undefined }];
    const normalized = normalizePaper(legacy);
    expect(normalized.header).toMatchObject({ component: '', showPoints: true });
    expect(normalized.parts[0].questions[0]).toMatchObject({ pairs: [], table: { columns: [], rows: [] }, example: false });
  });
});

describe('a problem built of questions and boxes', () => {
  it('starts as a question and its box, prints its rows in their order, and letters its questions alone', () => {
    const problem = createQuestion('problem');
    expect(problem.pairs.map((pair) => pair.box ?? false)).toEqual([false, true]);
    expect(problemFlows(problem)).toBe(true);
    const built = { ...problem, pairs: [
      { id: 'q1', left: 'Le montant de la remise ?', right: '' }, { id: 'b1', left: '', right: '', box: true },
      { id: 'b2', left: '', right: '', box: true }, { id: 'q2', left: 'Le nouveau prix ?', right: '' }, { id: 'b3', left: '', right: '', box: true }, { id: 'q3', left: '', right: '' },
    ] };
    // Every row prints, a question still to type included.
    expect(problemRows(built).map((row) => row.id)).toEqual(['q1', 'b1', 'b2', 'q2', 'b3', 'q3']);
    expect(problemLettered(problemRows(built))).toBe(true);
    expect(problemLettered([{ id: 'q', left: 'x', right: '' }, { id: 'b', left: '', right: '', box: true }])).toBe(false);
  });

  it('prints a problem saved before boxes were rows as it did: a box under each question', () => {
    const old = createQuestion('problem', { pairs: [{ id: 'q1', left: 'Le prix ?', right: '12' }, { id: 'q2', left: '', right: '' }] });
    expect(problemFlows(old)).toBe(false);
    expect(problemRows(old).map((row) => row.id)).toEqual(['q1']);
  });

  it('keeps its questions, not its boxes, when it becomes another type', () => {
    const problem = createQuestion('problem', { pairs: [{ id: 'q1', left: '2 + 3', right: '5' }, { id: 'b1', left: '', right: '', box: true }] });
    expect(changeQuestionType(problem, 'operations').pairs.map((pair) => pair.id)).toEqual(['q1']);
    // Its answers are not boxes: the key counts its questions alone.
    expect(questionKey(problem)).toMatchObject({ state: 'complete', answered: 1, rows: 1 });
  });
});

describe('a new question’s instruction', () => {
  it('is its type’s usual one, in its part’s language: French or Arabic', () => {
    expect(defaultPrompt('fill_blank', 'fr')).toBe('Complète par le mot qui convient :');
    expect(defaultPrompt('fill_blank', 'ar')).toBe('أتمم بما يناسب:');
    expect(defaultPrompt('mcq', 'ar')).toBe('ضع علامة (×) أمام الجواب الصحيح:');
    // Every type has one in both languages: a new question never shows a line of dots.
    for (const type of EXAM_QUESTION_TYPE_VALUES) {
      for (const language of ['fr', 'ar'] as const) expect(defaultPrompt(type, language).trim()).not.toBe('');
    }
  });
});

describe('the answer key', () => {
  it('counts a question answered by what its form holds, or by its type', () => {
    expect(questionKeyState(createQuestion('short_answer', { prompt: 'x' }))).toBe('missing');
    expect(questionKeyState(createQuestion('short_answer', { prompt: 'x', expected: 'y' }))).toBe('complete');
    const mcq = createQuestion('mcq', { prompt: 'x', choices: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] });
    expect(questionKeyState(mcq)).toBe('missing');
    expect(questionKeyState({ ...mcq, correctChoiceId: 'b' })).toBe('complete');
    const table = createQuestion('table', { prompt: 'x', table: { columns: ['a', 'b'], rows: [['1', '{}']] } });
    expect(questionKeyState(table)).toBe('missing');
    expect(questionKeyState({ ...table, table: { columns: ['a', 'b'], rows: [['1', '{2}']] } })).toBe('complete');
    expect(questionKeyState(createQuestion('operations', { prompt: 'x', pairs: [{ id: 'a', left: '2 + 3', right: '' }] }))).toBe('missing');
    expect(questionKeyState(createQuestion('operations', { prompt: 'x', pairs: [{ id: 'a', left: '2 + 3', right: '5' }] }))).toBe('complete');
    // The paper is printed from a matching question's answer: it always has one.
    expect(questionKeyState(createQuestion('matching', { prompt: 'x' }))).toBe('complete');
    expect(paperKeyCount({ parts: [createPart('', 0, [{ ...mcq, correctChoiceId: 'a' }, table])] })).toEqual({ keyed: 1, partial: 0, total: 2 });
  });

  it('tells a key answered in part from a whole one: three operations and one result are not answered', () => {
    const operations = createQuestion('operations', { prompt: 'Calcule', pairs: [
      { id: 'a', left: '2 + 3', right: '5' }, { id: 'b', left: '7 × 8', right: '' }, { id: 'c', left: '9 − 4', right: '' },
      // A row with no operation is not one to answer.
      { id: 'd', left: '', right: '' },
    ] });
    expect(questionKey(operations)).toEqual({ state: 'partial', answered: 1, rows: 3 });
    const statements = createQuestion('true_false', { prompt: 'Vrai ou faux', pairs: [{ id: 'a', left: 'Le chat dort', right: 'true' }, { id: 'b', left: 'Il pleut', right: '' }] });
    expect(questionKey(statements)).toMatchObject({ state: 'partial', answered: 1, rows: 2 });
    const blanks = createQuestion('fill_blank', { prompt: 'Le ____ dort sur le ____.', expected: 'chat' });
    expect(questionKey(blanks)).toMatchObject({ state: 'partial', answered: 1, rows: 2 });
    expect(questionKeyState({ ...blanks, expected: 'chat\nmur' })).toBe('complete');
    const table = createQuestion('table', { prompt: 'x', table: { columns: ['a', 'b'], rows: [['{1}', '{}']] } });
    expect(questionKey(table)).toMatchObject({ state: 'partial', answered: 1, rows: 2 });
    // A problem's solution answers it whole, whatever its rows say.
    const problem = createQuestion('problem', { prompt: 'x', pairs: [{ id: 'a', left: 'Combien ?', right: '' }], expected: '12 billes' });
    expect(questionKeyState(problem)).toBe('complete');

    const paper = paperOf(['a']);
    paper.parts[0].questions = [operations, { ...operations, id: 'whole', pairs: operations.pairs.map((pair) => ({ ...pair, right: pair.left ? '1' : '' })) }];
    expect(paperKeyCount(paper)).toEqual({ keyed: 1, partial: 1, total: 2 });
    // The incomplete one is on the checklist, with how much of it is answered; the whole one and the unanswered ones are not.
    expect(paperKeyIssues(paper)).toEqual([{ kind: 'key', partId: paper.parts[0].id, questionId: operations.id, number: 1, answered: 1, rows: 3 }]);
    expect(paperIssueKey(paperKeyIssues(paper)[0])).toBe(`key:${operations.id}`);
  });

  it('groups the checklist: to correct, to read again after the AI import, and the key', () => {
    const groups = checkGroups([
      { kind: 'total', points: 9, expected: 10 },
      { kind: 'question', partId: 'p', questionId: 'q1', number: 1, issues: ['prompt', 'review'] },
      { kind: 'question', partId: 'p', questionId: 'q2', number: 2, issues: ['review'] },
      { kind: 'key', partId: 'p', questionId: 'q3', number: 3, answered: 1, rows: 3 },
    ]);
    expect(groups.fix.map((row) => [row.issue.kind, row.codes])).toEqual([['total', undefined], ['question', ['prompt']]]);
    expect(groups.reread.map((row) => row.issue.kind === 'question' && row.issue.questionId)).toEqual(['q1', 'q2']);
    expect(groups.key.map((row) => row.issue.kind === 'key' && row.issue.questionId)).toEqual(['q3']);
  });
});

describe('the level-3 class-test templates', () => {
  for (const template of CLASS_TEST_TEMPLATES) {
    it(`${template}: the school's class-test layout, 10 points printed, nothing to fix`, () => {
      // Marked out of 10, as the school's class tests.
      const paper = applyTemplate(withExamScale(emptyPaper({ header: { school: 'Académie' } }), 10), template);
      expect(paper.language).toBe('ar');
      expect(paper.header).toMatchObject({ kind: 'continuous', showPoints: true, subject: 'اللغة العربية', level: 'المستوى الثالث', school: 'Académie' });
      expect(paper.header.component).not.toBe('');
      expect(paper.title).toBe(classTestTitle(template));
      expect(paperPoints(paper)).toBe(10);
      expect(paperIssues(paper)).toEqual([]);
    });
  }
});

describe('a Word paper pasted as the school writes them', () => {
  const reading = [
    'المراقبة المستمرة 2 للأسدس الثاني',
    'اللغة العربية',
    'الاسم:..............',
    '1- القراءة والفهم :',
    'اقرأ بتمعن النص ثم أجب عن الأسئلة أسفله :',
    'في ربوع حديقة جدي تتصالح الفصول وتمارس حريتها من غير تصنع أو تزييف فالشتاء غاضب وقاس وأمطاره تاج للطهارة والنقاء ولا تفتر همة الرياح فيه',
    'تبقى حديقة جدي دائما في بالي ففي ربوعها نشأت وما ارتوى عطشي بعد من جمالها وسحرها الذي يحرك أوتار فؤادي ويهمس في أذني بأسرار الجمال',
    '2- ألون الكلمة و معناها بنفس اللون :',
    'تمارس                تزاول',
    'ينذر\tيحذر',
    '3_ أتمم الجدول حسب المطلوب مع الشكل:',
    'الكلمات\tال\tلل',
    'مدير\t.........\t.........',
    'صورة\t.........\t.........',
    '4 – أكمل حسب المثال :',
    '_ الفتى     ---- فتى                        _ المجرى ----  .................',
    '_ المرعى ---- ................            _ الهدى    ---- ..................',
    '5- بماذا يتصف فصل الشتاء حسب النص ؟ (2ن)',
    '..........................................................................................',
    'بالتوفيق',
  ].join('\n');

  it('leaves out the header, moves the reading text to its tab, and reads each exercise type', () => {
    const { questions, text } = parsePastedPaper(reading);
    expect(text?.body.split('\n')).toHaveLength(2);
    expect(questions.map((question) => question.type)).toEqual(['matching', 'table', 'transform', 'short_answer']);
    const [matching, table, transform, short] = questions;
    expect(matching.pairs.map((pair) => [pair.left, pair.right])).toEqual([['تمارس', 'تزاول'], ['ينذر', 'يحذر']]);
    expect(table.table).toEqual({ columns: ['الكلمات', 'ال', 'لل'], rows: [['مدير', '', ''], ['صورة', '', '']] });
    expect(transform.example).toBe(true);
    expect(transform.pairs.map((pair) => [pair.left, pair.right])).toEqual([['الفتى', 'فتى'], ['المجرى', ''], ['المرعى', ''], ['الهدى', '']]);
    expect(short).toMatchObject({ points: 2, lines: 1 });
    // The closing line is left out: a class test prints its own.
    expect(short.prompt).toBe('بماذا يتصف فصل الشتاء حسب النص ؟');
  });
});
