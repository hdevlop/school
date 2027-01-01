import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion, FreeTextBlock } from '@sms/contracts';
import { paperChanges, wordChanges, type PaperChange } from '@/features/Exams/paper/config/paperChanges';
import { createQuestion, emptyPaper, scoresOf } from '@/features/Exams/paper/config/examPaperModel';
import { paperAsKept, paperShown } from '@/features/Exams/paper/config/paperShown';
import { initialChoices, readWrittenExercises, withWrittenExercises } from '@/features/Exams/paper/config/writtenExercises';
import { BASELINE } from './baseline/papers';
import { ANSWERED, NEWER, PIECES } from './rollout/papers';

/** F12b of the continuous editing plan: what changed between two copies. */
const copy = <T>(value: T): T => structuredClone(value);
const edited = (paper: ExamPaper, change: (paper: ExamPaper) => void) => { const next = copy(paper); change(next); return next; };
const told = (changes: PaperChange[]) => changes.map(({ what, before, after }) => [what, before, after].filter((each) => each !== undefined));
const questionsOf = (paper: ExamPaper) => paper.parts.flatMap((part) => part.questions);
const question = (paper: ExamPaper, id: string) => questionsOf(paper).find((each) => each.id === id)!;
const text = (id: string, paragraphs: string[], more: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ id, kind: 'text', partId: null, beforeQuestionId: null, paragraphs, ...more });
const lines = (...paragraphs: string[]): ExamPaper => ({ ...copy(PIECES.marked), parts: [], freeBlocks: [text('one', paragraphs)] });

const papers = { ...Object.fromEntries(Object.entries(BASELINE).map(([name, { paper }]) => [name, paper])), newer: NEWER, answered: ANSWERED };

it('the Word header kept aside is told by its name, with its words', () => {
  const kept = (...paragraphs: string[]) => ({ ...lines('Un.'), wordHeader: [text('head', paragraphs)] });
  expect(told(paperChanges(lines('Un.'), kept('École Les Oliviers')))).toEqual([['wordHeader', '', 'École Les Oliviers']]);
  expect(told(paperChanges(kept('École Les Oliviers'), kept('École Atlas')))).toEqual([['wordHeader', 'École Les Oliviers', 'École Atlas']]);
  // Its ids are made again each time a file is opened: no change.
  expect(paperChanges(kept('École Atlas'), { ...kept('École Atlas'), wordHeader: [text('again', ['École Atlas'])] })).toEqual([]);
});

