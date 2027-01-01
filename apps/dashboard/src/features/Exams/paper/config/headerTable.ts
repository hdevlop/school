import type { FreeTableBlock } from '@sms/contracts';
import { DOCX_GAP_PATTERN, DOCX_GAPS } from './docxWriting';
import { asksPupils, isExamWork, isFieldValue, isHeaderLine, isLetterhead, isOpenLabel, mayBeLesson, mayBeTitle, tellsDuration } from './headerLines';

/**
 * Which rows of a table at the top of a Word file are a header's. Each row is
 * read for itself: an exam may begin in the same table as « Nom : …… », and a
 * table of the exam's may have « Nom » over a column. In doubt the table is
 * the exam's, whole: a header seen twice is put right in a moment, a question
 * that is not there is not seen.
 */

type Table = Pick<FreeTableBlock, 'rows' | 'merges' | 'pictures'>;
/** The most rows a header has; over the usual ones only without an empty row, as a table to fill in has. */
const ROWS = { usual: 4, full: 8 };

/** The lines that say something. */
export const linesIn = (text: string) => text.split(/[\n\u2028]/u).map((line) => line.replace(DOCX_GAP_PATTERN, '')).filter((line) => /[\p{L}\p{N}]/u.test(line));
/** Whether there is a calculation, an equation or a figure to work on in it. */
export const holdsWork = (text: string) => text.includes(DOCX_GAPS.equation) || text.split(/[\n\u2028]/u).some(isExamWork);

const isHeaders = (line: string) => isHeaderLine(line) && !mayBeLesson(line);
/** A cell that only names what goes in it: « Nom », « Classe : ». */
const isOpen = (cell: string) => { const lines = linesIn(cell); return lines.length === 1 && isOpenLabel(lines[0]); };

/**
 * `header`: fields, the school or the exam's name, and nothing else; `asked`:
 * these with an instruction in a cell of its own; `exam`: a question or a
 * calculation; `words`: nothing of a header; `unsure`: that and a header's.
 */
type Row = 'blank' | 'header' | 'asked' | 'exam' | 'words' | 'unsure';
function readRow(cells: readonly string[], letterhead: boolean): Row {
  if (cells.some(holdsWork)) return 'exam';
  const all = cells.map(linesIn);
  const lines = all.flat();
  if (!lines.length) return 'blank';
  const asks = lines.some(asksPupils);
  if (!lines.some((line) => (/\p{L}/u.test(line) || isLetterhead(line)) && isHeaderLine(line) && !asksPupils(line))) return asks ? 'exam' : 'words';
  // What is no header's word for word may be its title, beside the school's name or the exam's; never what a field is filled with.
  const open = cells.some(isOpen);
  const other = all.flatMap((cell) => cell.filter((line) => !isHeaders(line) && !asksPupils(line))
    .map((line) => isFieldValue(line) || (mayBeTitle(line) && (cell.some(isLetterhead) || tellsDuration(line) || (letterhead && !open)))));
  if (asks) return other.length ? 'exam' : 'asked';
  return other.every(Boolean) ? 'header' : 'unsure';
}

/** Whether what stands under « Nom » or « Classe » is what the exam says of them: « Ali », « 11 ». */
const isFilledUnder = ({ rows }: Pick<Table, 'rows'>, row: number) => rows[row].some((cell, column) => {
  if (!isOpen(cell)) return false;
  const under = rows.slice(row + 1).map((cells) => cells[column] ?? '').find((words) => linesIn(words).length || holdsWork(words));
  return under !== undefined && !holdsWork(under) && !linesIn(under).some((line) => isHeaders(line) || asksPupils(line));
});

const readRows = ({ rows }: Pick<Table, 'rows'>) => {
  const letterhead = rows.flat().flatMap(linesIn).some((line) => isLetterhead(line));
  const read = rows.map((cells) => readRow(cells, letterhead));
  // A title alone between the school's name or the exam's and the fields is the header's.
  return read.map((row, index): Row => {
    const lines = rows[index].flatMap(linesIn);
    return row === 'words' && letterhead && lines.length === 1 && mayBeTitle(lines[0]) && read[index - 1] === 'header' && read[index + 1] === 'header' ? 'header' : row;
  });
};

/** How many rows, from the first, are a header's: all of them, those before the exam's own, or none. */
export function headerRows(table: Table): number {
  const { rows, merges = [], pictures = [] } = table;
  const read = readRows(table);
  const named = read.findIndex((row) => row !== 'blank');
  // Pictures alone under the fields are no logo.
  const stops = read.findIndex((row, index) => row === 'exam' || row === 'words' || row === 'unsure' || (row === 'blank' && index > named && pictures.some((picture) => picture.row === index)));
  const count = stops < 0 ? rows.length : stops;
  const taken = read.slice(0, count);
  if (!taken.some((row) => row === 'header' || row === 'asked')) return 0;
  const blank = taken.filter((row) => row === 'blank').length;
  if (count > (blank ? ROWS.usual : ROWS.full)) return 0;
  if (taken.some((_row, index) => isFilledUnder(table, index))) return 0;
  // Empty rows under « Nom », « Prénom » are to fill in.
  if (blank > 1 && rows.slice(0, count).some((cells) => cells.some(isOpen))) return 0;
  // The exam's own rows go on from a question or a calculation that can be read without those over it.
  if (count < rows.length && (read[count] !== 'exam' || taken.includes('asked') || merges.some((merge) => merge.row < count && merge.row + merge.rows > count))) return 0;
  return count;
}

/** Whether a table holds something of the exam's, whoever asks for its header to go. */
export const isExamTable = (table: Table) => readRows(table).some((row) => row === 'exam' || row === 'words') || table.rows.some((_row, index) => isFilledUnder(table, index));
