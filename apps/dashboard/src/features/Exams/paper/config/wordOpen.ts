import { EXAM_PAPER_LIMITS, paperItemPictureCount, paperPictureCount, type ExamPaper, type ExamPaperLanguage, type FreeBlock, type FreeTableBlock, type FreeTextBlock } from '@sms/contracts';
import { opensInEditor } from '../adapter/opensInEditor';
import { paperCorrection, underCorrectionLabel, withoutAddedLabel, wordCorrection } from './correctionSheet';
import { type DocxGap, type DocxNote, type DocxPage } from './docxWriting';
import { clearedPaper, isPaperBlank } from './examPaperModel';
import { marksIn } from './examMarks';
import { editTable, mergeAt, mirrorTable } from './freeTable';
import { linesIn } from './headerTable';
import { writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { changePage, pageSetup, type PageFrame } from './paperPage';
import { fillDocxGaps, hasWordContent, placeBlocks, placeWordItems, withEachWriting, withWordPage, type WordItem } from './paperWordImport';
import { askedOf, headingParts, openingHeader, printedHeaderOf, wordScale, type Beside } from './wordHeader';
import { cellFormat, cellText, withCellWriting } from './tableWriting';
import { freeValue, replaceWriting, sliceWriting } from './writingFormat';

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
  /** What the file is marked out of, where it says so: the exam's own may be another. */
  scale: number | null;
};

const TOP = { partId: null, beforeQuestionId: null };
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

/**
 * The header's table with the mark that stood beside a question takes the
 * name (`id`) of the table it came from: that alone says where it goes back.
 * No other table kept aside has the name of one on the paper.
 */
const nameBeside = (aside: FreeBlock[], writing: readonly FreeBlock[], { own, cut }: Beside): FreeBlock[] => {
  const says = (item: WordItem | FreeBlock) => (item.kind === 'table' ? item.rows.flat().map((cell) => cell.trim()).sort().join('\n') : null);
  const from = writing.find((block) => says(block) === says(own)), last = aside.findLastIndex((block) => says(block) === says(cut));
  return from && last >= 0 ? aside.with(last, { ...aside[last], id: from.id }) : aside;
};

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
  const top = printed ?? openingHeader(word.items, paper.header.totalPoints);
  // The words of a page header no line of the paper can hold: kept with the header, never lost.
  const wordsIn = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const headed = new Set((heading?.items ?? []).flatMap(textsOf).flatMap(wordsIn));
  const unheld = word.notes.filter((note) => note.kind === 'header' && note.near !== base.header.page?.header && wordsIn(note.near).some((each) => !headed.has(each)));
  const running: WordItem[] = unheld.map(({ near }) => ({ kind: 'text', fragment: { paragraphs: [near] } }));
  const parts = headingParts(heading?.items ?? [], word.items, paper.header.totalPoints);
  const scale = printed ? null : wordScale(heading?.items ?? [], word.items, paper.header.totalPoints);

  const open = (replaced: boolean): WordOpened | { refused: 'empty' | 'tooLong' | 'unreadable' } => {
    const sure = replaced && top && hasWordContent(top.items) ? top : null;
    const cut = replaced ? [...parts.cut, ...running, ...(sure && !printed ? sure.cut : [])] : [];
    const taken: WordItem[] = replaced ? [...askedOf(cut), ...parts.items, ...(sure?.items ?? word.items)] : [...(heading?.items ?? []), ...running, ...word.items];
    const filled = (items: readonly WordItem[]) => fillDocxGaps(items, gaps);
    const shown: ExamPaper = { ...base, header: { ...base.header, showLetterhead: replaced || !(heading || top) } };
    const { items, notes: lost } = withinRoom(clearedPaper(base), filled(underCorrectionLabel(taken, correction)));
    if (!hasWordContent(items)) return { refused: 'empty' };
    const placed = placeWordItems(shown, items, isPaperBlank(paper) ? 'end' : 'replace', null, newId, null, undefined, word.frame);
    if (placed.outcome !== 'placed') return { refused: 'tooLong' };
    const blocks = cut.length ? asideBlocks(base, filled(cut), newId) : null;
    const beside = parts.beside ?? (sure && !printed && 'beside' in sure ? sure.beside : undefined);
    const [own, mark] = beside ? filled([beside.own, beside.cut]) : [];
    const next = blocks ? { ...placed.paper, wordHeader: beside ? nameBeside(blocks, writingAt(placed.paper, null, null), { own, cut: mark }) : blocks } : placed.paper;
    // No room to keep the file's header apart: it stays where it was written.
    if (cut.length && (!blocks || !writingRequestFits(next))) return open(false);
    if (!opensInEditor(next)) return { refused: 'unreadable' };
    const lines = (sure?.header ?? []).map(fold);
    const told = word.notes.filter((note) => note.kind !== 'answerKey' && note.kind !== 'headerLike' && !(note.kind === 'header')
      && !(note.kind === 'footer' && note.near === next.header.page?.footer) && !(note.kind === 'pageLayout' && next.header.page?.orientation === 'landscape')
      && !(fold(note.near) && lines.some((line) => line.includes(fold(note.near)))));
    return { paper: next, focus: opening(next) ?? placed.focus, header: next.header.showLetterhead === false ? 'original' : 'school', notes: [...told, ...lost], correction, scale };
  };
  return open(aside);
}