describe('nothing that differs is left out', () => {
  it('the same paper has no change', () => {
    for (const paper of Object.values(papers)) expect(paperChanges(paper, copy(paper))).toEqual([]);
  });

  /** Every value of the paper, by its path. */
  function leaves(value: unknown, path: (string | number)[] = []): (string | number)[][] {
    if (Array.isArray(value)) return [...(value.length ? [[...path, 'length']] : []), ...value.flatMap((item, index) => leaves(item, [...path, index]))];
    if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => leaves(item, [...path, key]));
    return [path];
  }
  /** The value there made another. */
  const change = (path: (string | number)[]) => (whole: ExamPaper) => {
    const last = path.at(-1)!;
    const holder = path.slice(0, -1).reduce((at, key) => (at as never)[key], whole as unknown) as Record<string | number, unknown>;
    const value = holder[last];
    if (last === 'length') (holder as unknown as unknown[]).pop();
    else holder[last] = typeof value === 'string' ? `${value}x` : typeof value === 'number' ? value + 1 : typeof value === 'boolean' ? !value : 'x';
  };
  const NOT_SEEN = new Set(['scoreGroup', 'id', 'partId', 'beforeQuestionId', 'version', 'correctChoiceId']);
  for (const [name, paper] of Object.entries(papers)) {
    it(`each value of « ${name} », changed alone`, () => {
      const missed: string[] = [];
      for (const path of leaves(paper)) {
        const last = path.at(-1)!;
        if (NOT_SEEN.has(String(last)) || path.includes('correctChoiceIds')) continue;
        const next = edited(paper, change(path));
        for (const changes of [paperChanges(paper, next), paperChanges(next, paper)]) {
          if (!changes.length || changes.some(({ what }) => what === 'other')) missed.push(path.join('.'));
        }
      }
      expect([...new Set(missed)]).toEqual([]);
    });
  }

  // Another type or kind has no drawing or rows of the old one's, a hidden text says nothing, and a picture replaced is shown.
  const WHOLE = new Set(['type', 'kind', 'none', 'src', 'answer']);
  /** One value of each kind: the first that has its name, under each kind of thing. */
  const kinds = (paper: ExamPaper) => [...new Map(leaves(paper).filter((path) => path.at(-1) !== 'length' && !NOT_SEEN.has(String(path.at(-1))) && !WHOLE.has(String(path.at(-1))) && !path.includes('correctChoiceIds'))
    .map((path) => [path.filter((key) => typeof key === 'string').join('.'), path] as const).reverse()).values()];
  it('two values changed together are told as each is alone', () => {
    const paper = NEWER;
    const alone = kinds(paper).map((path) => ({ path, whats: paperChanges(paper, edited(paper, change(path))).map(({ group, what }) => `${group} ${what}`) }));
    const missed: string[] = [];
    alone.forEach((one, at) => alone.slice(at + 1).forEach((other) => {
      const both = new Set(paperChanges(paper, edited(paper, (whole) => { change(one.path)(whole); change(other.path)(whole); })).map(({ group, what }) => `${group} ${what}`));
      for (const what of [...one.whats, ...other.whats]) if (!both.has(what)) missed.push(`${one.path.join('.')} + ${other.path.join('.')}: ${what}`);
    }));
    expect(missed).toEqual([]);
    // Every pair of settings is compared: more of them each time the paper gains one.
  }, 30_000);
});

