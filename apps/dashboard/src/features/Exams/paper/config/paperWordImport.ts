import {
  EXAM_PAPER_LIMITS, FREE_IMAGE_MM, FREE_IMAGE_WRAP_MAX, freeTextFits, paperItemPictureCount, paperPictureCount, tablePictureCount,
  type ExamPaper, type FreeBlock, type FreeCellPicture, type FreeImageBlock, type FreeImageCrop, type FreeLinesBlock, type FreeTableBlock, type FreeTextBlock,
} from '@sms/contracts';
import { DOCX_GAPS, DOCX_GAP_PATTERN, HEADER_WORDS, type DocxGap, type DocxItem, type DocxNote, type DocxPage, type DocxPicture, type DocxWriting } from './docxWriting';
import { asksPupils, isExamWork, isHeaderLine, isInstitutionLine } from './headerLines';
import { isExamTable } from './headerTable';
import { headerSignature } from './printedHeader';
import { clearedPaper, DEFAULT_IMAGE_WIDTH, isPaperBlank } from './examPaperModel';
import { changePage, pageSetup, type PageFrame } from './paperPage';
import { clampRatio, shownShare, sizeImage } from './freeImage';
import { cellPictureWidth, cellRoom, editTable, mirrorTable } from './freeTable';
import { cellFormat, cellText, withCellWriting } from './tableWriting';
import { writtenTight } from './writtenTight';
import { openBlocks, withWritingBlock, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { fitWritingFragment, formatWriting, freeValue, joinWriting, replaceWriting, sliceWriting, type WritingFragment } from './writingFormat';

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
  /** `layout`: it sets words and pictures on the page, and is no grid of the exam's own. */
  | (Placed<FreeTableBlock> & { rightToLeft: boolean; layout?: true })
  | Placed<FreeLinesBlock>
  | Placed<FreeImageBlock>;

/** A picture drawn and made small (paperImageData), its width over its height as drawn. */
export type PreparedPicture = { src: string; ratio: number };
/** How a picture is wanted for a table's cell: how wide it prints there, in millimetres, and what is cut from it for good. */
export type CellPictureSize = { width: number; crop?: FreeImageCrop };
export type PreparePicture = (picture: DocxPicture, cell?: CellPictureSize) => Promise<PreparedPicture>;
/** A cell's picture whose size Word does not say, in millimetres wide. */
const CELL_PICTURE_MM = 30;

/**
 * The file's items with its pictures prepared, each once however often it is
 * placed. A picture the browser cannot draw is left out, and told where it
 * stood. Its width is the one it had in Word, as a share of the paper's
 * writing width, never taller than a page; its shape the one Word showed. One
 * in a table's cell is made as small as an answer's, no wider than its cell.
 */
export async function resolveDocxPictures(read: DocxWriting, prepare: PreparePicture) {
  const prepared = new Map<number, Promise<PreparedPicture | null>>();
  const notes: DocxNote[] = [...read.notes];
  const items: WordItem[] = [];
  const ofCell = new Map<string, Promise<PreparedPicture | null>>();
  for (const item of read.items) {
    if (item.kind === 'table') {
      const { pictures: found = [], ...table } = item;
      const pictures: FreeCellPicture[] = [];
      const near = item.rows.flat().find((words) => words.trim())?.split('\n')[0].slice(0, 60) ?? '';
      for (const { picture, width, ratio: shown, crop, ...place } of found) {
        const source = read.pictures[picture];
        const room = cellRoom(table, place, FREE_IMAGE_MM.width);
        const wanted = cellPictureWidth(width ?? CELL_PICTURE_MM, clampRatio(shown ?? 1), room);
        const key = JSON.stringify([picture, Math.ceil(wanted / 10), crop]);
        if (!ofCell.has(key)) ofCell.set(key, source ? prepare(source, { width: wanted, ...(crop ? { crop } : {}) }).catch(() => null) : Promise.resolve(null));
        const ready = await ofCell.get(key)!;
        if (!ready) { notes.push({ kind: 'picture', near }); continue; }
        const ratio = clampRatio(shown ?? ready.ratio);
        pictures.push({ ...place, src: ready.src, ratio, width: cellPictureWidth(width ?? CELL_PICTURE_MM, ratio, room) });
      }
      // What only held pictures that cannot be shown holds nothing.
      if (found.length && !pictures.length && item.layout && !item.rows.flat().some((words) => words.trim())) continue;
      items.push({ ...table, ...(pictures.length ? { pictures } : {}) });
      continue;
    }
    if (item.kind !== 'picture') { items.push(item); continue; }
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
  if (item.over) {
    const width = sizeImage({ ratio, crop: item.crop, over: item.over.layer }, asked);
    const inset = { left: Math.max(0, (item.over.x / FREE_IMAGE_MM.width) * 100), top: Math.round(item.over.y * 10) / 10 };
    return { kind: 'image', src: ready.src, width, ratio, align: 'left', ...(item.crop ? { crop: item.crop } : {}), ...(item.border ? { border: item.border } : {}), inset, over: item.over.layer };
  }
  const width = sizeImage({ ratio, crop: item.crop, wrap }, asked);
  return {
    kind: 'image', src: ready.src, width, ratio, align: item.align, ...(item.crop ? { crop: item.crop } : {}),
    ...(wrap ? { wrap } : {}), ...(item.foot ? { foot: true as const } : {}), ...(item.border ? { border: item.border } : {}), ...(item.inset ? { inset: item.inset } : {}),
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
  showLetterhead?: boolean, frame?: PageFrame,
): WordPlaced {
  // The file's frame comes with it when it makes the whole paper: over one written before, or on an empty one with no choice of its own.
  const framed = frame && (placement === 'replace' || (isPaperBlank(paper) && !paper.header.page?.frame))
    ? { ...paper, header: { ...paper.header, page: changePage(paper.header.page, { frame: frame === 'usual' ? undefined : frame }) } } : paper;
  const setup = page ? withWordPage(framed, page) : framed;
  const taken = showLetterhead === undefined || showLetterhead === (setup.header.showLetterhead !== false)
    ? setup : { ...setup, header: { ...setup.header, showLetterhead } };
  const base = placement === 'replace' ? clearedPaper(taken) : taken;
  // Pictures come at Word's size on a usual page: the same size on a page wider or narrower.
  const scale = FREE_IMAGE_MM.width / pageSetup(base.header).textWidth;
  const items = scale === 1 ? read : read.map((item) => (item.kind !== 'image' ? item
    : item.over && item.inset ? { ...item, width: sizeImage(item, item.width * scale), inset: { ...item.inset, left: Math.min(100, item.inset.left * scale) } } : { ...item, width: sizeImage(item, item.width * scale) }));
  const count = items.filter((item) => item.kind === 'image').length;
  const room = EXAM_PAPER_LIMITS.images - paperPictureCount(base);
  if (count > room) return { outcome: 'pictures', count, room: Math.max(0, room) };
  // Its tables' small ones, counted apart with those of answers.
  const small = tablePictureCount(items);
  const smallRoom = EXAM_PAPER_LIMITS.itemPictures - paperItemPictureCount(base);
  if (small > smallRoom) return { outcome: 'pictures', count: small, room: Math.max(0, smallRoom) };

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

  // A table's columns as Word showed them: they run the paper's way wherever the table stands.
  const rightToLeft = base.language === 'ar';
  const added: FreeBlock[] = items.map((item, index): FreeBlock => {
    const id = newId();
    if (item.kind === 'text') {
      const block: FreeTextBlock = { kind: 'text', id, ...gap, ...item.fragment };
      const previous = items[index - 1];
      // A short geometry label positioned with spaces moves when the font changes.
      // Anchor it by the line's right edge with a real paragraph indent.
      const label = /^( {8,})\([\p{L}\p{N}′']{1,5}\)\s*$/u.exec(block.paragraphs[0] ?? '');
      if (label && previous?.kind === 'image' && previous.inset && !previous.over) {
        const edge = Math.min(95, previous.inset.left + previous.width);
        const indentStart = Math.max(0, Math.round(pageSetup(base.header).textWidth * edge / 100 * 72 / 25.4) - 6);
        const trimmed = sliceWriting(block, label[1].length, freeValue(block).length);
        return formatWriting(trimmed, { start: 0, end: 0 }, { paragraph: { indentStart, align: 'left', direction: 'ltr' } });
      }
      return block;
    }
    if (item.kind !== 'table') return { ...item, id, ...gap };
    const { rightToLeft: wordRightToLeft, layout: _layout, ...table } = item;
    return { ...(wordRightToLeft !== rightToLeft ? mirrorTable(table) : table), id, ...gap };
  });
  const placed = placeBlocks(base, added, gap, caret, newId);
  // A file that makes the whole paper is as tight there as in Word: no more room between a table and the words under it than the paper's tightest.
  if (placed.outcome !== 'placed' || (placement !== 'replace' && !isPaperBlank(paper)) || !writtenTight(placed.paper)) return placed;
  return { ...placed, paper: { ...placed.paper, header: { ...placed.paper.header, spacing: 'compact' } } };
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

/** The file without its pictures: those on their own, those in its tables, and the tables that held nothing else. */
export const withoutWordPictures = (items: readonly WordItem[]): WordItem[] => items.flatMap((item): WordItem[] => {
  if (item.kind === 'image') return [];
  if (item.kind !== 'table' || !item.pictures) return [item];
  const { pictures: _pictures, ...table } = item;
  return table.layout && !table.rows.flat().some((words) => words.trim()) ? [] : [table];
});

const GAPS = { id: 'gaps', partId: null, beforeQuestionId: null };
/** A block's words and formatting alone. */
function fragmentOf(block: FreeTextBlock): WritingFragment {
  const fragment: WritingFragment = { paragraphs: block.paragraphs };
  if (block.runs?.length) fragment.runs = block.runs;
  if (block.layout?.length) fragment.layout = block.layout;
  return fragment;
}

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
    return { kind: 'text', fragment: fragmentOf(block) };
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
/** A text in a frame longer than this is the exam's, whatever words it holds. */
const HEADER_FRAME = 300;

/**
 * The file without the school's header that opens it (the kingdom, the
 * school, « Nom : », « الاسم : »…), which the paper prints its own way:
 * from the top, short tables and lines holding such words, with a logo,
 * blank lines or other short tables among them (the title and subject a
 * header often opens with, as the paper's own Word export writes it), up to
 * the last of them and the blank lines after. A title line that opens the file,
 * and an instruction anywhere, end it. `header`: what is left out, to show, and `cut`, its own items;
 * `null` when the file opens with no header.
 */
export function withoutWordHeader(items: readonly WordItem[]): { items: WordItem[]; header: string[]; cut: WordItem[] } | null {
  type Unit = { item: number; paragraph?: number; text: string; header: boolean; blank: boolean; short?: boolean; institution?: boolean };
  const units: Unit[] = [];
  scan: for (const [index, item] of items.entries()) {
    if (item.kind === 'text') {
      for (const [paragraph, words] of item.fragment.paragraphs.entries()) {
        const text = words.replace(DOCX_GAP_PATTERN, '').trim();
        const header = HEADER_WORDS.test(text) && !asksPupils(text) && !isExamWork(text);
        // The school's name on a line of its own opens a header, and the exam's may follow it: they go with the fields under them.
        const short = !header && (isInstitutionLine(text) || (units.some((unit) => unit.header || unit.institution) && isHeaderLine(text)));
        units.push({ item: index, paragraph, text, header, blank: !text, short, institution: short && isInstitutionLine(text) });
        if (units.length >= HEADER_REACH) break scan;
      }
    } else {
      const text = item.kind === 'table' ? item.rows.map((row) => row.join(' ')).join(' ').replace(/\s+/gu, ' ').trim() : '';
      // A frame (one column) is read as the text it holds: a title in one ends the header.
      const frame = item.kind === 'table' && item.align.length === 1;
      // One that asks something of the pupils, or gives them something to work on, is theirs, whatever else it holds.
      const short = item.kind === 'table' && item.rows.length <= HEADER_TABLE_ROWS && (!frame || text.length <= HEADER_FRAME) && !item.rows.flat().some(asksPupils) && !isExamTable(item);
      const header = short && HEADER_WORDS.test(text);
      const pictured = item.kind === 'image' || (item.kind === 'table' && !text && Boolean(item.pictures));
      units.push({ item: index, text, header, blank: pictured, short: short && !frame });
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
  return { ...partedAt(items, from), header };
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
 * the one the paper wrote in its own copy, so nothing of the teacher's goes
 * with it; what follows it stays, whatever it looks like. Any other is only
 * likely one: to show and ask about, never to leave out unasked.
 */
export function wordHeaderOf(items: readonly WordItem[], signature?: string): { items: WordItem[]; header: string[]; cut: WordItem[]; printed: boolean } | null {
  const printed = printedHeaderOf(items, signature);
  if (printed) return printed;
  const likely = withoutWordHeader(items);
  return likely && { ...likely, printed: false };
}

/** The header the paper wrote in its own copy, to the word. */
export function printedHeaderOf(items: readonly WordItem[], signature?: string): { items: WordItem[]; header: string[]; cut: WordItem[]; printed: boolean } | null {
  if (signature) {
    const texts: string[] = [];
    let pictures = 0;
    for (const [index, item] of items.slice(0, HEADER_REACH).entries()) {
      if (item.kind === 'text') texts.push(...item.fragment.paragraphs);
      else if (item.kind === 'table') { texts.push(...item.rows.flat()); pictures += item.pictures?.length ?? 0; }
      else break;
      if (item.kind !== 'table' || headerSignature(texts, pictures) !== signature) continue;
      return { items: items.slice(index + 1), cut: items.slice(0, index + 1), header: texts.map((text) => text.replace(/\s+/gu, ' ').trim()).filter(Boolean), printed: true };
    }
  }
  return null;
}
