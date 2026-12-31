import { isPointStep, EXAM_PAPER_LIMITS } from '@sms/contracts';

/** The marks a paper's own words give: « (2 pts) », « …… /5 », « (4 ن) ». */

export const DIGITS = '[0-9٠-٩]';
export const digitsOf = (text: string) => Number(text.replace(/[٠-٩]/gu, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[,٫]/u, '.'));

const AMOUNT = `(${DIGITS}+(?:[.,٫]${DIGITS}+)?)`;
const UNIT = '(?:pts?|points?|p|ن|نقط(?:ة|تان|ات)?|نقاط)';
/** Points in brackets: « (2 pts) », « (/5) », « [1,5 point] », never « (2) », which may number something. */
const BRACKETED_POINTS = new RegExp(`[(（\\[]\\s*(?:(?:sur|\\/)\\s*${AMOUNT}\\s*${UNIT}?|${AMOUNT}\\s*${UNIT})\\s*\\.?\\s*[)）\\]]`, 'giu');
/** Points that end a line without brackets: « …… /5 », « : 2 pts ». « place 3 points » is not marks: the whole word needs to stand apart. */
const TRAILING_POINTS = new RegExp(`(?:\\/\\s*${AMOUNT}|(?<=\\s)${AMOUNT}\\s*pts?|(?<=[:\\t.…–—]\\s*|\\s{2,})${AMOUNT}\\s*(?:points?|نقط(?:ة|تان|ات)?|نقاط))\\s*\\.?\\s*$`, 'iu');
/** A number written as `written` was: « 6,5 », « 6.5 », « ٦٫٥ ». A new fraction takes the mark of its words' language. */
export function amountLike(written: string, value: number, words: string) {
  const text = String(value);
  if (/[٠-٩]/u.test(written)) return text.replace('.', written.includes(',') ? ',' : '٫').replace(/\d/gu, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
  if (written.includes('.')) return text;
  return written.includes(',') || !/\p{Script=Arabic}/u.test(words) ? text.replace('.', ',') : text;
}

/** Words in brackets, « (voir le texte) », not a calculation. */
const ASIDE = /(?:^|\s)[(（][^()（）\d٠-٩+×*·÷=−/]*\p{L}{3}[^()（）\d٠-٩+×*·÷=−/]*[)）]$/u;
/**
 * Whether a slash after these words divides them, « x/2 », « (x + 1) / 3 »,
 * « س/٢ », rather than giving the line's marks, « …… /5 », « Écris ton nom
 * /2 ». In doubt it divides: marks left in the words show, a changed
 * calculation does not.
 */
function divides(before: string) {
  const words = before.trimEnd();
  const last = /\S+$/u.exec(words)?.[0] ?? '';
  if (/[)）\]}|]$/u.test(last)) return words.length === before.length || !ASIDE.test(words);
  if (/(?:\p{N}[!%°′']?|\p{Sk})$/u.test(last)) return true;
  if (!/\p{L}\p{M}*$/u.test(last)) return false;
  // A word and a slash without a space between them: « vitesse/2 ».
  if (words.length === before.length || /[\p{N}√∛∜+×*·÷=^_−]/u.test(last)) return true;
  const letters = last.replace(/^.*['’(]/u, '').replace(/\P{L}/gu, '');
  return letters.length <= 2 || /^[A-Z]{3}$/u.test(letters) || /[+×*·÷^−]$/u.test(words.slice(0, words.length - last.length).trimEnd());
}
/** The marks a line gives, where they are written; the last in brackets, else what ends it. */
export function writtenPoints(text: string): { start: number; end: number; text: string; value: number } | null {
  const mark = [...text.matchAll(BRACKETED_POINTS)].at(-1) ?? TRAILING_POINTS.exec(text);
  if (!mark || (mark[0].startsWith('/') && divides(text.slice(0, mark.index)))) return null;
  const value = digitsOf(mark.slice(1).find((amount) => amount !== undefined) ?? '');
  if (!(value > 0 && value <= EXAM_PAPER_LIMITS.points && isPointStep(value))) return null;
  return { start: mark.index, end: mark.index + mark[0].length, text: mark[0].trim(), value };
}

/** Where the number itself is in the marks a line gives, and that number as `value` would be written there; null when it gives none. */
export function writtenAmount(text: string, value: number): { start: number; end: number; text: string } | null {
  const mark = writtenPoints(text);
  const amount = mark && new RegExp(AMOUNT, 'u').exec(text.slice(mark.start, mark.end));
  if (!mark || !amount) return null;
  const start = mark.start + amount.index;
  return { start, end: start + amount[0].length, text: amountLike(amount[0], value, text) };
}
