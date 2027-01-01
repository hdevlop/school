import { roundPoints, type FreeBlock } from '@sms/contracts';
import { exerciseNamed, exerciseNumber } from './exerciseNames';
import { asksPupils, fieldsOf, isExamWork, isHeaderLine, isMarkField, mayBeTitle, mayNameExam, usualFigures } from './headerLines';
import type { WordItem } from './paperWordImport';
import type { CellPlace } from './tableWriting';
import { writtenPoints } from './writtenPoints';

/**
 * What the marks written on an exam are for (« Note : …… / 20 »): the whole
 * of it, or one of its exercises. A number does not say: two exercises out of
 * 10 make an exam out of 20. What is numbered over it does: « Exercice 1 »
 * and « Exercice 2 » count together, and « a) », « b) » are in their exercise.
 * Opening a Word file, inserting one and checking a paper all ask here. In
 * doubt a mark is an exercise's and stays, as does what may be room for an
 * answer (« …… / 20 » beside a question): one printed twice is put right in a
 * moment, one that is gone is not seen.
 */

/** Writing with marks in it: a file's, or a paper's. */
export type MarkedWriting = WordItem | FreeBlock;

export type WrittenMark<T extends MarkedWriting = MarkedWriting> = {
  value: number;
  text: string;
  item: T;
  /** The table's row or the text's paragraph it begins in. */
  at: number;
  /** In a table, its cells: « Note » may be in one and « …… / 20 » in the next. */
  cells: CellPlace[];
  /** Where it begins, in the text's words or in its first cell's. */
  start: number;
  /** `field`: among the pupil's fields; `alone`: by itself, before the exam begins; `first`: beside the first thing asked; `further`: under that. */
  stands: 'field' | 'alone' | 'first' | 'further';
  /** Only says what something is worth (« (4 pts) », « …… / 4 »), and may be a fraction: it counts with the others, and is never taken or told. */
  faint: boolean;
  /** Beside something asked, with no « Note » to say it is a mark, or where the question is about one: it may be room for the answer, and is never taken. */
  unsure: boolean;
  /** Surely that: « Écris un demi en vingtièmes », « …… / 20 ». It counts for nothing. */
  answer: boolean;
  /** What is numbered over it, or beside it. */
  heading: Heading | null;
  /** How deep in the exam's numbers it stands: 1 is an exercise's or, with no number, by itself. */
  depth: number;
};

/** « Partie 1 », « Exercice 2 », « 3) », « b. »: what an exam is numbered with. `top`: the outermost one it is in, itself if none. */
type Heading = { style: string; number: number | null; depth: number; top: Heading; /** It has its own mark already: another is for something in it. */ marked: { said: boolean; faint: boolean } };

const AMOUNT = String.raw`(\d{1,3}(?:[.,]\d{1,2})?)`;
const NOTE = String.raw`(?<!\p{L})(?:notes?|(?:ال)?نقطة)(?!\p{L})`;
/** « Note : …… / 20 », « 20 / …… », over two lines too; never « Note : 15/20 ». */
const LABELLED = new RegExp(String.raw`${NOTE}[^\p{L}\d/]*(?:\/\s*${AMOUNT}(?![\d/])|${AMOUNT}\s*\/(?!\s*\d))`, 'giu');
/** The same with no word: « …… / 20 », « / 20 ». */
const BARE = new RegExp(String.raw`^[\s:.…_—–-]*\/\s*${AMOUNT}\s*$|^\s*${AMOUNT}\s*\/[\s.…_—–-]*$`, 'u');
const LABEL = new RegExp(String.raw`^\P{L}*${NOTE}[^\p{L}\d/]*$`, 'iu');
const ROOM = /^[\s:.…_—–-]*$/u;
/** What a fraction is asked for with. */
const DIVIDES = new RegExp([
  String.raw`=\s*$`,
  String.raw`(?<!\p{L})(?:fractions?|quotients?|num[ée]rateurs?|d[ée]nominateurs?|demis?(?!-)|tiers|(?:trois|deux|un|en)\s+quarts?|(?:cinqu|six|sept|huit|neuv|dix|onz|douz|quinz|vingt|trent|quarant|cinquant|soixant|cent)i[eè]mes|proportions?|pourcentages?|simplifi\p{L}*)(?!\p{L})`,
  String.raw`(?<!\p{L})[وبلف]?(?:ال)?(?:كسر|كسور|كسرا|مقام|مقامه|مقامها|بسط|بسطه|نصف|نصفا|ثلث|ربع|خمس|أعشار|نسبة|اختزل|اختزال)(?!\p{L})`,
].join('|'), 'iu');
/** A question about a mark: « Quelle est la note de Sara ? ». */
const OF_MARKS = /(?<!\p{L})(?:notes?|moyennes?|scores?|(?:ال)?(?:نقطة|نقط|معدل))(?!\p{L})/iu;
const plainWords = (line: string) => line.replace(/[\u064B-\u0652\u0640]/gu, '');

