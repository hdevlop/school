import {
  EXAM_PAPER_LIMITS, examPaperShowsPoints,
  type ExamPaper, type ExamPaperPart, type ExamPaperQuestion, type FreeBlock, type FreeTableBlock, type FreeTextBlock,
} from '@sms/contracts';
import { createPart, hasBlank, newPaperId, questionCount, spreadPoints, withoutSub } from './examPaperModel';
import { cellPictures, editTable, mergeAt } from './freeTable';
import { CLOSING } from './paperImportMerge';
import { paperUnits, spanFits } from './paperSpan';
import { cellWriting } from './tableWriting';
import { freeValue, joinWriting, paragraphStyle, sliceWriting } from './writingFormat';
import {
  ANSWER_LINE, CHECKBOX, choicesOnLine, convertSource, leadingNumber, onlyOperations, proposeQuestion, readSource, SUB_LETTER, SUB_LETTERS, writtenPoints,
  type ConvertNote, type ConvertProposal, type ConvertType,
} from './writingQuestion';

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
  /** Read beside it, its share of its exercise's, or a new question's usual one. */
  pointsFrom: 'written' | 'shared' | 'usual';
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
export type WrittenChoice = { on: boolean; type: ConvertType; whole: boolean; points: number };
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
const asks = (text: string) => ASKS_LATIN.test(text) || ASKS_ARABIC.test(fold(text).folded);

type ExerciseMark = { kind: 'exercise'; sure: true; labelEnd: number };
type NumberMark = { kind: 'number'; value: number; style: string; label: string; labelEnd: number };
type Mark = ExerciseMark | NumberMark | { kind: 'problem' } | { kind: 'closing' };

/** One paragraph of the writing, where it stands in its block. */
type Row = { block: FreeTextBlock; index: number; start: number; end: number; text: string; mark: Mark | null; pageBreak: boolean };
type Entry = Row | 'object';
const isRow = (entry: Entry): entry is Row => entry !== 'object';
const blankRow = (row: Row) => !row.text.trim();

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
    rows.push({ block, index, start, end: start + paragraph.length, text: paragraph, mark, pageBreak: Boolean(pageBreak) });
    start += paragraph.length + 1;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// The paper as it is read
// ---------------------------------------------------------------------------

/** Neighbouring texts as one: an exercise may run from one into the next. */
function joinedTexts(paper: ExamPaper): ExamPaper {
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

/** The exercises out of their frames: the title and the words under it as writing, a table inside as a table of its own. */
function unframed(paper: ExamPaper): ExamPaper {
  const freeBlocks = (paper.freeBlocks ?? []).flatMap((block): FreeBlock[] => {
    if (block.kind !== 'table' || !framesExercise(block)) return [block];
    const alone = block.align.length === 1 && !block.pictures?.length;
    let text = cellParagraphs(block, 0);
    let wide = 1;
    while (wide < block.rows.length && (alone || wideRow(block, wide))) { text = joinWriting(text, cellParagraphs(block, wide)); wide += 1; }
    if (wide === block.rows.length) return [text];
    let rest = block;
    for (let row = 0; row < wide; row++) rest = editTable(rest, { id: block.id, row: 0, column: 0 }, 'deleteRow');
    return [text, { ...rest, header: false }];
  });
  return { ...paper, freeBlocks };
}

// ---------------------------------------------------------------------------
// Its questions
// ---------------------------------------------------------------------------

type Draft = Omit<WrittenQuestion, 'points' | 'pointsFrom'> & { written?: number };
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

/** The lettered lines among these, from a) on: answers to choose from, or sub-questions. */
function letteredRows(entries: Entry[]) {
  let letters: readonly string[] | null = null;
  const found: { row: Row; at: number; texts: string[] }[] = [];
  let count = 0;
  entries.forEach((entry, at) => {
    if (!isRow(entry)) return;
    const texts = choicesOnLine(entry.text);
    const letter = (text: string) => { const found = SUB_LETTER.exec(text)?.[1]?.toLowerCase(); return found === 'ا' ? 'أ' : found; };
    const first = letter(entry.text.replace(/^(\s*)([A-H])(?=\s*[).\-–])/u, (_, space: string, capital: string) => space + capital.toLowerCase()));
    if (!first) return;
    letters ??= SUB_LETTERS.find((alphabet) => alphabet[0] === first) ?? null;
    if (letters?.[count] !== first) return;
    count += texts.length;
    found.push({ row: entry, at, texts });
  });
  if (count < 2) return { kind: 'none' as const, rows: [] };
  const answers = found.flatMap(({ texts }) => texts.map((text) => text.replace(/^\s*\S+?\s*[).\-–]\s*/u, '').trim()));
  const apart = found.every(({ at }, index) => !index || entries.slice(found[index - 1].at + 1, at).every((entry) => isRow(entry) && blankRow(entry)));
  const short = answers.every((text) => text.length <= 120 && !writtenPoints(text) && !hasBlank(text) && !/[?؟:]\s*$/u.test(text) && !asks(text));
  if (apart && short) return { kind: answers.some((text) => onlyOperations(text)) ? 'none' as const : 'answers' as const, rows: found };
  if (answers.every((text) => onlyOperations(text))) return { kind: 'none' as const, rows: [] };
  // Answers on one line are never questions of their own.
  return found.some(({ texts }) => texts.length > 1) ? { kind: 'none' as const, rows: [] } : { kind: 'questions' as const, rows: found };
}

