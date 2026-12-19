import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, freeTextFits, type ExamPaper, type ExamPaperQuestion, type FreeBlock } from '@sms/contracts';
import { clearedPaper, createQuestion, emptyPaper, questionKey } from '@/features/Exams/paper/config/examPaperModel';
import { findInPaper, findInText, matchContext, matchFrom, replaceInPaper, type FindOptions, type FindScope } from '@/features/Exams/paper/config/paperFind';
import { shortcutKey } from '@/features/Exams/paper/config/shortcutKey';

const opening = { partId: null, beforeQuestionId: null };
const paperOf = (questions: Partial<ExamPaperQuestion>[], freeBlocks: FreeBlock[] = [], text?: Partial<ExamPaper['text']>): ExamPaper => {
  const paper = clearedPaper(emptyPaper({ language: 'fr' }));
  return {
    ...paper, freeBlocks, ...(text ? { text: { ...paper.text, none: false, ...text } } : {}),
    parts: [{ id: 'part', title: 'Le chat', planned: 0, questions: questions.map((question, index) => ({ ...createQuestion(question.type ?? 'short_answer', question), id: `q${index}` })) }],
  };
};
const words = (text: string, query: string, options?: FindOptions) => findInText(text, query, options).map(({ start, end }) => text.slice(start, end));
const found = (paper: ExamPaper, query: string, scope: FindScope = 'copy', options?: FindOptions) => findInPaper(paper, query, scope, options).matches;
const all = (paper: ExamPaper, query: string, inserted: string, scope: FindScope = 'copy', options?: FindOptions) =>
  replaceInPaper(paper, found(paper, query, scope, options), inserted, scope);
const questions = (paper: ExamPaper) => paper.parts[0].questions;

describe('findInText', () => {
  it('finds words whatever their case, their spaces and their apostrophes, accents apart', () => {
    expect(words('Le Chat, le chat', 'chat')).toEqual(['Chat', 'chat']);
    expect(words('Le Chat, le chat', 'chat', { matchCase: true })).toEqual(['chat']);
    expect(words('L’école : lis', "l'école :")).toEqual(['L’école :']);
    expect(words('côte et cote', 'cote')).toEqual(['cote']);
    expect(words('e\u0301cole', 'école')).toEqual(['e\u0301cole']);
  });

  it('takes whole words only when asked, in French and in Arabic', () => {
    expect(words('lire, relire', 'lire')).toHaveLength(2);
    expect(findInText('lire, relire', 'lire', { wholeWord: true })).toEqual([{ start: 0, end: 4 }]);
    expect(findInText('النص والنص', 'النص', { wholeWord: true })).toEqual([{ start: 0, end: 4 }]);
  });

  it('finds a vowelled Arabic word by its letters, with its last mark, and its marks when they are given', () => {
    expect(words('اقرأ النَّصَّ ثم النص', 'النص')).toEqual(['النَّصَّ', 'النص']);
    expect(words('اقرأ النَّصَّ ثم النص', 'النَّصَّ')).toEqual(['النَّصَّ']);
    expect(words('الـــنص', 'النص')).toEqual(['الـــنص']);
  });

  it('never overlaps, and never crosses a paragraph', () => {
    expect(findInText('aaaa', 'aa')).toHaveLength(2);
    expect(findInText('un\nchat', 'un chat')).toEqual([]);
    expect(findInText('texte', '')).toEqual([]);
  });
});