describe('questions', () => {
  const paper = PIECES.planned;
  const add = (id: string, prompt: string, more: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion => ({ ...question(ANSWERED, 'short_answer'), id, prompt, expected: '', ...more });
  const four = edited(paper, (next) => { next.parts[0].questions = ['Nomme un fruit.', 'Compte les chats.', 'Dessine un rond.', 'Écris la date.'].map((prompt, index) => add(`q${index + 1}`, prompt)); });

  it('added, taken away, and the others not said to have moved', () => {
    const less = edited(four, (next) => { next.parts[0].questions.splice(1, 1); });
    expect(paperChanges(four, less).filter(({ group }) => group === 'questions')).toMatchObject([{ what: 'questionRemoved', place: { kind: 'question', name: '2' }, before: 'Compte les chats.' }]);
    expect(paperChanges(less, four).filter(({ group }) => group === 'questions')).toMatchObject([{ what: 'questionAdded', place: { name: '2' }, after: 'Compte les chats.' }]);
  });
  it('one moved is one change', () => {
    const next = edited(four, ({ parts: [{ questions }] }) => { questions.unshift(questions.pop()!); });
    expect(paperChanges(four, next)).toMatchObject([{ what: 'questionMoved', place: { name: '1' }, before: '4' }]);
  });
  it('which parts are scored together is the paper’s own affair', () => {
    const next = edited(four, ({ parts }) => { Object.assign(parts[0], { scoreGroup: 1 }); });
    expect(paperChanges(four, next)).toEqual([]);
  });
  it('to another part', () => {
    const two = edited(four, (next) => { next.parts.push({ id: 'p2', title: 'Écriture', planned: 0, questions: [add('q9', 'Raconte.')] }); });
    const next = edited(two, ({ parts }) => { parts[1].questions.push(parts[0].questions.pop()!); });
    expect(paperChanges(two, next)).toMatchObject([{ what: 'questionMoved', place: { name: '5', part: 1 } }]);
  });
  it('with new IDs, as after an import of the same paper, are the same', () => {
    const next = edited(four, ({ parts }) => { parts[0].id = 'other'; parts[0].questions.forEach((each) => { each.id = `new-${each.id}`; }); });
    expect(paperChanges(four, next).map(({ what }) => what)).toEqual([]);
  });
  it('the right answer, by its words', () => {
    const mcq = PIECES.correctChoiceIds;
    const next = edited(mcq, (now) => { question(now, 'a').correctChoiceIds = ['c1']; });
    expect(told(paperChanges(mcq, next))).toEqual([['answer', 'rouge, bleu', 'rouge']]);
  });
  it('the right answer among pictures, blank choices and choices with new IDs', () => {
    const src = question(PIECES.pictureLine, 'a').image!.src;
    const pictures = [src, `${src.slice(0, -4)}AAA=`];
    const asked = (choices: { id: string; text: string; picture?: string }[], right: Partial<ExamPaperQuestion>) => edited(PIECES.correctChoiceIds, (now) => {
      const { correctChoiceIds: _none, ...rest } = question(now, 'a');
      now.parts[0].questions = [{ ...rest, choices, correctChoiceId: null, ...right }];
    });
    const shown = pictures.map((picture, at) => ({ id: `c${at}`, text: '', picture }));
    for (const right of [(id: string) => ({ correctChoiceId: id }), (id: string) => ({ correctChoiceIds: [id] })]) {
      expect(paperChanges(asked(shown, right('c0')), asked(shown, right('c1')))).toMatchObject([{ what: 'answer', choices: { before: [{ picture: pictures[0] }], after: [{ picture: pictures[1] }] } }]);
      const renamed = shown.map((choice) => ({ ...choice, id: `new-${choice.id}` }));
      expect(paperChanges(asked(shown, right('c0')), asked(renamed, right('new-c0')))).toEqual([]);
      expect(paperChanges(asked(shown, right('c0')), asked(renamed, right('new-c1')))).toMatchObject([{ what: 'answer' }]);
    }
    // Nothing written in them yet, or the same words twice: their number tells.
    for (const text of ['', 'pareil']) {
      const same = ['c0', 'c1'].map((id) => ({ id, text }));
      expect(paperChanges(asked(same, { correctChoiceId: 'c0' }), asked(same, { correctChoiceId: 'c1' }))).toMatchObject([{ what: 'answer', choices: { before: [{ number: 1 }], after: [{ number: 2 }] } }]);
    }
    // Reworded, or in another order, the right one stays right.
    const words = [{ id: 'c0', text: 'rouge' }, { id: 'c1', text: 'bleu' }];
    const answers = (one: ExamPaper, other: ExamPaper) => paperChanges(one, other).filter(({ what }) => what === 'answer');
    expect(answers(asked(words, { correctChoiceIds: ['c0'] }), asked([{ id: 'c0', text: 'rouge vif' }, words[1]], { correctChoiceIds: ['c0'] }))).toEqual([]);
    expect(answers(asked(words, { correctChoiceIds: ['c0', 'c1'] }), asked([...words].reverse(), { correctChoiceIds: ['c0', 'c1'] }))).toEqual([]);
  });
  it('another kind', () => {
    const next = edited(four, (now) => { question(now, 'q1').type = 'writing'; });
    expect(paperChanges(four, next)).toMatchObject([{ what: 'questionType', types: ['short_answer', 'writing'] }]);
  });
});

describe('words', () => {
  it('a line rewritten, one added, one gone, one elsewhere', () => {
    expect(told(paperChanges(lines('Lis le texte.', 'Réponds.'), lines('Lis bien le texte.', 'Réponds.')))).toEqual([['textChanged', 'Lis le texte.', 'Lis bien le texte.']]);
    expect(told(paperChanges(lines('Un.', 'Trois.'), lines('Un.', 'Deux.', 'Trois.')))).toEqual([['textAdded', 'Deux.']]);
    expect(told(paperChanges(lines('Un.', 'Deux.', 'Trois.'), lines('Un.', 'Trois.')))).toEqual([['textRemoved', 'Deux.']]);
    expect(told(paperChanges(lines('Un.', 'Deux.', 'Trois.', 'Quatre.'), lines('Quatre.', 'Un.', 'Deux.', 'Trois.')))).toEqual([['textMoved', 'Quatre.']]);
  });
  it('lines added together are one change', () => {
    expect(told(paperChanges(lines('Un.'), lines('Un.', 'Deux.', 'Trois.')))).toEqual([['textAdded', 'Deux.\nTrois.']]);
  });
  it('a block cut in two says the same words', () => {
    const cut = lines('Un.', 'Deux.');
    cut.freeBlocks = [text('one', ['Un.']), text('two', ['Deux.'])];
    expect(paperChanges(lines('Un.', 'Deux.'), cut).every(({ what }) => what === 'look')).toBe(true);
  });
  it('a question’s words, and an answer apart', () => {
    const next = edited(ANSWERED, (now) => { question(now, 'short_answer').prompt = 'Consigne courte.'; question(now, 'short_answer').expected = 'autre'; });
    expect(paperChanges(ANSWERED, next)).toMatchObject([
      { what: 'textChanged', field: 'prompt', before: 'Consigne short_answer.', after: 'Consigne courte.' }, { what: 'textChanged', field: 'expected', after: 'autre' },
    ]);
  });
  it('word by word, in French and in Arabic', () => {
    expect(wordChanges('Le chat dort.', 'Le petit chat mange.').filter(({ kind }) => kind !== 'same')).toEqual([{ kind: 'come', text: 'petit ' }, { kind: 'gone', text: 'dort' }, { kind: 'come', text: 'mange' }]);
    expect(wordChanges('اكتب كلمة', 'اكتب جملة')).toEqual([{ kind: 'same', text: 'اكتب ' }, { kind: 'gone', text: 'كلمة' }, { kind: 'come', text: 'جملة' }]);
    for (const [one, other] of [['', 'a b'], ['a b', ''], ['a  b c', 'c b a']]) {
      const pieces = wordChanges(one, other);
      expect([pieces.filter(({ kind }) => kind !== 'come').map((each) => each.text).join(''), pieces.filter(({ kind }) => kind !== 'gone').map((each) => each.text).join('')]).toEqual([one, other]);
    }
  });
});

describe('marks and pictures', () => {
  it('the total, then each mark', () => {
    const next = edited(PIECES.marked, (now) => { question(now, 'a').points = 3.5; });
    expect(told(paperChanges(PIECES.marked, next))).toEqual([['total', '2', '3,5'], ['points', '2', '3,5']]);
  });
  it('a mark given to a line of the writing', () => {
    const next = edited(lines('Calcule.'), (now) => { (now.freeBlocks![0] as FreeTextBlock).layout = [{ index: 0, points: 2 }]; });
    expect(told(paperChanges(lines('Calcule.'), next))).toEqual([['total', '0', '2'], ['points', '', '2']]);
  });
  it('a picture replaced, taken away, moved out of its question', () => {
    const paper = PIECES.pictureLine;
    const src = question(paper, 'a').image!.src;
    const other = `${src.slice(0, -4)}AAA=`;
    expect(paperChanges(paper, edited(paper, (now) => { question(now, 'a').image!.src = other; }))).toMatchObject([{ what: 'pictureReplaced', picture: { before: src, after: other } }]);
    const gone = edited(paper, (now) => { delete question(now, 'a').image; delete question(now, 'a').pictureLine; });
    expect(paperChanges(paper, gone).filter(({ group }) => group === 'images')).toMatchObject([{ what: 'pictureRemoved', picture: { before: src } }]);
    const out = edited(gone, (now) => { now.freeBlocks!.push({ id: 'pic', kind: 'image', partId: null, beforeQuestionId: null, src, width: 20, ratio: 1, align: 'center' }); });
    expect(paperChanges(paper, out).filter(({ group }) => group === 'images')).toMatchObject([{ what: 'pictureMoved', place: { kind: 'paper' } }]);
  });
});

describe('two changes at once are both told', () => {
  const asked = (id: string, points: number, more: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion => ({ ...createQuestion('short_answer'), id, points, prompt: `Consigne ${id} à lire.`, ...more });
  const pic = { id: 'i', kind: 'image' as const, partId: 'p', beforeQuestionId: 'a', src: PIECES.pictureLine.parts[0].questions[0].image!.src, width: 20, ratio: 1, align: 'center' as const };
  const base: ExamPaper = { ...emptyPaper(), parts: [{ id: 'p', title: 'Lecture', planned: 0, questions: [asked('a', 10), asked('b', 10)] }],
    freeBlocks: [text('w', ['Observe bien le document numéro un.'], { partId: 'p', beforeQuestionId: 'a' }), pic], text: { none: false, title: 'Le renard', body: 'Il était une fois un renard.' } };
  const what = (next: ExamPaper) => paperChanges(base, next).map((change) => change.what);

  it('a line elsewhere, in other words', () => {
    const next = edited(base, (now) => { Object.assign(now.freeBlocks![0], { beforeQuestionId: 'b', paragraphs: ['Observe bien le document numéro deux.'] }); });
    expect(what(next)).toEqual(['textMoved', 'textChanged']);
  });
  it('a picture elsewhere, larger', () => {
    expect(what(edited(base, (now) => { Object.assign(now.freeBlocks![1], { beforeQuestionId: 'b', width: 60 }); }))).toEqual(['pictureMoved', 'pictureChanged']);
  });
  it('the reading text’s title, alone and with its words', () => {
    const title = edited(base, (now) => { now.text.title = 'Le loup'; });
    expect(paperChanges(base, title)).toMatchObject([{ what: 'textChanged', field: 'title', before: 'Le renard', after: 'Le loup' }]);
    expect(what(edited(title, (now) => { now.text.body = 'Il était une fois un loup.'; }))).toEqual(['textChanged', 'textChanged']);
  });
  it('another type, with other lines and settings', () => {
    expect(what(edited(base, (now) => { Object.assign(question(now, 'a'), { type: 'writing', lines: 9, pageBreak: true }); }))).toEqual(['questionType', 'answerLines', 'questionSettings']);
  });
  it('words made bold where others were changed or the marks were', () => {
    const bold = (paper: ExamPaper) => { question(paper, 'a').bold = [{ start: 0, end: 8 }]; };
    expect(what(edited(base, (now) => { bold(now); question(now, 'a').points = 9; }))).toEqual(['total', 'points', 'look']);
    expect(what(edited(base, (now) => { bold(now); question(now, 'a').prompt = 'Consigne a à écrire.'; }))).toEqual(['textChanged', 'look']);
    // A bold word further on is as it was.
    const first = edited(base, bold);
    expect(paperChanges(first, edited(first, (now) => { Object.assign(question(now, 'a'), { prompt: 'La Consigne a à lire.', bold: [{ start: 3, end: 11 }] }); })).map((change) => change.what)).toEqual(['textChanged']);
  });
  it('a free line’s words and its look', () => {
    expect(what(edited(base, (now) => { Object.assign(now.freeBlocks![0], { paragraphs: ['Observe bien le document numéro deux.'], layout: [{ index: 0, align: 'center' }] }); }))).toEqual(['textChanged', 'look']);
  });
  it('a question worth nothing on purpose', () => {
    const none = edited(base, (now) => { question(now, 'a').points = 0; });
    expect(told(paperChanges(none, edited(none, (now) => { question(now, 'a').ungraded = true; })))).toEqual([['points', '', '0']]);
  });
  it('what the exam is out of', () => {
    expect(told(paperChanges(base, edited(base, (now) => { now.header.totalPoints = 10; now.header.finalScale = 10; })))).toEqual([['scoring', '20', '10']]);
  });
  it('scores apart are told apart, whatever tells them', () => {
    const two: ExamPaper = { ...emptyPaper(), parts: [4, 4, 12, 6, 4].map((points, at) => ({ id: `p${at}`, title: at < 3 ? `Exercice ${at + 1}` : `تمرين ${at - 2}`, planned: 0, questions: [asked(`q${at}`, points)] })) };
    two.header.scoring = 'part';
    expect(scoresOf(two)).toEqual([20, 10]);
    expect(told(paperChanges(two, edited(two, (now) => { question(now, 'q3').points = 5; })))).toEqual([['total', '20 + 10', '20 + 9'], ['points', '6', '5']]);
    // The same headings and marks, scored together otherwise.
    const other = edited(two, (now) => { now.parts.forEach((part, at) => { part.scoreGroup = at < 2 ? 0 : 1; }); });
    expect(told(paperChanges(two, other))).toEqual([['total', '20 + 10', '8 + 22'], ['scoreGroups']]);
  });
  it('exercises scored together otherwise, for the same marks', () => {
    const four = (...groups: number[]): ExamPaper => ({ ...emptyPaper(), header: { ...emptyPaper().header, scoring: 'part' }, parts: groups.map((scoreGroup, at) => ({ id: `p${at}`, title: `Texte ${'abcd'[at]}`, planned: 0, scoreGroup, questions: [asked(`q${at}`, 5)] })) });
    expect([scoresOf(four(0, 0, 1, 1)), scoresOf(four(0, 1, 0, 1))]).toEqual([[10, 10], [10, 10]]);
    const named = (groups: { title: string }[][]) => groups.map((group) => group.map(({ title }) => title));
    const [change, ...rest] = paperChanges(four(0, 0, 1, 1), four(0, 1, 0, 1));
    expect([change.what, rest, named(change.groups!.before), named(change.groups!.after)]).toEqual(['scoreGroups', [], [['Texte a', 'Texte b'], ['Texte c', 'Texte d']], [['Texte a', 'Texte c'], ['Texte b', 'Texte d']]]);
    // The same groups under other numbers.
    expect(paperChanges(four(0, 0, 1, 1), four(2, 2, 5, 5))).toEqual([]);
    // Beside a mark that changed, both are told.
    expect(paperChanges(four(0, 0, 1, 1), edited(four(0, 1, 0, 1), (now) => { question(now, 'q0').points = 6; })).map(({ what: each }) => each)).toEqual(['total', 'scoreGroups', 'points']);
  });
  it('a picture past a paragraph, with words rewritten, at once or anew', () => {
    const at = { partId: 'p', beforeQuestionId: 'a' };
    const two = edited(base, (now) => { now.freeBlocks = [text('w', ['Observe bien le document numéro un.'], at), pic, text('x', ['Note ce que tu vois dessus.'], at)]; });
    const moved = (...paragraphs: string[]) => what2(two, edited(two, (now) => { now.freeBlocks = [text('w', paragraphs, at), pic]; }));
    const what2 = (one: ExamPaper, other: ExamPaper) => paperChanges(one, other).map((change) => change.what);
    expect(moved('Observe bien le document numéro un.', 'Note ce que tu vois dessus.')).toEqual(['pictureMoved']);
    expect(moved('Observe bien le document numéro un.', 'Note bien ce que tu vois dessus.')).toEqual(['textChanged', 'pictureMoved']);
    expect(moved('Observe bien le document numéro un.', 'Autre chose.')).toEqual(['textRemoved', 'textAdded', 'pictureMoved']);
    // A paragraph more over it, or one less under it, moves it nowhere.
    expect(what2(two, edited(two, (now) => { (now.freeBlocks![0] as FreeTextBlock).paragraphs.unshift('Lis d’abord.'); }))).toEqual(['textAdded']);
    expect(what2(two, edited(two, (now) => { now.freeBlocks!.pop(); }))).toEqual(['textRemoved']);
  });
  it('two pictures in each other’s place, and a table past a paragraph, with words rewritten', () => {
    const at = { partId: 'p', beforeQuestionId: 'a' };
    const table = { id: 't', kind: 'table' as const, ...at, rows: [['un', 'deux']], align: ['left' as const, 'left' as const], header: false };
    const words = (line: string) => text('w', [line], at);
    const swapped = (line: string, ...blocks: NonNullable<ExamPaper['freeBlocks']>) => edited(base, (now) => { now.freeBlocks = [words(line), ...blocks]; });
    const small = { ...pic, id: 'j', src: `${pic.src.slice(0, -4)}AAA=` };
    expect(paperChanges(swapped('Observe bien ceci.', pic, small), swapped('Observe bien cela.', small, pic)).map((change) => change.what)).toEqual(['textChanged', 'pictureMoved']);
    expect(paperChanges(swapped('Observe bien ceci.', table), edited(base, (now) => { now.freeBlocks = [table, words('Observe bien cela.')]; })).map((change) => change.what)).toEqual(['textChanged', 'textMoved']);
  });
  it('a question’s picture between other paragraphs of it, and not one its words pushed', () => {
    const three = edited(base, (now) => { Object.assign(question(now, 'a'), { prompt: 'Observe bien.\nCite deux fruits.\nExplique ton choix.', image: { src: pic.src, width: 20 }, pictureLine: 0 }); });
    const changed = (prompt: string, pictureLine: number) => paperChanges(three, edited(three, (now) => { Object.assign(question(now, 'a'), { prompt, pictureLine }); })).map((change) => change.what);
    expect(changed('Observe bien.\nCite trois fruits.\nExplique ton choix.', 1)).toEqual(['textChanged', 'pictureMoved']);
    expect(changed('Lis.\nObserve bien.\nCite deux fruits.\nExplique ton choix.', 1)).toEqual(['textChanged']);
  });
});

describe('the exam as it was then', () => {
  const surroundings = { school: { name: 'École Test' }, assessmentType: null };
  const exam = { title: 'Contrôle', subject: { name: 'Mathématiques', nameAr: null }, className: 'CE2', date: '2026-12-20', duration: 60, totalMarks: 20, control: null, planned: false };
  const saved = (facts: Partial<typeof exam>) => paperShown(PIECES.marked, { ...surroundings, school: { name: 'Ancien nom' }, facts: { ...exam, ...facts } });
  it('two versions of another name and total, and one against the paper now', () => {
    const [first, second] = [saved({ title: 'Essai', totalMarks: 10 }), saved({})];
    for (const now of [paperAsKept(second, surroundings), paperShown(first, { ...surroundings, facts: exam })]) {
      const changes = paperChanges(paperAsKept(first, surroundings), now);
      expect(told(changes)).toEqual([['scoring', '10', '20'], ['header', expect.stringContaining('Essai'), expect.stringContaining('Contrôle')]]);
    }
  });
  it('the school’s name, which no copy keeps, is no change', () => {
    expect(paperChanges(paperAsKept(saved({}), surroundings), paperShown(PIECES.marked, { ...surroundings, facts: exam }))).toEqual([]);
  });
});

describe('writing made a question, and back', () => {
  it('is one change, not words lost and a question from nowhere', () => {
    const written = lines('Exercice 1 : Je réponds (4 pts)', '1) Quelle est la capitale du Maroc ?', '....................', '2) Cite deux fruits rouges.', '....................');
    const reading = readWrittenExercises(written);
    const made = withWrittenExercises(reading, initialChoices(reading));
    if (typeof made === 'string') throw new Error(JSON.stringify(made));
    const asked = made.paper;
    expect(questionsOf(asked).length).toBeGreaterThan(0);
    const there = paperChanges(written, asked);
    expect(there.map(({ what }) => what)).toContain('questionFromText');
    expect(there.filter(({ what }) => ['textRemoved', 'questionAdded'].includes(what))).toEqual([]);
    const back = paperChanges(asked, written);
    expect(back.map(({ what }) => what)).toContain('questionToText');
    expect(back.filter(({ what }) => ['textAdded', 'questionRemoved'].includes(what))).toEqual([]);
  });
});

it('a long paper is compared at once', () => {
  const long = (word: string) => lines(...Array.from({ length: 1500 }, (_, index) => `${word} numéro ${index}, ligne ${index % 7}.`));
  const from = performance.now();
  expect(paperChanges(long('Phrase'), long('Texte')).length).toBeGreaterThan(0);
  expect(performance.now() - from).toBeLessThan(3000);
});
