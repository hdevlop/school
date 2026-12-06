import type { ExamPaperQuestion } from '@sms/contracts';
import { createQuestion, hasBlank, newPaperId, roundHalf } from './examPaperModel';
import { isMathLine } from './paperMath';

/**
 * Questions pasted from a Word document, read by the rules the paste window
 * explains:
 * - a question starts with a number: `1)`, `1.`, `1-`, `1_` or `1 –`; what
 *   comes before the first one (the school's header) is left out;
 * - its points end it in parentheses: `(2p)`, `(2 pts)`, `(2ن)`; 1 when none;
 * - answers sit on their own lines: `a)`, `b)` or `أ)`, `ب)`; a `*` after one
 *   marks it correct, and two answers or more make a multiple-choice question;
 * - "Vrai ou faux :" or "صحيح أم خطأ:" starts a true/false statement, and
 *   "Réponds par « vrai » ou « faux »" over lines makes one statement each;
 * - "Narratif ☐ Injonctif ☐" or "• Les protéger ☐": each box is an answer;
 * - "صل / أصل / ألون / Relie" over two-column lines makes a matching question;
 * - rows separated by tabs (a table copied from Word) make a table;
 * - "word ---- word" rows make a transform, the first filled one its example;
 * - "ضع وأنجز" or "Pose et effectue" over operations makes an operations
 *   question, the operations numbered "1-" under it included;
 * - lines of dots alone are answer lines (a short answer); `___` or `....`
 *   inside a sentence makes a fill-in question; anything else is a short answer;
 * - long paragraphs are the reading text, which goes to the text tab;
 * - a closing line ("بالتوفيق", "Bon courage") is left out: the paper prints its own;
 * - a line without a number continues the question before it.
 */

const QUESTION_START = /^\s*(\d{1,3})\s*[).\-–_]\s*(.*)$/u;
const CHOICE = /^\s*([a-hA-H]|[أبجدهوزح])\s*[).\-]\s+(.*)$/u;
const POINTS = /\(\s*(\d+(?:[.,]\d+)?)\s*(?:p|pt|pts|points?|ن|نقطة|نقط|نقاط)\s*\)\s*$/iu;
const TRUE_FALSE = /^\s*(?:vrai\s+ou\s+faux|صحيح\s+أم\s+خطأ|صحيح\s+ام\s+خطأ)\s*[:：]?\s*/iu;
const MATCHING = /^\s*(?:أ?صل|صِل|ألون|اربط|أربط|relie|reliez|associe)/iu;
/** "Réponds par « vrai » ou « faux »", "أجب بصحيح أو خطأ": the statements follow. */
const TRUE_FALSE_STATEMENTS = /(?:r[ée]ponds?|r[ée]pondez)\s+par\s+«?\s*vrai\s*»?\s+ou\s+«?\s*faux|أجب\s+بـ?\s*(?:صحيح|صواب)\s+أو\s+(?:خطأ|خاطئ)/iu;
/** An answer box to tick, as Word prints it. */
const CHECKBOX = /[☐□❑]/u;
/** "ضع وأنجز", "أضع وأنجز", "Pose et effectue": the operations that follow are set out in columns. */
const OPERATIONS = /^\s*(?:أ?ضع\s*و\s*أ?نجز|pos(?:e|ez)\s+et\s+effectu(?:e|ez))/iu;
/** An operation's own number and points, which the paper prints its own way: "1/ ", "2- ", "= 2ن". */
const OPERATION_NUMBER = /^\s*\d{1,2}\s*[/).\-–]\s*/u;
const OPERATION_POINTS = /\s*\(?\s*\d+(?:[.,]\d+)?\s*(?:ن|p|pts?)\s*\)?\s*$/iu;
const CORRECT_MARK = /\s*\*\s*$/u;
/** The paper's last words, which a class test prints by itself. */
const CLOSING = /^\s*(?:بالتوفيق|وفقك\s+الله|وفقكم\s+الله|bon\s+courage|bonne\s+chance)\s*[.!]?\s*$/iu;
/** A line that is only a place to write: dots, underscores, ellipses. */
const ANSWER_LINE = /^[\s._…ـ-]*[._…]{4,}[\s._…ـ-]*$/u;
const EMPTY_CELL = /^[\s._…ـ-]*$/u;
const ARROW = /\s*(?:-{2,}|—+|→|=>|←)\s*/u;
/** A paragraph long enough to be the reading text rather than a question. */
const TEXT_WORDS = 20;

const words = (line: string) => line.trim().split(/\s+/u).filter(Boolean).length;
const isProse = (line: string) => words(line) >= TEXT_WORDS && !hasBlank(line) && !line.includes('\t');
const stripBullet = (line: string) => line.replace(/^\s*(?:_|ــ+|–|•)\s*/u, '');

