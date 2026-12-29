import { describe, expect, it } from 'bun:test';
import { runPieces, styledPieces, type ExamPaper } from '@sms/contracts';
import {
  blankOffsets, changeQuestionType, classifyBank, classifyBankCells, classifyColumns, classifyTable, createPart, createQuestion, duplicatePart, emptyPaper,
  markBlanks, markedWords, markPieces, questionIssues, questionNumbers, toggleMarkAt, unmarkBlanks, updateQuestion,
} from '@/features/Exams/paper/config/examPaperModel';
import { patchText } from '@/features/Exams/paper/config/paperBold';

const paperOf = (...parts: string[][]): ExamPaper => ({
  ...emptyPaper(),
  parts: parts.map((prompts) => createPart('', 0, prompts.map((prompt) => createQuestion('short_answer', { prompt })))),
});
const span = (text: string, words: string) => ({ start: text.indexOf(words), end: text.indexOf(words) + words.length });

describe('question numbers', () => {
  it('run across the paper, or start again at 1 in each part when the header asks', () => {
    const paper = paperOf(['a', 'b'], ['c'], ['d', 'e']);
    expect([...questionNumbers(paper).values()]).toEqual([1, 2, 3, 4, 5]);
    expect([...questionNumbers({ ...paper, header: { ...paper.header, numbering: 'part' } }).values()]).toEqual([1, 2, 1, 1, 2]);
  });
});

describe('a duplicated part', () => {
  it('comes right after the part, its questions copied with new ids and their answers kept', () => {
    const mcq = createQuestion('mcq', { prompt: 'Choisis' });
    const marked = { ...mcq, correctChoiceId: mcq.choices[1].id, underline: [{ start: 0, end: 7 }] };
    const paper: ExamPaper = { ...emptyPaper(), parts: [createPart('I', 4, [marked]), createPart('II')] };
    const { paper: next, id } = duplicatePart(paper, paper.parts[0].id);
    expect(next.parts.map((part) => part.title)).toEqual(['I', 'I', 'II']);
    const copy = next.parts[1];
    expect(copy.id).toBe(id!);
    expect(copy.id).not.toBe(paper.parts[0].id);
    expect(copy.planned).toBe(4);
    expect(copy.questions[0].id).not.toBe(marked.id);
    expect(copy.questions[0].correctChoiceId).toBe(copy.questions[0].choices[1].id);
    expect(copy.questions[0].underline).toEqual([{ start: 0, end: 7 }]);
    // Changing the copy leaves the original as it was.
    copy.questions[0].underline![0].end = 3;
    expect(marked.underline[0].end).toBe(7);
  });

  it('is refused when the paper holds as many parts as it may', () => {
    const paper: ExamPaper = { ...emptyPaper(), parts: Array.from({ length: 20 }, () => createPart()) };
    expect(duplicatePart(paper, paper.parts[0].id)).toEqual({ paper, id: null });
  });
});

