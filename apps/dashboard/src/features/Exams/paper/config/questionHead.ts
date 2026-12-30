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
/** The first line, the instruction; underlined in a class test, unless a letter or an exercise's name stands before it. */
export const INSTRUCTION = 'font-weight:700';
export const PLAIN_INSTRUCTION = 'text-decoration:underline';
/** Where a mark still to give goes, « (…p) », on the sheet alone: after the words, taking no room from them. */
export const UNMARKED = 'display:inline-block;width:2.4em;margin-inline-end:calc(-2.4em - 1.5mm);font-weight:600;white-space:nowrap;text-decoration:none;color:#b45309;cursor:pointer';
