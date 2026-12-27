import type { FreeBlock, FreeTableBlock } from '@sms/contracts';
import { writtenPoints } from './writtenPoints';

/**
 * How a paper names its exercises (« Exercice 2 : », « التمرين الأول »), and
 * the numbers those written on it, not made of the editor's questions, take.
 */

const NAME = '(?:exercices?|exercises?|ejercicios?|activit(?:é|e|y)s?|(?:ال)?تمرين|(?:ال)?نشاط)(?![\\p{L}])';
/** « Exercice 2 : », « تمرين 2 - »: how a paper names an exercise. */
export const EXERCISE_NAME = new RegExp(`^\\s*${NAME}\\s*(?:n\\s*[°º]|رقم)?\\s*\\p{N}*\\s*[:.)\\-–]*`, 'iu');
const NUMBERED = new RegExp(`^\\s*${NAME}\\s*(?:n\\s*[°º]|رقم)?\\s*(?:([0-9]{1,2}|[٠-٩]{1,2})(?!\\p{N})|(\\p{L}+))`, 'iu');
const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];

/** The number of the exercise a line names; null when it names none. */
export function exerciseNumber(line: string): number | null {
  const found = NUMBERED.exec(line);
  if (!found) return null;
  if (found[1]) return Number(found[1].replace(/[٠-٩]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))) || null;
  const word = found[2].toLowerCase().replace(/^الاول$/u, 'الأول');
  return word === 'premier' ? 1 : ORDINALS.indexOf(word) + 1 || null;
}

/** The number of the exercise a question names itself, « Exercice 2 : Je complète »: the paper prints those words, and no number before them. */
export const namedNumber = (prompt: string) => exerciseNumber(prompt.split('\n')[0]);

/** Somewhere to answer: a blank, dots, a box to tick. */
const ROOM = /_{3,}|\.{4,}|…{2,}|[□☐❑]/u;

/** Whether a table's exercise is there whole: its name is followed by somewhere to answer. */
function answeredInside({ rows, merges, pictures }: FreeTableBlock) {
  const covered = (row: number, column: number) => merges?.some((merge) => row >= merge.row && row < merge.row + merge.rows && column >= merge.column && column < merge.column + merge.columns);
  const pictured = (row: number, column: number) => pictures?.some((picture) => picture.row === row && picture.column === column);
  return rows.some((row, at) => row.some((cell, column) => ROOM.test(cell) || (at > 0 && !cell.trim() && !covered(at, column) && !pictured(at, column))));
}

/** The first line of a table that has somewhere to answer. */
const framedHeading = (block: FreeBlock) => (block.kind === 'table' && answeredInside(block) ? block.rows.flat().join('\n').split('\n').find((line) => line.trim()) ?? null : null);

/**
 * The number the next question takes after this writing, `next` before it: an
 * exercise a table frames whole, left as it was written, keeps its own. Only a
 * table says so: « Exercice 1 : Les nombres » on a line, or over a text to
 * read, is for the questions under it. One whose number was passed already is
 * of another series, and takes none.
 */
export function numberAfter(blocks: readonly FreeBlock[], next: number): number {
  return blocks.reduce((number, block) => {
    const named = exerciseNumber(framedHeading(block) ?? '');
    return named !== null && named >= number ? named + 1 : number;
  }, next);
}

/** The marks printed on the exercises tables frame whole (« Exercice 2 : … (3 points) »). */
export const writtenMarks = (blocks: readonly FreeBlock[]) => blocks.reduce((sum, block) => {
  const heading = framedHeading(block);
  return sum + (heading && exerciseNumber(heading) !== null ? writtenPoints(heading)?.value ?? 0 : 0);
}, 0);
