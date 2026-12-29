import {
  FREE_TABLE_SIZE, questionRuns,
  type ExamPaperLanguage, type ExamPaperQuestion, type FreeTableBlock, type WritingRun,
} from '@sms/contracts';
import {
  blankRoom, cellPieces, choiceShown, classifyBank, isBlankCell, languageDirection, matchRowShown, ORDER_LETTERS, printOrder, problemFlows, problemLettered, problemRows, rowShown,
} from './examPaperModel';
import { matchSeed, printedSentences } from './paperEdits';
import { PAPER_LABELS } from './paperLabels';
import { LONG_DOTS } from './paperMath';

/**
 * What a question prints, as ordinary writing holds it (`detachQuestion`):
 * the pupils' copy, its rows and words mixed as it mixes them, with no answer
 * of the correction anywhere.
 */

export type Words = { text: string; runs: WritingRun[] };
type Table = { cells: Words[][] } & Pick<FreeTableBlock, 'align' | 'header'> & Partial<Pick<FreeTableBlock, 'widths' | 'heights' | 'borders'>>;
/** One thing after the other: lines of text, a table, or lines to write on. */
export type Below = { lines: Words[] } | { table: Table } | { room: number };

/** The answers of one line are no wider than this together, in letters. */
const LINE_LETTERS = 70;
/** The room the sheet gives to set an operation out, under its head, and a line of a problem's box, in millimetres. */
const OPERATION = { head: 9, line: 6.5 }, PROBLEM_LINE = 7.5;

export const joined = (pieces: readonly Words[], between: string): Words => pieces.reduce((all, piece) => {
  const at = all.text ? all.text.length + between.length : 0;
  return { text: all.text ? all.text + between + piece.text : piece.text, runs: [...all.runs, ...piece.runs.map((run) => ({ ...run, start: run.start + at, end: run.end + at }))] };
}, { text: '', runs: [] });
const plain = (text: string): Words => ({ text, runs: [] });
const inRows = (items: readonly Words[], each: number) => Array.from({ length: Math.ceil(items.length / each) }, (_, line) => joined(items.slice(line * each, (line + 1) * each), '\t'));

/** The side a line is read from by its first letter, as the page sets it. */
export const readFrom = (text: string) => (/\p{L}/u.exec(text)?.[0].match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u) ? 'rtl' : 'ltr');
/** Whether an item is in letters read from the other side than its question: several on one line would be shown in the reverse order. */
const turns = (text: string, direction: 'ltr' | 'rtl') => /\p{L}/u.test(text) && readFrom(text) !== direction;

/** Words with some of their characters written otherwise, the looks still on the words they were on. */
function rewritten({ text, runs }: Words, cuts: readonly { start: number; end: number; text: string }[]): Words {
  const place = (at: number, closing: boolean) => cuts.reduce((sum, cut) => {
    if (cut.end <= at) return sum + cut.text.length - (cut.end - cut.start);
    return cut.start < at ? sum - (at - cut.start) + (closing ? cut.text.length : 0) : sum;
  }, at);
  return {
    text: cuts.reduceRight((all, cut) => all.slice(0, cut.start) + cut.text + all.slice(cut.end), text),
    runs: runs.map((run) => ({ ...run, start: place(run.start, false), end: place(run.end, true) })).filter((run) => run.start < run.end),
  };
}
const textOf = (question: ExamPaperQuestion, at: string, text: string): Words => ({ text, runs: questionRuns(question, at) as WritingRun[] });

/** The question's own words: a « mark » question's without the braces that tell which are to be marked. */
export const promptWords = (question: ExamPaperQuestion): Words => rewritten(textOf(question, 'prompt', question.prompt), question.type !== 'mark' ? []
  : Array.from(question.prompt.matchAll(/\{[^{}\n]*\}/gu), ({ index, 0: { length } }) => [index, index + length - 1]).flat().map((start) => ({ start, end: start + 1, text: '' })));

/** A cell to fill, dotted; an answer inside one, a short line. */
function cellWords(question: ExamPaperQuestion, at: string, text: string): Words {
  if (isBlankCell(text)) return plain('……');
  let from = 0;
  return rewritten(textOf(question, at, text), cellPieces(text).flatMap((piece, index) => {
    const start = from;
    from += piece.length + (index % 2 ? 2 : 0);
    return index % 2 ? [{ start, end: from, text: '_'.repeat(blankRoom(piece)) }] : [];
  }));
}

const tableOf = (cells: Words[][], more: Partial<Table> = {}): Below => ({ table: { cells, align: cells[0].map(() => 'center' as const), header: false, ...more } });
const tall = (millimetres: number) => Math.max(FREE_TABLE_SIZE.rowMin, Math.min(FREE_TABLE_SIZE.rowMax, millimetres));

