import {
  EXAM_PAPER_POINT_STEP, EXAM_PAPER_LIMITS, examPaperShowsPoints, freeImageMaxWidth,
  type ExamPaper, type ExamPaperPart, type ExamPaperQuestion, type FreeBlock, type FreeTableBlock, type FreeTextBlock,
} from '@sms/contracts';
import { createPart, hasBlank, newPaperId, questionCount, spreadPoints, withoutSub } from './examPaperModel';
import { correctionLabel } from './correctionSheet';
import { cellPictures, editTable, mergeAt } from './freeTable';
import { withoutOnce } from './paperFreeText';
import { exerciseNamed, exerciseNumber, isHeadingLine, namedNumber } from './exerciseNames';
import { CLOSING } from './paperImportMerge';
import { paperImageCount } from './paperImage';
import { pageSetup } from './paperPage';
import { paperUnits, spanFits } from './paperSpan';
import { cellWriting } from './tableWriting';
import { freeValue, joinWriting, paragraphStyle, sliceWriting } from './writingFormat';
import { ANSWER_LINE, CHECKBOX, choicesOnLine, convertSource, CORRECT_MARK, filledTabs, leadingNumber, letterMark, onlyOperations, proposeQuestion, readSource, SUB_LETTER, SUB_LETTERS, type ConvertNote, type ConvertProposal, type ConvertType } from './writingQuestion';
import { writtenPoints } from './writtenPoints';
import { writtenTight } from './writtenTight';

/**
 * A whole paper's writing read for its exercises and questions, without AI
 * and on this device: « Exercice 1 (5 pts) » becomes a part, « 1) » a
 * question, « a) » a sub-question. It only proposes: the teacher ticks what
 * is right, and nothing changes until then.
 *
 * Nothing is lost. A question is made as the teacher would make it from a
 * selection (`writingQuestion`), and what is not recognised stays on the
 * paper as written: the words before the first number, tables, pictures,
 * answer areas and whatever follows them.
 */

export type WrittenExercise = {
  kind: 'exercise';
  key: string;
  blockId: string;
  /** Its heading's characters in the block, end excluded. */
  start: number;
  end: number;
  title: string;
  /** The marks written beside it. */
  planned?: number;
  /** It names itself (« Exercice 2 », « II- »); otherwise only a title over numbered questions. */
  sure: boolean;
  pageBreak: boolean;
  /** The colour behind it and the lines round it, which its part's title keeps. */
  box?: ExamPaperPart['titleBox'];
};

export type WrittenQuestion = {
  kind: 'question';
  key: string;
  exercise: string | null;
  /** The question it is a sub-question of. */
  head: string | null;
  blockId: string;
  start: number;
  /** Where its instruction ends, then where its words do: up to the first table, picture or answer area. */
  firstEnd: number;
  end: number;
  /** « 2) », as written; empty when it had no number. */
  label: string;
  /** Its instruction, to recognise it by. */
  words: string;
  type: ConvertType;
  /** Whether it takes all its words, or its instruction alone: what follows stays on the paper under it. */
  whole: boolean;
  points: number;
  /** Read beside it, its share of its exercise's, or a new question's usual one: to check, as is a share quarter points cannot give exactly. */
  pointsFrom: 'written' | 'shared' | 'uneven' | 'usual';
  /** The marks written beside it, if any. */
  written?: number;
  /** It stands between a question the paper has and its sub-questions: it becomes one of them. */
  inside?: true;
  /** It is a whole exercise, under its own heading (« Exercice 1 : Je complète »): what it asks, without the exercise's name. */
  named?: string;
  /** Its first line begins a page. */
  pageBreak?: true;
};
export type WrittenItem = WrittenExercise | WrittenQuestion;

export type WrittenReading = {
  /** The paper read: its neighbouring texts joined and, when asked, the exercises out of their frames. */
  paper: ExamPaper;
  items: WrittenItem[];
  /** Two exercises or more each number their questions from 1. */
  restarts: boolean;
  /** Marks are written on a paper that does not print any: taken out of the words, they would no longer show. */
  hiddenPoints: boolean;
};

/** What the teacher keeps of an item. A new object each time it changes: what it makes is kept with it. */
export type WrittenChoice = {
  on: boolean;
  type: ConvertType;
  whole: boolean;
  /** Those proposed follow what is ticked (`writtenScores`); any others are the teacher's. */
  points: number;
  /** The teacher gave these points, even if they are those proposed. */
  typed?: boolean;
};
export type WrittenChoices = Record<string, WrittenChoice>;

// ---------------------------------------------------------------------------
// What a line is
// ---------------------------------------------------------------------------

/** An exercise's own title, not a sentence; and a reading text, not a question. */
const TITLE_LENGTH = 80;
const PROSE_WORDS = 60;
const DIGIT = '[0-9٠-٩]';
const WORD = '(?:exercices?|exercises?|ejercicios?|parties?|part|parte|probl[eè]me|problem|problema|situation|situaci[oó]n|activit[eé]|activity|actividad|(?:ال)?(?:تمرين|جزء|وضعيه|وضعية|نشاط|مكون|مساله|مسالة))';
const ARABIC_ORDINAL = '(?:ال)?(?:اولى|اول|ثانيه|ثانية|ثاني|ثالثه|ثالثة|ثالث|رابعه|رابعة|رابع|خامسه|خامسة|خامس|سادسه|سادسة|سادس|سابعه|سابعة|سابع|ثامنه|ثامنة|ثامن)';
const FRENCH_ORDINAL = '(?:1\\s*(?:er|[eè]re)|[2-9]\\s*(?:e|[eè]me)|premi(?:er|[eè]re)|deuxi[eè]me|second[e]?|troisi[eè]me|quatri[eè]me|cinqui[eè]me|sixi[eè]me)';
const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';
/** « Exercice 1 », « Partie II », « التمرين الأول », « Première partie ». */
const NUMBERED_EXERCISE = new RegExp(`^\\s*(?:${WORD}\\s*(?:(?:n[°º]|رقم)\\s*)?(${DIGIT}{1,2}|[IVX]{1,4}|[A-H]|${ARABIC_ORDINAL})|${FRENCH_ORDINAL}\\s+${WORD})${NOT_IN_WORD}`, 'iu');
const BARE_EXERCISE = new RegExp(`^\\s*${WORD}${NOT_IN_WORD}`, 'iu');
/** « Problème : Titrit a 275 dh » is a question, not a title. */
const PROBLEM = /^\s*(?:probl[eè]me|problem|problema|(?:ال)?مسال[ةه])\s*[:：]\s*(?=\S)/iu;
const ROMAN = /^\s*([IVX]{1,4})\s*[-–).:/]\s*(?=\p{L})/u;
const ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const ARABIC_SECTION = /^\s*(اولا|ثانيا|ثالثا|رابعا|خامسا|سادسا)\s*[-–).:/]\s*(?=\p{L})/u;
const ARABIC_SECTIONS = ['اولا', 'ثانيا', 'ثالثا', 'رابعا', 'خامسا', 'سادسا'];
const SEPARATOR = /^[\s:：.\-–—]+/u;
const DASH = /^\s*[—–-]/u;

