import type { ExamPaperHeader } from '@sms/contracts';
import { SPACING_LINE } from './writingLayout';

/**
 * How a question's number, its first line and its points look, in one place
 * for the two ways they are drawn: on paper and in School's own blocks
 * (PAPER_CSS), and around words that are the editor's own text (`nativeCss`).
 * `k`: the size the words are scaled by, a number or a CSS variable.
 */
type Scale = string | number;

/** The room above a question. */
export const QUESTION_TOP = '1.2mm';
/** Between the number and the words. */
export const NUMBER_GAP = '2mm';
/** Between the words and their points. */
export const POINTS_GAP = '1.5mm';

/** The number, in its dark disc. */
export const numberDisc = (k: Scale) => 'align-items:center;justify-content:center;box-sizing:border-box;'
  + `min-width:calc(5.6mm * ${k});height:calc(5.6mm * ${k});padding:0 1mm;margin-top:0.4mm;border-radius:999px;background:#1f2937;color:#fff;font-size:calc(9pt * ${k});font-weight:700;line-height:1`;
/** « Exercice 2 : » in place of the number, on a line of its own. */
export const EXERCISE_NAME = 'font-weight:700;line-height:1;text-decoration:underline';
/** A sub-question's letter in place of the number. */
export const SUB_LETTER = 'font-weight:700';
/** What a sub-question is set in by: the width of its head's number. */
export const subIndent = (k: Scale) => `calc(7.6mm * ${k})`;
/** « 2) », on a paper numbered as typed (`numberStyle: 'plain'`): bold as the rest of its line, no disc; and the room above and beside it. */
export const PLAIN_NUMBER = 'font-weight:700';
export const PLAIN_TOP = '0mm';
export const PLAIN_GAP = '1.2mm';
/** How tall a line to write on is there, in millimetres; and the room over words one begins beside, so that it is as tall (linesBeside). */
export const PLAIN_LINE_MM = 7;
export const BESIDE_ROOM_MM = 1.4;
/** On a tight paper its questions are as tight as its writing (`SPACING_LINE`), and that room makes up for it. */
export const PLAIN_TIGHT = { line: SPACING_LINE.compact, besideRoom: 2.2 };
export const isPlainTight = ({ numberStyle, spacing }: Pick<ExamPaperHeader, 'numberStyle' | 'spacing'>) => numberStyle === 'plain' && spacing === 'compact';
export const besideRoom = (header: Pick<ExamPaperHeader, 'numberStyle' | 'spacing'>) => (isPlainTight(header) ? PLAIN_TIGHT.besideRoom : BESIDE_ROOM_MM);
/** The first line, the instruction; underlined in a class test, unless a letter or an exercise's name stands before it. */
export const INSTRUCTION = 'font-weight:700';
export const PLAIN_INSTRUCTION = 'text-decoration:underline';
/** Where a mark still to give goes, « (…p) », on the sheet alone: after the words, taking no room from them. */
export const UNMARKED = 'display:inline-block;width:2.4em;margin-inline-end:calc(-2.4em - 1.5mm);font-weight:600;white-space:nowrap;text-decoration:none;color:#b45309;cursor:pointer';
