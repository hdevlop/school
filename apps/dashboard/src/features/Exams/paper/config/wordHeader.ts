import type { FreeTableBlock, FreeTextBlock } from '@sms/contracts';
import { correctionLabel } from './correctionSheet';
import { DOCX_GAPS, DOCX_GAP_PATTERN, PAPER_PT } from './docxWriting';
import { editTable } from './freeTable';
import { marksIn, readMarks, type WrittenMark } from './examMarks';
import { asksPupils, fieldsOf, isExamWork, isHeaderKnown, isHeaderLine, isLetterhead, mayBeLesson, mayNameExam, namedAgain, repeatsField, unstacked } from './headerLines';
import { headerRows, holdsWork, isDrawn, linesIn, readRows } from './headerTable';
import { fragmentOf, hasWordContent, type WordItem } from './paperWordImport';
import { headerSignature } from './printedHeader';
import { cellFormat, cellText, withCellWriting } from './tableWriting';
import { freeValue, joinWriting, sliceWriting, type WritingFragment } from './writingFormat';

const holdsEquation = (text: string) => text.includes(DOCX_GAPS.equation) || text.includes(DOCX_GAPS.chart);

/**
 * Where the header a Word file opens with ends. There is one answer, asked
 * for when a file is opened, when it is inserted and when the teacher goes
 * from one header to the other: what is the exam's once is never a header's
 * the next time.
 */
export type WordHeader = { items: WordItem[]; header: string[]; cut: WordItem[]; beside?: Beside };
/** A table of the exam's, and the one of the header's with the mark that stood beside its first question, in the last of its rows. */
export type Beside = { own: WordItem; cut: WordItem };

/** How far from the top a header may go, in lines and tables. */
const REACH = 40;
/** How many tables and texts the paper's own copy writes its header in, at most. */
const PRINTED_REACH = 8;

/**
 * The header a file opens with, whole: the school, the pupil's fields, the
 * exam's name, its tables and its logo, up to the last of them. Every line and
 * every row of it is known for what it is (`headerLines.ts`,
 * `headerTable.ts`); the first one that is not ends it, in a table too, as
 * does a picture under the fields and a field that comes again. Null when the
 * file opens with the exam itself. `expected`: what the exam is out of, which
 * the marks are read with (`examMarks.ts`): the one of the whole exam goes with
 * its header, wherever it stands at the top; an exercise's own stays with it.
 */
export function openingHeader(items: readonly WordItem[], expected: number): WordHeader | null {
  const found = headerIn(items, expected, false);
  // An instruction is all there is to work on: it is the exam.
  return found && !hasWordContent(found.items) ? headerIn(items, expected, true) ?? found : found;
}

function headerIn(items: readonly WordItem[], expected: number, strict: boolean): WordHeader | null {
  const marks = marksIn(items);
  const { whole } = readMarks(marks, expected);
  const marksExercise = (item: WordItem, at: number) => marks.some((mark) => mark.item === item && mark.at === at && mark !== whole);
  type Place = { item: number; paragraph?: number; row?: number };
  const steps: { lines: string[]; end: Place }[] = [];
  let pending: string[] = [];
  let count = 0;
  /** Whether the lines go on with the header; where a field of it comes again, what it is about is the exam's from the first of them. */
  const take = (lines: string[], end: Place): boolean => {
    const fields = lines.flatMap(fieldsOf);
    const again = steps.map((step) => namedAgain(step.lines.flatMap(fieldsOf), fields));
    if (repeatsField(lines) || again.includes('filled')) return false;
    const first = again.indexOf('both');
    if (first >= 0) { steps.length = first; return false; }
    steps.push({ lines: [...pending, ...lines], end });
    pending = [];
    return true;
  };
  /** A logo stands over the header or under the school's name; what is under the fields is to look at. */
  const mayBeLogo = () => steps.every(({ lines }) => lines.every((line) => isLetterhead(line) || correctionLabel(line) !== null));
  scan: for (const [index, item] of items.entries()) {
    if (++count > REACH) break;
    if (item.kind === 'image') { if (mayBeLogo()) continue; break; }
    if (item.kind === 'text') {
      for (const [paragraph, text] of item.fragment.paragraphs.entries()) {
        if (holdsWork(text)) break scan;
        const lines = linesIn(text);
        const next = paragraph + 1 < item.fragment.paragraphs.length ? { item: index, paragraph: paragraph + 1 } : { item: index + 1 };
        if (!lines.length) {
          if (isDrawn(text)) { if (mayBeLogo()) continue; break scan; }
          if (!text.replace(DOCX_GAP_PATTERN, '').trim() && steps.length && !pending.length) steps.at(-1)!.end = next;
          continue;
        }
        // A title of its own words, over the fields alone: whether they follow says whose it is.
        if (lines.every(mayNameExam) && !steps.some((step) => step.lines.some((line) => fieldsOf(line).length))) { pending.push(...lines); continue; }
        if (++count > REACH || !lines.every((line) => isHeaderLine(line) && !mayBeLesson(line))) break scan;
        // A mark by itself, and not the whole exam's, is the one of the exercise under it.
        if (marks.some((mark) => mark.item === item && mark.at === paragraph && mark !== whole && mark.stands === 'alone')) break scan;
        // That it is a correction is for the exam to say, unless more of the header follows.
        if (lines.every((line) => correctionLabel(line) !== null)) pending.push(...lines); else if (!take(lines, next)) break scan;
      }
      continue;
    }
    if (item.kind !== 'table') break;
    if (item.pictures?.length && !item.rows.flat().some((cell) => linesIn(cell).length || holdsWork(cell))) { if (mayBeLogo()) continue; break; }
    const rows = headerRows(item, { top: mayBeLogo(), marksExercise: (row) => marksExercise(item, row), strict });
    if (!rows || !take(item.rows.slice(0, rows).flat().flatMap(linesIn), rows < item.rows.length ? { item: index, row: rows } : { item: index + 1 }) || rows < item.rows.length) break;
  }
  const header = steps.flatMap(({ lines }) => lines);
  if (!header.some((line) => isHeaderKnown(line) && !asksPupils(line))) return null;
  const { items: rest, cut, beside } = withoutMark(partedAt(items, steps.at(-1)!.end, whole), whole);
  // Over a header that asks « Observe la figure », no one can say it is a logo: the picture stays.
  const stays = (item: WordItem) => header.some(asksPupils) && (item.kind === 'image' || (item.kind === 'table' && Boolean(item.pictures?.length) && !item.rows.flat().some((cell) => linesIn(cell).length)));
  return { items: [...cut.filter(stays), ...rest], cut: cut.filter((item) => !stays(item)), header, ...(beside && { beside }) };
}

