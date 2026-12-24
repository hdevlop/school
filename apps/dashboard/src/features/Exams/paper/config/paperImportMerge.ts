import { EXAM_PAPER_PICTURE_MARKS, type ExamPaperQuestion } from '@sms/contracts';
import { PAPER_LABELS } from './paperLabels';
import { TYPED_POINTS } from './writingFormat';

/**
 * How words written on a paper are compared with a question the AI read from
 * them (paperConvert): nothing the teacher wrote may be lost or changed.
 */

/** A word as compared: no vowel marks or tatweel, one alef, ة as ه, ى as ي, lower case. */
export function fold(text: string) {
  return text.normalize('NFKD').replace(/\p{M}|ـ/gu, '')
    .replace(/[أإآٱ]/gu, 'ا').replace(/ة/gu, 'ه').replace(/ى/gu, 'ي').toLowerCase();
}
/** Keep a calculation as one token, including its signs and operand order. Ignore printed numbering and points. */
export function mergeWords(text: string): string[] {
  const clean = fold(text.replace(TYPED_POINTS, ' ').replace(EXAM_PAPER_PICTURE_MARKS, ' '))
    .replace(/^[ \t]*\d{1,3}(?:\)|\.(?=\s)|[ \t]*[-–](?=[ \t]*\p{L}))/gmu, '')
    .replace(/[−–]/gu, '-').replace(/(?<=\d)[ \t]*[x*·][ \t]*(?=\d)/gu, '×')
    .replace(/(?<=\d),(?=\d)/gu, '.');
  const words: string[] = clean.match(/[-√∛∜]?\p{N}+(?:\.\p{N}+)?(?:[ \t]*[+\-×÷/:^][ \t]*-?\p{N}+(?:\.\p{N}+)?)*|\p{L}+/gu) ?? [];
  return words.filter((word) => word.length > 1 || /\p{N}/u.test(word)).map((word) => word.replace(/\s/gu, ''));
}

/** Two grids can have identical sets of numbers in different cells. Compare the rows in order. */
export const gridKey = (rows: string[][]) => JSON.stringify(rows.map((row) => row.map((cell) => fold(cell).replace(/[{}]/gu, '').trim())));

/** A picture as wide as the writing and lying flat, as a block of handwriting lines is: per cent of the writing width, width over height. */
export const LINES_PICTURE = { width: 70, ratio: 1.4 } as const;

/**
 * The words the paper prints itself beside a question, in either language: a
 * true/false question's « Vrai » « Faux », a problem's « Opérations »
 * « Solution » box. A Word table of those words alone is the answer room the
 * question already prints: put back, it would be printed twice.
 */
export const PRINTED_LABELS = (['true', 'false', 'order', 'answer', 'working', 'solution', 'example', 'remainder'] as const)
  .flatMap((key) => Object.values(PAPER_LABELS).map((labels) => labels[key]));

export const CLOSING = /^\s*(?:بالتوفيق|وفقك(?:م)?\s+الله|حظ\s+سعيد|bon(?:ne)?\s+(?:courage|chance)|good\s+luck)\s*[.!]*\s*$/iu;

/** Every word a question prints or keys. */
export function questionWords(question: ExamPaperQuestion) {
  return new Set(mergeWords([
    question.prompt, question.expected,
    ...question.choices.map((choice) => choice.text),
    ...question.pairs.flatMap((pair) => [pair.left, pair.right]),
    ...question.sentences,
    ...question.table.columns, ...question.table.rows.flat(),
    ...(question.labels ?? []).map((label) => label.text),
  ].join('\n')));
}