/** Colours a question would lose; the dark grey many files write in is the paper's black. */
const dark = (color: string) => [0, 2, 4].every((at) => parseInt(color.slice(at, at + 2), 16) <= 0x60);
const coloured = (block: FreeTextBlock, start: number, end: number) =>
  Boolean(block.runs?.some((run) => run.start < end && run.end > start && ((run.color && !dark(run.color)) || run.highlight)));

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
    return source && readSource(source);
  };
  const draft = (type: ConvertType, whole: boolean, end: number): Draft | null => {
    const found = read(whole ? end : first.end);
    if (!found?.prompt.trim() && !found?.choices.length) return null;
    return {
      kind: 'question', key: `${block.id}:${from}`, ...own, blockId: block.id, start: from, firstEnd: first.end, end, type, whole,
      words: titleOf(first.text.slice(from - first.start).slice(own.label ? (leadingNumber(first.text.slice(from - first.start))?.text.length ?? SUB_LETTER.exec(first.text)?.[0].length ?? 0) : 0)),
      ...(found.points ? { written: found.points } : {}),
    };
  };

  // Answers to choose from: the question ends with the last of them.
  const lastAnswer = rows.findLastIndex((row, index) => index > 0 && (CHECKBOX.test(row.text) || (lettered === 'answers' && SUB_LETTER.test(row.text.replace(/^(\s*)([A-H])/u, (_, space: string, capital: string) => space + capital.toLowerCase())))));
  if (lastAnswer > 0) {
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
  const inside = taken.some((row, index) => ANSWER_LINE.test(row.text) && taken.slice(index + 1).some((next) => !blankRow(next) && !ANSWER_LINE.test(next.text)));
  const blanks = inside || taken.some((row) => !ANSWER_LINE.test(row.text) && hasBlank(row.text));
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
function subQuestions(paper: ExamPaper, rows: { row: Row; at: number }[], entries: Entry[], exercise: string | null, head: string | null) {
  return rows.flatMap(({ row, at }, index) => draftQuestion(paper, row, row.start, entries.slice(at + 1, rows[index + 1]?.at ?? entries.length),
    { exercise, head, label: SUB_LETTER.exec(row.text)![0].trim() }, 'other') ?? []);
}

/** An exercise without numbers: one question, or the lettered ones under its instruction. Its heading may hold that instruction. */
function exerciseAlone(paper: ExamPaper, { exercise, heading, entries }: Region): Draft[] {
  if (!exercise || !heading) return [];
  const key = exercise.key;
  const labelled = heading.mark?.kind === 'exercise' ? heading.mark.labelEnd : 0;
  const points = writtenPoints(heading.text);
  const afterPoints = points && points.start <= labelled + 3 ? points.end : labelled;
  const rest = heading.text.slice(afterPoints);
  const words = rest.replace(SEPARATOR, '');
  const firstAt = entries.findIndex((entry) => isRow(entry) && !blankRow(entry));
  const next = entries[firstAt];
  const follows = firstAt >= 0 && entries.slice(0, firstAt).every(isRow) && next !== undefined && isRow(next) ? next : null;
  // « Exercice 1 — Je coche… »: what it asks is the question, its name alone the title.
  if (words.trim() && labelled && (DASH.test(rest) || asks(words) || !follows)) {
    const from = heading.start + afterPoints + (rest.length - words.length);
    exercise.end = from;
    exercise.title = titleOf(heading.text.slice(0, afterPoints));
    return questionGroup(paper, heading, from, entries, key, '');
  }
  const lettered = letteredRows(entries);
  if (lettered.kind === 'questions' && lettered.rows[0].at === firstAt) return subQuestions(paper, lettered.rows, entries, key, null);
  if (!follows || follows.text.trim().split(/\s+/u).length >= PROSE_WORDS) return [];
  return questionGroup(paper, follows, follows.start, entries.slice(firstAt + 1), key, '');
}

/** A heading's words without its marks, nor the separator they leave behind. */
function titleOf(text: string) {
  const points = writtenPoints(text);
  const words = points ? `${text.slice(0, points.start)} ${text.slice(points.end)}` : text;
  return words.replace(/\s+/gu, ' ').replace(/[\s:：\-–—]+$/u, '').trim().slice(0, EXAM_PAPER_LIMITS.partTitle);
}

/** A title with no name of its own over numbered questions: « Grammaire (6 pts) ». */
function untitledHeading(rows: Entry[], at: number) {
  const row = rows[at];
  if (!isRow(row) || row.mark || blankRow(row) || row.text.trim().length > TITLE_LENGTH || SUB_LETTER.test(row.text) || ANSWER_LINE.test(row.text)) return false;
  const next = rows.slice(at + 1).find((entry) => !isRow(entry) || !blankRow(entry));
  const marked = rows.slice(at + 1).find((entry): entry is Row => isRow(entry) && entry.mark !== null);
  if (paragraphStyle(row.block, row.index).title) return marked?.mark?.kind === 'number' && marked.mark.value === 1;
  const bold = Boolean(row.block.runs?.some((run) => run.bold && run.start <= row.start && run.end >= row.start + row.text.trimEnd().length));
  return next !== undefined && isRow(next) && next.mark?.kind === 'number' && next.mark.value === 1 && (bold || writtenPoints(row.text) !== null);
}

/** Every question's points: what is written beside it, its share of what its question or its exercise has, else 1. */
function withPoints(drafts: Draft[], exercises: Map<string, WrittenExercise>): WrittenQuestion[] {
  const points = new Map<string, { points: number; pointsFrom: WrittenQuestion['pointsFrom'] }>();
  const share = (total: number, waiting: Draft[]) => {
    const parts = waiting.length ? spreadPoints(total, waiting.length) : null;
    if (parts) waiting.forEach((draft, index) => points.set(draft.key, { points: parts[index], pointsFrom: 'shared' }));
    return Boolean(parts);
  };
  const waiting = new Map<string | null, Draft[]>();
  for (const draft of drafts) {
    if (draft.head) continue;
    const subs = drafts.filter((item) => item.head === draft.key);
    for (const sub of subs) if (sub.written) points.set(sub.key, { points: sub.written, pointsFrom: 'written' });
    const without = subs.filter((sub) => !sub.written);
    const left = (draft.written ?? 0) - subs.reduce((sum, sub) => sum + (sub.written ?? 0), 0);
    let own = subs.length ? 0 : draft.written;
    if (subs.length && left > 0 && !(without.length && share(left, without))) own = left;
    if (own !== undefined) points.set(draft.key, { points: own, pointsFrom: 'written' });
    waiting.set(draft.exercise, [...(waiting.get(draft.exercise) ?? []), ...[draft, ...subs].filter((item) => !points.has(item.key))]);
  }
  for (const [key, unset] of waiting) {
    const planned = key ? exercises.get(key)?.planned : undefined;
    if (!planned) continue;
    const given = drafts.filter((draft) => draft.exercise === key).reduce((sum, draft) => sum + (points.get(draft.key)?.points ?? 0), 0);
    share(planned - given, unset);
  }
  return drafts.map(({ written: _written, ...draft }) => ({ ...draft, ...(points.get(draft.key) ?? { points: 1, pointsFrom: 'usual' }) }));
}

/** The paper read for its exercises and questions. `framed`: those a table frames are taken out of it. */
export function readWrittenExercises(written: ExamPaper, options: { framed?: boolean } = {}): WrittenReading {
  const paper = joinedTexts(options.framed ? unframed(written) : written);
  // What stands between two of the paper's own questions or titles is read on its own.
  const stretches: { entries: Entry[]; afterQuestion: boolean }[] = [{ entries: [], afterQuestion: false }];
  for (const unit of paperUnits(paper)) {
    if (unit.kind === 'title') stretches.push({ entries: [], afterQuestion: false });
    else if (unit.kind === 'question') stretches.push({ entries: [], afterQuestion: !unit.question.sub });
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
  const drafts: Draft[] = [];
  const starts: number[] = [];
  let lastNumber = 0;
  for (const { entries: stretch, afterQuestion } of stretches) {
    // The paper's own question took a number too.
    if (afterQuestion) lastNumber += 1;
    const regions: Region[] = [{ exercise: null, heading: null, entries: [] }];
    stretch.forEach((entry, at) => {
      if (isRow(entry) && entry.mark?.kind === 'closing') { regions.push({ exercise: null, heading: null, entries: [] }); return; }
      if (!isRow(entry) || (entry.mark?.kind !== 'exercise' && !untitledHeading(stretch, at))) { regions.at(-1)!.entries.push(entry); return; }
      const own = paragraphStyle(entry.block, entry.index).points;
      const exercise: WrittenExercise = {
        kind: 'exercise', key: `${entry.block.id}:${entry.start}:x`, blockId: entry.block.id, start: entry.start, end: entry.end, title: titleOf(entry.text),
        sure: entry.mark?.kind === 'exercise', pageBreak: entry.pageBreak,
      };
      const planned = own ?? writtenPoints(entry.text)?.value;
      if (planned) exercise.planned = planned;
      exercises.set(exercise.key, exercise);
      regions.push({ exercise, heading: entry, entries: [] });
    });
    for (const region of regions) {
      const { rows: heads, last } = questionRows(region.entries, lastNumber);
      const key = region.exercise?.key ?? null;
      if (!heads.length) { drafts.push(...exerciseAlone(paper, region)); continue; }
      lastNumber = last;
      if (region.exercise && heads[0].mark?.kind === 'number') starts.push(heads[0].mark.value);
      const places = heads.map((row) => region.entries.indexOf(row));
      heads.forEach((row, index) => {
        const label = row.mark?.kind === 'number' ? row.mark.label : '';
        drafts.push(...questionGroup(paper, row, row.start, region.entries.slice(places[index] + 1, places[index + 1] ?? region.entries.length), key, label));
      });
    }
  }
  const questions = withPoints(drafts, exercises);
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
  const unsure = !exercises.some((item) => item.sure) && exercises.length > 1;
  return Object.fromEntries(items.map((item) => {
    if (item.kind === 'exercise') return [item.key, { on: item.sure || unsure, type: 'short_answer', whole: true, points: 0 } satisfies WrittenChoice];
    const choice: WrittenChoice = { on: true, type: item.type, whole: item.whole, points: item.points };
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
    const { question, notes, takesArea, refused } = proposeQuestion(source, choice.type, { recognise: true, points: choice.points || 0.5 });
    // Only the room the writing left: lines where it had some, none where it had none.
    const room = notes.some((note) => note.kind === 'area' || note.kind === 'answerLines');
    result = {
      question: { ...withoutSub(question), points: choice.points, ...(choice.type === 'short_answer' && !room ? { lines: 0 } : {}), ...(item.head ? { sub: true } : {}) },
      notes: notes.filter((note) => note.kind === 'linearMath' || note.kind === 'laterBreak'),
      ...(takesArea ? { areaId: source.area!.id } : {}), end, ...(refused ? { refused } : {}),
    };
  }
  made.set(choice, result);
  return result;
}

/** A text without the single empty line that kept it apart from a question: the paper leaves that room itself. More of them are room to answer in. */
function spaced(text: FreeTextBlock, before: boolean, after: boolean): FreeTextBlock | null {
  const plain = (index: number) => { const { points, pageBreak } = paragraphStyle(text, index); return !text.paragraphs[index].trim() && !points && !pageBreak; };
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
export function withWrittenExercises({ paper, items }: WrittenReading, choices: WrittenChoices, options: { restart?: boolean; showPoints?: boolean } = {}): WrittenResult | WrittenRefusal {
  const parts: ExamPaperPart[] = [];
  const freeBlocks: FreeBlock[] = [];
  const questions = new Map<string, ExamPaperQuestion>();
  const areas = new Set<string>();
  let exercises = 0;
  let waiting: FreeBlock[] = [];
  let part: ExamPaperPart | null = null;
  /** The part is the paper's own, still empty and without a title: the exercise takes it. */
  let vacant = false;
  let head: string | null = null;
  const settle = (beforeQuestionId: string | null) => {
    freeBlocks.push(...waiting.map((block) => ({ ...block, partId: part?.id ?? null, beforeQuestionId })));
    waiting = [];
  };
  const open = (next: ExamPaperPart) => { settle(null); part = next; parts.push(next); head = null; };
  const add = (question: ExamPaperQuestion) => {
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
      const text = sliceWriting(block, cursor, stop);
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
        vacant = false;
        head = null;
        continue;
      }
      const { question, areaId } = result!;
      if (areaId) areas.add(areaId);
      const placed = question.sub && head !== item.head ? withoutSub(question) : question;
      add(placed);
      if (!item.head) head = item.key;
      questions.set(item.key, placed);
    }
    if (left) take(value.length, false);
  }
  settle(null);
  // A part the paper had ready, still empty while the exercises went before it, has no use left.
  const kept = parts.filter((item) => item.questions.length || item.title.trim() || item.planned || freeBlocks.some((block) => block.partId === item.id));
  const header = { ...paper.header, ...(options.restart ? { numbering: 'part' as const } : {}), ...(options.showPoints ? { showPoints: true } : {}) };
  const next: ExamPaper = { ...paper, header, parts: questions.size || exercises ? kept : parts, freeBlocks };
  if (next.parts.length > EXAM_PAPER_LIMITS.parts) return 'parts';
  if (questionCount(next) > EXAM_PAPER_LIMITS.questions) return 'questions';
  return spanFits(next) ? { paper: next, questions, exercises } : 'size';
}