describe('the pupils’ copy and the key', () => {
  const paper = paperOf([
    { type: 'short_answer', prompt: 'Où est le chat ?', expected: 'Le chat dort' },
    { type: 'fill_blank', prompt: 'Le chat ____ un chat', expected: 'chat' },
    { type: 'matching', pairs: [{ id: 'p', left: 'chat', right: 'chat noir' }] },
    { type: 'transform', example: true, pairs: [{ id: 'a', left: 'chat', right: 'chats' }, { id: 'b', left: 'chat', right: 'chats' }] },
    { type: 'table', table: { columns: ['chat'], rows: [['{chat}'], ['un {chat} chat']] } },
    { type: 'true_false', pairs: [{ id: 't', left: 'Le chat miaule', right: 'true' }] },
    // Kept from a type it had: printed nowhere.
    { type: 'mcq', expected: 'chat', choices: [{ id: 'c', text: 'chat' }] },
  ], [
    { id: 'free', kind: 'text', ...opening, paragraphs: ['Un chat', 'القط'] },
    { id: 'grid', kind: 'table', ...opening, header: true, align: ['left', 'left'], rows: [['chat', 'b'], ['', 'chat']] },
    { id: 'tail', kind: 'text', partId: 'part', beforeQuestionId: 'q1', paragraphs: ['chat'] },
  ], { body: 'Le chat du texte' });

  it('are searched apart, in the order the paper reads', () => {
    expect(found(paper, 'chat').map((match) => match.key)).toEqual([
      'text:body', 'free:free', 'grid:grid:0:0', 'grid:grid:1:1', 'part:part:title', 'q:q0:prompt', 'free:tail', 'q:q1:prompt', 'q:q1:prompt',
      'q:q2:pair:p:left', 'q:q2:pair:p:right', 'q:q3:pair:a:left', 'q:q3:pair:a:right', 'q:q3:pair:b:left',
      'q:q4:column:0', 'q:q4:cell:1:0', 'q:q5:pair:t:left', 'q:q6:choice:c',
    ]);
    expect(found(paper, 'chat', 'key').map((match) => match.key)).toEqual([
      'q:q0:expected', 'q:q1:expected:0', 'q:q3:pair:b:right', 'q:q4:cell:0:0', 'q:q4:cell:1:0',
    ]);
    expect(found(paper, 'true', 'key')).toEqual([]);
  });

  it('are replaced apart: everything in one, nothing in the other', () => {
    const copy = all(paper, 'chat', 'chien');
    expect([copy.replaced, copy.skipped]).toEqual([18, 0]);
    expect(found(copy.paper, 'chat')).toEqual([]);
    expect(found(copy.paper, 'chat', 'key')).toHaveLength(5);
    expect(questions(copy.paper).map((question) => questionKey(question))).toEqual(questions(paper).map((question) => questionKey(question)));
    expect(questions(copy.paper)[4].table.rows).toEqual([['{chat}'], ['un {chat} chien']]);

    const key = all(paper, 'chat', 'chien', 'key');
    expect(key.replaced).toBe(5);
    // The same places, but where a cell's hidden answer grew.
    const places = (paper: ExamPaper) => found(paper, 'chat').map(({ hides: _hides, ...match }) => match);
    expect(places(key.paper)).toEqual(places(paper).map((match) => ({ ...match, text: found(key.paper, 'chat').find((item) => item.key === match.key)!.text, ...(match.key === 'q:q4:cell:1:0' ? { start: match.start + 1, end: match.end + 1 } : {}) })));
    expect(questions(key.paper)[1]).toMatchObject({ prompt: 'Le chat ____ un chat', expected: 'chien' });
    expect(questions(key.paper)[0]).toMatchObject({ prompt: 'Où est le chat ?', expected: 'Le chien dort' });
  });

  it('leaves what would change an answer, and counts it', () => {
    const marks = paperOf([{ type: 'mark', prompt: 'Le {chat} noir et {un} chat' }]);
    expect(questions(all(marks, 'chat', 'chien').paper)[0].prompt).toBe('Le {chien} noir et {un} chien');
    // The marked word taken away, or braces typed, would change which words are marked.
    expect(all(marks, 'un', '')).toMatchObject({ replaced: 0, skipped: 1, paper: marks });
    expect(all(marks, 'noir', '{noir}')).toMatchObject({ replaced: 0, skipped: 1 });
    const blanks = paperOf([{ type: 'fill_blank', prompt: 'Le ____ noir', expected: 'chat' }]);
    expect(all(blanks, 'noir', '____')).toMatchObject({ replaced: 0, skipped: 1 });
    expect(found(blanks, '_')).toEqual([]);
    const choices = paperOf([{ type: 'mcq', choices: [{ id: 'a', text: 'chat' }, { id: 'b', text: 'chat noir' }], correctChoiceId: 'a' }]);
    const emptied = all(choices, 'chat', '');
    // The part's title and the second choice.
    expect([emptied.replaced, emptied.skipped]).toEqual([2, 1]);
    expect(questions(emptied.paper)[0].choices.map((choice) => choice.text)).toEqual(['chat', ' noir']);
    const table = paperOf([{ type: 'table', table: { columns: ['x'], rows: [['chat']] } }]);
    expect(questions(all(table, 'chat', '').paper)[0].table.rows).toEqual([['chat']]);
  });

  it('gives each blank its own answer back', () => {
    const blanks = paperOf([{ type: 'fill_blank', prompt: '____ et ____', expected: 'un, deux' }]);
    expect(questions(all(blanks, 'deux', 'trois, quatre', 'key').paper)[0].expected).toBe('un\ntrois, quatre');
  });

  it('keeps all the answers of a question’s blanks within what the paper saves, and counts those left', () => {
    const blanks = (count: number, answer: string) => paperOf([{ type: 'fill_blank', prompt: Array(count).fill('____').join(' '), expected: Array(count).fill(answer).join('\n') }]);
    const paper = blanks(20, 'mot');
    const result = all(paper, 'mot', 'x'.repeat(105), 'key');
    const [{ expected }] = questions(result.paper);
    expect(expected.length).toBeLessThanOrEqual(EXAM_PAPER_LIMITS.expected);
    expect([result.replaced, result.skipped]).toEqual([18, 2]);
    expect(expected.split('\n').filter((answer) => answer === 'mot')).toHaveLength(2);
    // One at a time, one too many is refused the same way.
    const again = replaceInPaper(result.paper, found(result.paper, 'mot', 'key').slice(0, 1), 'x'.repeat(105), 'key');
    expect([again.paper === result.paper, again.replaced, again.skipped]).toEqual([true, 0, 1]);
    // Shorter ones always go in.
    expect(all(blanks(20, 'm'.repeat(99)), 'm'.repeat(99), 'mot', 'key')).toMatchObject({ replaced: 20, skipped: 0 });
  });
});