describe('underlined words in a question', () => {
  it('move with the words they cover when the prompt changes, and go with them', () => {
    const prompt = 'Remplace le mot souligné.\nLe chat mange.';
    const question = createQuestion('short_answer', { prompt, underline: [span(prompt, 'mange')] });
    const paper: ExamPaper = { ...emptyPaper(), parts: [createPart('', 0, [question])] };
    const typed = 'Remplace le mot souligné.\nLe petit chat mange.';
    const moved = updateQuestion(paper, question.id, { prompt: typed }).parts[0].questions[0];
    expect(moved.underline).toEqual([span(typed, 'mange')]);
    const gone = updateQuestion(paper, question.id, { prompt: 'Remplace le mot souligné.\nLe chat ' }).parts[0].questions[0];
    expect(gone.underline).toBeUndefined();
  });

  it('stay as set when the change sets them too', () => {
    const question = createQuestion('short_answer', { prompt: 'un deux', underline: [{ start: 0, end: 2 }] });
    const paper: ExamPaper = { ...emptyPaper(), parts: [createPart('', 0, [question])] };
    const next = updateQuestion(paper, question.id, { prompt: 'un deux trois', underline: [{ start: 3, end: 7 }] });
    expect(next.parts[0].questions[0].underline).toEqual([{ start: 3, end: 7 }]);
  });

  it('map between a fill-in prompt as stored and as the builder shows it', () => {
    const stored = createQuestion('fill_blank', { prompt: 'Le chat ____ sur le mur.', expected: 'saute' });
    const shown = markBlanks(stored);
    expect(shown).toBe('Le chat {saute} sur le mur.');
    const offsets = blankOffsets(stored.prompt, shown)!;
    // The words after the blank are as far from it in both.
    expect(shown.slice(offsets.toShown(stored.prompt.indexOf('mur'), 'start'))).toStartWith('mur');
    expect(stored.prompt.slice(offsets.toStored(shown.indexOf('mur'), 'start'))).toStartWith('mur');
    // Inside a blank, a run's start goes to the blank's start and its end to its end.
    expect(offsets.toShown(stored.prompt.indexOf('____') + 2, 'start')).toBe(shown.indexOf('{'));
    expect(offsets.toShown(stored.prompt.indexOf('____') + 2, 'end')).toBe(shown.indexOf('}') + 1);
    expect(unmarkBlanks(shown).prompt).toBe(stored.prompt);
    // Two blanks typed side by side are one stored blank: no mapping until they are apart.
    expect(blankOffsets('a ________ b', 'a {x}{y} b')).toBeNull();
  });
});

describe('the reading text', () => {
  it('moves its underlined words with the text, apart from its bold ones', () => {
    const body = 'Le soleil brille sur la ville.';
    const text = patchText({ none: false, title: '', body }, { underline: [span(body, 'brille')], bold: [span(body, 'ville')] });
    const typed = patchText(text, { body: `Ce matin, ${body}` });
    expect(typed.underline).toEqual([span(typed.body, 'brille')]);
    expect(typed.bold).toEqual([span(typed.body, 'ville')]);
    expect(patchText(typed, { underline: [] })).not.toHaveProperty('underline');
  });

  it('prints in pieces that say whether each is bold, italic, underlined or several', () => {
    const body = 'un deux trois';
    expect(styledPieces(body, { bold: [{ start: 0, end: 7 }], underline: [{ start: 3, end: 13 }] })).toEqual([
      { text: 'un ', bold: true, italic: false, underline: false },
      { text: 'deux', bold: true, italic: false, underline: true },
      { text: ' trois', bold: false, italic: false, underline: true },
    ]);
    expect(styledPieces(body, { italic: [{ start: 8, end: 13 }] })).toEqual([
      { text: 'un deux ', bold: false, italic: false, underline: false },
      { text: 'trois', bold: false, italic: true, underline: false },
    ]);
    expect(styledPieces(body, {})).toEqual([{ text: body, bold: false, italic: false, underline: false }]);
  });

  it('cuts a piece of a longer text by the runs that fall on it', () => {
    // "deux" stands at 3 in the whole text; the piece "deux trois" starts there.
    expect(runPieces('deux trois', 3, [{ start: 0, end: 5 }, { start: 8, end: 13 }])).toEqual([
      { text: 'de', on: true }, { text: 'ux ', on: false }, { text: 'trois', on: true },
    ]);
    expect(runPieces('deux', 3, [{ start: 9, end: 12 }])).toEqual([{ text: 'deux', on: false }]);
  });
});

