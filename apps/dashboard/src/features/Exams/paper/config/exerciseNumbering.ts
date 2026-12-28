import { EXAM_PAPER_LIMITS, freeTextFits, type ExamPaper, type FreeBlock } from '@sms/contracts';
import { updatePart, updateQuestion } from './examPaperModel';
import { exerciseNamed, framedHeading, isHeadingLine, numberLike } from './exerciseNames';
import { paperUnits } from './paperSpan';
import { cellWriting, withCellWriting } from './tableWriting';
import { freeValue, replaceWriting } from './writingFormat';

/**
 * « Exercice 2 : Je complète » is a question's own words, kept as the paper
 * was written, so moving or copying it leaves its number behind: 1, 2, 2, 3.
 * Here the exercises of a paper that numbered them in order are numbered in
 * order again once one was moved, copied, added or taken away, wherever they
 * name themselves: a question, a part's title, a table or a line left as
 * written. Numbers a teacher set in another order are theirs, and stay.
 */

/** An exercise's name on the paper: the block it is in, its line there. */
type Named = {
  id: string;
  /** Those it is numbered with: of its kind, in its part when each part numbers its own. */
  series: string;
  number: number;
  /** Whether it takes a number among the questions, as `questionNumbers` counts them. */
  counted: boolean;
  /** Its number were the unnamed questions before it counted too. */
  position: number;
  write: (paper: ExamPaper, number: number) => ExamPaper;
};

/** A line with its exercise's number changed. */
function withNumber(line: string, number: number): string {
  const name = exerciseNamed(line);
  return name ? `${line.slice(0, name.start)}${numberLike(name.written, number)}${line.slice(name.end)}` : line;
}

const withBlock = (paper: ExamPaper, id: string, change: (block: FreeBlock) => FreeBlock): ExamPaper => ({
  ...paper, freeBlocks: paper.freeBlocks?.map((block) => (block.id === id ? change(block) : block)),
});

/** Where the first words of a table are: a cell, and a line in it. */
function firstLine(rows: readonly (readonly string[])[]) {
  for (const [row, cells] of rows.entries()) {
    for (const [column, cell] of cells.entries()) {
      const line = cell.split('\n').findIndex((text) => text.trim());
      if (line >= 0) return { row, column, line, text: cell.split('\n')[line] };
    }
  }
  return null;
}

/** The exercises that name themselves, in the paper's order. */
function namedExercises(paper: ExamPaper): Named[] {
  const found: Named[] = [];
  const restart = paper.header.numbering === 'part';
  const first = paper.parts[0]?.id ?? '';
  const unnamed = new Map<string, number>();
  const counts = new Map<string, number>();
  let part = first;
  let headed = false;
  const add = (id: string, line: string, counted: boolean, write: Named['write'], heading = false) => {
    const name = exerciseNamed(line);
    if (!name || (heading && !isHeadingLine(line, name.end))) return false;
    const scope = restart ? part : '';
    const series = `${scope}:${name.series}`;
    const count = (counts.get(series) ?? 0) + 1;
    counts.set(series, count);
    found.push({ id, series, number: name.number, counted, position: count + (unnamed.get(scope) ?? 0), write });
    return true;
  };
  for (const unit of paperUnits(paper)) {
    if (unit.kind === 'title') {
      const { id, title } = unit.part;
      part = id;
      headed = false;
      add(id, title, false, (on, number) => updatePart(on, id, { title: withNumber(title, number) }));
    } else if (unit.kind === 'question') {
      const { id, prompt, sub } = unit.question;
      // A sub-question goes under its head's number.
      if (sub && headed) continue;
      headed = true;
      const [line] = prompt.split('\n');
      const named = add(id, line, true, (on, number) => updateQuestion(on, id, { prompt: `${withNumber(line, number)}${prompt.slice(line.length)}` }));
      const scope = restart ? part : '';
      if (!named) unnamed.set(scope, (unnamed.get(scope) ?? 0) + 1);
    } else if ('block' in unit && unit.block.kind === 'table') {
      const { block } = unit;
      const at = firstLine(block.rows);
      if (!at) continue;
      add(block.id, at.text, framedHeading(block) !== null, (on, number) => withBlock(on, block.id, (table) => {
        if (table.kind !== 'table') return table;
        const cell = cellWriting(table, at);
        return withCellWriting(table, at, renumbered(cell, at.line, number));
      }));
    } else if ('block' in unit && unit.block.kind === 'text') {
      const { block } = unit;
      freeValue(block).split('\n').forEach((line, index) => add(`${block.id}:${index}`, line, false,
        (on, number) => withBlock(on, block.id, (text) => (text.kind === 'text' ? renumbered(text, index, number) : text)), true));
    }
  }
  return found;
}