/** What it prints under its words, but its picture. */
export function printedBelow(question: ExamPaperQuestion, language: ExamPaperLanguage): Below[] {
  const direction = languageDirection(language);
  const labels = PAPER_LABELS[language];
  const side = ({ id, ...pair }: ExamPaperQuestion['pairs'][number], which: 'left' | 'right') => textOf(question, `pair:${id}:${which}`, pair[which]);
  /** As many to a line as the question prints, unless the line would read backwards. */
  const several = (items: Words[], each: number) => inRows(items, items.some(({ text }) => turns(text, direction)) ? 1 : each);
  switch (question.type) {
    case 'mcq': {
      const answers = question.choices.filter(choiceShown).map((choice) => joined([plain('☐'), textOf(question, `choice:${choice.id}`, choice.text)], ' '));
      return answers.length ? [{ lines: several(answers, question.perLine ?? (joined(answers, '\t').text.length <= LINE_LETTERS ? answers.length : 1)) }] : [];
    }
    case 'short_answer': case 'writing': return question.lines > 0 ? [{ room: question.lines }] : [];
    case 'true_false': {
      const boxes = `☐ ${labels.true}\t☐ ${labels.false}`;
      const statements = question.pairs.filter(rowShown);
      return [{ lines: statements.length ? statements.map((pair) => joined([joined([plain('–'), side(pair, 'left')], ' '), plain(boxes)], '\t')) : [plain(boxes)] }];
    }
    case 'reorder': {
      const stored = printedSentences(question);
      return stored.length ? [{ lines: printOrder(question, question.id, stored.length).map((at) => joined([plain('(....)'), textOf(question, `sentence:${stored[at]}`, question.sentences[stored[at]])], ' ')) }] : [];
    }
    case 'transform': {
      const arrow = language === 'ar' ? '←' : '→';
      /** Between two words in letters read from the other side, the mark that keeps them in the question's order. */
      const mark = direction === 'rtl' ? '\u200f' : '\u200e';
      const between = ({ left, right }: { left: string; right: string }) => (turns(left, direction) || turns(right, direction) ? `${mark}${arrow}${mark}` : arrow);
      const rows = question.pairs.filter(rowShown);
      const each = question.perLine ?? (rows.some(({ left }) => left.trim().length > 18) ? 1 : 2);
      // The worked example on a line of its own, however many the others are to one.
      const [example, asked] = question.example ? [rows.slice(0, 1), rows.slice(1)] : [[], rows];
      const lines = [
        ...example.map((pair) => joined([plain(`${labels.example} :`), side(pair, 'left'), plain(between(pair)), side(pair, 'right')], ' ')),
        ...several(asked.map((pair) => joined([side(pair, 'left'), plain(`${arrow} ${each > 1 ? LONG_DOTS.slice(0, 10) : LONG_DOTS}`)], ' ')), each),
      ];
      return lines.length ? [{ lines }] : [];
    }
    case 'matching': {
      const pairs = question.pairs.filter(matchRowShown);
      if (!pairs.length) return [];
      const start = direction === 'rtl' ? 'right' : 'left';
      const rows = printOrder(question, matchSeed(question), pairs.length).map((at, row) => [side(pairs[row], 'left'), side(pairs[at], 'right')]);
      // Coloured the same, the two columns of a table; else a line is drawn from one dot to another.
      return [question.match === 'color' ? tableOf(rows)
        : tableOf(rows.map(([left, right]) => [left, plain('•'), plain(''), plain('•'), right]), { borders: 'none', align: [start, 'center', 'center', 'center', start], widths: [35, 5, 20, 5, 35] })];
    }
    case 'table': {
      const { columns, rows } = question.table;
      if (!columns.length) return [];
      const header = columns.some((column) => column.trim());
      const cells = rows.map((row, at) => columns.map((_, column) => cellWords(question, `cell:${at}:${column}`, row[column] ?? '')));
      if (header) cells.unshift(columns.map((column, at) => textOf(question, `column:${at}`, column)));
      return cells.length ? [tableOf(cells, { header })] : [];
    }
    case 'classify': {
      const bank = classifyBank(question);
      const { columns, rows } = question.table;
      if (!columns.length) return [];
      const height = Math.max(1, ...columns.map((_, column) => rows.filter((row) => row[column]?.trim()).length));
      return [
        ...(bank.length ? [{ lines: [plain(bank.join('  –  '))] }] : []),
        tableOf([columns.map((column, at) => textOf(question, `column:${at}`, column)), ...Array.from({ length: height }, () => columns.map(() => plain('')))], { header: true }),
      ];
    }
    case 'operations': {
      const operations = question.pairs.filter(({ left }) => left.trim());
      if (!operations.length) return [];
      const across = Math.min(3, operations.length);
      const cells = operations.map((pair) => (/=\s*$/u.test(pair.left) ? side(pair, 'left') : joined([side(pair, 'left'), plain('=')], ' ')));
      const rows = Array.from({ length: Math.ceil(cells.length / across) }, (_, row) => Array.from({ length: across }, (__, column) => cells[row * across + column] ?? plain('')));
      return [tableOf(rows, { heights: rows.map(() => tall(OPERATION.head + Math.max(1, question.lines) * OPERATION.line)) })];
    }
    case 'problem': {
      const rows = problemRows(question);
      const lettered = problemLettered(rows);
      const box = (lines: number) => tableOf([[plain(labels.working), plain(labels.answer)], [plain(''), plain('')]], { header: true, heights: [null, tall(Math.max(1, lines) * PROBLEM_LINE)] });
      let number = 0;
      return rows.flatMap((row): Below[] => {
        if (row.box) return [box(row.lines || question.lines)];
        const asked = row.left.trim() ? [{ lines: [joined([...(lettered ? [plain(`${ORDER_LETTERS[language][number] ?? number + 1})`)] : []), side(row, 'left')], ' ')] }] : [];
        number += asked.length;
        return problemFlows(question) ? asked : [...asked, box(question.lines)];
      });
    }
    // The blanks, and the words to mark, are in its own words.
    default: return [];
  }
}