describe('a « mark » question', () => {
  it('reads its words to mark between braces, and the paper prints them plain', () => {
    const prompt = 'Souligne le verbe :\nLe chat {mange} la souris.\nأسطّر الفعل: {يلعب} الطفل.';
    expect(markedWords(prompt)).toEqual(['mange', 'يلعب']);
    expect(markPieces('Le chat {mange} la souris.')).toEqual(['Le chat ', 'mange', ' la souris.']);
    expect(questionIssues(createQuestion('mark', { prompt }))).toEqual([]);
    expect(questionIssues(createQuestion('mark', { prompt: 'Souligne le verbe :\nLe chat mange.' }))).toEqual(['marks']);
    expect(questionIssues(createQuestion('mark', { prompt: 'Souligne :\n{ }' }))).toEqual(['marks']);
  });

  it('marks the word the caret is in, the selection, and unmarks a marked word', () => {
    const text = 'Le chat mange la souris.';
    const marked = toggleMarkAt(text, text.indexOf('ange'), text.indexOf('ange'))!;
    expect(marked.value).toBe('Le chat {mange} la souris.');
    expect(marked.value.slice(marked.start, marked.end)).toBe('mange');
    expect(toggleMarkAt(marked.value, marked.start, marked.end)!.value).toBe(text);
    const group = toggleMarkAt(text, text.indexOf('la') - 1, text.length - 1)!;
    expect(group.value).toBe('Le chat mange {la souris}.');
    // The caret on a space or a full stop marks nothing.
    expect(toggleMarkAt(text, text.length, text.length)).toBeNull();
    const arabic = 'يلعب الطفل';
    expect(toggleMarkAt(arabic, 1, 1)!.value).toBe('{يلعب} الطفل');
  });

  it('keeps its marked words when it becomes another type', () => {
    const mark = createQuestion('mark', { prompt: 'Entoure :\nUn {chat}.', mark: 'circle' });
    expect(changeQuestionType(mark, 'short_answer')).toMatchObject({ prompt: mark.prompt, mark: 'circle' });
  });
});

describe('a « classify » question', () => {
  const columns = [
    { title: 'Noms', words: ['chat', 'maison', 'école'] },
    { title: 'Verbes', words: ['manger'] },
  ];

  it('keeps its columns in its table, one word to a cell, down each column', () => {
    const table = classifyTable(columns);
    expect(table).toEqual({
      columns: ['Noms', 'Verbes'],
      rows: [['chat', 'manger'], ['maison', ''], ['école', '']],
    });
    expect(classifyColumns(table)).toEqual(columns);
    expect(classifyTable([{ title: 'A', words: [] }, { title: '', words: [] }])).toEqual({ columns: ['A', ''], rows: [] });
  });

  it('starts with two columns, and needs two named columns and two words', () => {
    const question = createQuestion('classify', { prompt: 'Classe les mots.' });
    // Two columns to name, and three rows of the grid to type the words in.
    expect(question.table).toEqual({ columns: ['', ''], rows: [['', ''], ['', ''], ['', '']] });
    expect(questionIssues(question)).toEqual(['classify']);
    expect(questionIssues({ ...question, table: classifyTable(columns) })).toEqual([]);
    expect(questionIssues({ ...question, table: classifyTable([{ title: 'Noms', words: ['chat', 'chien'] }, { title: '', words: [] }]) })).toEqual(['classify']);
  });

  it('prints every word in one bank, mixed the same way each time', () => {
    const question = createQuestion('classify', { table: classifyTable(columns) });
    const bank = classifyBank(question);
    expect([...bank].sort()).toEqual(['chat', 'maison', 'manger', 'école'].sort());
    expect(classifyBank(question)).toEqual(bank);
    expect(bank).not.toEqual(['chat', 'maison', 'école', 'manger']);
    // Each word is known by its cell: corrected in the bank, it changes there.
    expect(classifyBankCells(question).map(({ word, row, column }) => [word, question.table.rows[row][column]])).toEqual(bank.map((word) => [word, word]));
  });

  it('gets a table of its own when it comes from a type without one', () => {
    expect(changeQuestionType(createQuestion('short_answer'), 'classify').table).toEqual({ columns: ['', ''], rows: [['', ''], ['', ''], ['', '']] });
  });
});