/** A text with the number of the exercise its line names changed, the look of its words kept. */
function renumbered(text: Extract<FreeBlock, { kind: 'text' }>, line: number, number: number) {
  const lines = freeValue(text).split('\n');
  const name = exerciseNamed(lines[line]);
  if (!name) return text;
  const start = lines.slice(0, line).reduce((sum, each) => sum + each.length + 1, 0);
  return replaceWriting(text, { start: start + name.start, end: start + name.end }, numberLike(name.written, number));
}

const bySeries = (exercises: readonly Named[]) => exercises.reduce((all, each) => all.set(each.series, [...all.get(each.series) ?? [], each]), new Map<string, Named[]>());

/** How a series was numbered: with the unnamed questions among them, or one after the other; null for neither. */
function orderOf(series: readonly Named[]): 'position' | 'following' | null {
  if (!series.length) return null;
  if (series.every(({ counted, number, position }) => counted && number === position)) return 'position';
  return series.every(({ number }, index) => number === series[0].number + index) ? 'following' : null;
}

/**
 * What stands where, for the numbers to follow: the parts, the questions that
 * take a number and the tables. A table only added keeps its own number: it
 * may be the first of another paper's.
 */
function placesOf(paper: ExamPaper, tables: ReadonlySet<string>) {
  let headed = false;
  return paperUnits(paper).flatMap((unit) => {
    if (unit.kind === 'title') { headed = false; return [unit.part.id]; }
    if (unit.kind === 'question') { const sub = unit.question.sub && headed; headed = true; return sub ? [] : [unit.question.id]; }
    return 'block' in unit && unit.block.kind === 'table' && tables.has(unit.block.id) ? [unit.block.id] : [];
  }).join(' ');
}

/** `after`, a change made of `before`, with its exercises numbered in order again when they were before it and it moved, added or removed one, or changed how the paper is numbered. */
export function withExercisesNumbered(before: ExamPaper, after: ExamPaper): ExamPaper {
  if (before === after) return after;
  const tables = new Set((before.freeBlocks ?? []).filter((block) => block.kind === 'table').map(({ id }) => id));
  // Numbered across the paper, then from 1 in each part, or back: the exercises that name themselves follow too.
  const renumbered = (before.header.numbering ?? 'paper') !== (after.header.numbering ?? 'paper');
  if (!renumbered && placesOf(before, tables) === placesOf(after, tables)) return after;
  const was = bySeries(namedExercises(before));
  if (!was.size) return after;
  const seriesOf = new Map([...was].flatMap(([series, named]) => named.map(({ id }) => [id, series] as const)));
  let next = after;
  for (const [series, named] of bySeries(namedExercises(after))) {
    // The series they come from: this one, and those of the exercises brought here from another part.
    const from = new Set([...(was.has(series) ? [series] : []), ...named.flatMap(({ id }) => seriesOf.get(id) ?? [])]);
    const orders = [...from].map((each) => orderOf(was.get(each)!));
    if (!orders.length || orders.includes(null)) continue;
    const byPosition = named.every(({ counted }) => counted) && orders.every((order) => order === 'position');
    const first = was.get(series)?.[0].number ?? 1;
    named.forEach(({ number, position, write }, index) => {
      const own = byPosition ? position : first + index;
      if (own !== number) next = write(next, own);
    });
  }
  if (next === after) return after;
  // « Exercice 10 » is a character longer than « Exercice 9 »: never a paper the server refuses for it.
  const fits = next.parts.every(({ title, questions }) => title.length <= EXAM_PAPER_LIMITS.partTitle && questions.every(({ prompt }) => prompt.length <= EXAM_PAPER_LIMITS.prompt))
    && freeTextFits(next.freeBlocks ?? []);
  return fits ? next : after;
}
