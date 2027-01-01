import { EXAM_PAPER_LIMITS, paperItemPictureCount, paperPictureCount, type ExamPaper, type ExamPaperLanguage, type FreeBlock } from '@sms/contracts';
import { opensInEditor } from '../adapter/opensInEditor';
import { correctionLabel, paperCorrection, underCorrectionLabel, withoutAddedLabel, wordCorrection } from './correctionSheet';
import { DOCX_GAP_PATTERN, type DocxGap, type DocxNote, type DocxPage } from './docxWriting';
import { clearedPaper, isPaperBlank } from './examPaperModel';
import { mirrorTable } from './freeTable';
import { asksPupils, isHeaderKnown, isHeaderLine, mayBeLesson, mayBeTitle } from './headerLines';
import { writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { changePage, pageSetup, type PageFrame } from './paperPage';
import { fillDocxGaps, hasWordContent, partedAt, placeBlocks, placeWordItems, printedHeaderOf, withWordPage, wordHeaderOf, type WordItem } from './paperWordImport';
import { freeValue, sliceWriting } from './writingFormat';

/**
 * A Word file opened as Word opens it: its writing on the paper at once, with
 * nothing to choose. A paper has one header, the school's: the file's own
 * never stays under it. It is kept aside with the paper (`wordHeader`) for the
 * teacher to put back, and what it asks the pupils stays on their copy.
 */

/** A Word file read on this device, its pictures prepared. */
export type WordFile = {
  name: string;
  items: WordItem[];
  notes: DocxNote[];
  /** What Word's own page header holds, when it is the school's. */
  heading?: { items: WordItem[]; notes: DocxNote[] };
  /** The signature of the header the paper itself wrote in its own copy. */
  headerSignature?: string;
  /** The paper's own copy, come back. */
  own?: boolean;
  page?: DocxPage;
  frame?: PageFrame;
};

export type WordOpened = {
  paper: ExamPaper;
  focus: FreeSelection;
  /** `school`: the school's header alone; `original`: the file's own alone, where it cannot be kept aside. */
  header: 'school' | 'original';
  /** What the paper holds otherwise than the file, to tell. */
  notes: DocxNote[];
  /** What the file says it is when it is a correction. */
  correction: string | null;
};

const TOP = { partId: null, beforeQuestionId: null };
/** How far from the top a header may go, in lines and tables, and a header's tables: a long one only without an empty row, as one to fill in has. */
const REACH = 40;
const ROWS = { usual: 4, full: 8 };
const linesIn = (text: string) => text.split(/[\n\u2028]/u).map((line) => line.replace(DOCX_GAP_PATTERN, '')).filter((line) => /[\p{L}\p{N}]/u.test(line));
/** What the pupils are asked in a file's header: it stays on their copy. */
const askedIn = (items: readonly WordItem[]) => items.flatMap(textsOf).flatMap(linesIn).filter(asksPupils).map((line) => line.trim());

/**
 * The header a file opens with, whole: the school, the pupil's fields, the
 * exam's name, its tables and its logo, up to the last of them. Every line of
 * it is known for what it is (`headerLines.ts`); the first one that is not
 * ends it. Null when the file opens with the exam itself.
 */
export function openingHeader(items: readonly WordItem[]): { items: WordItem[]; header: string[]; cut: WordItem[] } | null {
  const header: string[] = [];
  let pending: string[] = [];
  let end: { item: number; paragraph?: number } | null = null;
  let known = false, count = 0;
  const take = (lines: string[], next: { item: number; paragraph?: number }) => {
    header.push(...pending, ...lines);
    pending = [];
    known ||= lines.some((line) => isHeaderKnown(line) && !asksPupils(line));
    end = next;
  };
  scan: for (const [index, item] of items.entries()) {
    if (++count > REACH) break;
    if (item.kind === 'image') continue;
    if (item.kind === 'text') {
      for (const [paragraph, text] of item.fragment.paragraphs.entries()) {
        const lines = linesIn(text);
        const next = paragraph + 1 < item.fragment.paragraphs.length ? { item: index, paragraph: paragraph + 1 } : { item: index + 1 };
        if (!lines.length) { if (!text.replace(DOCX_GAP_PATTERN, '').trim() && end && !pending.length) end = next; continue; }
        if (++count > REACH || !lines.every((line) => isHeaderLine(line) && !mayBeLesson(line))) break scan;
        // That it is a correction is for the exam to say, unless more of the header follows.
        if (lines.every((line) => correctionLabel(line) !== null)) pending.push(...lines); else take(lines, next);
      }
      continue;
    }
    if (item.kind !== 'table') break;
    const lines = item.rows.flat().flatMap(linesIn);
    if (!lines.length && item.pictures?.length) continue;
    const own = lines.filter((line) => !asksPupils(line) && /\p{L}/u.test(line));
    const full = item.rows.every((row) => row.some((cell) => cell.trim()));
    if (item.rows.length > (full ? ROWS.full : ROWS.usual) || !own.some(isHeaderLine) || !own.every((line) => isHeaderLine(line) || mayBeTitle(line))) break;
    take(lines, { item: index + 1 });
  }
  return known && end ? { ...partedAt(items, end), header } : null;
}

/** The paper a file is opened on: one written before gives its look and page away with its content, as a new one. */
function freshPaper(paper: ExamPaper): ExamPaper {
  if (isPaperBlank(paper)) return clearedPaper(paper);
  const { numbering: _numbering, numberStyle: _style, textSize: _size, spacing: _spacing, page: _page, showLetterhead: _shown, ...header } = clearedPaper(paper).header;
  return { ...clearedPaper(paper), header };
}

/** Of ten letters, how many are Arabic in a file surely written in it, and in one surely not. */
const ARABIC = { most: 0.8, few: 0.1 };

/** The language a file is written in: the school's header over it, and the way its page runs, are in it. One in both keeps the paper's. */
function writtenIn(items: readonly WordItem[], usual: ExamPaperLanguage): ExamPaperLanguage {
  const words = items.flatMap(textsOf).join('');
  const arabic = words.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  const letters = words.match(/\p{L}/gu)?.length ?? 0;
  const share = letters ? arabic / letters : usual === 'ar' ? 1 : 0;
  return share >= ARABIC.most ? 'ar' : share <= ARABIC.few ? 'fr' : usual;
}

/** Word's page as the paper takes it unasked: its running lines, and a sheet on its side with its margins. An upright one keeps the paper's own. */
function openedPage(paper: ExamPaper, { own, page }: Pick<WordFile, 'own' | 'page'>): ExamPaper {
  if (!page) return paper;
  return withWordPage(paper, own || page.orientation === 'landscape' ? page : { ...page, margins: pageSetup(paper.header).margins });
}

/** Word's own page beside the one taken, when they are not the same: what the teacher may still choose. */
export const otherPage = (paper: ExamPaper, page: DocxPage) => {
  const taken = changePage(paper.header.page, { orientation: page.orientation, margins: page.margins });
  return JSON.stringify(taken) !== JSON.stringify(changePage(paper.header.page, {}));
};

/** Where Word leaves the caret: before the first words of the file. */
const opening = (paper: ExamPaper): FreeSelection | null => {
  const first = writingAt(paper, null, null).find((block) => block.kind === 'text');
  return first ? { ...TOP, id: first.id, start: 0, end: 0 } : null;
};

/** The items without the pictures over what a paper has room for, and where each of those stood. */
function withinRoom(paper: ExamPaper, items: readonly WordItem[]) {
  let room = EXAM_PAPER_LIMITS.images - paperPictureCount(paper);
  let small = EXAM_PAPER_LIMITS.itemPictures - paperItemPictureCount(paper);
  const notes: DocxNote[] = [];
  let near = '';
  const kept = items.flatMap((item): WordItem[] => {
    if (item.kind === 'text') { near = item.fragment.paragraphs.findLast((line) => line.trim())?.slice(0, 60) ?? near; return [item]; }
    if (item.kind === 'image') {
      if (room-- > 0) return [item];
      notes.push({ kind: 'picture', near });
      return [];
    }
    if (item.kind !== 'table' || !item.pictures) return [item];
    const pictures = item.pictures.filter(() => small-- > 0);
    for (let lost = pictures.length; lost < item.pictures.length; lost++) notes.push({ kind: 'picture', near });
    const { pictures: _all, ...table } = item;
    if (!pictures.length && table.layout && !table.rows.flat().some((words) => words.trim())) return [];
    return [pictures.length ? { ...table, pictures } : table];
  });
  return { items: kept, notes };
}

/** What an item says, each text of its own. */
const textsOf = (item: WordItem): readonly string[] => (item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : []);

const fold = (text: string) => text.replace(/…$/u, '').replace(/[|\s]+/gu, ' ').trim();

/** Blocks kept apart from the writing, as the paper holds them: made where they would stand. */
function asideBlocks(paper: ExamPaper, cut: readonly WordItem[], newId: () => string): FreeBlock[] | null {
  const placed = placeWordItems(clearedPaper(paper), cut, 'replace', null, newId);
  return placed.outcome === 'placed' && placed.paper.freeBlocks?.length ? placed.paper.freeBlocks : null;
}

/**
 * The file on the paper, in place of what was there. `gaps`: what to write
 * where the file has something the paper cannot draw. `aside`: false while
 * the server takes no header kept aside; the file's own then stays on the
 * paper, in place of the school's. `refused`: nothing can be opened, and why.
 */
export function openWord(paper: ExamPaper, word: WordFile, { newId, gaps, aside = true }: {
  newId: () => string; gaps: Record<DocxGap, string>; aside?: boolean;
}): WordOpened | { refused: 'empty' | 'tooLong' | 'unreadable' } {
  const language = writtenIn(word.items, paper.language);
  const correction = wordCorrection(word, language);
  const base = openedPage({ ...freshPaper(paper), language }, word);
  const heading = word.heading && hasWordContent(word.heading.items) ? word.heading : undefined;
  const printed = printedHeaderOf(word.items, word.headerSignature);
  const top = printed ?? openingHeader(word.items);
  // The words of a page header no line of the paper can hold: kept with the header, never lost.
  const wordsIn = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const headed = new Set((heading?.items ?? []).flatMap(textsOf).flatMap(wordsIn));
  const unheld = word.notes.filter((note) => note.kind === 'header' && note.near !== base.header.page?.header && wordsIn(note.near).some((each) => !headed.has(each)));
  const running: WordItem[] = unheld.map(({ near }) => ({ kind: 'text', fragment: { paragraphs: [near] } }));
  const over = [...(heading?.items ?? []), ...running];

  const open = (replaced: boolean): WordOpened | { refused: 'empty' | 'tooLong' | 'unreadable' } => {
    const sure = replaced && top && hasWordContent(top.items) ? top : null;
    const cut = replaced ? [...over, ...(sure && !printed ? sure.cut : [])] : [];
    const asked = askedIn(cut);
    const taken: WordItem[] = replaced ? [...(asked.length ? [{ kind: 'text' as const, fragment: { paragraphs: asked } }] : []), ...(sure?.items ?? word.items)] : [...over, ...word.items];
    const filled = (items: readonly WordItem[]) => fillDocxGaps(items, gaps);
    const shown: ExamPaper = { ...base, header: { ...base.header, showLetterhead: replaced || !(heading || top) } };
    const { items, notes: lost } = withinRoom(clearedPaper(base), filled(underCorrectionLabel(taken, correction)));
    if (!hasWordContent(items)) return { refused: 'empty' };
    const placed = placeWordItems(shown, items, isPaperBlank(paper) ? 'end' : 'replace', null, newId, null, undefined, word.frame);
    if (placed.outcome !== 'placed') return { refused: 'tooLong' };
    const blocks = cut.length ? asideBlocks(base, filled(cut), newId) : null;
    const next = blocks ? { ...placed.paper, wordHeader: blocks } : placed.paper;
    // No room to keep the file's header apart: it stays where it was written.
    if (cut.length && (!blocks || !writingRequestFits(next))) return open(false);
    if (!opensInEditor(next)) return { refused: 'unreadable' };
    const lines = (sure?.header ?? []).map(fold);
    const told = word.notes.filter((note) => note.kind !== 'answerKey' && note.kind !== 'headerLike' && !(note.kind === 'header')
      && !(note.kind === 'footer' && note.near === next.header.page?.footer) && !(note.kind === 'pageLayout' && next.header.page?.orientation === 'landscape')
      && !(fold(note.near) && lines.some((line) => line.includes(fold(note.near)))));
    return { paper: next, focus: opening(next) ?? placed.focus, header: next.header.showLetterhead === false ? 'original' : 'school', notes: [...told, ...lost], correction };
  };
  return open(aside);
}

/** The writing without what was taken out of the header for the pupils, when that header comes back: it is asked once. */
function withoutAsked(block: FreeBlock | null | undefined, asked: readonly string[]): FreeBlock | null | undefined {
  if (!asked.length || block?.kind !== 'text' || !asked.every((line, index) => block.paragraphs[index] === line)) return block;
  return block.paragraphs.length > asked.length ? sliceWriting(block, asked.join('\n').length + 1, freeValue(block).length) : null;
}

/** The file's header put back at the top, in place of the school's. Null when there is none, or no room left for it. */
export function withOriginalHeader(paper: ExamPaper, newId: () => string): ExamPaper | null {
  const { wordHeader, ...rest } = paper;
  if (!wordHeader?.length) return null;
  const top = writingAt(rest, null, null)[0];
  const said = withoutAddedLabel(top, wordHeader);
  const unlabelled = said ? said.block : top;
  const bare = withoutAsked(unlabelled, askedIn(itemsOf(wordHeader)));
  const base: ExamPaper = { ...rest, header: { ...rest.header, showLetterhead: false },
    ...(bare !== top && { freeBlocks: rest.freeBlocks!.flatMap((block) => (block !== top ? [block] : bare ? [bare] : [])) }) };
  const first = writingAt(base, null, null)[0];
  const placed = placeBlocks(base, wordHeader.map((block) => ({ ...block, ...TOP, id: newId() })), TOP,
    first ? { ...TOP, beforeBlockId: first.id, start: 0, end: 0 } : null, newId);
  if (placed.outcome !== 'placed' || paperPictureCount(placed.paper) > EXAM_PAPER_LIMITS.images || paperItemPictureCount(placed.paper) > EXAM_PAPER_LIMITS.itemPictures) return null;
  return opensInEditor(placed.paper) ? placed.paper : null;
}

/** The writing at the top as the items a file is read as, each with the block it is. */
const itemsOf = (blocks: readonly FreeBlock[]) => blocks.map((block): WordItem => {
  const { id: _id, partId: _part, beforeQuestionId: _before, ...rest } = block;
  if (rest.kind === 'text') { const { kind: _kind, ...fragment } = rest; return { kind: 'text', fragment }; }
  return rest.kind === 'table' ? { ...rest, rightToLeft: false } : rest;
});
const mirrored = (items: readonly WordItem[]) => items.map((item) => (item.kind === 'table' ? { ...item, ...mirrorTable(item) } : item));

/**
 * The header the writing opens with. On an Arabic paper a Word table's columns
 * were turned to run its way: read both ways, as « Nom et prénom » says it is
 * the pupil's where it comes first.
 */
function writtenHeader(blocks: readonly FreeBlock[]) {
  const items = itemsOf(blocks);
  // Asked for by the teacher, one that only looks like a header is taken too.
  const found = openingHeader(items) ?? wordHeaderOf(items);
  if (found) return found;
  const turned = wordHeaderOf(mirrored(items));
  return turned && { ...turned, items: mirrored(turned.items), cut: mirrored(turned.cut) };
}

/**
 * The school's header again. What opens the writing and looks like a header
 * goes aside, with what already is; a correction still says it is one. The
 * paper as it is now is read, so nothing typed since is lost.
 */
export function withSchoolHeader(paper: ExamPaper, newId: () => string): ExamPaper {
  const shown: ExamPaper = { ...paper, header: { ...paper.header, showLetterhead: true } };
  const blocks = writingAt(paper, null, null);
  const found = writtenHeader(blocks);
  const rest = (paper.freeBlocks ?? []).filter((block) => !blocks.includes(block));
  if (!found || (!hasWordContent(found.items) && !rest.length && !paper.parts.length)) return shown;
  const made = (items: readonly WordItem[], ids: (index: number) => string) => items.map((item, index): FreeBlock => {
    const at = { id: ids(index), ...TOP };
    if (item.kind === 'text') return { ...item.fragment, kind: 'text', ...at };
    if (item.kind !== 'table') return { ...item, ...at };
    const { rightToLeft: _direction, layout: _layout, ...table } = item;
    return { ...table, ...at };
  });
  const correction = paperCorrection(paper);
  const asked = askedIn(found.cut);
  const kept = [...(asked.length ? made([{ kind: 'text', fragment: { paragraphs: asked } }], newId) : []), ...made(found.items, (index) => blocks[blocks.length - found.items.length + index].id)];
  const next: ExamPaper = { ...shown, freeBlocks: [...kept, ...rest], wordHeader: [...(paper.wordHeader ?? []), ...made(found.cut, newId)] };
  if (!correction || paperCorrection(next)) return next;
  const [label] = made(underCorrectionLabel(itemsOf(kept), correction.label), newId);
  return { ...next, freeBlocks: [label, ...kept, ...rest] };
}

/** Whether the writing opens with what looks like a header of its own, that the school's could take the place of. */
export const hasOwnHeader = (paper: ExamPaper) => Boolean(writtenHeader(writingAt(paper, null, null)));

/** The lines of the header kept aside, to show. */
export const wordHeaderLines = ({ wordHeader }: ExamPaper) => (wordHeader ?? []).flatMap((block) => (block.kind === 'text' ? block.paragraphs
  : block.kind === 'table' ? block.rows.map((row) => row.join(' ')) : [])).map((line) => line.replace(/\s+/gu, ' ').trim()).filter(Boolean);
