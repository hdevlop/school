import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperQuestion } from '@sms/contracts';
import { examPaperStatus, withExamScale } from '@sms/contracts';
import {
  addQuestion, changeQuestionType, copySavedQuestion, createPart, createQuestion, duplicateQuestion, durationLabel, emptyPaper, formatPoints, isPaperBlank,
  moveQuestion, moveQuestionBy, movePart, nextPaperIssue, normalizePaper, orderKey, paperExamLabel, paperIssueKey, paperIssues, paperKeyCount, paperPoints, partPoints, questionCount, questionIssues, questionNumbers,
  questionHasKey, removePart, scalePaperPoints, shuffledOrder, splitBlanks, tabIssueCounts, wordCount, ADVISED_WORDS,
} from '@/features/Exams/paper/config/examPaperModel';
import { applyTemplate, CLASS_TEST_TEMPLATES, classTestTitle, SUGGESTED_TITLE } from '@/features/Exams/paper/config/examPaperTemplates';
import { parsePastedPaper, parsePastedQuestions } from '@/features/Exams/paper/config/pasteQuestions';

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

  it('keeps a name the teacher typed, replaces one another template suggested, and empties into one part', () => {
    expect(applyTemplate({ ...base, title: 'Mon examen' }, 'ce6-ar').title).toBe('Mon examen');
    expect(applyTemplate(applyTemplate(base, 'ce6-fr'), 'ce6-ar').title).toBe(SUGGESTED_TITLE.ar);
    const blank = applyTemplate(applyTemplate(base, 'ce6-fr'), 'blank');
    expect(isPaperBlank(blank)).toBe(true);
    expect(blank.parts).toHaveLength(1);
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

describe('the answer key', () => {
  it('counts a question answered by what its form holds, or by its type', () => {
    expect(questionHasKey(createQuestion('short_answer', { prompt: 'x' }))).toBe(false);
    expect(questionHasKey(createQuestion('short_answer', { prompt: 'x', expected: 'y' }))).toBe(true);
    const mcq = createQuestion('mcq', { prompt: 'x', choices: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] });
    expect(questionHasKey(mcq)).toBe(false);
    expect(questionHasKey({ ...mcq, correctChoiceId: 'b' })).toBe(true);
    const table = createQuestion('table', { prompt: 'x', table: { columns: ['a', 'b'], rows: [['1', '{}']] } });
    expect(questionHasKey(table)).toBe(false);
    expect(questionHasKey({ ...table, table: { columns: ['a', 'b'], rows: [['1', '{2}']] } })).toBe(true);
    expect(questionHasKey(createQuestion('operations', { prompt: 'x', pairs: [{ id: 'a', left: '2 + 3', right: '' }] }))).toBe(false);
    expect(questionHasKey(createQuestion('operations', { prompt: 'x', pairs: [{ id: 'a', left: '2 + 3', right: '5' }] }))).toBe(true);
    // The paper is printed from a matching question's answer: it always has one.
    expect(questionHasKey(createQuestion('matching', { prompt: 'x' }))).toBe(true);
    expect(paperKeyCount({ parts: [createPart('', 0, [{ ...mcq, correctChoiceId: 'a' }, table])] })).toEqual({ keyed: 1, total: 2 });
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