const linesOf = (items: readonly WordItem[]) => items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : [])).flatMap(linesIn);

type WordTable = Extract<WordItem, { kind: 'table' }>;
const AT = { id: 'header', partId: null, beforeQuestionId: null };
/** Some of a table's rows, as they were; no merge may join them to the others. */
function tableRows(table: WordTable, taken: (row: number) => boolean): WordTable {
  let block: FreeTableBlock = { ...table, ...AT };
  for (let row = table.rows.length - 1; row >= 0; row--) if (!taken(row)) block = editTable(block, { id: AT.id, row, column: 0 }, 'deleteRow');
  return asItem(block, table, table.header && taken(0));
}
const asItem = (block: FreeTableBlock, { rightToLeft, layout }: WordTable, header = block.header): WordTable => {
  const { id: _id, partId: _part, beforeQuestionId: _before, ...rows } = block;
  return { ...rows, header, rightToLeft, ...(layout && { layout }) };
};
/** A table without what some of its cells hold. */
const emptied = (table: WordTable, holds: (row: number, column: number) => boolean): WordTable => {
  const words = table.rows.reduce((next, cells, row) => cells.reduce((each, cell, column) => (holds(row, column) && cell ? withCellWriting(each, { row, column }, { paragraphs: [''] }) : each), next), table);
  const pictures = table.pictures?.filter((picture) => !holds(picture.row, picture.column));
  const { pictures: _all, ...rest } = words;
  return pictures?.length ? { ...rest, pictures } : rest;
};

/**
 * A table whose rows are in part the exam's: these, and the header's. The
 * mark of the whole exam (`whole`) beside the first of them is the header's
 * still: the paper prints its own, and two would not always agree.
 */
function partTable(table: WordTable, own: (row: number) => boolean, whole: WrittenMark<WordItem> | null): { own: WordTable; cut: WordTable | null; apart: boolean } {
  const first = table.rows.findIndex((_cells, row) => own(row));
  const merges = table.merges ?? [];
  const cells = whole?.item === table ? whole.cells : [];
  const last = Math.max(first, ...cells.map((cell) => cell.row));
  const inMark = (row: number, column: number) => cells.some((cell) => cell.row === row && cell.column === column);
  const crossed = (from: number) => merges.some((merge) => merge.row < from && merge.row + merge.rows > from);
  const apart = cells.length > 0 && Math.min(...cells.map((cell) => cell.row)) === first && !crossed(first) && !crossed(last + 1)
    && cells.every(({ row, column }) => linesIn(table.rows[row][column]).every(isHeaderLine) && !table.pictures?.some((picture) => picture.row === row && picture.column === column));
  const ofMark = (row: number) => apart && row >= first && row <= last;
  const cut = apart || table.rows.some((_cells, row) => !own(row))
    ? tableRows(apart ? emptied(table, (row, column) => ofMark(row) && !inMark(row, column)) : table, (row) => !own(row) || ofMark(row)) : null;
  let kept = tableRows(apart ? emptied(table, inMark) : table, own);
  // A column that held the mark alone goes with it.
  if (apart && !kept.merges?.length) {
    for (const column of [...new Set(cells.map((cell) => cell.column))].sort((one, other) => other - one)) {
      if (kept.rows[0].length > 1 && kept.rows.every((cells) => !cells[column].trim()) && !kept.pictures?.some((picture) => picture.column === column)) {
        kept = asItem(editTable({ ...kept, ...AT }, { id: AT.id, row: 0, column }, 'deleteColumn'), kept);
      }
    }
  }
  return { own: kept, cut, apart };
}

