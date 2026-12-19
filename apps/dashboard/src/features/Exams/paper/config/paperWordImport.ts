import {
  EXAM_PAPER_LIMITS, FREE_IMAGE_MM, FREE_IMAGE_WRAP_MAX, freeTextFits, paperPictureCount,
  type ExamPaper, type FreeBlock, type FreeImageBlock, type FreeLinesBlock, type FreeTableBlock, type FreeTextBlock,
} from '@sms/contracts';
import { DOCX_GAPS, DOCX_GAP_PATTERN, HEADER_WORDS, type DocxGap, type DocxItem, type DocxNote, type DocxPage, type DocxPicture, type DocxWriting } from './docxWriting';
import { clearedPaper, DEFAULT_IMAGE_WIDTH, partLanguage } from './examPaperModel';
import { changePage, pageSetup } from './paperPage';
import { clampRatio, shownShare, sizeImage } from './freeImage';
import { mirrorTable } from './freeTable';
import { cellFormat, cellText, withCellWriting } from './tableWriting';
import { openBlocks, withWritingBlock, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { fitWritingFragment, freeValue, joinWriting, replaceWriting, sliceWriting, type WritingFragment } from './writingFormat';

/**
 * Where a Word file's writing goes: at the caret (in or between the words the
 * teacher was writing), after everything on the paper, or in place of it all,
 * the paper's header kept.
 */
export type WordPlacement = 'caret' | 'end' | 'replace';

type Placed<T> = Omit<T, 'id' | 'partId' | 'beforeQuestionId'>;
/** What a Word file brings, ready for the paper: its pictures drawn, sized and made small. */
export type WordItem =
  | { kind: 'text'; fragment: WritingFragment }
  | (Placed<FreeTableBlock> & { rightToLeft: boolean })
  | Placed<FreeLinesBlock>
  | Placed<FreeImageBlock>;

/** A picture drawn and made small (paperImageData), its width over its height as drawn. */
export type PreparedPicture = { src: string; ratio: number };

/**
 * The file's items with its pictures prepared, each once however often it is
 * placed. A picture the browser cannot draw is left out, and told where it
 * stood. Its width is the one it had in Word, as a share of the paper's
 * writing width, never taller than a page; its shape the one Word showed.
 */
export async function resolveDocxPictures(read: DocxWriting, prepare: (picture: DocxPicture) => Promise<PreparedPicture>) {
  const prepared = new Map<number, Promise<PreparedPicture | null>>();
  const notes: DocxNote[] = [...read.notes];
  const items: WordItem[] = [];
  for (const item of read.items) {
    if (item.kind !== 'picture') { items.push(item.kind === 'table' ? { ...item, kind: 'table' } : item); continue; }
    const source = read.pictures[item.picture];
    let picture = prepared.get(item.picture);
    if (!picture) {
      picture = source ? prepare(source).catch(() => null) : Promise.resolve(null);
      prepared.set(item.picture, picture);
    }
    const ready = await picture;
    if (!ready) { notes.push({ kind: 'picture', near: item.near }); continue; }
    const placed = wordPicture(item, ready);
    // Too wide to leave the words room beside it: on its own, told.
    if (item.wrap && !placed.wrap) notes.push({ kind: 'floatingPicture', near: item.near });
    items.push(placed);
  }
  return { items, notes };
}

export function wordPicture(item: Extract<DocxItem, { kind: 'picture' }>, ready: PreparedPicture): Placed<FreeImageBlock> {
  const shown = shownShare(item.crop);
  const ratio = clampRatio(item.ratio ?? (ready.ratio * shown.across) / shown.down);
  const asked = item.width === null ? DEFAULT_IMAGE_WIDTH : (item.width / FREE_IMAGE_MM.width) * 100;
  const wrap = item.wrap && sizeImage({ ratio, crop: item.crop }, asked) <= FREE_IMAGE_WRAP_MAX ? true as const : undefined;
  const width = sizeImage({ ratio, crop: item.crop, wrap }, asked);
  return {
    kind: 'image', src: ready.src, width, ratio, align: item.align, ...(item.crop ? { crop: item.crop } : {}),
    ...(wrap ? { wrap } : {}),
  };
}

/** The paper with Word's page: its sheet and margins, and the running lines it has; what Word leaves out stays the paper's. */
export function withWordPage(paper: ExamPaper, { orientation, margins, header, footer, numbers }: DocxPage): ExamPaper {
  const page = changePage(paper.header.page, {
    orientation, margins, ...(header ? { header } : {}), ...(footer ? { footer } : {}), ...(numbers ? { numbers } : {}),
  });
  return { ...paper, header: { ...paper.header, page } };
}

/** Whether taking Word's page would change the paper's. */
export const changesPage = (paper: ExamPaper, page: DocxPage) =>
  JSON.stringify(withWordPage(paper, page).header.page) !== JSON.stringify(changePage(paper.header.page, {}));

/**
 * The caret, when it still stands in the paper: a gap that exists, and a text
 * block of that gap or none. On a table, a picture or an answer area, which
 * hold no caret of their own, it is the place right after it.
 */
export function wordCaret(paper: ExamPaper, at: FreeSelection | null): FreeSelection | null {
  if (!at) return null;
  const part = paper.parts.find((item) => item.id === at.partId);
  if (at.partId !== null && !part) return null;
  if (at.beforeQuestionId && !part?.questions.some((question) => question.id === at.beforeQuestionId)) return null;
  const blocks = writingAt(paper, at.partId, at.beforeQuestionId);
  if (at.beforeBlockId && !blocks.some((block) => block.id === at.beforeBlockId)) return null;
  if (!at.id) return at;
  const index = blocks.findIndex((item) => item.id === at.id);
  const block = blocks[index];
  if (!block) return null;
  if (block.kind !== 'text') return { partId: at.partId, beforeQuestionId: at.beforeQuestionId, beforeBlockId: blocks[index + 1]?.id, start: 0, end: 0 };
  const length = freeValue(block).length;
  return at.start >= 0 && at.end <= length && at.start <= at.end ? at : null;
}

export type WordPlaced =
  | { outcome: 'placed'; paper: ExamPaper; focus: FreeSelection }
  /** `caret`: the place is gone; `limit`: more than a paper holds; `pictures`: more pictures than it has `room` for. */
  | { outcome: 'caret' | 'limit' }
  | { outcome: 'pictures'; count: number; room: number };

/**
 * The paper with the Word file's items placed as one change, and where the
 * caret goes: after the last word imported, else just after the last table or
 * picture. Words alone at the caret join the words there, as a paste does;
 * a table or a picture cuts them, as Word's do.
 */
export function placeWordItems(
  paper: ExamPaper, read: readonly WordItem[], placement: WordPlacement, at: FreeSelection | null, newId: () => string, page: DocxPage | null = null,
): WordPlaced {
  const taken = page ? withWordPage(paper, page) : paper;
  const base = placement === 'replace' ? clearedPaper(taken) : taken;
  // Pictures come at Word's size on a usual page: the same size on a page wider or narrower.
  const scale = FREE_IMAGE_MM.width / pageSetup(base.header).textWidth;
  const items = scale === 1 ? read : read.map((item) => (item.kind === 'image' ? { ...item, width: sizeImage(item, item.width * scale) } : item));
  const count = items.filter((item) => item.kind === 'image').length;
  const room = EXAM_PAPER_LIMITS.images - paperPictureCount(base);
  if (count > room) return { outcome: 'pictures', count, room: Math.max(0, room) };

  const caret = placement === 'caret' ? wordCaret(base, at) : null;
  if (placement === 'caret' && !caret) return { outcome: 'caret' };
  const gap = caret ? { partId: caret.partId, beforeQuestionId: caret.beforeQuestionId } : { partId: base.parts.at(-1)?.id ?? null, beforeQuestionId: null };
  const siblings = writingAt(base, gap.partId, gap.beforeQuestionId);
  const host = caret?.id ? siblings.find((block) => block.id === caret.id) : undefined;

  // Words alone, at a caret in words: they join them.
  if (items.length === 1 && items[0].kind === 'text' && host?.kind === 'text' && caret) {
    const fragment = items[0].fragment;
    const fitted = fitWritingFragment(freeValue(host), caret, fragment);
    const block = replaceWriting(host, caret, fitted);
    // A blank paragraph added after a heading or a list keeps the words that follow apart: the caret stays before it.
    const trailing = fitted.paragraphs.length > fragment.paragraphs.length && fitted.paragraphs.at(-1) === '' && fragment.paragraphs.at(-1) !== '';
    const end = caret.start + freeValue(fitted).length - (trailing ? 1 : 0);
    return settle(withWritingBlock(base, block), { ...gap, id: block.id, start: end, end });
  }

  // A table's columns as Word showed them, in the direction the paper writes this place.
  const part = base.parts.find((item) => item.id === gap.partId);
  const rightToLeft = (part ? partLanguage(part, base.language) : base.language) === 'ar';
  const added: FreeBlock[] = items.map((item): FreeBlock => {
    const id = newId();
    if (item.kind === 'text') return { kind: 'text', id, ...gap, ...item.fragment };
    if (item.kind !== 'table') return { ...item, id, ...gap };
    const { rightToLeft: wordRightToLeft, ...table } = item;
    return { ...(wordRightToLeft !== rightToLeft ? mirrorTable(table) : table), id, ...gap };
  });
  return placeBlocks(base, added, gap, caret, newId);
}

/**
 * Blocks already made for `gap`, placed there as one change: at the caret,
 * which cuts the words it stands in, or after everything in the gap.
 */
export function placeBlocks(
  base: ExamPaper, added: FreeBlock[], gap: Pick<FreeBlock, 'partId' | 'beforeQuestionId'>, caret: FreeSelection | null, newId: () => string,
): WordPlaced {
  const siblings = writingAt(base, gap.partId, gap.beforeQuestionId);
  const opened = caret ? openBlocks(siblings, caret, newId()) : { left: siblings, right: [] };
  if (!opened) return { outcome: 'caret' };
  const { left, right } = opened;

  // Text side by side becomes one text, so the caret goes through it as one; the caret's place is followed.
  const lastAdded = added.at(-1);
  const merged: FreeBlock[] = [];
  let focus: FreeSelection | null = null;
  let focusNext = false;
  for (const block of [...left, ...added, ...right]) {
    const last = merged.at(-1);
    if (focusNext) {
      focus = block.kind === 'text' ? { ...gap, id: block.id, start: 0, end: 0 } : { ...gap, beforeBlockId: block.id, start: 0, end: 0 };
      focusNext = false;
    }
    if (last?.kind === 'text' && block.kind === 'text') {
      const joined: FreeTextBlock = joinWriting(last, block);
      if (block === lastAdded) {
        const end = freeValue(joined).length;
        focus = { ...gap, id: joined.id, start: end, end };
      }
      merged[merged.length - 1] = joined;
      continue;
    }
    merged.push(block);
    if (block === lastAdded) {
      if (block.kind === 'text') { const end = freeValue(block).length; focus = { ...gap, id: block.id, start: end, end }; }
      else focusNext = true;
    }
  }
  if (!focus || focusNext) focus = { ...gap, start: 0, end: 0 };
  const others = (base.freeBlocks ?? []).filter((block) => !siblings.includes(block));
  const next = { ...base, freeBlocks: [...merged, ...others] };
  return freeTextFits(next.freeBlocks) ? settle(next, focus) : { outcome: 'limit' };
}

function settle(paper: ExamPaper | null, focus: FreeSelection): WordPlaced {
  return paper && writingRequestFits(paper) ? { outcome: 'placed', paper, focus } : { outcome: 'limit' };
}

const GAPS = { id: 'gaps', partId: null, beforeQuestionId: null };
const GAP_KINDS = new Map<string, DocxGap>(Object.entries(DOCX_GAPS).map(([kind, character]) => [character, kind as DocxGap]));

/** Whether the file has anything the paper cannot draw, marked where it stood. */
export const hasDocxGaps = (items: readonly WordItem[]) => items.some((item) => item.kind === 'text'
  ? item.fragment.paragraphs.some((paragraph) => new RegExp(DOCX_GAP_PATTERN.source, 'u').test(paragraph))
  : item.kind === 'table' && item.rows.some((row) => row.some((cell) => new RegExp(DOCX_GAP_PATTERN.source, 'u').test(cell))));

/**
 * The marks of what the paper cannot draw (an equation, a chart, shapes, an
 * object, a symbol) replaced by the teacher's choice: a word saying what to
 * redo there (`labels`), or nothing (`null`). Formatting around them is kept.
 */
export function fillDocxGaps(items: readonly WordItem[], labels: Record<DocxGap, string> | null): WordItem[] {
  const word = (character: string) => (labels ? labels[GAP_KINDS.get(character) ?? 'object'] : '');
  const filled = (block: FreeTextBlock) => [...freeValue(block).matchAll(DOCX_GAP_PATTERN)].reverse()
    .reduce((next, match) => replaceWriting(next, { start: match.index, end: match.index + 1 }, word(match[0])), block);
  return items.map((item) => {
    if (item.kind === 'table') {
      return item.rows.reduce((table, cells, row) => cells.reduce((next, words, column) => (
        words.search(DOCX_GAP_PATTERN) < 0 ? next : withCellWriting(next, { row, column }, filled(cellText(GAPS, words, cellFormat(next, { row, column }))))
      ), table), item);
    }
    if (item.kind !== 'text') return item;
    const before: FreeTextBlock = { ...GAPS, kind: 'text', ...item.fragment };
    const block = filled(before);
    if (block === before) return item;
    const fragment: WritingFragment = { paragraphs: block.paragraphs };
    if (block.runs?.length) fragment.runs = block.runs;
    if (block.layout?.length) fragment.layout = block.layout;
    return { kind: 'text', fragment };
  });
}

/**
 * Whether the file, as the teacher chose to take it, still holds anything:
 * words, a table or a picture. Without, importing would add nothing, or with
 * « replace » leave the paper empty.
 */
export const hasWordContent = (items: readonly WordItem[]) => items.some((item) => item.kind !== 'text'
  || item.fragment.paragraphs.some((paragraph) => paragraph.trim()));

/** A table this short at the top can be the school's header; a longer one is the exam's. */
const HEADER_TABLE_ROWS = 4;
/** How many tables, pictures and lines from the top a header is looked for in. */
const HEADER_REACH = 8;

/**
 * The file without the school's header that opens it (the kingdom, the
 * school, « Nom : », « الاسم : »…), which the paper prints its own way:
 * from the top, short tables and lines holding such words, with a logo,
 * blank lines or other short tables among them (the title and subject a
 * header often opens with, as the paper's own Word export writes it), up to
 * the last of them and the blank lines after. A title line or an instruction
 * ends it. `header`: what is left out, to show;
 * `null` when the file opens with no header.
 */
export function withoutWordHeader(items: readonly WordItem[]): { items: WordItem[]; header: string[] } | null {
  type Unit = { item: number; paragraph?: number; text: string; header: boolean; blank: boolean; short?: boolean };
  const units: Unit[] = [];
  scan: for (const [index, item] of items.entries()) {
    if (item.kind === 'text') {
      for (const [paragraph, words] of item.fragment.paragraphs.entries()) {
        const text = words.replace(DOCX_GAP_PATTERN, '').trim();
        units.push({ item: index, paragraph, text, header: HEADER_WORDS.test(text), blank: !text });
        if (units.length >= HEADER_REACH) break scan;
      }
    } else {
      const text = item.kind === 'table' ? item.rows.map((row) => row.join(' ')).join(' ').replace(/\s+/gu, ' ').trim() : '';
      const short = item.kind === 'table' && item.rows.length <= HEADER_TABLE_ROWS;
      units.push({ item: index, text, header: short && HEADER_WORDS.test(text), blank: item.kind === 'image', short });
    }
    if (units.length >= HEADER_REACH) break;
  }
  // A short table goes with a header after it: the title and subject a header often opens with, set apart.
  const end = units.findIndex((unit) => !unit.header && !unit.blank && !unit.short);
  const within = end < 0 ? units : units.slice(0, end);
  const last = within.findLastIndex((unit) => unit.header);
  if (last < 0) return null;
  let cut = last + 1;
  while (cut < within.length && within[cut].blank && within[cut].paragraph !== undefined) cut += 1;
  const header = within.slice(0, cut).filter((unit) => !unit.blank).map((unit) => unit.text);
  // Where the kept file begins: an item whole, or a text's paragraph after the header's lines.
  const after = (unit: Unit) => {
    const item = items[unit.item];
    return unit.paragraph !== undefined && item.kind === 'text' && unit.paragraph + 1 < item.fragment.paragraphs.length
      ? { item: unit.item, paragraph: unit.paragraph + 1 } : { item: unit.item + 1, paragraph: undefined };
  };
  const from = cut < units.length ? units[cut] : after(units[cut - 1]);
  const rest = items.slice(from.item);
  if (from.paragraph && rest[0]?.kind === 'text') {
    const { fragment } = rest[0];
    const block: FreeTextBlock = { id: 'header', kind: 'text', partId: null, beforeQuestionId: null, ...fragment };
    const start = fragment.paragraphs.slice(0, from.paragraph).reduce((sum, paragraph) => sum + paragraph.length + 1, 0);
    const kept = sliceWriting(block, start, freeValue(block).length);
    const sliced: WritingFragment = { paragraphs: kept.paragraphs };
    if (kept.runs?.length) sliced.runs = kept.runs;
    if (kept.layout?.length) sliced.layout = kept.layout;
    rest[0] = { kind: 'text', fragment: sliced };
  }
  return { items: rest, header };
}