const amountOf = (found: RegExpExecArray | RegExpMatchArray | null) => Number(found?.slice(1).find((amount) => amount !== undefined)?.replace(',', '.') ?? 0);
const namesNote = (words: string) => new RegExp(NOTE, 'iu').test(words);
const linesOf = (words: string) => words.split(/[\n\u2028]/u);
const says = (line: string) => /[\p{L}\p{N}]/u.test(line);
/** Whether a line is a field of a header other than the mark: « Classe : CE6 ». */
const isField = (line: string) => isHeaderLine(line) && fieldsOf(line).some(({ name }) => !isMarkField(name));
const ORDINALS = ['premi[eè]re|الأول', 'deuxi[eè]me|seconde|الثاني', 'troisi[eè]me|الثالث', 'quatri[eè]me|الرابع'].map((words) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu'));
/** « Partie 1 », « Partie II », « Première partie », « المجال الأول »; « Partie du corps » is none. */
const PART = /^\s*(?:(?:premi[eè]re|deuxi[eè]me|seconde|troisi[eè]me|quatri[eè]me)\s+partie(?!\p{L})|(?:partie|domaine|volet|الجزء|المجال|المحور)\s*(?:n\s*[°º]\s*)?(?:(\d{1,2})(?!\d)|([IVX]{1,4}|[A-H])(?![\p{L}'’])|(?:الأول|الثاني|الثالث|الرابع)(?!\p{L})))/iu;
/** Whether a line begins the exam: something asked or to work out, an exercise's name, words no header has. */
const begins = (line: string) => says(line) && (exerciseNumber(line) !== null || PART.test(line) || asksPupils(line) || isExamWork(line) || !(isHeaderLine(line) || mayNameExam(line) || mayBeTitle(line)));

/** What a mark out of a whole exam may be out of. */
export const isExamScale = (scale: number) => [10, 20, 30, 40, 50, 60, 100].includes(scale);
/** What a school marks a whole exam out of: what exercises add up to, when they are all marked. */
const TOTALS = [10, 20, 100];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const LETTERS = ['abcdefgh', 'أبجدهوزح'];
const QUESTION = /^\s*(?:questions?|السؤال)\s*(?:n\s*[°º])?\s*(\d{1,2})(?!\d)/iu;
const NUMBERED = /^\s*(?:(\d{1,2})|([IVX]{1,4})|([a-hA-H])|([أبجدهوزح]))\s*(?:[).:°-]|[–—])(?!\s*[\d.…=])/u;
/** What a line is numbered with; null for most. */
function numbered(line: string): { style: string; number: number | null } | null {
  const named = exerciseNamed(line);
  if (named) return { style: 'exercise', number: named.number };
  const part = PART.exec(line);
  if (part) {
    const letter = part[2]?.toUpperCase();
    return { style: 'part', number: part[1] ? Number(part[1]) : letter ? ROMAN.indexOf(letter) + 1 || LETTERS[0].indexOf(letter.toLowerCase()) + 1 : ORDINALS.findIndex((ordinal) => ordinal.test(part[0])) + 1 || null };
  }
  const question = QUESTION.exec(line);
  if (question) return { style: 'question', number: Number(question[1]) };
  const found = NUMBERED.exec(line);
  if (!found) return null;
  if (found[1]) return { style: 'figure', number: Number(found[1]) };
  if (found[2]) return { style: 'roman', number: ROMAN.indexOf(found[2]) + 1 || null };
  const letter = found[3] ?? found[4];
  const row = LETTERS[found[3] ? 0 : 1];
  return { style: found[4] || letter === letter.toLowerCase() ? 'letter' : 'capital', number: row.indexOf(letter.toLowerCase()) + 1 };
}

/** What was read over a place: whether the exam began, and the numbers it is in. */
type Reached = { begun: boolean; within: Heading[] };
const OUTER = ['part', 'exercise'];
/** A numbered line read: in the ones it goes on from. An exercise is in a part alone; any other number in what stood when it first came. */
function under(reached: Reached, line: string): Heading | null {
  const named = numbered(line);
  if (!named) return null;
  const same = reached.within.findIndex(({ style }) => style === named.style);
  const outer = OUTER.indexOf(named.style);
  const over = outer >= 0 ? reached.within.filter(({ style }) => OUTER.slice(0, outer).includes(style)) : same >= 0 ? reached.within.slice(0, same) : reached.within;
  const heading = { ...named, depth: over.length + 1, marked: { said: false, faint: false } } as Heading;
  heading.top = over[0] ?? heading;
  reached.within = [...over, heading];
  return heading;
}
/** Where a mark stands among the numbers: a second one under the same is of something in it. */
function among(heading: Heading | null, faint: boolean): Pick<WrittenMark, 'heading' | 'depth'> {
  if (!heading) return { heading, depth: 1 };
  const kind = faint ? 'faint' : 'said';
  const depth = heading.depth + Number(heading.marked[kind]);
  heading.marked[kind] = true;
  return { heading, depth };
}

function placeOf(beside: readonly string[], begun: boolean, next: readonly string[]): WrittenMark['stands'] {
  const lines = beside.filter(says);
  if (begun) return 'further';
  if (!lines.length) return next.some(isField) ? 'field' : 'alone';
  return lines.some(begins) ? 'first' : 'field';
}

/** The marks of a text. */
function textMarks<T extends MarkedWriting>(item: T, paragraphs: readonly string[], reached: Reached) {
  const value = usualFigures(paragraphs.join('\n'));
  const named = namesNote(value);
  const labelled = [...value.matchAll(LABELLED)].map((found) => ({ start: found.index, end: found.index + found[0].length, value: amountOf(found) }));
  const marks: WrittenMark<T>[] = [];
  const lines: { start: number; end: number; words: string }[] = [];
  for (const { index } of `${value}\n`.matchAll(/[\n\u2028]/gu)) { const start = lines.length ? lines.at(-1)!.end + 1 : 0; lines.push({ start, end: index, words: value.slice(start, index) }); }
  let past = 0, at = -1, mark = 0, before = '';
  for (const [index, line] of lines.entries()) {
    if (!index || value[line.start - 1] === '\n') at++;
    const from = mark;
    while (mark < labelled.length && labelled[mark].start <= line.end) mark++;
    const here = labelled.slice(from, mark);
    const until = Math.max(line.end, ...here.map((mark) => mark.end));
    const bare = !here.length && line.start >= past ? BARE.exec(line.words) : null;
    const points = here.length || bare || line.start < past ? null : writtenPoints(line.words);
    const rest = here.reduceRight((words, each) => `${words.slice(0, each.start - line.start)}  ${words.slice(each.end - line.start)}`, line.words);
    under(reached, rest);
    if (here.length || bare || points) {
      let next = index + 1;
      while (next < lines.length && !(lines[next].start > until && says(lines[next].words))) next++;
      const beside = points ? line.words.slice(0, points.start) : bare ? '' : rest;
      const stands = placeOf([beside], reached.begun, next < lines.length ? [lines[next].words] : []);
      // « Nom : …… / 20 »: with the fields, it is the exam's.
      const faint = !here.length && !(bare ? named || stands === 'alone' : stands === 'field' && /\//u.test(points!.text));
      const asked = bare ? before : begins(rest) ? rest : '';
      const found = here.length ? here : [{ start: line.start, value: bare ? amountOf(bare) : points!.value }];
      for (const each of found) {
        if (!(each.value > 0)) continue;
        const answer = bare !== null && DIVIDES.test(plainWords(before));
        marks.push({ value: each.value, item, at, cells: [], start: here.length ? line.start : each.start, text: value.slice(line.start, until).replace(/\s+/gu, ' ').trim(), stands, faint, answer,
          unsure: (bare !== null && reached.begun) || OF_MARKS.test(plainWords(asked)), ...(answer ? { heading: null, depth: 1 } : among(reached.within.at(-1) ?? null, faint)) });
      }
    }
    past = Math.max(past, until);
    reached.begun ||= begins(rest);
    if (says(line.words)) before = line.words;
  }
  return marks;
}

/** The marks of a table. */
function tableMarks<T extends MarkedWriting>(item: T, rows: readonly (readonly string[])[], reached: Reached) {
  const words = rows.map((cells) => cells.map(usualFigures));
  const all = words.flat();
  const named = all.some((cell) => namesNote(cell) || linesOf(cell).some((line) => fieldsOf(line).length > 0));
  const taken = new Set<string>();
  const key = (row: number, column: number) => `${row}:${column}`;
  const marks: WrittenMark<T>[] = [];
  /** « …… / 20 » for a cell that says « Note » alone: beside it, past room to write, or under it. */
  const amountFor = (row: number, column: number): { value: number; cells: CellPlace[] } | null => {
    for (const step of [1, -1]) {
      const cells: CellPlace[] = [{ row, column }];
      for (let next = column + step; next >= 0 && next < words[row].length; next += step) {
        const found = BARE.exec(words[row][next]);
        if (!found && !ROOM.test(words[row][next])) break;
        if (words[row][next].trim()) cells.push({ row, column: next });
        if (found) return { value: amountOf(found), cells };
      }
    }
    const under = BARE.exec(words[row + 1]?.[column] ?? '');
    return under && { value: amountOf(under), cells: [{ row, column }, { row: row + 1, column }] };
  };
  /** The next row that says something. */
  const follows = (row: number) => { let next = row + 1; while (next < words.length && !words[next].some(says)) next++; return words[next] ?? []; };
  /** The last row with numbers in it, each over its own column: « Exercice 1 » and « Exercice 2 » may stand side by side. */
  let over: { column: number; heading: Heading }[] = [];
  for (const [row, cells] of words.entries()) {
    const found: { value: number; cells: CellPlace[]; start: number; text: string; faint: boolean; rest: string; bare?: boolean }[] = [];
    for (const [column, cell] of cells.entries()) {
      const labelled = [...cell.matchAll(LABELLED)];
      if (labelled.length) {
        taken.add(key(row, column));
        const rest = labelled.reduceRight((left, mark) => `${left.slice(0, mark.index)}  ${left.slice(mark.index + mark[0].length)}`, cell);
        found.push(...labelled.map((mark) => ({ value: amountOf(mark), cells: [{ row, column }], start: cell.lastIndexOf('\n', mark.index) + 1, text: mark[0], faint: false, rest })));
        continue;
      }
      const split = LABEL.test(cell) ? amountFor(row, column) : null;
      if (!split || split.cells.some((each) => taken.has(key(each.row, each.column)))) continue;
      split.cells.forEach((each) => taken.add(key(each.row, each.column)));
      found.push({ ...split, start: 0, text: split.cells.map((each) => words[each.row][each.column].trim()).join(' '), faint: false, rest: '' });
    }
    for (const [column, cell] of cells.entries()) {
      if (taken.has(key(row, column))) continue;
      const bare = BARE.exec(cell);
      const others = cells.filter((_, index) => index !== column);
      if (bare) {
        taken.add(key(row, column));
        found.push({ value: amountOf(bare), cells: [{ row, column }], start: 0, text: cell, faint: !named && !others.some((other) => linesOf(other).some(begins)), rest: '', bare: true });
        continue;
      }
      let start = 0;
      for (const line of linesOf(cell)) {
        const points = writtenPoints(line);
        if (points) found.push({ value: points.value, cells: [{ row, column }], start, text: points.text, faint: true, rest: '' });
        start += line.length + 1;
      }
    }
    const beside = cells.flatMap((cell, column) => (taken.has(key(row, column)) ? [] : linesOf(cell)));
    const numbers = cells.flatMap((cell, column) => {
      const rest = taken.has(key(row, column)) ? found.find((mark) => mark.cells[0].column === column)?.rest ?? '' : cell;
      return linesOf(rest).flatMap((line) => { const heading = under(reached, line); return heading ? [{ column, heading }] : []; });
    });
    if (numbers.length) over = numbers;
    const marked: WrittenMark<T>[] = [];
    for (const { rest, text, bare = false, ...mark } of found) {
      if (!(mark.value > 0)) continue;
      const stands = placeOf([...linesOf(rest), ...beside], reached.begun, follows(row).flatMap(linesOf));
      // One mark written in two languages is one.
      const twin = marked.find((each) => !mark.faint && !each.faint && each.value === mark.value && /\p{Script=Arabic}/u.test(each.text) !== /\p{Script=Arabic}/u.test(text));
      if (twin) { twin.cells.push(...mark.cells); continue; }
      const { column } = mark.cells[0];
      // What it may answer: what is asked beside it or, by itself in its row, over it.
      const asked = [...linesOf(rest), ...beside].filter(begins);
      if (bare && !beside.some(says)) asked.push(...linesOf(words[row - 1]?.[column] ?? '').filter(begins));
      const answer = bare && asked.some((line) => DIVIDES.test(plainWords(line)));
      const columns = numbers.length || !over.length ? numbers : over;
      const heading = (columns.findLast((each) => each.column <= column) ?? columns[0])?.heading ?? reached.within.at(-1) ?? null;
      marked.push({ ...mark, stands, item, at: row, text: text.replace(/\s+/gu, ' ').trim(), answer,
        unsure: !mark.faint && ((bare && asked.length > 0) || asked.some((line) => OF_MARKS.test(plainWords(line)))), ...(answer ? { heading: null, depth: 1 } : among(heading, mark.faint)) });
    }
    marks.push(...marked);
    reached.begun ||= [...beside, ...found.flatMap(({ rest }) => linesOf(rest))].some(begins);
  }
  return marks;
}

/** Whether there may be a mark in it at all: most writing has none. */
const MAY_MARK = /\/|[\u2044\u2215\uFF0F]|(?<!\p{L})notes?(?!\p{L})|نقطة|نقط|نقاط|(?<!\p{L})(?:pts?|points?)(?!\p{L})/iu;

/** The marks writing has, from its top. `begins`: from which item on the exam has begun, whatever they say. */
export function marksIn<T extends MarkedWriting>(items: readonly T[], begins = items.length): WrittenMark<T>[] {
  const textsOf = (item: MarkedWriting): readonly string[] => (item.kind === 'text' ? ('fragment' in item ? item.fragment.paragraphs : item.paragraphs) : item.kind === 'table' ? item.rows.flat() : []);
  if (!items.some((item) => textsOf(item).some((words) => MAY_MARK.test(words)))) return [];
  const reached: Reached = { begun: false, within: [] };
  return items.flatMap((item, index) => {
    reached.begun ||= index >= begins;
    return item.kind === 'table' ? tableMarks(item, item.rows, reached) : item.kind === 'text' ? textMarks(item, textsOf(item), reached) : [];
  });
}

const sum = (marks: readonly WrittenMark[]) => roundPoints(marks.reduce((all, { value }) => all + value, 0));
/**
 * The marks that count together: those in an exercise are its own in parts,
 * unless they are more than it. « Exercice 1 » out of 20 is no sum of
 * exercises 2 and 3, whatever these make.
 */
function counted<T extends MarkedWriting>(marks: readonly WrittenMark<T>[]): WrittenMark<T>[] {
  type Open = { mark: WrittenMark<T> | null; within: WrittenMark<T>[] };
  const open: Open[] = [{ mark: null, within: [] }];
  const close = () => {
    const { mark, within } = open.pop()!;
    open.at(-1)!.within.push(mark!, ...(sum(within) > mark!.value ? within : []));
  };
  for (const mark of marks) {
    while (open.length > 1 && open.at(-1)!.mark!.depth >= mark.depth) close();
    open.push({ mark, within: [] });
  }
  while (open.length > 1) close();
  return open[0].within;
}

/** Whether marks are those of « Exercice 1 », « Exercice 2 » and so on, each with its own: their sum is the exam's, whatever number it makes. */
const isSeries = (marks: readonly WrittenMark[]) => marks.every(({ heading }, index) => heading !== null && heading.style === marks[0].heading!.style && heading.depth === 1 && heading.number === index + 1);

/**
 * Whether the others leave room for the first mark to be the whole exam's:
 * they have one for the first exercise too. Where exercise 1 has no other, or
 * they are all in it, the mark is its own.
 */
function leavesWhole(first: WrittenMark, others: readonly WrittenMark[]): boolean {
  const numbers = others.filter(({ heading }) => heading !== null);
  if (!numbers.length) return true;
  const beside = (mark: WrittenMark) => mark.item === first.item && mark.at === first.at;
  if (first.heading && numbers.every((mark) => mark.heading!.top === first.heading && !beside(mark))) return false;
  return numbers.some(({ heading }) => heading!.top === first.heading?.top || heading!.top.number === 1);
}

export type MarksRead<T extends MarkedWriting = MarkedWriting> = {
  /** The mark of the whole exam, where there is no doubt: School prints its own in its place. */
  whole: WrittenMark<T> | null;
  /** What the exam is marked out of by its writing; null when that does not say. */
  total: number | null;
  /** That is what its exercises add up to; no mark says it. */
  added: boolean;
};

/** What the marks say together, on an exam out of `expected`. */
export function readMarks<T extends MarkedWriting>(written: readonly WrittenMark<T>[], expected: number): MarksRead<T> {
  const marks = written.filter((mark) => !mark.answer);
  const said = marks.filter((mark) => !mark.faint);
  /** The exam's own mark; one that may be room for an answer says as much, and stays. */
  const whole = (mark: WrittenMark<T>) => ({ whole: mark.unsure ? null : mark, total: mark.value, added: false });
  const field = said.find((mark) => mark.stands === 'field');
  // Beside the pupil's name it is the exam's, whatever a second paper in the same file has over it.
  if (field) return whole(field);
  const first = said[0];
  if (!first) return { whole: null, total: null, added: false };
  const others = said.slice(1), faint = marks.filter((mark) => mark.faint);
  const units = counted(said);
  const adds = [said, marks, units, counted(marks)].some((all) => all.length > 1 && sum(all) === roundPoints(expected));
  const alone = first.stands === 'alone';
  const makeUp = (all: readonly WrittenMark<T>[]) => { const each = counted(all); return each.length > 1 && sum(each) === first.value && leavesWhole(first, all); };
  const total = makeUp(others), less = others.length > 0 && sum(others) < first.value && leavesWhole(first, others);
  // By itself under the pupil's fields, and the others less than it or making it up.
  if (alone && !others.length && !faint.some(({ value }) => value === first.value)) return whole(first);
  if (alone && isExamScale(first.value) && (total || (less && !adds))) return whole(first);
  if (adds) return { whole: null, total: roundPoints(expected), added: false };
  const top = (alone || first.stands === 'first') && isExamScale(first.value);
  if (top && !others.length) {
    // No exercise is worth more than the exam; one worth less may well be the mark of the first.
    if ((first.value > expected && leavesWhole(first, faint)) || (first.value === expected && (!faint.length || makeUp(faint)))) return whole(first);
    return { whole: null, total: first.value <= expected && (first.heading?.style === 'exercise' || faint.length || first.value === expected) ? null : first.value, added: false };
  }
  if (top && first.value >= Math.max(20, expected) && sum(said) !== 100 && (total || less)) return whole(first);
  if (top && total) return { whole: null, total: first.value, added: false };
  if (units.length > 1 && sum(units) > expected && (TOTALS.includes(sum(units)) || isSeries(units))) return { whole: null, total: sum(units), added: true };
  return { whole: null, total: said.find(({ value }) => value > expected && isExamScale(value))?.value ?? null, added: false };
}
