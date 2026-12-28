import {
  EXAM_PAPER_LIMITS, freeTextFits, graphemeBounds, paperPictureCount,
  type ExamPaper, type ExamPaperPart, type ExamPaperQuestion, type FreeBlock, type FreeTextBlock,
} from '@sms/contracts';
import { copyQuestion, createPart, groupStart, headAfter, newPaperId, questionCount, withoutSub } from './examPaperModel';
import { cellsState, formatCells } from './freeTable';
import { gaps, openBlocks, splitBlocks, withoutOnce, writingAt, writingRequestFits, type FreeSelection } from './paperFreeText';
import { paperItemPictureCount } from './paperImage';
import { BLOCK } from './paperPages';
import { cellOfId } from './tableWriting';
import {
  formatWriting, freeValue, isCharacterCommand, joinWriting, replaceWriting, sliceWriting, writingState, WRITING_STYLE_KEYS,
  type WritingCommand, type WritingState,
} from './writingFormat';

/**
 * One selection over the whole paper, as in a word processor. The paper is
 * read as one list of units in its printed order: a text, whose characters are
 * chosen one by one, and what is chosen whole (a table, a picture, an answer
 * area, a question, a part's title). Copying, removing, pasting and formatting
 * are changes to that list, made back into a paper.
 */

export type SpanUnit =
  | { key: string; kind: 'title'; part: ExamPaperPart }
  | { key: string; kind: 'question'; question: ExamPaperQuestion }
  | { key: string; kind: FreeBlock['kind']; block: FreeBlock };

/** A place in the list: a character of a text, before (0) or after (1) anything else; `whole`, the unit itself. */
export type SpanPoint = { key: string; offset: number; whole?: undefined } | { key: string; whole: true; offset?: undefined };
/** From where the selection began to where it was brought, in either order. */
export type PaperSpan = { anchor: SpanPoint; focus: SpanPoint };
type Place = { index: number; offset: number };
/** The same against a paper, in reading order. */
export type SpanRange = { units: SpanUnit[]; from: Place; to: Place };
/** What a selection takes of a unit: of a text, its characters from `start` to `end`. */
export type SpanPiece = { unit: SpanUnit; start: number; end: number };

const blockKey = (block: FreeBlock) => (block.kind === 'text' ? BLOCK.free(block.id) : block.kind === 'table' ? BLOCK.table(block.id)
  : block.kind === 'image' ? BLOCK.image(block.id) : BLOCK.lines(block.id));
const blockUnit = (block: FreeBlock): SpanUnit => ({ key: blockKey(block), kind: block.kind, block });
const titleUnit = (part: ExamPaperPart): SpanUnit => ({ key: BLOCK.part(part.id), kind: 'title', part });
const questionUnit = (question: ExamPaperQuestion): SpanUnit => ({ key: BLOCK.question(question.id), kind: 'question', question });
export const unitText = (unit: SpanUnit | undefined): FreeTextBlock | null => (unit && 'block' in unit && unit.block.kind === 'text' ? unit.block : null);
export const unitLength = (unit: SpanUnit) => { const text = unitText(unit); return text ? freeValue(text).length : 1; };

const flows = new WeakMap<ExamPaper, SpanUnit[]>();
/** The paper's units in reading order. The header and the reading text are fields of their own, outside it. */
export function paperUnits(paper: ExamPaper): SpanUnit[] {
  const known = flows.get(paper);
  if (known) return known;
  const units: SpanUnit[] = [];
  let part: string | null = null;
  for (const gap of gaps(paper)) {
    const own = paper.parts.find((item) => item.id === gap.partId);
    if (own && own.id !== part) { units.push(titleUnit(own)); part = own.id; }
    units.push(...writingAt(paper, gap.partId, gap.beforeQuestionId).map(blockUnit));
    const question = own?.questions.find((item) => item.id === gap.beforeQuestionId);
    if (question) units.push(questionUnit(question));
  }
  flows.set(paper, units);
  return units;
}