/**
 * The header kept aside without what it asks the pupils: that is on their
 * copy, as the teacher has left it there since. A row with nothing else in it goes.
 */
function withoutAsked(blocks: readonly FreeBlock[], asked: readonly string[]): FreeBlock[] {
  const changed = withEachWriting(itemsOf(blocks), (block) => {
    let at = 0;
    const found = freeValue(block).split(/(?<=[\n\u2028])/u).map((line) => ({ start: at, end: at += line.length, said: linesIn(line)[0]?.trim() })).filter(({ said }) => said !== undefined && asked.includes(said));
    return found.reverse().reduce((next, { start, end }) => {
      const length = freeValue(next).length;
      // The last line goes with the break before it.
      return replaceWriting(next, end === length && start ? { start: start - 1, end } : { start, end }, '');
    }, block);
  });
  return blocks.flatMap((block, index): FreeBlock[] => {
    const item = changed[index];
    if (item.kind === 'text') return block.kind !== 'text' || hasWordContent([item]) || !hasWordContent(itemsOf([block])) ? [{ ...block, ...item.fragment } as FreeBlock] : [];
    if (item.kind !== 'table' || block.kind !== 'table') return [block];
    const { rightToLeft: _direction, layout: _layout, ...rows } = item;
    const emptied = rows.rows.flatMap((cells, row) => (cells.join('').trim() || !block.rows[row].join('').trim() || rows.pictures?.some((picture) => picture.row === row) ? [] : [row]));
    const table: FreeBlock = { ...block, ...rows };
    return emptied.length === rows.rows.length ? [] : [emptied.reduceRight((next, row) => editTable(next, { id: next.id, row, column: 0 }, 'deleteRow'), table)];
  });
}

/**
 * The mark of the whole exam, kept aside in rows of its own because it stood
 * beside the first thing asked, put back there: in its cell, with the column
 * that went with it. Only in the table it came from, which has its name
 * (`nameBeside`); left in the header where that is gone, or the teacher has
 * written in that cell or changed the columns since.
 */
function markBeside(header: readonly FreeBlock[], writing: readonly FreeBlock[]): { header: readonly FreeBlock[]; table: FreeTableBlock | null } {
  const at = header.findIndex(({ id }) => writing.some((block) => block.id === id));
  const last = header[at], table = writing.find((block) => block.id === last?.id);
  const left = { header, table: null };
  if (last?.kind !== 'table' || table?.kind !== 'table') return left;
  const filled = (row: number) => last.rows[row].flatMap((words, column) => (words.trim() ? [{ row, column }] : []));
  // « Note » may stand over its « …… / 20 ».
  const count = [2, 1].find((rows) => rows <= last.rows.length && marksIn([{ ...last, rows: last.rows.slice(-rows) }])[0]?.cells.length === last.rows.slice(-rows).flat().filter((words) => words.trim()).length);
  if (!count) return left;
  const from = last.rows.length - count;
  const cells = Array.from({ length: count }, (_, index) => filled(from + index)).flat();
  const gone = last.align.length - table.align.length;
  const columns = [...new Set(cells.map(({ column }) => column))].sort((one, other) => one - other);
  if (table.rows.length < count || (gone !== 0 && gone !== columns.length)) return left;
  const wider = gone === 0 ? table : columns.reduce((next, column) => (column ? editTable(next, { id: next.id, row: 0, column: column - 1 }, 'column')
    : mirrorTable(editTable(mirrorTable(next), { id: next.id, row: 0, column: next.align.length - 1 }, 'column'))), table);
  if (wider.align.length !== last.align.length || cells.some(({ row, column }) => wider.rows[row - from][column].trim() || mergeAt(wider, row - from, column))) return left;
  const sized = gone && last.widths ? { ...wider, widths: last.widths } : wider;
  const marked = cells.reduce((next, { row, column }) => withCellWriting(next, { row: row - from, column }, cellText({ id: last.id, ...TOP }, last.rows[row][column], cellFormat(last, { row, column }))), sized);
  const over = from ? [Array.from({ length: count }).reduce<FreeTableBlock>((next) => editTable(next, { id: next.id, row: from, column: 0 }, 'deleteRow'), last)] : [];
  return { header: [...header.slice(0, at), ...over, ...header.slice(at + 1)], table: marked };
}