describe('formatting', () => {
  it('gives the new words the formatting of those they replace, each place apart', () => {
    const paper = paperOf([], [{
      id: 'free', kind: 'text', ...opening, paragraphs: ['Le chat et le chat', 'اقرأ النص'],
      runs: [{ start: 3, end: 7, bold: true, pt: 14 }, { start: 24, end: 28, color: 'c00000' }],
      layout: [{ index: 0, points: 2 }, { index: 1, align: 'right', direction: 'rtl' }],
    }]);
    const block = all(all(paper, 'chat', 'tigre blanc').paper, 'النص', 'الحكاية').paper.freeBlocks![0];
    expect(block).toMatchObject({
      paragraphs: ['Le tigre blanc et le tigre blanc', 'اقرأ الحكاية'],
      runs: [{ start: 3, end: 14, bold: true, pt: 14 }, { start: 38, end: 45, color: 'c00000' }],
      layout: [{ index: 0, points: 2 }, { index: 1, align: 'right', direction: 'rtl' }],
    });
  });

  it('keeps the styles of a question’s words and of the reading text, between two replacements too', () => {
    const paper = paperOf([{ prompt: 'chat gris chat', underline: [{ start: 5, end: 9 }], bold: [{ start: 0, end: 4 }] }], [], { body: 'chat gris chat', italic: [{ start: 5, end: 9 }, { start: 10, end: 14 }] });
    const { paper: next, replaced } = all(paper, 'chat', 'un chien');
    expect(replaced).toBe(5);
    expect(questions(next)[0]).toMatchObject({ prompt: 'un chien gris un chien', underline: [{ start: 9, end: 13 }], bold: [{ start: 0, end: 8 }] });
    expect(next.text).toMatchObject({ body: 'un chien gris un chien', italic: [{ start: 9, end: 13 }, { start: 14, end: 22 }] });
    // Words taken away take their style with them.
    const gone = all(paper, 'gris ', '').paper;
    expect(questions(gone)[0].prompt).toBe('chat chat');
    expect('underline' in questions(gone)[0]).toBe(false);
    expect(gone.text.italic).toEqual([{ start: 5, end: 9 }]);
  });
});