/** The selection on this paper; null when something it stood on is gone. */
export function spanRange(paper: ExamPaper, { anchor, focus }: PaperSpan): SpanRange | null {
  const units = paperUnits(paper);
  const place = (point: SpanPoint) => {
    const index = units.findIndex((unit) => unit.key === point.key);
    return index < 0 ? null : { index, at: point.whole ? 0.5 : Math.max(0, Math.min(point.offset, unitLength(units[index]))), whole: Boolean(point.whole) };
  };
  const [a, b] = [place(anchor), place(focus)];
  if (!a || !b) return null;
  const [first, last] = a.index < b.index || (a.index === b.index && a.at <= b.at) ? [a, b] : [b, a];
  return {
    units,
    from: { index: first.index, offset: first.whole ? 0 : first.at },
    to: { index: last.index, offset: last.whole ? unitLength(units[last.index]) : last.at },
  };
}

/** Every unit from the first to the last, the title of a part only when the whole part goes with it. */
export function spanPieces({ units, from, to }: SpanRange): SpanPiece[] {
  const reach = (index: number) => ({ start: index === from.index ? from.offset : 0, end: index === to.index ? to.offset : unitLength(units[index]) });
  const wholly = (index: number) => {
    if (index < from.index || index > to.index) return false;
    const { start, end } = reach(index);
    return start === 0 && end === unitLength(units[index]);
  };
  const pieces: SpanPiece[] = [];
  for (let index = from.index; index <= to.index; index++) {
    const unit = units[index];
    const { start, end } = reach(index);
    if (unit.kind === 'title') {
      let last = index;
      while (units[last + 1] && units[last + 1].kind !== 'title') last++;
      if (wholly(index) && wholly(last)) pieces.push({ unit, start, end });
    } else if (end > start || (unit.kind === 'text' && index > from.index && index < to.index)) pieces.push({ unit, start, end });
  }
  return pieces;
}

/** Whether it goes past one text: otherwise that text's own field selects it. */
export function spansUnits(range: SpanRange) {
  const pieces = spanPieces(range);
  return pieces.length > 1 || (pieces.length === 1 && pieces[0].unit.kind !== 'text');
}

/** Everything the paper holds; null when it holds nothing. */
export function wholeSpan(paper: ExamPaper): PaperSpan | null {
  const units = paperUnits(paper);
  const last = units.at(-1);
  return last ? { anchor: { key: units[0].key, offset: 0 }, focus: { key: last.key, offset: unitLength(last) } } : null;
}

