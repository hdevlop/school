import { EXAM_PAPER_LIMITS, paperItemPictureCount, paperPictureCount, type ExamPaper, type ExamPaperLanguage, type FreeBlock } from '@sms/contracts';
import { opensInEditor } from '../adapter/opensInEditor';
import { paperCorrection, underCorrectionLabel, withoutAddedLabel, wordCorrection } from './correctionSheet';
import type { DocxGap, DocxNote, DocxPage } from './docxWriting';
import { clearedPaper, isPaperBlank } from './examPaperModel';
import { mirrorTable } from './freeTable';
import { asksPupils, isHeaderLine, mayBeTitle } from './headerLines';
import { writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { changePage, pageSetup, type PageFrame } from './paperPage';
import { fillDocxGaps, hasWordContent, placeBlocks, placeWordItems, withWordPage, wordHeaderOf, type WordItem } from './paperWordImport';

/**
 * A Word file opened as Word opens it: its writing on the paper at once, with
 * nothing to choose. The school's header takes the place of the file's, which
 * is kept aside with the paper (`wordHeader`) for the teacher to put back; a
 * top that only may be a header stays as it is written.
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
  /** `school`: the school's header alone; `unsure`: what opens the file may be a header, and stays under it; `original`: the file's own alone, where it cannot be kept aside. */
  header: 'school' | 'unsure' | 'original';
  /** What the paper holds otherwise than the file, to tell. */
  notes: DocxNote[];
  /** What the file says it is when it is a correction. */
  correction: string | null;
};

const TOP = { partId: null, beforeQuestionId: null };
const INSTITUTION = /(royaume du maroc|minist[eè]re|acad[ée]mie|direction provinciale|délégation|[ée]cole|groupe scolaire|[ée]tablissement|coll[eè]ge|lyc[ée]e|institution|المملكة|وزارة|الأكاديمية|المديرية|مدرسة|مؤسسة|مجموعة مدارس|ثانوية|إعدادية)/iu;
const PUPIL = /(?<!\p{L})(nom|pr[ée]nom)s?(?!\p{L})|ال[اإ]سم|اسم التلميذ|النسب|رقم الامتحان/iu;
const ABOUT = /(?<!\p{L})(classe|niveau|ann[ée]e scolaire|mati[eè]re|date|dur[ée]e|note|semestre|coefficient)(?!\p{L})|القسم|المستوى|السنة الدراسية|المادة|التاريخ|المدة|مدة الإنجاز|النقطة|الأسدس|الدورة|المعامل/iu;
/** What the pupils do is never a header, whatever stands beside it. */
const ASKED = /(?<!\p{L})(exercice|activit[ée]|consigne|question)s?(?!\p{L})|(?<!\p{L})(التمرين|تمرين|نشاط|السؤال|الأسئلة|تعليمات)(?!\p{L})|^\s*\d+\s*[).]\s*\p{L}/imu;

/**
 * Whether what opens a file is surely the school's header: at least two of
 * what one holds (the institution, the pupil, the class and the exam, a
 * logo), or the pupil's name alone, and no line that could be anything else.
 * A table may have its title beside its fields; a line of text is fields.
 */
export function isSchoolHeader(cut: readonly WordItem[]): boolean {
  const lines = cut.flatMap(textsOf).flatMap((text) => text.split('\n'));
  const words = lines.join('\n');
  const named = (line: string) => !/\p{L}/u.test(line) || isHeaderLine(line);
  if (ASKED.test(words) || !cut.every((item) => {
    const own = textsOf(item).flatMap((text) => text.split('\n')).filter((line) => /\p{L}/u.test(line));
    return item.kind === 'table' ? own.every((line) => named(line) || mayBeTitle(line)) && (!own.length || own.some(named)) : own.every(named);
  })) return false;
  const pictured = cut.some((item) => item.kind === 'image' || (item.kind === 'table' && item.pictures?.length));
  const pupil = PUPIL.test(words);
  const found = [INSTITUTION.test(words), pupil, ABOUT.test(words), pictured].filter(Boolean).length;
  return found >= 2 || (pupil && lines.filter((line) => line.trim()).every((line) => PUPIL.test(line)));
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
  const top = wordHeaderOf(word.items, word.headerSignature);
  // The words of a page header no line of the paper can hold: kept with the header, never lost.
  const wordsIn = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const headed = new Set((heading?.items ?? []).flatMap(textsOf).flatMap(wordsIn));
  const unheld = word.notes.filter((note) => note.kind === 'header' && note.near !== base.header.page?.header && wordsIn(note.near).some((each) => !headed.has(each)));
  const running: WordItem[] = unheld.map(({ near }) => ({ kind: 'text', fragment: { paragraphs: [near] } }));
  // Word's own page header, over the writing: one that asks something of the pupils stays on their copy.
  const over = [...(heading?.items ?? []), ...running];
  const asked = over.flatMap(textsOf).some(asksPupils);

  const open = (replaced: boolean): WordOpened | { refused: 'empty' | 'tooLong' | 'unreadable' } => {
    const sure = replaced && top && hasWordContent(top.items) && (top.printed || isSchoolHeader(top.cut)) ? top : null;
    const cut = replaced ? [...(asked ? [] : over), ...(sure && !sure.printed ? sure.cut : [])] : [];
    const taken = replaced ? [...(asked ? over : []), ...(sure?.items ?? word.items)] : [...over, ...word.items];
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
    return { paper: next, focus: opening(next) ?? placed.focus, header: next.header.showLetterhead === false ? 'original' : asked || (top && !sure) ? 'unsure' : 'school', notes: [...told, ...lost], correction };
  };
  return open(aside);
}

/** The file's header put back at the top, in place of the school's. Null when there is none, or no room left for it. */
export function withOriginalHeader(paper: ExamPaper, newId: () => string): ExamPaper | null {
  const { wordHeader, ...rest } = paper;
  if (!wordHeader?.length) return null;
  const top = writingAt(rest, null, null)[0];
  const said = withoutAddedLabel(top, wordHeader);
  const base: ExamPaper = { ...rest, header: { ...rest.header, showLetterhead: false },
    ...(said && { freeBlocks: rest.freeBlocks!.flatMap((block) => (block !== top ? [block] : said.block ? [said.block] : [])) }) };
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
  const found = wordHeaderOf(items);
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
  const kept = made(found.items, (index) => blocks[blocks.length - found.items.length + index].id);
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