/** How writing looks, in one order whoever wrote it down. */
const looks = ({ runs = [], layout = [] }: Pick<FreeTextBlock, 'runs' | 'layout'>) => JSON.stringify([runs, layout].map((all) => all.map((each) => Object.entries(each).sort(([one], [other]) => (one < other ? -1 : 1)))));

/**
 * The file's header put back at the top, in place of the school's. What it
 * asks the pupils is asked once: in the header again when their copy still
 * has it as it was, else where and as the teacher left it. Null when there is
 * no header, or no room left for it.
 */
export function withOriginalHeader(paper: ExamPaper, newId: () => string): ExamPaper | null {
  const { wordHeader, ...rest } = paper;
  if (!wordHeader?.length) return null;
  const top = writingAt(rest, null, null)[0];
  const label = withoutAddedLabel(top, wordHeader);
  const unlabelled = label ? label.block : top;
  const [asked] = askedOf(itemsOf(wordHeader));
  const said = asked?.kind === 'text' ? asked.fragment : null;
  const end = said ? freeValue(said).length : 0;
  // Its words as they were and looking as they did there: any other is the teacher's.
  const untouched = said !== null && unlabelled?.kind === 'text' && said.paragraphs.every((line, index) => unlabelled.paragraphs[index] === line)
    && looks(sliceWriting(unlabelled, 0, end)) === looks(said);
  const bare = !untouched ? unlabelled
    : unlabelled.paragraphs.length > said.paragraphs.length ? sliceWriting(unlabelled, end + 1, freeValue(unlabelled).length) : null;
  const kept = said && !untouched ? withoutAsked(wordHeader, said.paragraphs.flatMap(linesIn).map((line) => line.trim())) : wordHeader;
  const { header, table } = markBeside(kept, writingAt(rest, null, null));
  const base: ExamPaper = { ...rest, header: { ...rest.header, showLetterhead: false },
    ...(bare !== top && { freeBlocks: rest.freeBlocks!.flatMap((block) => (block !== top ? [block] : bare ? [bare] : [])) }) };
  if (table) base.freeBlocks = base.freeBlocks!.map((block) => (block.id === table.id ? table : block));
  const first = writingAt(base, null, null)[0];
  const placed = placeBlocks(base, header.map((block) => ({ ...block, ...TOP, id: newId() })), TOP,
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

/**
 * The school's header again. The header the writing opens with, found as in a
 * file just opened, goes aside; a correction still says it is one. The paper as
 * it is now is read, so nothing typed since is lost.
 */
export function withSchoolHeader(paper: ExamPaper, newId: () => string): ExamPaper {
  const shown: ExamPaper = { ...paper, header: { ...paper.header, showLetterhead: true } };
  const blocks = writingAt(paper, null, null);
  const found = hasOwnHeader(paper) ? openingHeader(itemsOf(blocks), paper.header.totalPoints) : null;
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
  const kept = [...made(askedOf(found.cut), newId), ...made(found.items, (index) => blocks[blocks.length - found.items.length + index].id)];
  const cut = made(found.cut, newId), at = found.beside ? found.items.indexOf(found.beside.own) : -1;
  // Its mark stood beside a question: it says whose table that is, to go back there.
  const aside = at >= 0 ? cut.with(found.cut.indexOf(found.beside!.cut), { ...cut[found.cut.indexOf(found.beside!.cut)], id: blocks[blocks.length - found.items.length + at].id }) : cut;
  const next: ExamPaper = { ...shown, freeBlocks: [...kept, ...rest], wordHeader: aside };
  if (!correction || paperCorrection(next)) return next;
  const [label] = made(underCorrectionLabel(itemsOf(kept), correction.label), newId);
  return { ...next, freeBlocks: [label, ...kept, ...rest] };
}

/**
 * Whether the writing opens with a header of its own, that the school's could
 * take the place of. Once one is kept aside, what is under it is the exam's.
 */
export const hasOwnHeader = (paper: ExamPaper) => !paper.wordHeader?.length && openingHeader(itemsOf(writingAt(paper, null, null)), paper.header.totalPoints) !== null;

/** The lines of the header kept aside, to show. */
export const wordHeaderLines = ({ wordHeader }: ExamPaper) => (wordHeader ?? []).flatMap((block) => (block.kind === 'text' ? block.paragraphs
  : block.kind === 'table' ? block.rows.map((row) => row.join(' ')) : [])).map((line) => line.replace(/\s+/gu, ' ').trim()).filter(Boolean);