/** How many of each thing it takes, to say it. */
export function spanCounts(range: SpanRange) {
  const counts = { paragraphs: 0, tables: 0, images: 0, lines: 0, questions: 0 };
  for (const { unit, start, end } of spanPieces(range)) {
    const text = unitText(unit);
    if (text) counts.paragraphs += freeValue(text).slice(start, end).split('\n').filter((line) => line.trim()).length;
    else if (unit.kind === 'table') counts.tables += 1;
    else if (unit.kind === 'image') counts.images += 1;
    else if (unit.kind === 'lines') counts.lines += 1;
    else if (unit.kind === 'question') counts.questions += 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

/** Where the teacher is writing, as a place of the list. */
export function pointOf(paper: ExamPaper, at: FreeSelection): SpanPoint | null {
  const units = paperUnits(paper);
  const id = cellOfId(at.id)?.tableId ?? at.id;
  const own = id ? units.find((unit) => 'block' in unit && unit.block.id === id) : undefined;
  if (own) return own.kind === 'text' ? { key: own.key, offset: at.end } : { key: own.key, whole: true };
  const before = at.beforeBlockId ? units.find((unit) => 'block' in unit && unit.block.id === at.beforeBlockId)
    : at.beforeQuestionId ? units.find((unit) => unit.kind === 'question' && unit.question.id === at.beforeQuestionId) : undefined;
  if (before) return { key: before.key, offset: 0 };
  let end = at.partId ? units.findIndex((unit) => unit.key === BLOCK.part(at.partId!)) : -1;
  if (at.partId && end < 0) return null;
  while (units[end + 1] && units[end + 1].kind !== 'title') end++;
  if (units[end]) return { key: units[end].key, offset: unitLength(units[end]) };
  return units[0] ? { key: units[0].key, offset: 0 } : null;
}

/** The caret for a place of the list: in the text there, else in the gap before or after what stands there. */
export function caretAt(paper: ExamPaper, { index, offset }: Place): FreeSelection {
  const units = paperUnits(paper);
  const inside = (text: FreeTextBlock, at: number): FreeSelection => ({ partId: text.partId, beforeQuestionId: text.beforeQuestionId, id: text.id, start: at, end: at });
  const here = unitText(units[index]);
  if (here) return inside(here, Math.min(offset, freeValue(here).length));
  const next = index + (offset > 0 ? 1 : 0);
  const after = unitText(units[next]);
  if (after) return inside(after, 0);
  const before = unitText(units[next - 1]);
  if (before) return inside(before, freeValue(before).length);
  const unit = units[next];
  const heading = units.slice(0, next).findLast((item) => item.kind === 'title');
  const partId = heading?.kind === 'title' ? heading.part.id : null;
  if (unit && 'block' in unit) return { partId, beforeQuestionId: unit.block.beforeQuestionId, beforeBlockId: unit.block.id, start: 0, end: 0 };
  return { partId, beforeQuestionId: unit?.kind === 'question' ? unit.question.id : null, start: 0, end: 0 };
}

/** The selection taken one step further: a character, or a paragraph or a whole thing (`block`). Part titles are not stops. */
export function stepSpan(paper: ExamPaper, span: PaperSpan, by: 'character' | 'block', direction: 1 | -1): PaperSpan {
  const units = paperUnits(paper);
  const index = units.findIndex((unit) => unit.key === span.focus.key);
  if (index < 0) return span;
  const to = (focus: SpanPoint): PaperSpan => ({ anchor: span.anchor, focus });
  const text = unitText(units[index]);
  if (text && !span.focus.whole) {
    const value = freeValue(text);
    const at = Math.min(span.focus.offset, value.length);
    if (direction > 0 ? at < value.length : at > 0) return to({ key: units[index].key, offset: by === 'block' ? paragraphEdge(value, at, direction) : characterEdge(value, at, direction) });
  }
  const from = units.findIndex((item) => item.key === span.anchor.key);
  // Back towards where it began, it lets go of one thing at a time; on from there, it takes one.
  const letsGo = (at: number) => (direction > 0 ? at < from : at > from);
  if (!text && (span.focus.whole ? letsGo(index) : direction > 0 ? span.focus.offset === 0 : span.focus.offset > 0)) return to({ key: units[index].key, offset: direction > 0 ? 1 : 0 });
  let next = index + direction;
  while (units[next]?.kind === 'title') next += direction;
  const unit = units[next];
  // Past the last thing: nothing more to take.
  if (!unit) return span;
  const words = unitText(unit);
  if (!words) return to(letsGo(next) ? { key: unit.key, offset: direction > 0 ? 1 : 0 } : { key: unit.key, whole: true });
  const value = freeValue(words);
  const edge = direction > 0 ? 0 : value.length;
  // Its edge selects nothing more: every step shows.
  return to({ key: unit.key, offset: by === 'block' ? paragraphEdge(value, edge, direction) : characterEdge(value, edge, direction) });
}
function characterEdge(value: string, at: number, direction: 1 | -1) {
  const bounds = graphemeBounds(value);
  return direction > 0 ? bounds.find((place) => place > at) ?? value.length : bounds.findLast((place) => place < at) ?? 0;
}
function paragraphEdge(value: string, at: number, direction: 1 | -1) {
  if (direction < 0) return at > 1 ? value.lastIndexOf('\n', at - 2) + 1 : 0;
  const end = value.indexOf('\n', value[at] === '\n' ? at + 1 : at);
  return end < 0 ? value.length : end;
}

// ---------------------------------------------------------------------------
// The list made back into a paper
// ---------------------------------------------------------------------------

/** The paper these units make, its header, its reading text and the rest as they are. */
function paperOf(paper: ExamPaper, units: readonly SpanUnit[]): ExamPaper {
  const parts: ExamPaperPart[] = [];
  const blocks: FreeBlock[] = [];
  let part: ExamPaperPart | undefined;
  let waiting: FreeBlock[] = [];
  const settle = (beforeQuestionId: string | null) => {
    const partId = part?.id ?? null;
    for (const block of waiting) blocks.push(block.partId === partId && block.beforeQuestionId === beforeQuestionId ? block : { ...block, partId, beforeQuestionId });
    waiting = [];
  };
  for (const unit of units) {
    if (unit.kind === 'title') {
      settle(null);
      part = { ...unit.part, questions: [] };
      parts.push(part);
    } else if (unit.kind === 'question') {
      settle(unit.question.id);
      part?.questions.push(unit.question);
    } else if ('block' in unit) waiting.push(unit.block);
  }
  settle(null);
  const { freeBlocks: _blocks, ...rest } = paper;
  return { ...rest, parts, ...(paper.freeBlocks || blocks.length ? { freeBlocks: blocks } : {}) };
}

/**
 * Two texts left side by side become one, its paragraphs after the other's,
 * and `place` goes with its words. `at`: where the second one stands.
 */
function closeSeam(units: SpanUnit[], at: number, place: Place): { units: SpanUnit[]; place: Place } {
  const [before, after] = [unitText(units[at - 1]), unitText(units[at])];
  if (!before || !after) return { units, place };
  return {
    units: units.toSpliced(at - 1, 2, blockUnit(joinWriting(before, after))),
    place: place.index === at ? { index: at - 1, offset: place.offset + freeValue(before).length + 1 } : place.index > at ? { ...place, index: place.index - 1 } : place,
  };
}

const startsParagraph = (value: string, at: number) => at === 0 || value[at - 1] === '\n';

/** Sub-questions whose own question went away: the first one left takes its place. */
function withHeads(paper: ExamPaper, units: SpanUnit[]): SpanUnit[] {
  const kept = new Set(units.flatMap((unit) => (unit.kind === 'question' ? [unit.question.id] : [])));
  const heirs = new Map<string, ExamPaperQuestion>();
  for (const part of paper.parts) {
    const orphaned = new Set<string>();
    part.questions.forEach((question, index) => {
      const head = part.questions[groupStart(part, index)];
      if (head.id === question.id || !kept.has(question.id) || kept.has(head.id) || orphaned.has(head.id)) return;
      orphaned.add(head.id);
      heirs.set(question.id, head);
    });
  }
  return units.map((unit) => {
    const head = unit.kind === 'question' ? heirs.get(unit.question.id) : undefined;
    return unit.kind === 'question' && head ? questionUnit(headAfter(head, unit.question)) : unit;
  });
}

/**
 * The selection taken away, as Word takes it: the words left on its two sides
 * come together, a part goes when all of it was chosen and keeps its title
 * otherwise. `typed`: the words that take its place. `at`: where the caret goes.
 */
export function removeSpan(paper: ExamPaper, range: SpanRange, typed = ''): { paper: ExamPaper; at: FreeSelection } {
  const { units, from, to } = range;
  const gone = new Set(spanPieces(range).map((piece) => piece.unit.key));
  const [first, last] = [unitText(units[from.index]), unitText(units[to.index])];
  const done = (list: SpanUnit[], place: Place) => {
    const next = paperOf(paper, list);
    return { paper: next, at: caretAt(next, place) };
  };
  if (first && from.index === to.index) {
    const block = replaceWriting(first, { start: from.offset, end: to.offset }, typed);
    return done(units.with(from.index, blockUnit(block)), { index: from.index, offset: from.offset + typed.length });
  }

  const before = units.slice(0, from.index);
  const middle = units.slice(from.index + 1, to.index).filter((unit) => !gone.has(unit.key));
  const firstValue = first ? freeValue(first) : '';
  const lastValue = last ? freeValue(last) : '';
  const inParagraph = Boolean(first) && !startsParagraph(firstValue, from.offset);
  const head: SpanUnit[] = [];
  const tail: SpanUnit[] = [];
  /** Where the caret goes in `head`; none when it goes before what follows. */
  let caret: number | null = null;
  if (first && last && !middle.length && (typed || inParagraph)) {
    // Cut inside a paragraph, or with words to write there: the two ends make one paragraph.
    const joined = replaceWriting(joinWriting(first, last), { start: from.offset, end: firstValue.length + 1 + to.offset }, typed);
    const left = lastValue.slice(to.offset).split('\n')[0];
    head.push(blockUnit(left && !inParagraph ? withLookOf(joined, from.offset, last, to.offset) : joined));
    caret = from.offset + typed.length;
  } else {
    if (first) {
      // Whole paragraphs taken leave no empty line behind them.
      const kept = typed || inParagraph ? from.offset : Math.max(0, from.offset - 1);
      if (from.offset > 0 || typed) {
        const block = sliceWriting(first, 0, kept);
        head.push(blockUnit(typed ? replaceWriting(block, { start: kept, end: kept }, typed) : block));
        caret = kept + typed.length;
      }
    } else {
      if (!gone.has(units[from.index].key)) head.push(units[from.index]);
      if (typed) {
        // Typed over a table or a question: a paragraph of its own takes their place.
        head.push(blockUnit({ id: newPaperId(), kind: 'text', partId: null, beforeQuestionId: null, paragraphs: [typed] }));
        caret = typed.length;
      }
    }
    if (last) {
      const start = to.offset > 0 && lastValue[to.offset] === '\n' ? to.offset + 1 : to.offset;
      if (to.offset === 0) tail.push(units[to.index]);
      else if (to.offset < lastValue.length) tail.push(blockUnit(sliceWriting(last, start, lastValue.length)));
      // Whole paragraphs taken: the caret goes before what follows them, as Word puts it.
      if (!typed && !inParagraph && tail.length) caret = null;
    } else if (!gone.has(units[to.index].key)) tail.push(units[to.index]);
  }

  let list = withHeads(paper, [...before, ...head, ...middle, ...tail, ...units.slice(to.index + 1)]);
  const tailAt = before.length + head.length + middle.length;
  let place: Place = caret === null ? { index: tail.length ? tailAt : before.length + head.length, offset: 0 } : { index: before.length + head.length - 1, offset: caret };
  // From the far end, so that the places before do not move.
  for (const seam of new Set([tailAt + tail.length, tailAt, before.length + head.length, before.length])) ({ units: list, place } = closeSeam(list, seam, place));
  // Nothing left in a text that only its own words kept there.
  const empty = unitText(list[place.index]);
  if (!typed && empty && !freeValue(empty) && !empty.layout?.some((item) => item.points)) { list = list.toSpliced(place.index, 1); place = { index: place.index, offset: 0 }; }
  return done(list, place);
}

/** The paragraph at `offset` with the look and the points of the one `source` has at `from`, whose words it now is. */
function withLookOf(block: FreeTextBlock, offset: number, source: FreeTextBlock, from: number): FreeTextBlock {
  const paragraph = (text: FreeTextBlock, at: number) => freeValue(text).slice(0, at).split('\n').length - 1;
  const index = paragraph(block, offset);
  const own = source.layout?.find((item) => item.index === paragraph(source, from));
  const layout = [...(block.layout ?? []).filter((item) => item.index !== index), ...(own ? [{ ...own, index }] : [])].sort((a, b) => a.index - b.index);
  const { layout: _layout, ...rest } = block;
  return layout.length ? { ...rest, layout } : rest;
}

// ---------------------------------------------------------------------------
// Copied, then put somewhere
// ---------------------------------------------------------------------------

/** What was copied, in order. `cut`: its first or last paragraph is only an end of one, to go on with the words it is put beside. */
export type SpanContent = { units: SpanUnit[]; cut: { start: boolean; end: boolean } };

export function copySpan(range: SpanRange): SpanContent | null {
  const pieces = spanPieces(range);
  if (!pieces.length) return null;
  const cut = { start: false, end: false };
  const units = pieces.map(({ unit, start, end }, index) => {
    const text = unitText(unit);
    if (!text) return unit.kind === 'title' ? titleUnit({ ...unit.part, questions: [] }) : unit;
    const value = freeValue(text);
    const block = sliceWriting(text, start, end);
    if (index === pieces.length - 1 && end < value.length && value[end] !== '\n') cut.end = true;
    if (startsParagraph(value, start)) return blockUnit(block);
    if (index === 0) cut.start = true;
    // The paragraph's number, its points and its page stay with its beginning.
    return blockUnit(withoutOnce(block, 0));
  });
  return { units, cut };
}

export type SpanPlaced = { outcome: 'placed'; paper: ExamPaper; at: FreeSelection } | { outcome: 'limit' | 'pictures' | 'caret' };

/** Copies with ids of their own; a sub-question copied without its question is one of its own. */
function copies(units: readonly SpanUnit[]): SpanUnit[] {
  let headed = false;
  return units.map((unit) => {
    if (unit.kind === 'title') {
      headed = false;
      return titleUnit({ ...unit.part, id: newPaperId(), questions: [] });
    }
    if (unit.kind === 'question') {
      const copy = copyQuestion(unit.question);
      const own = copy.sub && !headed ? withoutSub(copy) : copy;
      headed = true;
      return questionUnit(own);
    }
    return 'block' in unit ? blockUnit({ ...structuredClone(unit.block), id: newPaperId() }) : unit;
  });
}

/**
 * What was copied put at the caret, whole or not at all. Words go on with the
 * ones they are put beside when they were cut from a paragraph; a question put
 * before the first part begins one; parts copied whole go after the caret's.
 */
export function pasteSpan(paper: ExamPaper, caret: FreeSelection, content: SpanContent): SpanPlaced {
  const siblings = writingAt(paper, caret.partId, caret.beforeQuestionId);
  // On a table (or in a cell of it), a picture or an answer area: after it.
  const hostId = cellOfId(caret.id)?.tableId ?? caret.id;
  const object = siblings.findIndex((block) => block.id === hostId && block.kind !== 'text');
  const at: FreeSelection = object < 0 ? caret
    : { partId: caret.partId, beforeQuestionId: caret.beforeQuestionId, beforeBlockId: siblings[object + 1]?.id, start: 0, end: 0 };

  const units = paperUnits(paper);
  const heading = at.partId ? units.findIndex((unit) => unit.key === BLOCK.part(at.partId!)) : -1;
  if (at.partId && heading < 0) return { outcome: 'caret' };
  let end = heading + 1;
  while (units[end] && units[end].kind !== 'title') end++;
  const gapEnd = at.beforeQuestionId ? units.findIndex((unit) => unit.key === BLOCK.question(at.beforeQuestionId!)) : end;
  const opened = openBlocks(siblings, at, newPaperId());
  if (gapEnd < 0 || !opened) return { outcome: 'caret' };

  const copied = copies(content.units);
  const firstPart = copied.findIndex((unit) => unit.kind === 'title');
  let inside = firstPart < 0 ? copied : copied.slice(0, firstPart);
  const parts = firstPart < 0 ? [] : copied.slice(firstPart);
  let { left, right } = inside.length ? opened : { left: siblings, right: [] as FreeBlock[] };

  // Put between a question and its sub-questions, or between two of them: one of them.
  const following = units[gapEnd];
  if (following?.kind === 'question' && following.question.sub && units.slice(heading + 1, gapEnd).some((unit) => unit.kind === 'question')) {
    inside = inside.map((unit) => (unit.kind === 'question' ? questionUnit({ ...unit.question, sub: true }) : unit));
  }

  // Words cut from a paragraph go on with the paragraph they are put in.
  const split = at.id && inside.length ? splitBlocks(siblings, at, newPaperId()) : null;
  const host = siblings.find((block) => block.id === at.id);
  const value = host?.kind === 'text' ? freeValue(host) : '';
  const opening = unitText(inside[0]);
  const previous = split?.left.at(-1);
  if (opening && content.cut.start && previous?.kind === 'text' && !startsParagraph(value, at.start)) {
    const length = freeValue(previous).length;
    inside = [blockUnit(replaceWriting(previous, { start: length, end: length }, opening)), ...inside.slice(1)];
    left = split!.left.slice(0, -1);
  }
  const closing = unitText(inside.at(-1));
  let written = closing ? freeValue(closing).length : 1;
  const next = split?.right[0];
  if (closing && !parts.length && content.cut.end && next?.kind === 'text' && at.end < value.length && value[at.end] !== '\n') {
    inside = [...inside.slice(0, -1), blockUnit(replaceWriting(closing, { start: written, end: written }, next))];
    right = split!.right.slice(1);
  }
  // A question needs a part: what is written before the parts goes on in one that begins there.
  const firstQuestion = heading < 0 ? inside.findIndex((unit) => unit.kind === 'question') : -1;
  if (firstQuestion >= 0) inside = inside.toSpliced(firstQuestion, 0, titleUnit(createPart()));

  const start = gapEnd - siblings.length + left.length;
  const partsAt = start + inside.length + right.length + (end - gapEnd);
  let list = [...units.slice(0, gapEnd - siblings.length), ...left.map(blockUnit), ...inside, ...right.map(blockUnit), ...units.slice(gapEnd, end), ...parts, ...units.slice(end)];
  if (parts.length) written = unitLength(parts.at(-1)!);
  let place: Place = { index: (parts.length ? partsAt + parts.length : start + inside.length) - 1, offset: written };
  for (const seam of [start + inside.length, start]) ({ units: list, place } = closeSeam(list, seam, place));

  const result = paperOf(paper, list);
  if (paperPictureCount(result) > Math.max(EXAM_PAPER_LIMITS.images, paperPictureCount(paper))
    || paperItemPictureCount(result) > Math.max(EXAM_PAPER_LIMITS.itemPictures, paperItemPictureCount(paper))) return { outcome: 'pictures' };
  return spanFits(result) ? { outcome: 'placed', paper: result, at: caretAt(result, place) } : { outcome: 'limit' };
}

/** Whether the paper holds no more than the server takes. */
export const spanFits = (paper: ExamPaper) => paper.parts.length <= EXAM_PAPER_LIMITS.parts && questionCount(paper) <= EXAM_PAPER_LIMITS.questions
  && freeTextFits(paper.freeBlocks ?? []) && writingRequestFits(paper);

// ---------------------------------------------------------------------------
// Formatted, and kept for another paper
// ---------------------------------------------------------------------------

const wholeTable = (rows: string[][]) => ({ top: 0, left: 0, bottom: rows.length - 1, right: rows[0].length - 1 });
function pieceState({ unit, start, end }: SpanPiece): WritingState | null {
  if (!('block' in unit)) return null;
  if (unit.block.kind === 'text') return writingState(unit.block, { start, end });
  return unit.block.kind === 'table' ? cellsState(unit.block, wholeTable(unit.block.rows)) : null;
}
const hasWords = ({ unit, start, end }: SpanPiece) => 'block' in unit && (unit.block.kind === 'text' ? /\S/u.test(freeValue(unit.block).slice(start, end))
  : unit.block.kind === 'table' && unit.block.rows.some((row) => row.some((cell) => cell.trim())));

/** The formatting all its words share, as the bar shows a selection's. Questions keep their own, set in their own tools. */
export function spanState(range: SpanRange): WritingState {
  const states = spanPieces(range).filter(hasWords).flatMap((piece) => pieceState(piece) ?? []);
  const style = { ...states[0]?.style };
  for (const state of states) for (const key of WRITING_STYLE_KEYS) if (state.style[key] !== style[key]) delete style[key];
  const mixedSize = states.some((state) => state.mixedSize || state.style.size !== states[0].style.size || state.style.pt !== states[0].style.pt);
  return { style, paragraph: states[0]?.paragraph ?? {}, ...(mixedSize ? { mixedSize } : {}), cell: true };
}

/** A command on every word and paragraph chosen, in texts and in tables. */
export function formatSpan(paper: ExamPaper, range: SpanRange, command: WritingCommand): ExamPaper {
  if ('points' in command || 'typedPoints' in command) return paper;
  const on = 'toggle' in command && Boolean(spanState(range).style[command.toggle]);
  const changed = new Map<string, FreeBlock>();
  for (const piece of spanPieces(range)) {
    const { unit, start, end } = piece;
    if (!('block' in unit) || (isCharacterCommand(command) && !('clear' in command) && !hasWords(piece))) continue;
    // On for some only: on for all, as for a selection of words.
    if ('toggle' in command && Boolean(pieceState(piece)?.style[command.toggle]) !== on) continue;
    if (unit.block.kind === 'text') changed.set(unit.block.id, formatWriting(unit.block, { start, end }, command));
    else if (unit.block.kind === 'table') changed.set(unit.block.id, formatCells(unit.block, wholeTable(unit.block.rows), command));
  }
  return changed.size ? { ...paper, freeBlocks: paper.freeBlocks?.map((block) => changed.get(block.id) ?? block) } : paper;
}

/** What it takes, to keep for another paper (ReuseDialog): its items, and the place of the paper they are in. */
export function spanKept(paper: ExamPaper, range: SpanRange): { at: FreeSelection; keys: string[] } {
  const { partId, keys } = spanReuse(range);
  const at = caretAt(paper, range.from);
  const part = paper.parts.find((item) => item.id === partId);
  return { at: at.partId === partId ? at : { partId, beforeQuestionId: part?.questions[0]?.id ?? null, start: 0, end: 0 }, keys };
}

/** What it takes as the bank names things (paperReuse), in the place of the paper it begins in: the opening, or one part. */
export function spanReuse(range: SpanRange): { partId: string | null; keys: string[] } {
  const { units } = range;
  const placeOf = (index: number) => {
    const heading = units.slice(0, index + 1).findLast((unit) => unit.kind === 'title');
    return heading?.kind === 'title' ? heading.part.id : null;
  };
  const pieces = spanPieces(range);
  const partId = pieces[0] ? placeOf(units.indexOf(pieces[0].unit)) : null;
  const keys = pieces.filter(({ unit }) => placeOf(units.indexOf(unit)) === partId).flatMap(({ unit, start, end }) => {
    if (unit.kind === 'title') return [unit.part.id];
    if (unit.kind === 'question') return [unit.question.id];
    const text = unitText(unit);
    if (!text) return 'block' in unit ? [unit.block.id] : [];
    let offset = 0;
    return text.paragraphs.flatMap((words, index) => {
      const chosen = words.trim() !== '' && start <= offset + words.length && end > offset;
      offset += words.length + 1;
      return chosen ? [`${text.id}:${index}`] : [];
    });
  });
  return { partId, keys };
}