type Block = { lines: string[]; choices: Array<{ text: string; correct: boolean }>; hadText?: boolean };

export type PastedPaper = {
  questions: ExamPaperQuestion[];
  /** The reading text found among the pasted lines, if any. */
  text: { title: string; body: string } | null;
};

function takePoints(text: string): { text: string; points: number | null } {
  const match = text.match(POINTS);
  if (!match) return { text, points: null };
  const points = roundHalf(Number(match[1].replace(',', '.')));
  return { text: text.slice(0, match.index).trimEnd(), points: Number.isFinite(points) ? points : null };
}

/** Rows of two cells: split on a tab or a wide gap of spaces. */
function twoColumns(lines: string[]) {
  return lines.map((line) => stripBullet(line).split(/\t+|\s{3,}/u).map((cell) => cell.trim()).filter(Boolean))
    .filter((cells) => cells.length === 2) as Array<[string, string]>;
}

function asTable(lines: string[]) {
  const rows = lines.filter((line) => line.includes('\t')).map((line) => line.split('\t').map((cell) => (EMPTY_CELL.test(cell) ? '' : cell.trim())));
  if (rows.length < 2) return null;
  const width = Math.max(...rows.map((row) => row.length));
  if (width < 2) return null;
  const [columns, ...body] = rows.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ''));
  return { columns, rows: body };
}

/** "الفتى ---- فتى   _ المجرى ---- ……": every pair on the lines. */
function asTransform(lines: string[]) {
  const pairs: Array<[string, string]> = [];
  for (const line of lines) {
    // The arrow's own spacing first, so a wide gap left is one between two pairs.
    const tight = line.replace(new RegExp(ARROW.source, 'gu'), ' -- ');
    for (const segment of tight.split(/(?:^|\s)_\s|(?:^|\s)ــ+\s|\s{3,}/u)) {
      const parts = segment.split(ARROW);
      if (parts.length !== 2 || !stripBullet(parts[0]).trim()) continue;
      pairs.push([stripBullet(parts[0]).trim(), EMPTY_CELL.test(parts[1]) ? '' : parts[1].trim()]);
    }
  }
  return pairs.length >= 2 ? pairs : null;
}

/** "1/ 345 – (24,56 + 7,298) =   2/ 483 x 7,09 =": each operation, without its number, "=" or points. */
function operationsOf(lines: string[]) {
  return lines
    .flatMap((line) => line.split(/\t+|\s+(?=\d{1,2}\s*\/\s)/u))
    .map((part) => part.replace(OPERATION_NUMBER, '').replace(OPERATION_POINTS, '').replace(/[\s=.…_]+$/u, '').trim())
    .filter((part) => part && isMathLine(`${part} =`));
}

/**
 * Operations numbered "1-", "2-" under "ضع وأنجز" read as questions of their
 * own; they are the instruction's, so they join it.
 */
function joinOperations(blocks: Block[]): Block[] {
  const joined: Block[] = [];
  for (const block of blocks) {
    const previous = joined[joined.length - 1];
    const line = block.lines.length === 1 && !block.choices.length ? block.lines[0] : null;
    if (previous && line !== null && OPERATIONS.test(previous.lines[0] ?? '') && isMathLine(line.replace(OPERATION_POINTS, ''))) {
      previous.lines.push(line.replace(OPERATION_POINTS, ''));
      continue;
    }
    joined.push(block);
  }
  return joined;
}