type Parted = { items: WordItem[]; cut: WordItem[]; beside?: Beside };
/** What is under a header, without the mark of the whole exam beside the first thing asked, in a table of its own. */
function withoutMark({ items, cut, beside }: Parted, whole: WrittenMark<WordItem> | null): Parted {
  const at = items.findIndex((item) => item.kind !== 'text' || item.fragment.paragraphs.some((text) => text.trim()));
  const table = items[at];
  if (table?.kind !== 'table' || whole?.item !== table) return { items, cut, beside };
  const parts = partTable(table, () => true, whole);
  return parts.cut ? { items: items.toSpliced(at, 1, parts.own), cut: [...cut, parts.cut], beside: { own: parts.own, cut: parts.cut } } : { items, cut };
}

const sliced = (fragment: WritingFragment, from: number, to: number): WordItem => {
  const block: FreeTextBlock = { ...AT, kind: 'text', ...fragment };
  const at = (index: number) => fragment.paragraphs.slice(0, index).reduce((sum, paragraph) => sum + paragraph.length + 1, 0);
  return { kind: 'text', fragment: fragmentOf(sliceWriting(block, at(from), at(to) - 1)) };
};

/**
 * The header Word repeats over its pages, which is the school's whatever it
 * says, and what an exam has in it all the same: from the first thing it asks,
 * all that is no header's, as it was drawn, with its pictures. `below`: what
 * the pages hold, whose marks say with its own what each is for.
 */
export function headingParts(items: readonly WordItem[], below: readonly WordItem[], expected: number): Parted {
  const own: WordItem[] = [], cut: WordItem[] = [];
  let beside: Beside | undefined;
  const lines = linesOf(items);
  const named = lines.some(isLetterhead), asks = lines.some(asksPupils);
  const marks = marksIn([...items, ...below]);
  const { whole } = readMarks(marks, expected);
  let under = false, begun = false;
  const seen = (text: string) => { under ||= linesIn(text).some((line) => isHeaderLine(line) && !isLetterhead(line)); };
  for (const item of items) {
    if (item.kind === 'text') {
      const { paragraphs } = item.fragment;
      const mine = paragraphs.map((text) => {
        const said = linesIn(text);
        begun ||= holdsWork(text) || said.some(asksPupils);
        seen(text);
        return begun && (holdsWork(text) || isDrawn(text) || said.some((line) => !isHeaderLine(line)));
      });
      for (let from = 0, to = 0; from < paragraphs.length; from = to) {
        while (to < paragraphs.length && mine[to] === mine[from]) to++;
        (mine[from] ? own : cut).push(sliced(item.fragment, from, to));
      }
      continue;
    }
    if (item.kind !== 'table' || (item.pictures?.length && !item.rows.flat().some((cell) => linesIn(cell).length || holdsWork(cell)))) {
      (under || begun || (asks && !named) ? own : cut).push(item);
      continue;
    }
    const rows = readRows(item, { top: !under && !begun, marksExercise: (row) => marks.some((mark) => mark.item === item && mark.at === row && mark !== whole) }).map((row) => {
      begun ||= row === 'exam' || row === 'pictured';
      return begun && row !== 'header' && row !== 'asked' && row !== 'blank';
    });
    item.rows.flat().forEach(seen);
    if (!rows.includes(true)) { cut.push(item); continue; }
    // Cells joined over both: in doubt, the exam's.
    if (item.merges?.some((merge) => rows.slice(merge.row, merge.row + merge.rows).some((mine) => mine !== rows[merge.row]))) { own.push(item); continue; }
    const parts = partTable(item, (row) => rows[row], whole);
    own.push(parts.own);
    if (parts.cut) cut.push(parts.cut);
    if (parts.cut && parts.apart) beside = { own: parts.own, cut: parts.cut };
  }
  // Instructions alone are on the pupils' copy by `askedOf`, and in the header as they were should it come back.
  const onlyAsked = own.every((item) => (item.kind === 'text' ? item.fragment.paragraphs.every((text) => !isDrawn(text))
    : item.kind === 'table' && !item.pictures?.length && item.rows.every((cells) => cells.filter((cell) => cell.trim()).length < 2)));
  if (onlyAsked && linesOf(askedOf(own)).length === linesOf(own).length) return { items: [], cut: [...items] };
  return { items: own, cut, ...(beside && { beside }) };
}