/** Arabic letters written several ways read as one, vowels left out; `at` gives each character's place in the text. */
function fold(text: string) {
  let folded = '';
  const at: number[] = [];
  for (let index = 0; index < text.length; index++) {
    if (/[\u064b-\u0652\u0670]/u.test(text[index])) continue;
    folded += /[أإآٱ]/u.test(text[index]) ? 'ا' : text[index];
    at.push(index);
  }
  at.push(text.length);
  return { folded, at };
}

/** Words that ask for something: what follows « Exercice 1 — » is then its instruction, and « a) » a question rather than an answer. */
const ASKS_LATIN = new RegExp(`^\\s*(?:(?:je|tu|on)\\s|j['’]|(?:qu(?:e|el|elle|els|elles|i|oi|and)|qu['’]\\S+|combien|pourquoi|comment|où|est-ce|lis|dis|mets|mettez)${NOT_IN_WORD}|(?:`
  + 'calcul|pos(?:e|er|ez)\\b|écri|ecri|trouv|cit(?:e|er|ez)\\b|donn|expliqu|compl[eè]t|rel[eè]v|conjugu|trac(?:e|er|ez)\\b|constru|compar|justifi|déduis|montr|résou|simplifi|développ|factoris|coch|reli(?:e|er|ez)\\b|entour|soulign|class(?:e|er|ez)\\b|rang(?:e|er|ez)\\b|ordonn|répon|observ|compt(?:e|er|ez)\\b|décompos|encadr|transform|rédig|nomm|indiqu|précis|détermin|choisi|barr(?:e|er|ez)\\b|colori|dessin|plac(?:e|er|ez)\\b|mesur|analys|identifi|associ|recopi|remplac|convert|effectu|vérifi|défini|tradui|sépar'
  + '))', 'iu');
const ASKS_ARABIC = /^\s*(?:(?:ما|ماذا|لماذا|كيف|متى|اين|من|هل|كم|اي|بم|بماذا|هات|ضع|صل|اجب|اجيب)(?!\p{L})|(?:ا)?(?:كتب|حسب|نجز|ضع|تمم|كمل|ملا|صل|لون|رتب|صنف|حول|عين|حدد|ستخرج|ذكر|بين|علل|فسر|شرح|قارن|رسم|نشئ|قرا|لاحظ|ختر|ختار|حيط|شطب|شكل|عرب|ركب|صرف|عبر|عط|ربط|جزئ|قيس|برر|ستنتج|وضح))/u;
export const asks = (text: string) => ASKS_LATIN.test(text) || ASKS_ARABIC.test(fold(text).folded);

type ExerciseMark = { kind: 'exercise'; sure: true; labelEnd: number };
type NumberMark = { kind: 'number'; value: number; style: string; label: string; labelEnd: number };
type Mark = ExerciseMark | NumberMark | { kind: 'problem' } | { kind: 'closing' };

/** One paragraph of the writing, where it stands in its block. */
type Row = { block: FreeTextBlock; index: number; start: number; end: number; text: string; mark: Mark | null; pageBreak: boolean; /** Dots drawn by a tab run to its end: room to answer in. */ filled: boolean };
type Entry = Row | 'object';
const isRow = (entry: Entry): entry is Row => entry !== 'object';
const blankRow = (row: Row) => !row.text.trim() && !row.filled;
/** A line of dots and nothing else, typed or drawn. */
const answerRow = (row: Row) => ANSWER_LINE.test(row.text) || (row.filled && !row.text.trim());
/** Whether the dots a tab draws run to the end of this line. */
const filledToEnd = (block: FreeTextBlock, index: number) => { const last = filledTabs(block, index).at(-1); return last !== undefined && !block.paragraphs[index].slice(last + 1).trim(); };

function exerciseLabel(text: string): number | null {
  const { folded, at } = fold(text);
  const numbered = NUMBERED_EXERCISE.exec(folded);
  // « Partie a… » is a sentence: a letter or a Roman number names an exercise in capitals only.
  if (numbered && !(numbered[1] && /^[a-z]+$/u.test(numbered[1]))) return at[numbered[0].length];
  const bare = BARE_EXERCISE.exec(folded);
  if (!bare) return null;
  const points = writtenPoints(text);
  const rest = points ? text.slice(at[bare[0].length], points.start) + text.slice(points.end) : text.slice(at[bare[0].length]);
  return /^[\s:：.\-–—]*$/u.test(rest) ? at[bare[0].length] : null;
}
/** A section's numeral, « II- » or « ثانيا : »: its rank and the characters it takes. */
function sectionLabel(text: string) {
  const { folded, at } = fold(text);
  const roman = ROMAN.exec(folded);
  if (roman) return { system: 'roman', rank: ROMANS.indexOf(roman[1]) + 1, labelEnd: at[roman[0].length] };
  const arabic = ARABIC_SECTION.exec(folded);
  return arabic && { system: 'arabic', rank: ARABIC_SECTIONS.indexOf(arabic[1]) + 1, labelEnd: at[arabic[0].length] };
}

