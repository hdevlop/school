import {
  EXAM_PAPER_PICTURE_MARKS, freeTextFits, paperItemPictureCount, paperPictureCount, tablePictureCount, EXAM_PAPER_LIMITS,
  type ExamPaper, type ExamPaperQuestion, type FreeBlock, type FreeTextBlock,
} from '@sms/contracts';
import { newPaperId, partLanguage } from './examPaperModel';
import { mirrorTable } from './freeTable';
import { writingRequestFits } from './paperFreeText';
import { PAPER_LABELS } from './paperLabels';
import { freeValue, sliceWriting, TYPED_POINTS } from './writingFormat';
import { pictureRow, withoutLayout, type WordItem } from './paperWordImport';

/**
 * A Word file read by the AI, then checked against the file itself, read
 * here word for word: what the AI left out is put back. Each paragraph, table
 * or picture of the file whose words are not on the paper the AI made goes
 * there as free writing, with its formatting, where it stood: before the
 * question that came after it in the file. A question whose paragraph lost
 * some of its words is marked to check (`missing`). The school's header is
 * left out before (the paper prints its own), and so is a closing wish
 * (« Bon courage »), which papers end without.
 */

export type MergeOutcome = {
  paper: ExamPaper;
  /** What was put back: paragraphs, tables and pictures. */
  kept: { paragraphs: number; tables: number; pictures: number };
  /** Questions marked to check for words the AI left out. */
  flagged: number;
  /** Something could not be put back: the paper had no room left for it. */
  full: boolean;
};

