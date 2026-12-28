import type { FreeBlock, FreeTextBlock } from '@sms/contracts';
import { cellWriting, withCellWriting } from './tableWriting';
import { freeValue, replaceWriting } from './writingFormat';
import { DIGITS, digitsOf } from './writtenPoints';

/** The box a paper's own writing keeps for the pupil's mark: « Note : …… / 10 », « النقطة: ……… / 10 ». */

const AMOUNT = `(${DIGITS}+(?:[.,٫]${DIGITS}+)?)(?!${DIGITS}|\\/)`;
const LABEL = '(?<!\\p{L})(?:notes?|scores?|nota|puntuaci[oó]n|marks?|grade|(?:ال)?نقطة|(?:ال)?علامة)(?!\\p{L})';
const OUT_OF = '(?:\\/|(?:sur|sobre|out of|على|من)(?!\\p{L}))';
/** « Total …… / 10 »: a sum may say « total » too, so only with room to write the mark. */
const TOTAL = '(?<!\\p{L})(?:total|(?:ال)?مجموع)\\s*:?\\s*(?:\\.{3,}|_{3,}|…+)[\\s._…]*';
const LABELLED = new RegExp(`(?:${LABEL}(?:\\s+\\p{L}+)?[\\s:._…\\-–]*|${TOTAL})${OUT_OF}\\s*${AMOUNT}`, 'iu');
const LABEL_ALONE = new RegExp(`${LABEL}|${TOTAL}`, 'iu');
/** The mark's cell in a table that says « Note » in another one. */
const ROOM = new RegExp(`^[\\s:._…\\-–]*${OUT_OF}\\s*${AMOUNT}\\s*$`, 'iu');

/** « …… / 10 » alone on its line, with room for the mark. */
const ALONE = new RegExp(`^\\s*(?:\\.{3,}|_{3,}|…+)[\\s._…]*${OUT_OF}\\s*${AMOUNT}\\s*$`, 'iu');

/** The new total as the old one was written: « 6,5 », « 6.5 », « ٦٫٥ ». */
function amountLike(written: string, value: number, words: string) {
  const text = String(value);
  if (/[٠-٩]/u.test(written)) return text.replace('.', '٫').replace(/\d/gu, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
  return /\p{Script=Arabic}/u.test(words) ? text : text.replace('.', ',');
}

function withScore(text: FreeTextBlock, pattern: RegExp, words: string, scoreOf: (value: number) => number): FreeTextBlock {
  let next = text;
  let start = 0;
  // A line at a time: those before it may have changed length.
  for (const line of freeValue(text).split('\n')) {
    let length = line.length;
    const found = pattern.exec(line) ?? ALONE.exec(line);
    if (found) {
      const value = digitsOf(found[1]);
      const score = scoreOf(value);
      if (score !== value) {
        const at = start + found.index + found[0].lastIndexOf(found[1]);
        const written = amountLike(found[1], score, words);
        next = replaceWriting(next, { start: at, end: at + found[1].length }, written);
        length += written.length - found[1].length;
      }
    }
    start += length + 1;
  }
  return next;
}

/** A block with each of its score boxes out of what `scoreOf` says for the total it has. */
export function withScoreBoxes(block: FreeBlock, scoreOf: (value: number) => number): FreeBlock {
  if (block.kind === 'text') return withScore(block, LABELLED, freeValue(block), scoreOf);
  if (block.kind !== 'table') return block;
  const words = block.rows.flat().join('\n');
  if (!LABEL_ALONE.test(words)) return block;
  let table = block;
  block.rows.forEach((cells, row) => cells.forEach((cell, column) => {
    const writing = cellWriting(table, { row, column });
    const next = withScore(writing, LABELLED.test(cell) ? LABELLED : ROOM, words, scoreOf);
    if (next !== writing) table = withCellWriting(table, { row, column }, next);
  }));
  return table;
}