function rowsOf(block: FreeTextBlock): Row[] {
  const rows: Row[] = [];
  let start = 0;
  let listed = 0;
  for (const [index, paragraph] of freeValue(block).split('\n').entries()) {
    const { list, pageBreak } = paragraphStyle(block, index);
    listed = list === 'number' ? listed + 1 : 0;
    let mark: Mark | null = null;
    const labelEnd = paragraph.trim() ? exerciseLabel(paragraph) : null;
    const number = leadingNumber(paragraph);
    if (labelEnd !== null) mark = { kind: 'exercise', sure: true, labelEnd };
    else if (CLOSING.test(paragraph)) mark = { kind: 'closing' };
    else if (number) mark = { kind: 'number', value: number.value, style: number.style, label: number.text.trim(), labelEnd: number.text.length };
    // Word's own numbering: the number is drawn, not written.
    else if (listed && paragraph.trim()) mark = { kind: 'number', value: listed, style: 'list', label: `${listed}.`, labelEnd: 0 };
    else if (PROBLEM.test(fold(paragraph).folded)) mark = { kind: 'problem' };
    rows.push({ block, index, start, end: start + paragraph.length, text: paragraph, mark, pageBreak: Boolean(pageBreak), filled: filledToEnd(block, index) });
    start += paragraph.length + 1;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// The paper as it is read
// ---------------------------------------------------------------------------

/** Neighbouring texts as one: an exercise may run from one into the next. */
export function joinedTexts(paper: ExamPaper): ExamPaper {
  const blocks: FreeBlock[] = [];
  const last = new Map<string, number>();
  for (const block of paper.freeBlocks ?? []) {
    const gap = JSON.stringify([block.partId, block.beforeQuestionId]);
    const index = last.get(gap);
    const before = index === undefined ? undefined : blocks[index];
    if (block.kind === 'text' && before?.kind === 'text') blocks[index!] = joinWriting(before, block);
    else last.set(gap, blocks.push(block) - 1);
  }
  return blocks.length === (paper.freeBlocks?.length ?? 0) ? paper : { ...paper, freeBlocks: blocks };
}

/** A row of words alone, one cell as wide as the table. */
function wideRow(table: FreeTableBlock, row: number) {
  const merge = mergeAt(table, row, 0);
  const alone = table.align.length === 1 ? !merge : merge?.rows === 1 && merge.columns === table.align.length;
  return alone && Boolean(table.rows[row][0].trim()) && !cellPictures(table, { row, column: 0 }).length;
}
/** A table that frames an exercise: its first row, one cell wide, is the exercise's title. */
const framesExercise = (table: FreeTableBlock) => wideRow(table, 0) && exerciseLabel(table.rows[0][0].split('\n')[0]) !== null;
/** How many of the paper's tables only frame an exercise. */
export const framedExercises = (paper: ExamPaper) => (paper.freeBlocks ?? []).filter((block) => block.kind === 'table' && framesExercise(block)).length;

/** A cell's words as paragraphs of the paper, centred where their column was. */
function cellParagraphs(table: FreeTableBlock, row: number): FreeTextBlock {
  const text = { ...cellWriting(table, { row, column: 0 }), id: newPaperId() };
  if (table.align[0] !== 'center') return text;
  const layout = text.paragraphs.map((_, index) => ({ index, align: 'center' as const, ...paragraphStyle(text, index) }));
  return { ...text, layout };
}

const firstLine = (words: string) => words.split('\n').find((line) => line.trim()) ?? '';
/** Whether a cell's words begin with a question: its letter or its number, or what it asks. */
const asked = (words: string) => { const line = firstLine(words); return Boolean(letterMark(line) ?? leadingNumber(line)) || asks(line); };
/** Whether its number or its letter follows others: « 2) », « b) ». */
function goesOn(words: string) {
  const line = firstLine(words);
  const letter = letterMark(line)?.letter.toLowerCase();
  return letter !== undefined ? !['a', 'ا', 'أ'].includes(letter) : (leadingNumber(line)?.value ?? 1) > 1;
}

/**
 * A frame of one column holds nothing beside anything: its words are writing,
 * each picture stands between them as it did. Null when a cell has several
 * pictures side by side, or one this shape could not print alone at its size.
 */
function stacked(table: FreeTableBlock, textWidth: number): FreeBlock[] | null {
  if (table.align.length !== 1 || !table.pictures?.length) return null;
  const blocks: FreeBlock[] = [];
  for (const [row, [words]] of table.rows.entries()) {
    const pictures = cellPictures(table, { row, column: 0 });
    if (pictures.length > 1) return null;
    const text = words.trim() ? [cellParagraphs(table, row)] : [];
    const image = pictures.map(({ src, width, ratio, align, below }) => ({
      below, block: { id: newPaperId(), kind: 'image' as const, partId: table.partId, beforeQuestionId: table.beforeQuestionId, src, ratio, align: align ?? table.align[0], width: Math.round((width * 100) / textWidth) },
    }))[0];
    if (image && (image.block.width < EXAM_PAPER_LIMITS.imageWidthMin || image.block.width > freeImageMaxWidth(image.block.ratio))) return null;
    const found: FreeBlock[] = !image ? text : image.below ? [...text, image.block] : [image.block, ...text];
    for (const block of found) {
      const before = blocks.at(-1);
      if (block.kind === 'text' && before?.kind === 'text') blocks[blocks.length - 1] = joinWriting(before, block);
      else blocks.push(block);
    }
  }
  return blocks;
}

/** The exercises out of their frames: the title and the words under it as writing, a table inside as a table of its own. */
function unframed(paper: ExamPaper): ExamPaper {
  const { textWidth } = pageSetup(paper.header);
  let room = EXAM_PAPER_LIMITS.images - paperImageCount(paper);
  const freeBlocks = (paper.freeBlocks ?? []).flatMap((block): FreeBlock[] => {
    if (block.kind !== 'table' || !framesExercise(block)) return [block];
    const loose = (block.pictures?.length ?? 0) <= room ? stacked(block, textWidth) : null;
    if (loose) { room -= block.pictures!.length; return loose; }
    const alone = block.align.length === 1 && !block.pictures?.length;
    let text = cellParagraphs(block, 0);
    let wide = 1;
    while (wide < block.rows.length && (alone || wideRow(block, wide))) { text = joinWriting(text, cellParagraphs(block, wide)); wide += 1; }
    if (wide === block.rows.length) return [text];
    // Its questions under a picture or a table of its own come out too; a last row that asks nothing is that table's.
    let last = block.rows.length;
    while (last > wide && wideRow(block, last - 1)) last -= 1;
    while (last < block.rows.length && !asked(block.rows[last][0])) last += 1;
    // « 2) » alone, its « 1) » beside a picture: they stay together, as written.
    if (last < block.rows.length && goesOn(block.rows[last][0])) last = block.rows.length;
    const under = Array.from({ length: block.rows.length - last }, (_, index) => cellParagraphs(block, last + index));
    let rest = block;
    for (let row = block.rows.length - 1; row >= last; row--) rest = editTable(rest, { id: block.id, row, column: 0 }, 'deleteRow');
    for (let row = 0; row < wide; row++) rest = editTable(rest, { id: block.id, row: 0, column: 0 }, 'deleteRow');
    return [text, { ...rest, header: false }, ...(under.length ? [under.reduce(joinWriting)] : [])];
  });
  return { ...paper, freeBlocks };
}

// ---------------------------------------------------------------------------
// Its questions
// ---------------------------------------------------------------------------

type Draft = Omit<WrittenQuestion, 'points' | 'pointsFrom'>;
type Region = { exercise: WrittenExercise | null; heading: Row | null; entries: Entry[] };

/** The lines that begin a question, in order: a numbering that goes on, not the numbers a question has inside it. */
function questionRows(entries: Entry[], lastNumber: number) {
  const found: Row[] = [];
  let style: string | null = null;
  let last = lastNumber;
  const inner = { style: '', last: 0 };
  const rows = entries.filter(isRow);
  rows.forEach((row, at) => {
    const { mark } = row;
    if (mark?.kind === 'problem') { found.push(row); return; }
    // « 1) 245 + 378 = »: an operation's number, not a question's.
    if (mark?.kind !== 'number' || mark.value < 1 || onlyOperations(row.text)) return;
    const follows = () => rows.slice(at + 1).some((next) => next.mark?.kind === 'number' && next.mark.style === mark.style && next.mark.value === mark.value + 1);
    const accepted = style === null ? mark.value === 1 || mark.value === last + 1 || asks(row.text.slice(mark.labelEnd)) || follows()
      : mark.style === style ? mark.value <= last + 2
      : mark.value === last + 1 && !(inner.style === mark.style && inner.last === mark.value - 1);
    if (!accepted) { inner.style = mark.style; inner.last = mark.value; return; }
    style ??= mark.style;
    last = mark.value;
    found.push(row);
  });
  return { rows: found, last };
}

type Lettered = { row: Row; at: number; label: string; texts: string[] };
/** The lettered lines among these, from a) or A) on: answers to choose from, or sub-questions. */
function letteredRows(entries: Entry[]): { kind: 'none' | 'answers' | 'questions'; rows: Lettered[] } {
  let letters: readonly string[] | null = null;
  let capitals = false;
  const found: Lettered[] = [];
  let count = 0;
  entries.forEach((entry, at) => {
    if (!isRow(entry)) return;
    const mark = letterMark(entry.text);
    if (!mark) return;
    const letter = mark.letter === 'ا' ? 'أ' : mark.letter.toLowerCase();
    const capital = letter !== mark.letter && mark.letter !== 'ا';
    if (!letters) {
      letters = SUB_LETTERS.find((alphabet) => alphabet[0] === letter) ?? null;
      capitals = capital;
    }
    // « a) b) » under « A) » are its own, not the letter after it.
    if (capital !== capitals || letters?.[count] !== letter) return;
    const texts = choicesOnLine(entry.text);
    count += texts.length;
    found.push({ row: entry, at, label: mark.text.trim(), texts });
  });
  if (count < 2) return { kind: 'none', rows: [] };
  const answers = found.flatMap(({ texts }) => texts.map((text) => text.replace(/^\s*\S+?\s*[).\-–]\s*/u, '').trim()));
  const apart = found.every(({ at }, index) => !index || entries.slice(found[index - 1].at + 1, at).every((entry) => isRow(entry) && blankRow(entry)));
  // Marks beside a letter make it a question, unless one of them is marked « * » as the right answer.
  const unmarked = answers.map((text) => { const points = writtenPoints(text); return points ? text.slice(0, points.start) + text.slice(points.end) : text; });
  const starred = unmarked.some((text) => CORRECT_MARK.test(text));
  const short = answers.every((text, index) => text.length <= 120 && (starred || text === unmarked[index]) && !hasBlank(text) && !/[?؟:]\s*$/u.test(text) && !asks(text));
  if (apart && short) return { kind: answers.some((text) => onlyOperations(text)) ? 'none' : 'answers', rows: found };
  if (answers.every((text) => onlyOperations(text))) return { kind: 'none', rows: [] };
  // Answers on one line are never questions of their own.
  return found.some(({ texts }) => texts.length > 1) ? { kind: 'none', rows: [] } : { kind: 'questions', rows: found };
}

/** Colours a question would lose; the dark grey many files write in is the paper's black. */
const dark = (color: string) => [0, 2, 4].every((at) => parseInt(color.slice(at, at + 2), 16) <= 0x60);
const coloured = (block: FreeTextBlock, start: number, end: number) =>
  Boolean(block.runs?.some((run) => run.start < end && run.end > start && ((run.color && !dark(run.color)) || run.highlight)));

/** « a) », « B. », not « 2) »; « Question 4 » begins with its number all the same. */
const isLetter = (label: string) => /^\p{L}/u.test(label);

/** The question a line begins, with the lines under it; null when it says nothing. */
function draftQuestion(paper: ExamPaper, first: Row, from: number, after: Entry[], own: { exercise: string | null; head: string | null; label: string }, lettered: 'answers' | 'other'): Draft | null {
  // Its words run up to the first table, picture, answer area or new page.
  const stop = after.findIndex((entry) => !isRow(entry) || entry.pageBreak);
  const near = after.slice(0, stop < 0 ? after.length : stop).filter(isRow);
  const far = stop < 0 ? [] : after.slice(stop);
  const rows = [first, ...near.slice(0, near.findLastIndex((row) => !blankRow(row)) + 1)];
  const prose = rows.slice(1).some((row) => row.text.trim().split(/\s+/u).length >= PROSE_WORDS);
  const mixed = prose || far.some((entry) => isRow(entry) && !blankRow(entry));
  const { block } = first;
  const gap = { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id: block.id };
  const read = (end: number) => {
    const source = convertSource(paper, { ...gap, start: from, end });
    return source && readSource({ ...source, lettered: isLetter(own.label) });
  };
  const draft = (type: ConvertType, whole: boolean, end: number): Draft | null => {
    const found = read(whole ? end : first.end);
    if (!found?.prompt.trim() && !found?.choices.length) return null;
    return {
      kind: 'question', key: `${block.id}:${from}`, ...own, blockId: block.id, start: from, firstEnd: first.end, end, type, whole,
      words: titleOf(first.text.slice(from - first.start).slice(own.label ? (leadingNumber(first.text.slice(from - first.start))?.text.length ?? letterMark(first.text)?.text.length ?? 0) : 0)),
      ...(found.points ? { written: found.points } : {}),
    };
  };

  // Answers to choose from: the question ends with the last of them.
  let lastAnswer = rows.findLastIndex((row, index) => index > 0 && (CHECKBOX.test(row.text) || (lettered === 'answers' && letterMark(row.text) !== null)));
  if (lastAnswer > 0) {
    // The last answer may go on to the next line, where its « * » is.
    const under = rows.slice(lastAnswer + 1);
    const blank = under.findIndex(blankRow);
    lastAnswer += 1 + (blank < 0 ? under : under.slice(0, blank)).findLastIndex((row) => CORRECT_MARK.test(row.text));
    const choices = read(rows[lastAnswer].end)?.choices ?? [];
    const texts = new Set(choices.map((choice) => choice.text.trim()));
    if (choices.length >= 2 && choices.length <= EXAM_PAPER_LIMITS.choices && texts.size === choices.length && !texts.has('')) return draft('mcq', true, rows[lastAnswer].end);
  }
  const end = rows[rows.length - 1].end;
  const all = read(end);
  if (!all) return null;
  if (all.operations.length && all.operations.length <= EXAM_PAPER_LIMITS.pairs && all.around.trim() && !all.around.trim().includes('\n')) return draft('operations', true, end);
  // A question has no colours and no reading text: those stay on the paper, under its instruction.
  const whole = !mixed && !coloured(block, first.end, end) && all.prompt.length <= EXAM_PAPER_LIMITS.prompt;
  const taken = whole ? rows : [first];
  const inside = taken.some((row, index) => (row.filled || answerRow(row)) && taken.slice(index + 1).some((next) => !blankRow(next) && !answerRow(next)));
  const blanks = inside || taken.some((row) => !answerRow(row) && (hasBlank(row.text) || filledTabs(row.block, row.index).some((tab) => row.text.slice(tab).trim())));
  return draft(blanks ? 'fill_blank' : 'short_answer', whole, end);
}

/** A question and, under it, its sub-questions. */
function questionGroup(paper: ExamPaper, first: Row, from: number, after: Entry[], exercise: string | null, label: string): Draft[] {
  const lettered = letteredRows(after);
  if (lettered.kind !== 'questions') {
    const question = draftQuestion(paper, first, from, after, { exercise, head: null, label }, lettered.kind === 'answers' ? 'answers' : 'other');
    return question ? [question] : [];
  }
  const head = draftQuestion(paper, first, from, after.slice(0, lettered.rows[0].at), { exercise, head: null, label }, 'other');
  return [...(head ? [head] : []), ...subQuestions(paper, lettered.rows, after, exercise, head?.key ?? null)];
}
function subQuestions(paper: ExamPaper, rows: Lettered[], entries: Entry[], exercise: string | null, head: string | null) {
  return rows.flatMap(({ row, at, label }, index) => {
    const under = entries.slice(at + 1, rows[index + 1]?.at ?? entries.length);
    return draftQuestion(paper, row, row.start, under, { exercise, head, label }, letteredRows(under).kind === 'answers' ? 'answers' : 'other') ?? [];
  });
}

/** An exercise's name at the start of its heading, with the marks right after it, and the words that follow it. */
function headingName(heading: Row) {
  const labelled = heading.mark?.kind === 'exercise' ? heading.mark.labelEnd : 0;
  const points = writtenPoints(heading.text);
  const end = points && points.start <= labelled + 3 ? points.end : labelled;
  const rest = heading.text.slice(end);
  const words = rest.replace(SEPARATOR, '');
  return { labelled, title: titleOf(heading.text.slice(0, end)), rest, words, from: heading.start + end + (rest.length - words.length) };
}

/** An exercise without numbers: one question, or the lettered ones under its instruction. Its heading may hold that instruction. */
function exerciseAlone(paper: ExamPaper, { exercise, heading, entries }: Region): Draft[] {
  if (!exercise || !heading) return [];
  const key = exercise.key;
  const { labelled, title, rest, words, from } = headingName(heading);
  const firstAt = entries.findIndex((entry) => isRow(entry) && !blankRow(entry));
  const next = entries[firstAt];
  const follows = firstAt >= 0 && entries.slice(0, firstAt).every(isRow) && next !== undefined && isRow(next) ? next : null;
  // « Exercice 1 — Je coche… »: what it asks is the question, its name alone the title.
  if (words.trim() && labelled && (DASH.test(rest) || asks(words) || !follows)) {
    exercise.end = from;
    exercise.title = title;
    return questionGroup(paper, heading, from, entries, key, '');
  }
  const lettered = letteredRows(entries);
  if (lettered.kind === 'questions' && lettered.rows[0].at === firstAt) return subQuestions(paper, lettered.rows, entries, key, null);
  if (!follows || follows.text.trim().split(/\s+/u).length >= PROSE_WORDS) return [];
  return questionGroup(paper, follows, follows.start, entries.slice(firstAt + 1), key, '');
}

/**
 * Exercises of one question each, that name themselves: each is that question,
 * under its heading as it is written. As parts, their names would print over a
 * number the writing does not have, and their marks twice. Null when one of
 * them holds numbered questions, or is only a title: they are parts, all alike.
 */
function namedExercises(paper: ExamPaper, regions: readonly (Region & { heads: number; found: number })[]): Draft[] | null {
  if (paper.parts.some((part) => exerciseNumber(part.title) !== null)) return null;
  const own = regions.every(({ exercise, heading, heads, found }) => {
    if (!exercise) return !found;
    const name = heading && exerciseNamed(heading.text);
    return !heads && found && name && (isHeadingLine(heading.text, name.end) || asks(headingName(heading).words));
  });
  if (!own) return null;
  const drafts = regions.flatMap(({ exercise, heading, entries }) => {
    if (!exercise || !heading) return [];
    const [question, ...subs] = questionGroup(paper, heading, heading.start, entries, null, '');
    if (!question || question.start !== heading.start) return [null];
    const next = entries.find((entry) => !isRow(entry) || !blankRow(entry));
    const { labelled, words } = headingName(heading);
    const says = labelled && words.trim() ? words : next && isRow(next) ? next.text : '';
    return [{ ...question, named: titleOf(says), ...(exercise.planned ? { written: exercise.planned } : {}), ...(heading.pageBreak ? { pageBreak: true as const } : {}) }, ...subs];
  });
  return drafts.length && drafts.every((draft) => draft !== null) ? drafts : null;
}

/** A heading's words without its marks, nor the separator they leave behind. */
function titleWords(text: string) {
  const points = writtenPoints(text);
  const words = points ? `${text.slice(0, points.start)} ${text.slice(points.end)}` : text;
  return words.replace(/\s+/gu, ' ').replace(/[\s:：\-–—]+$/u, '').trim();
}
const titleOf = (text: string) => titleWords(text).slice(0, EXAM_PAPER_LIMITS.partTitle);

/** A title with no name of its own over numbered questions: « Grammaire (6 pts) ». */
function untitledHeading(rows: Entry[], at: number) {
  const row = rows[at];
  if (!isRow(row) || row.mark || blankRow(row) || row.text.trim().length > TITLE_LENGTH || SUB_LETTER.test(row.text) || answerRow(row) || correctionLabel(row.text)) return false;
  const next = rows.slice(at + 1).find((entry) => !isRow(entry) || !blankRow(entry));
  const marked = rows.slice(at + 1).find((entry): entry is Row => isRow(entry) && entry.mark !== null);
  if (paragraphStyle(row.block, row.index).title) return marked?.mark?.kind === 'number' && marked.mark.value === 1;
  const bold = Boolean(row.block.runs?.some((run) => run.bold && run.start <= row.start && run.end >= row.start + row.text.trimEnd().length));
  return next !== undefined && isRow(next) && next.mark?.kind === 'number' && next.mark.value === 1 && (bold || writtenPoints(row.text) !== null);
}

/** What is ticked to start with among the titles: those that name themselves, or all of them where none does and there are several. */
function likelyExercises(exercises: readonly WrittenExercise[]) {
  const unsure = !exercises.some((item) => item.sure) && exercises.length > 1;
  return new Set(exercises.filter((item) => item.sure || unsure).map((item) => item.key));
}
/** The exercise each one's questions go to: itself; or, left out and with no marks of its own (a line in bold over « 1) »), the one before it that is not. */
function exerciseHomes(exercises: Iterable<WrittenExercise>, on: (key: string) => boolean) {
  const homes = new Map<string, WrittenExercise>();
  let home: WrittenExercise | null = null;
  for (const exercise of exercises) {
    if (on(exercise.key) || exercise.planned) home = exercise;
    homes.set(exercise.key, home ?? exercise);
  }
  return homes;
}

/**
 * The points of every question taken: what is written beside it, its share of
 * what its question or its exercise has, else 1. A question carries what its
 * sub-questions left out were worth; marks written on another question left
 * out are still on the paper, so its exercise's others do not share them.
 * An exercise worth fewer quarters than it has questions (0,5 among 3) gives
 * them to its last ones, the others none: never more than it is worth.
 */
function sharedPoints(questions: Draft[], homes: Map<string, WrittenExercise>, taken: (key: string) => boolean) {
  const points = new Map<string, { points: number; pointsFrom: WrittenQuestion['pointsFrom'] }>();
  const share = (total: number, waiting: Draft[]) => {
    const parts = waiting.length ? spreadPoints(total, waiting.length) : null;
    if (parts) waiting.forEach((question, index) => points.set(question.key, { points: parts[index], pointsFrom: parts.every((part) => part === parts[0]) ? 'shared' : 'uneven' }));
    return Boolean(parts);
  };
  const groups = new Map<string | null, { waiting: Draft[]; given: number }>();
  for (const question of questions) {
    if (question.head) continue;
    const home = question.exercise && homes.get(question.exercise)!.key;
    const group = groups.get(home) ?? { waiting: [], given: 0 };
    groups.set(home, group);
    const all = questions.filter((item) => item.head === question.key);
    const subs = all.filter((sub) => taken(sub.key));
    const without = subs.filter((sub) => !sub.written);
    const leftOut = all.reduce((sum, sub) => sum + (taken(sub.key) ? 0 : sub.written ?? 0), 0);
    const left = (question.written ?? 0) - all.reduce((sum, sub) => sum + (sub.written ?? 0), 0);
    for (const sub of subs) if (sub.written) points.set(sub.key, { points: sub.written, pointsFrom: 'written' });
    const on = taken(question.key);
    // What it has itself: all of it without sub-questions, else what they leave.
    let own: number | undefined;
    if (!subs.length) own = question.written ?? (leftOut || undefined);
    // Among another question's sub-questions, it is worth as much as those under it.
    else if (question.inside && on) { if (left > 0) share(left, [question, ...without]); }
    else own = leftOut + (left > 0 && !(without.length && share(left, without)) ? left : 0);
    if (own !== undefined && on) points.set(question.key, { points: own, pointsFrom: 'written' });
    const members = [...(on ? [question] : []), ...subs];
    group.given += (on ? 0 : own ?? 0) + members.reduce((sum, item) => sum + (points.get(item.key)?.points ?? 0), 0);
    group.waiting.push(...members.filter((item) => !points.has(item.key)));
  }
  for (const [key, { waiting, given }] of groups) {
    const planned = key ? homes.get(key)?.planned : undefined;
    if (!planned || share(planned - given, waiting)) continue;
    const quarters = Math.round((planned - given) / EXAM_PAPER_POINT_STEP);
    if (quarters > 0 && quarters < waiting.length) waiting.forEach((question, index) => points.set(question.key, { points: index >= waiting.length - quarters ? EXAM_PAPER_POINT_STEP : 0, pointsFrom: 'usual' }));
  }
  for (const { key } of questions) if (taken(key) && !points.has(key)) points.set(key, { points: 1, pointsFrom: 'usual' });
  return points;
}

/** The paper read for its exercises and questions. `framed`: those a table frames are taken out of it. */
export function readWrittenExercises(written: ExamPaper, options: { framed?: boolean } = {}): WrittenReading {
  const paper = joinedTexts(options.framed ? unframed(written) : written);
  // What stands between two of the paper's own questions or titles is read on its own.
  type Stretch = { entries: Entry[]; after: 'title' | 'question' | 'sub'; inside: boolean };
  const stretches: Stretch[] = [{ entries: [], after: 'title', inside: false }];
  for (const unit of paperUnits(paper)) {
    if (unit.kind === 'title') stretches.push({ entries: [], after: 'title', inside: false });
    else if (unit.kind === 'question') {
      const before = stretches.at(-1)!;
      before.inside = Boolean(unit.question.sub) && before.after !== 'title';
      stretches.push({ entries: [], after: unit.question.sub ? 'sub' : 'question', inside: false });
    }
    else if ('block' in unit && unit.block.kind === 'text') stretches.at(-1)!.entries.push(...rowsOf(unit.block));
    else stretches.at(-1)!.entries.push('object');
  }
  // « I- » and « ثانيا : » name sections only as a series.
  const rows = stretches.flatMap(({ entries }) => entries).filter(isRow);
  const ranks = new Map<string, Set<number>>();
  for (const row of rows) {
    const section = row.mark ? null : sectionLabel(row.text);
    if (section) ranks.set(section.system, (ranks.get(section.system) ?? new Set()).add(section.rank));
  }
  for (const row of rows) {
    const section = row.mark ? null : sectionLabel(row.text);
    if (section && row.text.trim().length <= EXAM_PAPER_LIMITS.partTitle && ranks.get(section.system)!.has(1) && ranks.get(section.system)!.has(2)) row.mark = { kind: 'exercise', sure: true, labelEnd: section.labelEnd };
  }

  const exercises = new Map<string, WrittenExercise>();
  let drafts: Draft[] = [];
  const read: (Region & { heads: number; found: number })[] = [];
  let starts: number[] = [];
  let lastNumber = 0;
  for (const { entries, after, inside } of stretches) {
    // The paper's own question took a number too.
    if (after === 'question') lastNumber += 1;
    const titled = (at: number) => { const entry = entries[at]; return isRow(entry) && (entry.mark?.kind === 'exercise' || untitledHeading(entries, at)); };
    // Inside a question's group no exercise can begin: one written there stays written, with all that follows it.
    const exerciseAt = inside ? entries.findIndex((_, at) => titled(at)) : -1;
    const stretch = exerciseAt < 0 ? entries : entries.slice(0, exerciseAt);
    const outside = { drafts: drafts.length, lastNumber };
    const regions: Region[] = [{ exercise: null, heading: null, entries: [] }];
    stretch.forEach((entry, at) => {
      if (isRow(entry) && entry.mark?.kind === 'closing') { regions.push({ exercise: null, heading: null, entries: [] }); return; }
      if (!isRow(entry) || !titled(at)) { regions.at(-1)!.entries.push(entry); return; }
      const { points: own, shading, lines } = paragraphStyle(entry.block, entry.index);
      const exercise: WrittenExercise = {
        kind: 'exercise', key: `${entry.block.id}:${entry.start}:x`, blockId: entry.block.id, start: entry.start, end: entry.end, title: titleOf(entry.text),
        sure: entry.mark?.kind === 'exercise', pageBreak: entry.pageBreak,
        ...(shading || lines ? { box: { ...(shading ? { shading } : {}), ...(lines ? { lines } : {}) } } : {}),
      };
      // Too long for a title: its name is one, and its other words stay written under it.
      if (titleWords(entry.text).length > EXAM_PAPER_LIMITS.partTitle) {
        const { title, from } = headingName(entry);
        Object.assign(exercise, { title, end: from });
      }
      const planned = own ?? writtenPoints(entry.text)?.value;
      if (planned) exercise.planned = planned;
      exercises.set(exercise.key, exercise);
      regions.push({ exercise, heading: entry, entries: [] });
    });
    for (const [at, region] of regions.entries()) {
      const { rows: heads, last } = questionRows(region.entries, lastNumber);
      const key = region.exercise?.key ?? null;
      // « Exercice 2 : lis ce texte », a line in bold that may be a title, then « 1) »: what it says is not a question more.
      const under = regions[at + 1];
      const split = Boolean(region.exercise?.sure && under?.exercise && !under.exercise.sure && !under.exercise.planned && questionRows(under.entries, last).rows.length);
      const alone = heads.length || split ? [] : exerciseAlone(paper, region);
      read.push({ ...region, heads: heads.length, found: alone.length + heads.length });
      if (!heads.length) { drafts.push(...alone); continue; }
      lastNumber = last;
      if (region.exercise && heads[0].mark?.kind === 'number') starts.push(heads[0].mark.value);
      const places = heads.map((row) => region.entries.indexOf(row));
      heads.forEach((row, index) => {
        const label = row.mark?.kind === 'number' ? row.mark.label : '';
        drafts.push(...questionGroup(paper, row, row.start, region.entries.slice(places[index] + 1, places[index + 1] ?? region.entries.length), key, label));
      });
    }
    if (inside) {
      // Its sub-questions are lettered: they take none of the paper's numbers.
      for (const draft of drafts.slice(outside.drafts)) draft.inside = true;
      lastNumber = outside.lastNumber;
    }
  }
  const named = stretches.some(({ inside }) => inside) ? null : namedExercises(paper, read);
  if (named) { drafts = named; exercises.clear(); starts = []; }
  const likely = likelyExercises([...exercises.values()]);
  const proposed = sharedPoints(drafts, exerciseHomes(exercises.values(), (key) => likely.has(key)), () => true);
  const questions = drafts.map((draft) => ({ ...draft, ...proposed.get(draft.key)! }));
  const order = new Map(paperUnits(paper).flatMap((unit, index) => ('block' in unit ? [[unit.block.id, index] as const] : [])));
  const items = [...exercises.values(), ...questions].sort((a, b) => order.get(a.blockId)! - order.get(b.blockId)! || a.start - b.start || (a.kind === 'exercise' ? -1 : 1));
  return {
    paper, items, restarts: starts.length > 1 && starts.every((value) => value === 1),
    hiddenPoints: !examPaperShowsPoints(paper.header) && (questions.some((question) => question.pointsFrom === 'written' && question.points > 0) || [...exercises.values()].some((exercise) => exercise.planned)),
  };
}

// ---------------------------------------------------------------------------
// What the teacher keeps, and the paper it makes
// ---------------------------------------------------------------------------

/** What is ticked to start with: all of it, less titles that may only be the paper's own and what cannot be a question. */
export function initialChoices({ paper, items }: WrittenReading): WrittenChoices {
  const exercises = items.filter((item) => item.kind === 'exercise');
  const heads = new Set(items.map((item) => (item.kind === 'question' ? item.head : null)));
  const likely = likelyExercises(exercises);
  return Object.fromEntries(items.map((item) => {
    if (item.kind === 'exercise') return [item.key, { on: likely.has(item.key), type: 'short_answer', whole: true, points: 0 } satisfies WrittenChoice];
    // Sub-questions have none under them: there, the instruction over lettered questions stays written.
    const choice: WrittenChoice = { on: !(item.inside && heads.has(item.key)), type: item.type, whole: item.whole, points: item.points };
    if (!writtenQuestion(paper, item, choice)?.refused) return [item.key, choice];
    const simpler: WrittenChoice = { ...choice, type: 'short_answer', whole: false };
    return [item.key, writtenQuestion(paper, item, simpler)?.refused ? { ...choice, on: false } : simpler];
  }));
}

type Made = { question: ExamPaperQuestion; notes: ConvertNote[]; areaId?: string; end: number; refused?: ConvertProposal['refused'] };
const made = new WeakMap<WrittenChoice, Made | null>();
/** The question an item makes as chosen: the same one, with the same ids, as long as the choice does not change. */
export function writtenQuestion(paper: ExamPaper, item: WrittenQuestion, choice: WrittenChoice): Made | null {
  const known = made.get(choice);
  if (known !== undefined) return known;
  const block = paper.freeBlocks?.find((candidate) => candidate.id === item.blockId);
  const end = choice.whole ? item.end : item.firstEnd;
  const source = block && convertSource(paper, { partId: block.partId, beforeQuestionId: block.beforeQuestionId, id: block.id, start: item.start, end });
  let result: Made | null = null;
  if (source) {
    const { question, notes, takesArea, refused } = proposeQuestion({ ...source, lettered: isLetter(item.label) }, choice.type, { recognise: true, points: choice.points || 0.5 });
    // Only the room the writing left: lines where it had some, none where it had none.
    const room = notes.some((note) => note.kind === 'area' || note.kind === 'answerLines');
    result = {
      question: { ...withoutSub(question), points: choice.points, ...(choice.type === 'short_answer' && !room ? { lines: 0 } : {}), ...(item.head || item.inside ? { sub: true } : {}), ...(item.pageBreak ? { pageBreak: true } : {}) },
      notes: notes.filter((note) => note.kind === 'linearMath' || note.kind === 'laterBreak'),
      ...(takesArea ? { areaId: source.area!.id } : {}), end, ...(refused ? { refused } : {}),
    };
  }
  made.set(choice, result);
  return result;
}

/**
 * The points each ticked question has: the teacher's when they changed them,
 * else its marks or its share, worked out again among what is ticked.
 */
export function writtenScores({ paper, items }: WrittenReading, choices: WrittenChoices) {
  const questions = items.filter((item) => item.kind === 'question');
  const taken = new Set(questions.filter((item) => { const choice = choices[item.key]; const result = choice?.on && writtenQuestion(paper, item, choice); return result && !result.refused; }).map((item) => item.key));
  const homes = exerciseHomes(items.filter((item) => item.kind === 'exercise'), (key) => Boolean(choices[key]?.on));
  const proposed = sharedPoints(questions, homes, (key) => taken.has(key));
  return new Map(questions.map((item): [string, { points: number; pointsFrom?: WrittenQuestion['pointsFrom'] }] => {
    const choice = choices[item.key];
    const own = choice && (choice.typed || choice.points !== item.points);
    return [item.key, own ? { points: choice.points } : proposed.get(item.key) ?? { points: item.points, pointsFrom: item.pointsFrom }];
  }));
}

/** A text without the single empty line that kept it apart from a question: the paper leaves that room itself. More of them are room to answer in. */
function spaced(text: FreeTextBlock, before: boolean, after: boolean): FreeTextBlock | null {
  const plain = (index: number) => { const { points, pageBreak } = paragraphStyle(text, index); return !text.paragraphs[index].trim() && !points && !pageBreak && !filledToEnd(text, index); };
  const count = text.paragraphs.length;
  const opening = before && plain(0) && (count === 1 || !plain(1));
  const closing = after && count > 1 && plain(count - 1) && !plain(count - 2);
  if (count === 1 && (before || after) && plain(0)) return null;
  const value = freeValue(text);
  const start = opening ? text.paragraphs[0].length + 1 : 0;
  const end = closing ? value.length - text.paragraphs[count - 1].length - 1 : value.length;
  return start || end < value.length ? (start < end ? sliceWriting(text, start, end) : null) : text;
}

export type WrittenResult = { paper: ExamPaper; questions: Map<string, ExamPaperQuestion>; exercises: number };
/** What a paper has no room for. */
export type WrittenRefusal = 'parts' | 'questions' | 'size';

/**
 * The paper with the chosen exercises as parts and the chosen questions in
 * their words' place, as one change; or what it would hold too much of.
 */
export function withWrittenExercises(reading: WrittenReading, choices: WrittenChoices, options: { restart?: boolean; showPoints?: boolean } = {}): WrittenResult | WrittenRefusal {
  const { paper, items } = reading;
  const scores = writtenScores(reading, choices);
  const parts: ExamPaperPart[] = [];
  const freeBlocks: FreeBlock[] = [];
  const questions = new Map<string, ExamPaperQuestion>();
  const areas = new Set<string>();
  let exercises = 0;
  let waiting: FreeBlock[] = [];
  let part: ExamPaperPart | null = null;
  /** The part is the paper's own, still empty and without a title: the exercise takes it. */
  let vacant = false;
  /** The last exercise of the part that names itself, and whether one was put there now. */
  let series = 0;
  let placed = false;
  /** Exercises numbered from 1 again (a French paper, then an Arabic one in the same file) are a part of their own. */
  let again = false;
  let head: string | null = null;
  const settle = (beforeQuestionId: string | null) => {
    freeBlocks.push(...waiting.map((block) => ({ ...block, partId: part?.id ?? null, beforeQuestionId })));
    waiting = [];
  };
  const open = (next: ExamPaperPart) => { settle(null); part = next; parts.push(next); head = null; series = 0; placed = false; };
  const add = (question: ExamPaperQuestion, own = false) => {
    const number = question.sub ? null : namedNumber(question.prompt);
    if (number !== null) {
      if (series && number <= series && (own || placed)) { open(createPart()); again = true; }
      series = number;
      placed ||= own;
    }
    if (!part) open(createPart());
    settle(question.id);
    part!.questions.push(question);
    vacant = false;
  };
  const write = (text: FreeTextBlock | null) => { if (text) { waiting.push(text); vacant = false; } };

  for (const unit of paperUnits(paper)) {
    if (unit.kind === 'title') {
      open({ ...unit.part, questions: [] });
      vacant = !unit.part.title.trim() && !unit.part.planned && !unit.part.questions.length;
      continue;
    }
    if (unit.kind === 'question') { add(unit.question); head = null; continue; }
    if (!('block' in unit) || areas.has(unit.block.id)) continue;
    const { block } = unit;
    if (block.kind !== 'text') { waiting.push(block); vacant = false; continue; }
    const value = freeValue(block);
    let cursor = 0;
    let left = true;
    let cut = false;
    /** The words left from `cursor`, before an item or at the end: none, or an empty line, which may carry a page break or marks. */
    const take = (end: number, after: boolean) => {
      // The break between the words and what takes the next one's place goes with it.
      const stop = after && end > cursor && value[end - 1] === '\n' ? end - 1 : end;
      const slice = sliceWriting(block, cursor, stop);
      // The end of a heading cut after its name: its marks and its page break went with the name.
      const text = cursor && value[cursor - 1] !== '\n' ? withoutOnce(slice, 0) : slice;
      write(spaced(cut ? { ...text, id: newPaperId() } : text, cut, after));
      cut = true;
    };
    for (const item of items) {
      if (item.blockId !== block.id || !choices[item.key]?.on) continue;
      const result = item.kind === 'question' ? writtenQuestion(paper, item, choices[item.key]) : null;
      if (item.kind === 'question' && (!result || result.refused)) continue;
      if (item.start > cursor) take(item.start, true);
      const end = result?.end ?? (item as WrittenExercise).end;
      cursor = value[end] === '\n' ? end + 1 : end;
      left = end < value.length;
      cut = true;
      if (item.kind === 'exercise') {
        exercises += 1;
        // A new page begins with an empty line of its own before the part: a part's title has no page break.
        if (item.pageBreak) write({ kind: 'text', id: newPaperId(), partId: null, beforeQuestionId: null, paragraphs: [''], layout: [{ index: 0, pageBreak: true }] });
        if (part && vacant) Object.assign(part, { title: item.title, planned: item.planned ?? 0 });
        else open(createPart(item.title, item.planned ?? 0));
        if (item.box) part!.titleBox = item.box;
        vacant = false;
        head = null;
        continue;
      }
      const { areaId } = result!;
      if (areaId) areas.add(areaId);
      const { points } = scores.get(item.key)!;
      const question = points === result!.question.points ? result!.question : { ...result!.question, points };
      const own = question.sub && !item.inside && head !== item.head ? withoutSub(question) : question;
      add(own, item.named !== undefined);
      if (item.named !== undefined) exercises += 1;
      if (!item.head) head = item.key;
      questions.set(item.key, own);
    }
    if (left) take(value.length, false);
  }
  settle(null);
  // A part the paper had ready, still empty while the exercises went before it, has no use left.
  const kept = parts.filter((item) => item.questions.length || item.title.trim() || item.planned || freeBlocks.some((block) => block.partId === item.id));
  const header = { ...paper.header, ...(writtenTight(paper) ? { spacing: 'compact' as const } : {}),
    // Its first questions: numbered and headed as they were written, not in the look of a paper made here.
    ...(!paper.header.numberStyle && !questionCount(paper) && questions.size ? { numberStyle: 'plain' as const } : {}), ...(options.restart || again ? { numbering: 'part' as const } : {}), ...(options.showPoints ? { showPoints: true } : {}) };
  const next: ExamPaper = { ...paper, header, parts: questions.size || exercises ? kept : parts, freeBlocks };
  if (next.parts.length > EXAM_PAPER_LIMITS.parts) return 'parts';
  if (questionCount(next) > EXAM_PAPER_LIMITS.questions) return 'questions';
  return spanFits(next) ? { paper: next, questions, exercises } : 'size';
}