/** A word as compared: no vowel marks or tatweel, one alef, ة as ه, ى as ي, lower case. */
function fold(text: string) {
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
const gridKey = (rows: string[][]) => JSON.stringify(rows.map((row) => row.map((cell) => fold(cell).replace(/[{}]/gu, '').trim())));

/** A picture as wide as the writing and lying flat, as a block of handwriting lines is: per cent of the writing width, width over height. */
const LINES_PICTURE = { width: 70, ratio: 1.4 } as const;

/**
 * The words the paper prints itself beside a question, in either language: a
 * true/false question's « Vrai » « Faux », a problem's « Opérations »
 * « Solution » box. A Word table of those words alone is the answer room the
 * question already prints: put back, it would be printed twice.
 */
const PRINTED_LABELS = (['true', 'false', 'order', 'answer', 'working', 'solution', 'example', 'remainder'] as const)
  .flatMap((key) => Object.values(PAPER_LABELS).map((labels) => labels[key]));

export const CLOSING = /^\s*(?:بالتوفيق|وفقك(?:م)?\s+الله|حظ\s+سعيد|bon(?:ne)?\s+(?:courage|chance)|good\s+luck)\s*[.!]*\s*$/iu;

/** Every word a question prints or keys. */
function questionWords(question: ExamPaperQuestion) {
  return new Set(mergeWords([
    question.prompt, question.expected,
    ...question.choices.map((choice) => choice.text),
    ...question.pairs.flatMap((pair) => [pair.left, pair.right]),
    ...question.sentences,
    ...question.table.columns, ...question.table.rows.flat(),
    ...(question.labels ?? []).map((label) => label.text),
  ].join('\n')));
}

type Unit = {
  item: number;
  paragraph?: number;
  /** `pictures`: those of the table before it, its words being on the paper. */
  kind: 'text' | 'table' | 'image' | 'pictures';
  words: string[];
};
type Place = { partId: string; beforeQuestionId: string | null };

/**
 * `paper`: the paper with the AI's reading added; `added`: the ids of the
 * parts it added, in order. `items`: the Word file as read here, without its
 * header, its pictures the AI placed left out.
 */
export function withWordLeftovers(paper: ExamPaper, added: readonly string[], found: readonly WordItem[]): MergeOutcome {
  const outcome: MergeOutcome = { paper, kept: { paragraphs: 0, tables: 0, pictures: 0 }, flagged: 0, full: false };
  const parts = added.map((id) => paper.parts.find((part) => part.id === id)).filter((part) => part !== undefined);
  const questions = parts.flatMap((part) => part.questions.map((question) => ({
    question, partId: part.id, words: questionWords(question), prompt: mergeWords(question.prompt).join(' '),
  })));
  const grids = new Set<string>();
  for (const { question } of questions) {
    const { columns, rows } = question.table;
    if (rows.length) grids.add(gridKey(columns.some((cell) => cell.trim()) ? [columns, ...rows] : rows));
    if (question.pairs.length) {
      grids.add(gridKey(question.pairs.map(({ left, right }) => [left, right])));
      if (question.type === 'chart') grids.add(gridKey([question.pairs.map((p) => p.left), question.pairs.map((p) => p.right)]));
    }
  }
  // What the paper now holds of the file: its questions, its parts' titles, and the reading text when it took the AI's.
  const onPaper = new Set<string>([
    ...questions.flatMap(({ words }) => [...words]),
    ...mergeWords(parts.map((part) => part.title).join('\n')),
    ...mergeWords(`${paper.text.title}\n${paper.text.body}`),
    ...mergeWords(PRINTED_LABELS.join('\n')),
  ]);

  // Words set on the page by a table (a frame, boxes side by side) are the exam's text: where the paper has most of
  // them, each is looked for by itself, as the AI read them. A table the paper lacks goes back whole.
  const items = found.flatMap((item) => {
    if (item.kind !== 'table' || !item.layout) return [item];
    const words = mergeWords(item.rows.flat().join('\n'));
    return words.length && words.filter((word) => onPaper.has(word)).length * 2 >= words.length ? withoutLayout(item) : [item];
  });

  const units: Unit[] = [];
  items.forEach((item, index) => {
    if (item.kind === 'text') {
      item.fragment.paragraphs.forEach((text, paragraph) => {
        if (!CLOSING.test(text)) units.push({ item: index, paragraph, kind: 'text', words: mergeWords(text) });
      });
    } else if (item.kind === 'table') {
      units.push({ item: index, kind: 'table', words: mergeWords(item.rows.flat().join('\n')) });
      if (item.pictures) units.push({ item: index, kind: 'pictures', words: [] });
    } else if (item.kind === 'image') {
      units.push({ item: index, kind: 'image', words: [] });
    }
  });

  // Each unit: on the paper, left out, or partly there (its question is to check); and the question it is most in.
  // A unit is a question's only when at least half its words are in it: the reading text shares a few words with
  // the questions on it (« حديقة جدي » is a title to choose), and is none of theirs.
  // In a tie, match the next occurrence of a prompt. Other lines can still belong to the current question.
  let current = -1;
  const ownerIndex = (words: string[]) => {
    const prompt = words.join(' ');
    let best = -1;
    let most = 0;
    for (let i = Math.max(0, current); i < questions.length; i++) {
      const entry = questions[i];
      const shared = words.filter((word) => entry.words.has(word)).length;
      if (shared > most || (shared === most && entry.prompt === prompt && (best === current || questions[best]?.prompt !== prompt))) {
        most = shared;
        best = i;
      }
    }
    return most * 2 >= words.length ? best : -1;
  };
  const lost = new Set<Unit>();
  const owners = new Map<Unit, (typeof questions)[number]>();
  const flagged = new Set<string>();
  // A wide diagram elsewhere on the paper is unrelated to a handwriting question.
  const ruled = new Set<string>();
  for (const [index, unit] of units.entries()) {
    const item = items[unit.item];
    if (unit.kind === 'image') {
      const preceding = owners.get(units[index - 1])?.question;
      if (preceding?.ruling === 'seyes' && !ruled.has(preceding.id) && item.kind === 'image'
        && item.width >= LINES_PICTURE.width && item.ratio >= LINES_PICTURE.ratio) {
        ruled.add(preceding.id);
        continue;
      }
      lost.add(unit);
      continue;
    }
    // A table's pictures go back with it, or on their own when only its words are on the paper.
    if (unit.kind === 'pictures') {
      if (!lost.has(units[index - 1])) lost.add(unit);
      continue;
    }
    if (!unit.words.length) {
      if (item.kind === 'table' && item.pictures) lost.add(unit);
      continue;
    }
    if (item.kind === 'table' && unit.words.some((word) => /\p{N}/u.test(word)) && !grids.has(gridKey(item.rows))) {
      lost.add(unit);
      continue;
    }
    const missing = unit.words.filter((word) => !onPaper.has(word));
    const share = 1 - missing.length / unit.words.length;
    if (share < 0.5) { lost.add(unit); continue; }
    const candidate = ownerIndex(unit.words);
    const found = questions[candidate];
    const missingNumbers = unit.words.filter((word) => /\p{N}/u.test(word) && !(found?.words ?? onPaper).has(word));
    if (found && missingNumbers.length) flagged.add(found.question.id);
    if (missingNumbers.length && (!found || missingNumbers.some((word) => /\D/u.test(word)))) {
      lost.add(unit);
      continue;
    }
    if (found) {
      current = candidate;
      owners.set(unit, found);
    }
    const real = missing.filter((word) => word.length > 2).length;
    if (found && (real >= 2 || (real >= 1 && share < 0.75))) flagged.add(found.question.id);
  }
  if (!parts.length && !lost.size) return outcome;

  // Where a left-out unit goes: before the question the file printed after it, else at the end of the last part read.
  const last = parts.at(-1);
  const placeOf = (index: number): Place | null => {
    for (const unit of units.slice(index + 1)) {
      const found = owners.get(unit);
      if (found) return { partId: found.partId, beforeQuestionId: found.question.id };
    }
    return last ? { partId: last.id, beforeQuestionId: null } : null;
  };

  const blocks: FreeBlock[] = [];
  for (let index = 0; index < units.length; index++) {
    const unit = units[index];
    if (!lost.has(unit)) continue;
    const place = placeOf(index);
    const gap = place ?? { partId: null, beforeQuestionId: null };
    const item = items[unit.item];
    if (item.kind === 'text') {
      // The paragraphs left out one after the other in this text: one piece, its formatting kept.
      // Blank lines between them go along; after the last, they stay out.
      let end = index;
      for (let next = index + 1; units[next]?.item === unit.item && (lost.has(units[next]) || !units[next].words.length); next++) {
        if (lost.has(units[next])) end = next;
      }
      const block: FreeTextBlock = { kind: 'text', id: newPaperId(), ...gap, ...item.fragment };
      const value = freeValue(block);
      const starts = [0];
      for (let at = value.indexOf('\n'); at >= 0; at = value.indexOf('\n', at + 1)) starts.push(at + 1);
      const from = starts[unit.paragraph!];
      const to = (starts[units[end].paragraph! + 1] ?? value.length + 1) - 1;
      blocks.push({ ...sliceWriting(block, from, to), id: block.id, ...gap });
      index = end;
    } else if (item.kind === 'table') {
      const part = paper.parts.find((entry) => entry.id === gap.partId);
      const rightToLeft = (part ? partLanguage(part, paper.language) : paper.language) === 'ar';
      const { rightToLeft: wordRightToLeft, layout: _layout, ...table } = unit.kind === 'pictures' ? pictureRow(item, item.pictures!) : item;
      blocks.push({ ...(wordRightToLeft !== rightToLeft ? mirrorTable(table) : table), id: newPaperId(), ...gap });
    } else {
      blocks.push({ ...item, id: newPaperId(), ...gap });
    }
  }

  // Put back while the paper has room: a picture past its picture budget, or writing past its limits, is told, never cut.
  let freeBlocks = [...(paper.freeBlocks ?? [])];
  let pictures = paperPictureCount(paper);
  let small = paperItemPictureCount(paper);
  for (const [index, found] of blocks.entries()) {
    let block = found;
    // A table past the room for small pictures goes back without them.
    if (block.kind === 'table' && block.pictures && small + block.pictures.length > EXAM_PAPER_LIMITS.itemPictures) {
      outcome.full = true;
      const { pictures: _pictures, ...table } = block;
      if (!table.rows.flat().some((words) => words.trim())) continue;
      block = table;
      blocks[index] = table;
    }
    if (block.kind === 'image' && pictures >= EXAM_PAPER_LIMITS.images) { outcome.full = true; continue; }
    const next = [...freeBlocks, block];
    if (!freeTextFits(next) || !writingRequestFits({ ...paper, freeBlocks: next })) { outcome.full = true; continue; }
    freeBlocks = next;
    if (block.kind === 'image') pictures += 1;
    small += tablePictureCount([block]);
  }
  const marked = (question: ExamPaperQuestion) => (flagged.has(question.id) && !question.review ? { ...question, review: 'missing' as const } : question);
  outcome.paper = {
    ...paper,
    freeBlocks,
    parts: paper.parts.map((part) => (added.includes(part.id) ? { ...part, questions: part.questions.map(marked) } : part)),
  };
  const back = blocks.filter((block) => freeBlocks.includes(block));
  outcome.kept = {
    paragraphs: back.reduce((sum, block) => sum + (block.kind === 'text' ? block.paragraphs.filter((text) => text.trim()).length : 0), 0),
    tables: back.filter((block) => block.kind === 'table' && block.rows.flat().some((words) => words.trim())).length,
    pictures: back.filter((block) => block.kind === 'image').length + tablePictureCount(back),
  };
  outcome.flagged = [...flagged].filter((id) => questions.some(({ question }) => question.id === id && !question.review)).length;
  return outcome;
}