describe('replaceInPaper', () => {
  it('keeps every text within what the server takes', () => {
    const long = 'x'.repeat(EXAM_PAPER_LIMITS.choiceText - 2);
    const paper = paperOf([{ type: 'mcq', choices: [{ id: 'a', text: `${long}ab` }, { id: 'b', text: 'ab' }] }],
      [{ id: 'grid', kind: 'table', ...opening, header: true, align: ['left', 'left'], rows: [['ab', ''], [`${'y'.repeat(237)}ab`, '']] }]);
    const result = all(paper, 'ab', 'abcdef');
    expect([result.replaced, result.skipped]).toEqual([2, 2]);
    expect(freeTextFits(result.paper.freeBlocks!)).toBe(true);
    const full = paperOf([], [{ id: 'free', kind: 'text', ...opening, paragraphs: ['a'.repeat(EXAM_PAPER_LIMITS.freeCharacters)] }]);
    expect(all(full, 'aaaaaaaaaa', 'bbbbbbbbbbb')).toMatchObject({ replaced: 0, paper: full });
  });

  it('replaces one place only, and none typed in since', () => {
    const paper = paperOf([], [{ id: 'free', kind: 'text', ...opening, paragraphs: ['un un un'] }]);
    const matches = found(paper, 'un');
    const one = replaceInPaper(paper, [matches[1]], 'deux', 'copy');
    expect(one.paper.freeBlocks![0]).toMatchObject({ paragraphs: ['un deux un'] });
    expect(replaceInPaper(one.paper, matches, 'x', 'copy')).toMatchObject({ replaced: 0, skipped: 3, paper: one.paper });
    // The same words again change nothing: no step to undo.
    expect(replaceInPaper(paper, matches, 'un', 'copy')).toEqual({ paper, replaced: 3, skipped: 0 });
  });

  it('keeps a line pasted in on one line', () => {
    const paper = paperOf([{ prompt: 'un' }]);
    expect(questions(all(paper, 'un', 'a\nb').paper)[0].prompt).toBe('a b');
  });
});

describe('where the search goes on', () => {
  const paper = paperOf([{ prompt: 'un un', expected: 'un' }, { prompt: 'un', expected: 'un' }]);
  it('is the first match from the anchor on, round to the first', () => {
    const result = findInPaper(paper, 'un', 'copy');
    expect(matchFrom(result, null)).toBe(0);
    expect(matchFrom(result, { key: 'q:q0:prompt', start: 1 })).toBe(1);
    expect(matchFrom(result, { key: 'q:q0:prompt', start: 5 })).toBe(2);
    expect(matchFrom(result, { key: 'q:q1:prompt', start: 5 })).toBe(0);
    // From the copy to the key: the same question's answer.
    expect(matchFrom(findInPaper(paper, 'un', 'key'), { key: 'q:q1:prompt', start: 0 })).toBe(1);
    expect(matchFrom(findInPaper(paper, 'absent', 'copy'), null)).toBe(-1);
  });

  it('shows the words around it', () => {
    expect(matchContext({ text: 'Lis\nle texte', start: 7, end: 12 })).toEqual({ before: 'Lis le ', word: 'texte', after: '' });
    expect(matchContext({ text: 'abcdefgh', start: 4, end: 5 }, 2)).toEqual({ before: '…cd', word: 'e', after: 'fg…' });
  });

  it('never shows under the copy what the paper hides from the pupils', () => {
    const paper = paperOf([
      { type: 'table', table: { columns: ['Pays'], rows: [['Réponse : {Rabat}'], ['{Fès} ou {Rabat}, réponse {Salé}']] } },
      { type: 'mark', prompt: 'Souligne le verbe\nLa réponse {mange} le temps' },
    ]);
    const shown = (scope: FindScope, query: string) => found(paper, query, scope).map((match) => Object.values(matchContext(match)).join(''));
    expect(shown('copy', 'réponse')).toEqual(['Réponse : ……', '…… ou ……, réponse ……', 'Souligne le verbe La réponse mange le temps']);
    // However short the room around it, no half of an answer, nor a brace, is left.
    for (let room = 0; room < 40; room++) {
      for (const match of found(paper, 'réponse')) expect(Object.values(matchContext(match, room)).join('')).not.toMatch(/Ra|bat|Fès|Salé|[{}]/u);
    }
    // The key shows them: it is asked for.
    expect(shown('key', 'Rabat')).toEqual(['Réponse : {Rabat}', '{Fès} ou {Rabat}, réponse {Salé}']);
  });
});

describe('shortcutKey', () => {
  it('names the Latin letter of a key under the Arabic layout', () => {
    expect(shortcutKey({ key: 'ب', keyCode: 70 })).toBe('f');
    expect(shortcutKey({ key: 'F', keyCode: 70 })).toBe('f');
    expect(shortcutKey({ key: 'é', keyCode: 50 })).toBe('é');
    expect(shortcutKey({ key: 'Enter', keyCode: 13 })).toBe('enter');
  });
});