/** What the lines of a header ask the pupils, or give them to work on, as it is written there: it is on their copy too. */
export function askedOf(items: readonly WordItem[]): WordItem[] {
  let asked: FreeTextBlock | null = null;
  const look = (block: FreeTextBlock) => {
    let at = 0;
    for (const line of unstacked(freeValue(block)).split(/(?<=[\n\u2028])/u)) {
      const words = line.replace(/[\n\u2028]$/u, '');
      const start = at + words.length - words.trimStart().length, end = at + words.trimEnd().length;
      at += line.length;
      if (!linesIn(words).some((each) => asksPupils(each) || isExamWork(each)) && !holdsEquation(words)) continue;
      const said = withoutUsualSize(sliceWriting(block, start, end));
      asked = asked ? joinWriting(asked, said) : said;
    }
  };
  for (const item of items) {
    if (item.kind === 'text') look({ ...AT, kind: 'text', ...item.fragment });
    else if (item.kind === 'table') item.rows.forEach((cells, row) => cells.forEach((words, column) => look(cellText(AT, words, cellFormat(item, { row, column })))));
  }
  return asked ? [{ kind: 'text', fragment: fragmentOf(asked) }] : [];
}
/** A table's words say their size; those of the paper's own need not. */
const withoutUsualSize = (block: FreeTextBlock): FreeTextBlock => {
  const usual = /\p{Script=Arabic}/u.test(freeValue(block)) ? PAPER_PT.cs : PAPER_PT.latin;
  const runs = block.runs?.flatMap(({ pt, ...run }) => (pt !== usual ? [{ ...run, ...(pt !== undefined && { pt }) }] : Object.keys(run).length > 2 ? [run] : []));
  const { runs: _runs, ...rest } = block;
  return runs?.length ? { ...rest, runs } : rest;
};

/** What a file marks its exam out of; null when it does not say. */
export const wordScale = (heading: readonly WordItem[], items: readonly WordItem[], expected: number): number | null => readMarks(marksIn([...heading, ...items]), expected).total;

/** The items on both sides of a place: an item, a paragraph of a text, or a row of a table. */
function partedAt(items: readonly WordItem[], from: { item: number; paragraph?: number; row?: number }, whole: WrittenMark<WordItem> | null): Parted {
  const rest = items.slice(from.item);
  const taken = items.slice(0, from.item);
  let beside: Beside | undefined;
  if (from.row && rest[0]?.kind === 'table') {
    const { own, cut, apart } = partTable(rest[0], (row) => row >= from.row!, whole);
    rest[0] = own;
    if (cut) taken.push(cut);
    if (cut && apart) beside = { own, cut };
  }
  if (from.paragraph && rest[0]?.kind === 'text') {
    const { fragment } = rest[0];
    rest[0] = sliced(fragment, from.paragraph, fragment.paragraphs.length);
    taken.push(sliced(fragment, 0, from.paragraph));
  }
  return { items: rest, cut: taken, ...(beside && { beside }) };
}

/**
 * The header a file opens with, to leave out. `printed`: it is, to the word,
 * the one the paper wrote in its own copy, so what follows it stays, whatever
 * it looks like.
 */
export function wordHeaderOf(items: readonly WordItem[], expected: number, signature?: string): (WordHeader & { printed: boolean }) | null {
  const printed = printedHeaderOf(items, signature);
  if (printed) return printed;
  const found = openingHeader(items, expected);
  return found && { ...found, printed: false };
}

/** The header the paper wrote in its own copy, to the word. */
export function printedHeaderOf(items: readonly WordItem[], signature?: string): (WordHeader & { printed: boolean }) | null {
  if (signature) {
    const texts: string[] = [];
    let pictures = 0;
    for (const [index, item] of items.slice(0, PRINTED_REACH).entries()) {
      if (item.kind === 'text') texts.push(...item.fragment.paragraphs);
      else if (item.kind === 'table') { texts.push(...item.rows.flat()); pictures += item.pictures?.length ?? 0; }
      else break;
      if (item.kind !== 'table' || headerSignature(texts, pictures) !== signature) continue;
      return { items: items.slice(index + 1), cut: items.slice(0, index + 1), header: texts.map((text) => text.replace(/\s+/gu, ' ').trim()).filter(Boolean), printed: true };
    }
  }
  return null;
}