function toQuestion(block: Block): ExamPaperQuestion | null {
  let lines = block.lines.map((line) => line.trimEnd()).filter((line) => line.trim());
  let choices = block.choices;
  // Points written after the prompt, or after the last answer.
  let points: number | null = null;
  for (let index = lines.length - 1; index >= 0 && points === null; index--) {
    const found = takePoints(lines[index]);
    if (found.points !== null) { points = found.points; lines[index] = found.text; }
  }
  if (points === null && choices.length) {
    const last = takePoints(choices[choices.length - 1].text);
    if (last.points !== null) {
      points = last.points;
      choices = [...choices.slice(0, -1), { ...choices[choices.length - 1], text: last.text }];
    }
  }
  const score = points ?? 1;
  if (!lines.length && !choices.length) return null;
  const [instruction = '', ...rest] = lines;

  if (choices.length >= 2) {
    const built = choices.map((choice) => ({ id: newPaperId(), text: choice.text, correct: choice.correct }));
    return createQuestion('mcq', {
      prompt: lines.join('\n'),
      points: score,
      choices: built.map(({ id, text }) => ({ id, text })),
      correctChoiceId: built.find((choice) => choice.correct)?.id ?? null,
    });
  }
  // One answer alone is part of the question.
  if (choices.length === 1) lines = [...lines, choices[0].text];

  if (OPERATIONS.test(instruction)) {
    const operations = operationsOf(rest);
    if (operations.length) {
      return createQuestion('operations', { prompt: instruction, points: score, pairs: operations.map((left) => ({ id: newPaperId(), left, right: '' })) });
    }
  }
  const table = asTable(rest);
  if (table) {
    const kept = rest.filter((line) => !line.includes('\t') && !ANSWER_LINE.test(line));
    return createQuestion('table', { prompt: [instruction, ...kept].join('\n'), points: score, table });
  }
  if (MATCHING.test(instruction)) {
    const pairs = twoColumns(rest);
    if (pairs.length >= 2) {
      return createQuestion('matching', { prompt: instruction, points: score, pairs: pairs.map(([left, right]) => ({ id: newPaperId(), left, right })) });
    }
  }
  const transform = asTransform(rest);
  if (transform) {
    const example = Boolean(transform[0][1]) && transform.slice(1).every(([, right]) => !right);
    return createQuestion('transform', {
      prompt: instruction,
      points: score,
      example,
      pairs: transform.map(([left, right]) => ({ id: newPaperId(), left, right })),
    });
  }

  // "Réponds par « vrai » ou « faux » :" over statements: one question, each statement its own boxes.
  if (TRUE_FALSE_STATEMENTS.test(instruction)) {
    const statements = rest
      .filter((line) => !ANSWER_LINE.test(line))
      .map((line) => line.replace(/^\s*[•·\-–]\s*/u, '').replace(/[\s.…_]+$/u, '').trim())
      .filter(Boolean);
    if (statements.length) {
      return createQuestion('true_false', { prompt: instruction, points: score, pairs: statements.map((left) => ({ id: newPaperId(), left, right: '' })) });
    }
  }
  if (TRUE_FALSE.test(instruction)) return createQuestion('true_false', { prompt: lines.join('\n').replace(TRUE_FALSE, '').trim(), points: score });
  // Lines of dots alone are where the pupil writes: a short answer with that many lines.
  const answerLines = lines.filter((line) => ANSWER_LINE.test(line)).length;
  const prompt = lines.filter((line) => !ANSWER_LINE.test(line)).join('\n');
  if (hasBlank(prompt)) return createQuestion('fill_blank', { prompt, points: score });
  return createQuestion('short_answer', { prompt, points: score, lines: answerLines || (rest.length >= 2 ? 0 : 2) });
}

export function parsePastedPaper(input: string): PastedPaper {
  const blocks: Block[] = [];
  const prose: string[] = [];
  let title = '';
  let current: Block | null = null;
  const lines = input.split(/\r?\n/u);

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index];
    const line = raw.trim();
    if (!line || CLOSING.test(line)) continue;
    if (isProse(line)) {
      // The reading text: a short line just before its first paragraph is its title.
      if (!prose.length && current?.lines.length) {
        const previous = current.lines[current.lines.length - 1].trim();
        if (words(previous) <= 6 && !/[:：؟?]$/u.test(previous) && current.lines.length > 1) { title = previous; current.lines.pop(); }
      }
      prose.push(line);
      if (current) current.hadText = true;
      continue;
    }
    const start = line.match(QUESTION_START);
    if (start) {
      current = { lines: [start[2]], choices: [] };
      blocks.push(current);
      continue;
    }
    // Before question 1: the school's header, left out.
    if (!current) continue;
    // "Narratif ☐ Injonctif ☐ Informatif ☐" or "• Les protéger ☐": the boxes make the answers.
    if (CHECKBOX.test(line)) {
      for (const text of line.split(CHECKBOX).map((part) => part.replace(/^\s*[•·\-–]\s*/u, '').trim()).filter(Boolean)) {
        current.choices.push({ text, correct: false });
      }
      continue;
    }
    const choice = line.match(CHOICE);
    if (choice) {
      current.choices.push({ text: choice[2].replace(CORRECT_MARK, '').trim(), correct: CORRECT_MARK.test(choice[2]) });
      continue;
    }
    if (current.choices.length) {
      // A wrapped answer: it continues the answer above.
      const last = current.choices[current.choices.length - 1];
      last.text = `${last.text} ${line}`;
    } else {
      current.lines.push(raw.includes('\t') ? raw.trim() : line);
    }
  }

  const questions = joinOperations(blocks)
    // A block that only said to read the text has nothing left to answer.
    .filter((block) => !(block.hadText && !block.choices.length && block.lines.length <= 2 && !block.lines.some(hasBlank)))
    .map(toQuestion)
    .filter((question): question is ExamPaperQuestion => question !== null);
  return { questions, text: prose.length ? { title, body: prose.join('\n') } : null };
}

/** The questions alone. */
export const parsePastedQuestions = (input: string) => parsePastedPaper(input).questions;
