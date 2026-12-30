import type { ExamPaper, ExamPaperLanguage, ExamPaperPart, ExamPaperQuestion, FreeBlock, FreeTableBlock } from '@sms/contracts';
import { PAPER_LABELS, PART_NUMERALS } from './paperLabels';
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

/** What names an exercise in a line: its number, where that is written, and the series it counts in (exercises or activities, Latin or Arabic). */
export type ExerciseName = { number: number; start: number; end: number; written: string; series: string };
export function exerciseNamed(line: string): ExerciseName | null {
  const found = NUMBERED.exec(line);
  if (!found) return null;
  const written = found[1] ?? found[2];
  const word = written.toLowerCase().replace(/^الاول$/u, 'الأول');
  const number = found[1] ? Number(written.replace(/[٠-٩]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))) : word === 'premier' ? 1 : ORDINALS.indexOf(word) + 1;
  if (!number) return null;
  const end = found[0].length;
  const series = `${/activ|نشاط/iu.test(found[0]) ? 'activity' : 'exercise'}:${/\p{Script=Arabic}/u.test(found[0].slice(0, end - written.length)) ? 'ar' : 'latin'}`;
  return { number, start: end - written.length, end, written, series };
}

/** The number of the exercise a line names; null when it names none. */
export const exerciseNumber = (line: string): number | null => exerciseNamed(line)?.number ?? null;

/** An exercise's number written as another one was: « 03 », « ٣ », « الثالث ». */
export function numberLike(written: string, number: number): string {
  if (/[٠-٩]/u.test(written)) return String(number).replace(/\d/gu, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
  if (/^\p{Script=Arabic}/u.test(written)) return ORDINALS[number - 1] ?? String(number);
  if (/^\p{L}/u.test(written)) return number === 1 ? written : String(number);
  return String(number).padStart(/^0\d$/u.test(written) ? 2 : 1, '0');
}

/** The number of the exercise a question names itself, « Exercice 2 : Je complète »: the paper prints those words, and no number before them. */
export const namedNumber = (prompt: string) => exerciseNumber(prompt.split('\n')[0]);

/**
 * What a question prints over its words where the paper names its exercises,
 * « Exercice 2 : »; null where its number prints alone. One that names itself
 * needs no other name, and those of a part called « Exercice 1 » are its
 * questions, not exercises. Never for a sub-question, which has its letter.
 */
export function exerciseHeading(paper: ExamPaper, part: Pick<ExamPaperPart, 'title'>, question: Pick<ExamPaperQuestion, 'prompt'>, number: number, language: ExamPaperLanguage): string | null {
  if (paper.header.numberStyle !== 'exercise' || namedNumber(question.prompt) !== null || exerciseNumber(part.title) !== null) return null;
  return `${PAPER_LABELS[language].exercise} ${number} :`;
}

/** The numeral over a part, « II. »; none over « Exercice 2 », which has its number already. */
export const partNumeral = (part: Pick<ExamPaperPart, 'title'>, index: number, language: ExamPaperLanguage) =>
  (exerciseNumber(part.title) === null ? `${PART_NUMERALS[language][index] ?? index + 1}. ` : '');

/**
 * Whether a paper's parts are only the exercises written in them, each under
 * its own heading: with no title given, none is printed as dots to fill in.
 * Of all of them or of none, so that a part left as written still says what it is worth.
 */
export const headThemselves = (parts: readonly Pick<ExamPaperPart, 'title' | 'questions'>[]) =>
  parts.every(({ title, questions }) => !title.trim() && questions.length > 0 && questions.every(({ sub, prompt }) => sub || namedNumber(prompt) !== null));

/** A line that is an exercise's heading, not a sentence that begins with one (« Exercice 2 de la page 14 »). */
export const isHeadingLine = (line: string, end: number) => /^\s*(?:$|[:.)(\-–—])/u.test(line.slice(end));

/**
 * The paper as an AI reading leaves it: its questions are exercises, named one
 * by one. Not where a line of the writing already names one over the questions
 * under it, which would say it twice.
 */
export function withExercisesNamed(paper: ExamPaper): ExamPaper {
  const named = paper.freeBlocks?.some((block) => block.kind === 'text' && block.paragraphs.some((line) => { const name = exerciseNamed(line); return name !== null && isHeadingLine(line, name.end); }));
  return named ? paper : { ...paper, header: { ...paper.header, numberStyle: 'exercise' } };
}

/** Somewhere to answer: a blank, dots, a box to tick. */
const ROOM = /_{3,}|\.{4,}|…{2,}|[□☐❑]/u;

/** Whether a table's exercise is there whole: its name is followed by somewhere to answer. */
function answeredInside({ rows, merges, pictures }: FreeTableBlock) {
  const covered = (row: number, column: number) => merges?.some((merge) => row >= merge.row && row < merge.row + merge.rows && column >= merge.column && column < merge.column + merge.columns);
  const pictured = (row: number, column: number) => pictures?.some((picture) => picture.row === row && picture.column === column);
  return rows.some((row, at) => row.some((cell, column) => ROOM.test(cell) || (at > 0 && !cell.trim() && !covered(at, column) && !pictured(at, column))));
}

/** The first line of a table that has somewhere to answer. */
export const framedHeading = (block: FreeBlock) => (block.kind === 'table' && answeredInside(block) ? block.rows.flat().join('\n').split('\n').find((line) => line.trim()) ?? null : null);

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
