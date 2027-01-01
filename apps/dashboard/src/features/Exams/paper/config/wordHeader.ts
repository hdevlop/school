import type { FreeTableBlock, FreeTextBlock } from '@sms/contracts';
import { correctionLabel } from './correctionSheet';
import { DOCX_GAP_PATTERN } from './docxWriting';
import { editTable } from './freeTable';
import { asksPupils, fieldsOf, isHeaderKnown, isHeaderLine, isLetterhead, mayBeLesson, namedAgain, repeatsField } from './headerLines';
import { headerRows, holdsWork, isDrawn, linesIn } from './headerTable';
import { fragmentOf, type WordItem } from './paperWordImport';
import { headerSignature } from './printedHeader';
import { freeValue, sliceWriting } from './writingFormat';

/**
 * Where the header a Word file opens with ends. There is one answer, asked
 * for when a file is opened, when it is inserted and when the teacher goes
 * from one header to the other: what is the exam's once is never a header's
 * the next time.
 */
export type WordHeader = { items: WordItem[]; header: string[]; cut: WordItem[] };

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
 * file opens with the exam itself.
 */
export function openingHeader(items: readonly WordItem[]): WordHeader | null {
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
        if (++count > REACH || !lines.every((line) => isHeaderLine(line) && !mayBeLesson(line))) break scan;
        // That it is a correction is for the exam to say, unless more of the header follows.
        if (lines.every((line) => correctionLabel(line) !== null)) pending.push(...lines); else if (!take(lines, next)) break scan;
      }
      continue;
    }
    if (item.kind !== 'table') break;
    if (item.pictures?.length && !item.rows.flat().some((cell) => linesIn(cell).length || holdsWork(cell))) { if (mayBeLogo()) continue; break; }
    const rows = headerRows(item, mayBeLogo());
    if (!rows || !take(item.rows.slice(0, rows).flat().flatMap(linesIn), rows < item.rows.length ? { item: index, row: rows } : { item: index + 1 }) || rows < item.rows.length) break;
  }
  const header = steps.flatMap(({ lines }) => lines);
  if (!header.some((line) => isHeaderKnown(line) && !asksPupils(line))) return null;
  const { items: rest, cut } = partedAt(items, steps.at(-1)!.end);
  // Over a header that asks « Observe la figure », no one can say it is a logo: the picture stays.
  const stays = (item: WordItem) => header.some(asksPupils) && (item.kind === 'image' || (item.kind === 'table' && Boolean(item.pictures?.length) && !item.rows.flat().some((cell) => linesIn(cell).length)));
  return { items: [...cut.filter(stays), ...rest], cut: cut.filter((item) => !stays(item)), header };
}

/** Some of a table's rows, as they were; no merge may join them to the others. */
function tableRows<T extends Extract<WordItem, { kind: 'table' }>>(table: T, from: number, to: number): T {
  let block: FreeTableBlock = { ...table, id: 'header', partId: null, beforeQuestionId: null };
  for (let row = table.rows.length - 1; row >= 0; row--) if (row < from || row >= to) block = editTable(block, { id: 'header', row, column: 0 }, 'deleteRow');
  const { id: _id, partId: _part, beforeQuestionId: _before, ...rows } = block;
  return { ...rows, header: table.header && from === 0, rightToLeft: table.rightToLeft, ...(table.layout && { layout: table.layout }) } as T;
}

/** The items on both sides of a place: an item, a paragraph of a text, or a row of a table. */
export function partedAt(items: readonly WordItem[], from: { item: number; paragraph?: number; row?: number }): { items: WordItem[]; cut: WordItem[] } {
  const rest = items.slice(from.item);
  const taken = items.slice(0, from.item);
  if (from.row && rest[0]?.kind === 'table') {
    const table = rest[0];
    rest[0] = tableRows(table, from.row, table.rows.length);
    taken.push(tableRows(table, 0, from.row));
  }
  if (from.paragraph && rest[0]?.kind === 'text') {
    const { fragment } = rest[0];
    const block: FreeTextBlock = { id: 'header', kind: 'text', partId: null, beforeQuestionId: null, ...fragment };
    const start = fragment.paragraphs.slice(0, from.paragraph).reduce((sum, paragraph) => sum + paragraph.length + 1, 0);
    const kept = sliceWriting(block, start, freeValue(block).length);
    rest[0] = { kind: 'text', fragment: fragmentOf(kept) };
    taken.push({ kind: 'text', fragment: fragmentOf(sliceWriting(block, 0, start - 1)) });
  }
  return { items: rest, cut: taken };
}

/**
 * The header a file opens with, to leave out. `printed`: it is, to the word,
 * the one the paper wrote in its own copy, so what follows it stays, whatever
 * it looks like.
 */
export function wordHeaderOf(items: readonly WordItem[], signature?: string): (WordHeader & { printed: boolean }) | null {
  const printed = printedHeaderOf(items, signature);
  if (printed) return printed;
  const found = openingHeader(items);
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
