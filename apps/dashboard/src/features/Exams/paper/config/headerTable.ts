import type { FreeTableBlock } from '@sms/contracts';
import { DOCX_GAP_PATTERN, DOCX_GAPS } from './docxWriting';
import { exerciseNumber } from './exerciseNames';
import { asksPupils, fieldsOf, isExamWork, isFieldValue, isHeaderLine, isLetterhead, isMarkField, isOpenLabel, isYear, mayBeLesson, mayBeTitle, repeatsField, tellsDuration, unstacked } from './headerLines';

/**
 * Which rows of a table at the top of a Word file are a header's. Each row is
 * read for itself: an exam may begin in the same table as « Nom : …… », and a
 * table of the exam's may have « Nom » over a column. In doubt the table is
 * the exam's, whole: a header seen twice is put right in a moment, a question
 * that is not there is not seen. A picture is a logo where one stands:
 * beside the school's name, or at the head of a header that asks nothing. Any
 * other is to look at, and the exam's.
 */

type Table = Pick<FreeTableBlock, 'rows' | 'merges' | 'pictures'>;
/** The most rows a header has; over the usual ones only without an empty row, as a table to fill in has. */
const ROWS = { usual: 4, full: 8 };

/** The lines that say something. */
export const linesIn = (text: string) => unstacked(text).split(/[\n\u2028]/u).map((line) => line.replace(DOCX_GAP_PATTERN, '')).filter((line) => /[\p{L}\p{N}]/u.test(line));
/** A drawing of Word's the paper cannot show. */
export const isDrawn = (text: string) => text.includes(DOCX_GAPS.shapes) || text.includes(DOCX_GAPS.object);
/** Whether there is a calculation, an equation, a chart or a figure to work on in it. A year is one unless it ends what a header says: « Contrôle n° 2 », « 2026 » under it. */
export const holdsWork = (text: string) => {
  const lines = linesIn(text), years = lines.filter(isYear).length;
  return text.includes(DOCX_GAPS.equation) || text.includes(DOCX_GAPS.chart) || unstacked(text).split(/[\n\u2028]/u).some(isExamWork) || years > 1 || (years === 1 && lines.length === 1);
};

const isHeaders = (line: string) => isHeaderLine(line) && !mayBeLesson(line);
/** A cell that only names what goes in it: « Nom », « Classe : ». */
const isOpen = (cell: string) => { const lines = linesIn(cell); return lines.length === 1 && isOpenLabel(lines[0]); };

const ANSWER_ROOM = /[.…_]{3,}|…|[□☐❑]/u;
const isQuestion = (line: string) => asksPupils(line) && /^\s*(?:\d{1,2}|[٠-٩]{1,2}|[a-h])\s*[).-]\s*\p{L}/iu.test(line);

/**
 * `header`: fields, the school or the exam's name, and nothing else; `asked`:
 * these with an instruction in a cell of its own; `exam`: a question or a
 * calculation; `words`: nothing of a header; `unsure`: that and a header's;
 * `pictured`: a picture where no logo stands.
 */
type Row = 'blank' | 'header' | 'asked' | 'exam' | 'words' | 'unsure' | 'pictured';
function readRow(cells: readonly string[], letterhead: boolean): Row {
  if (cells.some(holdsWork)) return 'exam';
  const all = cells.map(linesIn);
  const lines = all.flat();
  if (lines.some((line) => exerciseNumber(line) !== null)) return 'exam';
  // « 1) Écris la capitale du Maroc. » beside an empty cell, « Réponds. » beside « ………… »: room for the answer, which would go with the header.
  if (cells.length > 1 && lines.some(asksPupils) && (lines.some((line) => isQuestion(line)) || cells.some((cell, column) => !all[column].length && ANSWER_ROOM.test(cell)))) return 'exam';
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
  if (under === undefined) return false;
  return /^[\p{N}\s]+$/u.test(under) || (!holdsWork(under) && !linesIn(under).some((line) => isHeaders(line) || asksPupils(line)));
});

/** How a header is read in a table. */
export type HeaderReading = {
  /** Nothing but the school's name stands over the table. */
  top?: boolean;
  /** Whether a row has an exercise's own mark (`examMarks.ts`). */
  marksExercise?: (row: number) => boolean;
  /** An instruction is the exam itself: there is nothing else to work on. */
  strict?: boolean;
};

/** What each row is. */
export const readRows = ({ rows, pictures = [] }: Table, { top = true, marksExercise, strict = false }: HeaderReading = {}) => {
  const letterhead = rows.flat().flatMap(linesIn).some((line) => isLetterhead(line));
  const first = rows.map((cells) => readRow(cells, letterhead));
  const marksAlone = (row: number) => first[row] === 'header' && Boolean(marksExercise?.(row)) && !rows[row].flatMap(linesIn).some((line) => fieldsOf(line).some(({ name }) => !isMarkField(name)));
  // An instruction with a mark of its own is an exercise, and so is such a mark by itself, unless more of the header is under it.
  const read = first.map((row, index): Row => {
    if (first.some((next, at) => at > index && next === 'header' && !marksAlone(at))) return row;
    return (row === 'asked' ? strict || marksExercise?.(index) : marksAlone(index)) ? 'exam' : row;
  });
  const named = read.findIndex((row) => row !== 'blank');
  const shows = (row: number) => pictures.some((picture) => picture.row === row) || rows[row].some((cell) => isDrawn(cell) && !linesIn(cell).some(isHeaders));
  return read.map((row, index): Row => {
    const lines = rows[index].flatMap(linesIn);
    if (shows(index) && (row === 'asked' || !(lines.some(isLetterhead) || (top && index <= named && !read.includes('asked'))))) return row === 'asked' || row === 'exam' ? 'exam' : 'pictured';
    // A title alone between the school's name or the exam's and the fields is the header's.
    return row === 'words' && letterhead && lines.length === 1 && mayBeTitle(lines[0]) && read[index - 1] === 'header' && read[index + 1] === 'header' ? 'header' : row;
  });
};

/** How many rows, from the first, are a header's: all of them, those before the exam's own, or none. */
export function headerRows(table: Table, reading: HeaderReading = {}): number {
  const { rows, merges = [] } = table;
  const read = readRows(table, reading);
  const stops = read.findIndex((row) => row === 'exam' || row === 'words' || row === 'unsure' || row === 'pictured');
  // An instruction over the exam's own rows goes with them.
  const asked = read.indexOf('asked');
  const count = stops < 0 ? rows.length : asked > 0 && asked < stops && read[stops] === 'exam' && !read.slice(asked, stops).includes('header') ? asked : stops;
  const taken = read.slice(0, count);
  if (!taken.some((row) => row === 'header' || row === 'asked')) return 0;
  const blank = taken.filter((row) => row === 'blank').length;
  if (count > (blank ? ROWS.usual : ROWS.full)) return 0;
  if (taken.some((_row, index) => isFilledUnder(table, index)) || repeatsField(rows.slice(0, count).flat().flatMap(linesIn).filter(isHeaders))) return 0;
  // Empty rows under « Nom », « Prénom » are to fill in.
  if (blank > 1 && rows.slice(0, count).some((cells) => cells.some(isOpen))) return 0;
  // The exam's own rows go on from a question or a calculation that can be read without those over it.
  if (count < rows.length && ((read[count] !== 'exam' && read[count] !== 'asked') || taken.includes('asked') || merges.some((merge) => merge.row < count && merge.row + merge.rows > count))) return 0;
  return count;
}
