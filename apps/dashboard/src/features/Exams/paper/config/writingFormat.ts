import {
  isPointStep, EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_SIZE_VALUES, WRITING_LIMITS, graphemeBounds,
  type ExamPaperTextStyle, type FreeImageBlock, type FreeLinesBlock, type FreeTableBlock, type FreeTextBlock,
  type WritingFont, type WritingHighlight, type WritingLayout, type WritingRun, type WritingScript, type WritingStyle,
} from '@sms/contracts';
import { writtenAmount, writtenPoints } from './writtenPoints';

export type TextRange = { start: number; end: number };
export type WritingCommand =
  | { toggle: ExamPaperTextStyle | 'strike' }
  /** Words below or above the line, or back on it. */
  | { script: WritingScript | null }
  | { size: -1 | 1 }
  /** An exact size in points, as typed in the bar's size field. */
  | { pt: number }
  | { font: WritingFont | null }
  | { color: string | null }
  | { highlight: WritingHighlight | null }
  /** The format painter: the words take exactly this formatting. */
  | { apply: WritingStyle }
  /** Clear formatting: the words lose theirs, and their paragraphs their heading, alignment, indent and spacing. */
  | { clear: true }
  /** The paragraphs one step further in, or back. */
  | { indent: -1 | 1 }
  | { paragraph: WritingLayout }
  /** The instruction's points, or none: on the last paragraph the selection reaches, never on several. */
  | { points: number | null }
  /** The points typed in that instruction, « (2 pts) », made its points, where they are written. */
  | { typedPoints: true };
/** `points`: those of the instruction the selection ends in; `typed`, points typed in it while it has none. */
export type WritingState = {
  style: WritingStyle; paragraph: WritingLayout; points?: number; typed?: TypedPoints;
  /** The size the words at the caret show at, in points, where they have no exact one: the bar's size field shows it. */
  shownPt?: number;
  /** The selection's words are of several sizes: the size field shows none, as Word's. */
  mixedSize?: true;
  /** In a table's cell: no points, page break, answer lines or question of its own. */
  cell?: true;
  /** The selection goes over several things of the paper (paperSpan), named here: no equation or line break either. */
  span?: string;
};
export type TypedPoints = { start: number; end: number; text: string; value: number };

// « (2 pts) », « (1,5 point) », « (2p) », « (2 ن) », « (1.5 نقطة) »: a number and a word for points, in brackets.
export const TYPED_POINTS = /[(（]\s*([0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?)\s*(?:pts?|points?|p|ن|نقط(?:ة|تان|ات)?)\s*\.?\s*[)）]/giu;

/**
 * Points typed in the instruction the selection ends in, which the author may
 * make its points: the last such mark, when it is a whole number of halves
 * above 0 and the paragraph has no points yet. They stay where they are
 * written (`pointsWritten`).
 */
export function typedPoints(block: FreeTextBlock, range: TextRange): TypedPoints | undefined {
  const text = freeValue(block);
  const index = paragraphAt(text, Math.max(range.start, range.end - 1));
  if (paragraphStyle(block, index).points) return undefined;
  const base = index ? nthBreak(text, index) + 1 : 0;
  const paragraph = text.slice(base, text.indexOf('\n', base) < 0 ? text.length : text.indexOf('\n', base));
  const mark = writtenPoints(paragraph);
  return mark ? { ...mark, start: base + mark.start, end: base + mark.end } : undefined;
}

/** The last points typed in a paragraph's words from `from` on, with the space that separates them; none when they are not points a paragraph can have. */
export function pointsMark(paragraph: string, from = 0): TypedPoints | undefined {
  const mark = [...paragraph.matchAll(TYPED_POINTS)].findLast((item) => item.index >= from);
  if (!mark) return undefined;
  const value = Number(mark[1].replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[,٫]/, '.'));
  if (!(value > 0 && value <= EXAM_PAPER_LIMITS.points && isPointStep(value))) return undefined;
  let start = mark.index;
  let end = start + mark[0].length;
  if (/\s/u.test(paragraph[start - 1] ?? '')) start--;
  else if (/\s/u.test(paragraph[end] ?? '')) end++;
  return { start, end, text: mark[0], value };
}

/** Where the paragraph before `index` ends. */
function nthBreak(text: string, index: number) {
  let at = -1;
  for (let count = 0; count < index; count++) at = text.indexOf('\n', at + 1);
  return at;
}

export type WritingFragment = Pick<FreeTextBlock, 'paragraphs' | 'runs' | 'layout'>;
/** A block's text: a table's cells by row, nothing for a picture or an answer area. */
export const freeValue = (block: Pick<FreeTextBlock, 'paragraphs'> | FreeTableBlock | FreeImageBlock | FreeLinesBlock) => 'rows' in block
  ? block.rows.map((row) => row.join('\t')).join('\n')
  : 'paragraphs' in block ? block.paragraphs.map((p) => p.replaceAll('\n', '\u2028')).join('\n') : '';
const written = new WeakMap<readonly string[], string>();
/** The same for a text read many times over, line by line: built once, as a block's paragraphs are never changed in place. */
export function writtenText({ paragraphs }: Pick<FreeTextBlock, 'paragraphs'>): string {
  let value = written.get(paragraphs);
  if (value === undefined) written.set(paragraphs, value = freeValue({ paragraphs }));
  return value;
}
const paragraphAt = (text: string, offset: number) => text.slice(0, offset).split('\n').length - 1;
const clean = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

/** Every formatting a run's words can have. */
export const WRITING_STYLE_KEYS = ['bold', 'italic', 'underline', 'size', 'pt', 'font', 'color', 'highlight', 'strike', 'script'] as const;
/** What Clear formatting takes from a paragraph: its look, never its list, its points, its direction or its page break. */
const PARAGRAPH_LOOK = ['title', 'align', 'spacing', 'lineSpacing', 'indent', 'indentStart', 'indentEnd', 'firstLine', 'tabs', 'before', 'after', 'shading', 'lines'] as const;
/** One step of indent, Word's 1.27 cm, in points. */
const INDENT_STEP_PT = 36;

/**
 * An indent button's step from where the paragraph's start is, said in steps
 * (`indent`) or exactly (`indentStart`, as the shared editor writes it): to
 * the next whole step, as Word goes; the exact indent given up for it.
 */
function steppedIndent(now: WritingLayout, by: number): WritingLayout {
  const start = now.indentStart ?? (now.indent ?? 0) * INDENT_STEP_PT;
  const steps = by > 0 ? Math.floor(start / INDENT_STEP_PT + 1e-9) + by : Math.ceil(start / INDENT_STEP_PT - 1e-9) + by;
  return { indent: Math.min(WRITING_LIMITS.indent, Math.max(0, steps)) || undefined, indentStart: undefined };
}

/** A paragraph's change as it is given, the exact value it is said over given up: spacing over `lineSpacing`, an indent over `indentStart`. */
const over = (change: WritingLayout): WritingLayout => ({
  ...change,
  ...('spacing' in change ? { lineSpacing: undefined } : {}),
  ...('indent' in change ? { indentStart: undefined } : {}),
});
/**
 * The ribbon's styles, each one change to the paragraphs: what it gives them,
 * and what it takes back of the others. Their words' own formatting, their
 * direction, list, points and page break stay. Only the title is a heading,
 * in the paper's outline.
 */
export const WRITING_PRESETS = {
  normal: { title: undefined, before: undefined, after: undefined },
  title: { title: true, before: undefined, after: undefined },
  subtitle: { title: undefined, before: 12, after: 6 },
  instruction: { title: undefined, before: undefined, after: 6 },
} as const satisfies Record<string, WritingLayout>;
export type WritingPreset = keyof typeof WRITING_PRESETS;

/** The style a paragraph has, if it is exactly one of the ribbon's. */
export function writingPreset(paragraph: WritingLayout): WritingPreset | null {
  return (Object.keys(WRITING_PRESETS) as WritingPreset[]).find((name) => {
    const preset: WritingLayout = WRITING_PRESETS[name];
    return Boolean(preset.title) === Boolean(paragraph.title) && (preset.before ?? 0) === (paragraph.before ?? 0) && (preset.after ?? 0) === (paragraph.after ?? 0);
  }) ?? null;
}

/** Word's sizes, the steps A− and A+ take an exact size through. */
export const WRITING_PT_STEPS = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72] as const;

export type CharacterCommand = Extract<WritingCommand, { toggle: unknown } | { script: unknown } | { size: unknown } | { pt: unknown } | { font: unknown } | { color: unknown } | { highlight: unknown } | { apply: unknown } | { clear: unknown }>;
/** A command on the words themselves: with no selection, the next words typed take it. */
export const isCharacterCommand = (command: WritingCommand): command is CharacterCommand =>
  'toggle' in command || 'script' in command || 'size' in command || 'pt' in command || 'font' in command || 'color' in command ||
  'highlight' in command || 'apply' in command || 'clear' in command;

const sameStyle = (a: WritingStyle, b: WritingStyle) => WRITING_STYLE_KEYS.every((key) => a[key] === b[key]);
const halfPoint = (value: number) => Math.min(WRITING_LIMITS.pt.max, Math.max(WRITING_LIMITS.pt.min, Math.round(value * 2) / 2));

export function paragraphStyle(block: FreeTextBlock, index: number): WritingLayout {
  const item = block.layout?.find((layout) => layout.index === index);
  if (!item) return {};
  const { index: _index, ...style } = item;
  return style;
}

function inline(run?: WritingRun): WritingStyle {
  if (!run) return {};
  const { start: _start, end: _end, ...style } = run;
  return style;
}

export function appendWritingRun(runs: WritingRun[], start: number, end: number, style: WritingStyle) {
  const own = clean(Object.fromEntries(WRITING_STYLE_KEYS.map((key) => [key, style[key]])) as WritingStyle);
  if (end <= start || !Object.keys(own).length) return;
  const last = runs.at(-1);
  if (last && last.end === start && sameStyle(last, own)) last.end = end;
  else runs.push({ ...own, start, end });
}

function withFormatting(block: FreeTextBlock, runs: WritingRun[], layout: NonNullable<FreeTextBlock['layout']>) {
  const next = { ...block };
  if (runs.length) next.runs = runs;
  else delete next.runs;
  if (layout.length) next.layout = layout;
  else delete next.layout;
  return next;
}

/** Include unstyled gaps so a selection can span several styles and paragraphs. */
export function writingPieces(block: FreeTextBlock, { start, end }: TextRange) {
  const pieces: WritingRun[] = [];
  let cursor = start;
  for (const run of block.runs ?? []) {
    if (run.end <= start) continue;
    if (run.start >= end) break;
    if (run.start > cursor) pieces.push({ start: cursor, end: run.start });
    cursor = Math.min(end, run.end);
    pieces.push({ ...run, start: Math.max(start, run.start), end: cursor });
  }
  if (cursor < end) pieces.push({ start: cursor, end });
  return pieces;
}

/** How one character of a block's text looks; a line's end has no look. Reads nothing else, for a change made in thousands of places. */
export const styleAt = (block: FreeTextBlock, text: string, at: number): WritingStyle => (/[\n\u2028]/u.test(text[at] ?? '\n') ? {} : inline(block.runs?.find((run) => run.start <= at && run.end > at)));

export function writingState(block: FreeTextBlock, range: TextRange): WritingState {
  const text = freeValue(block);
  const { start, end } = range;
  const paragraph = paragraphStyle(block, paragraphAt(text, start));
  const points = paragraphStyle(block, paragraphAt(text, Math.max(start, end - 1))).points;
  if (start === end) {
    const pos = start && text[start - 1] !== '\n' ? start - 1 : start;
    return clean({ paragraph, points, typed: typedPoints(block, range), style: inline(block.runs?.find((run) => run.start <= pos && run.end > pos)) });
  }
  const pieces = writingPieces(block, range).filter((run) => /[^\n\u2028]/u.test(text.slice(run.start, run.end)));
  const style = inline(pieces[0]);
  const mixedSize = pieces.some((run) => run.size !== pieces[0]?.size || run.pt !== pieces[0]?.pt) || undefined;
  for (const run of pieces) {
    for (const key of WRITING_STYLE_KEYS) if (run[key] !== style[key]) delete style[key];
  }
  return clean({ paragraph, points, typed: typedPoints(block, range), style, mixedSize });
}

export function changeStyle(style: WritingStyle, command: CharacterCommand): WritingStyle {
  if ('toggle' in command) return clean({ ...style, [command.toggle]: style[command.toggle] ? undefined : true });
  if ('script' in command) return clean({ ...style, script: command.script === style.script ? undefined : command.script ?? undefined });
  if ('apply' in command) return clean({ ...command.apply });
  if ('clear' in command) return {};
  if ('pt' in command) return clean({ ...style, size: undefined, pt: halfPoint(command.pt) });
  if ('font' in command) return clean({ ...style, font: command.font ?? undefined });
  if ('color' in command) return clean({ ...style, color: command.color ?? undefined });
  if ('highlight' in command) return clean({ ...style, highlight: command.highlight ?? undefined });
  if (style.pt) {
    // An exact size goes to Word's next one.
    const pt = command.size > 0 ? WRITING_PT_STEPS.find((step) => step > style.pt!) : WRITING_PT_STEPS.findLast((step) => step < style.pt!);
    return { ...style, pt: pt ?? style.pt };
  }
  const sizes = EXAM_PAPER_TEXT_SIZE_VALUES;
  const index = Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(style.size ?? 'normal') + command.size));
  return { ...style, size: sizes[index] };
}

/** The keys a command sets on every word it reaches; the rest of each word's formatting stays. */
function changedKeys(command: CharacterCommand): readonly (typeof WRITING_STYLE_KEYS)[number][] {
  if ('toggle' in command) return [command.toggle];
  if ('script' in command) return ['script'];
  if ('size' in command || 'pt' in command) return ['size', 'pt'];
  if ('font' in command) return ['font'];
  if ('color' in command) return ['color'];
  if ('highlight' in command) return ['highlight'];
  return WRITING_STYLE_KEYS;
}

/** Clamp a selection to whole characters, including Arabic diacritics. */
export function wholeCharacters(value: string, range: TextRange) {
  const bounds = graphemeBounds(value);
  const start = bounds.findLast((offset) => offset <= range.start) ?? 0;
  const end = bounds.find((offset) => offset >= range.end) ?? value.length;
  return { start, end };
}

/** Omit points to accept a typed score, give a number to set it, or null to clear it. */
export function applyInstructionPoints(block: FreeTextBlock, at: TextRange, points?: number | null) {
  const mark = points === null ? undefined : typedPoints(block, at);
  if (!mark) return points === undefined ? { block, caret: at } : withInstructionPoints(block, at, points);
  const index = paragraphAt(freeValue(block), mark.start);
  const linked = withParagraphMark(block, index, { points: mark.value, pointsWritten: true });
  return points === undefined || points === mark.value ? { block: linked, caret: at } : withInstructionPoints(linked, at, points);
}

/** A paragraph's marks set, or taken away with none. */
export const withParagraphMark = (block: FreeTextBlock, index: number, mark: Pick<WritingLayout, 'points' | 'pointsWritten'>): FreeTextBlock => {
  const others = (block.layout ?? []).filter((item) => item.index !== index);
  const attrs = clean({ ...paragraphStyle(block, index), points: undefined, pointsWritten: undefined, ...mark });
  return withFormatting(block, block.runs ?? [], Object.keys(attrs).length ? [...others, { ...attrs, index }].sort((a, b) => a.index - b.index) : others);
};

/**
 * The points of the instruction a selection ends in; null, none. Where its own
 * words give them, the number changes in its place, in the look, the digits
 * and the separator it had, and the caret stays by the same words; without
 * points, those words are words again.
 */
function withInstructionPoints(block: FreeTextBlock, at: TextRange, points: number | null): { block: FreeTextBlock; caret: TextRange } {
  const text = freeValue(block);
  const index = paragraphAt(text, Math.max(at.start, at.end - 1));
  const base = index ? nthBreak(text, index) + 1 : 0;
  const amount = points !== null && paragraphStyle(block, index).pointsWritten ? writtenAmount(paragraphText(text, base), points) : null;
  if (points === null || !amount) return { block: withParagraphMark(block, index, { points: points ?? undefined }), caret: at };
  const [start, end] = [base + amount.start, base + amount.end];
  const move = (offset: number) => (offset <= start ? offset : offset >= end ? offset + amount.text.length - (end - start) : start + amount.text.length);
  return {
    block: withParagraphMark(text.slice(start, end) === amount.text ? block : replaceWriting(block, { start, end }, amount.text), index, { points, pointsWritten: true }),
    caret: { start: move(at.start), end: move(at.end) },
  };
}

const paragraphText = (text: string, base: number) => text.slice(base, text.indexOf('\n', base) < 0 ? text.length : text.indexOf('\n', base));

/**
 * The points a paragraph's own words give, kept as those words say. A mark
 * being typed again, « ( pts) », leaves its instruction without points until
 * it is one. Cut from its instruction or joined to another (Enter, Backspace),
 * the mark goes on being the points of the paragraph it is in: `before` tells
 * it from « (2 pts) » nobody made points.
 */
export function withWrittenPoints(block: FreeTextBlock, before?: FreeTextBlock): FreeTextBlock {
  if (!block.layout?.some((item) => item.pointsWritten) && !before?.layout?.some((item) => item.pointsWritten)) return block;
  const lines = freeValue(block).split('\n');
  let next = block;
  for (const { index, points, pointsWritten } of block.layout ?? []) {
    const value = pointsWritten ? writtenPoints(lines[index] ?? '')?.value : points;
    if (value !== points) next = withParagraphMark(next, index, { points: value, pointsWritten: true });
  }
  const linked = (from: FreeTextBlock) => (from.layout ?? []).filter((item) => item.pointsWritten);
  const lost = before && linked(before).filter((item) => item.points).length > linked(next).filter((item) => item.points).length;
  if (!lost) return next;
  const [old, was] = [freeValue(before).split('\n'), linked(before).map((item) => item.points)];
  // Only a paragraph the change made or changed, and only the marks one of them had.
  const from = lines.findIndex((line, index) => line !== old[index]);
  const until = lines.length - Math.max(0, lines.toReversed().findIndex((line, index) => line !== old[old.length - 1 - index]));
  for (let index = Math.max(0, from); index < until; index++) {
    if (paragraphStyle(next, index).points) continue;
    const value = writtenPoints(lines[index])?.value;
    if (value === undefined || !was.includes(value) || old.some((line, at) => line === lines[index] && !paragraphStyle(before, at).pointsWritten)) continue;
    const emptied = linked(next).find((item) => !item.points);
    if (emptied) next = withParagraphMark(next, emptied.index, {});
    return withParagraphMark(next, index, { points: value, pointsWritten: true });
  }
  return next;
}

export function formatWriting(block: FreeTextBlock, selection: TextRange, command: WritingCommand): FreeTextBlock {
  const text = freeValue(block);
  const { start, end } = wholeCharacters(text, selection);
  if ('typedPoints' in command) return applyInstructionPoints(block, { start, end }).block;
  if ('points' in command) {
    return withInstructionPoints(block, { start, end }, command.points).block;
  }
  if ('paragraph' in command || 'indent' in command || 'clear' in command) {
    const first = paragraphAt(text, start);
    const last = paragraphAt(text, Math.max(start, end - 1));
    const layout = new Map(block.layout?.map(({ index, ...attrs }) => [index, attrs]));
    for (let index = first; index <= last; index++) {
      const now: WritingLayout = layout.get(index) ?? {};
      const change: WritingLayout = 'paragraph' in command ? over(command.paragraph)
        : 'indent' in command ? steppedIndent(now, command.indent)
        : Object.fromEntries(PARAGRAPH_LOOK.map((key) => [key, undefined]));
      const attrs = clean({ ...now, ...change });
      if (Object.keys(attrs).length) layout.set(index, attrs);
      else layout.delete(index);
    }
    const next = withFormatting(block, block.runs ?? [], Array.from(layout, ([index, attrs]) => ({ index, ...attrs })).sort((a, b) => a.index - b.index));
    // Clear formatting takes the words' formatting too.
    return 'clear' in command && start !== end ? formatWriting(next, { start, end }, { apply: {} }) : next;
  }
  if (start === end) return block;
  const style = changeStyle(writingState(block, { start, end }).style, command);
  const keys = changedKeys(command);
  const runs: WritingRun[] = [];
  for (const run of block.runs ?? []) appendWritingRun(runs, run.start, Math.min(start, run.end), inline(run));
  for (const piece of writingPieces(block, { start, end })) {
    const own = inline(piece);
    // A selection of several exact sizes: each goes one of Word's steps, as Word's A+ does.
    const stepped = 'size' in command && own.pt && !style.pt ? changeStyle(own, command) : style;
    const next: WritingStyle = { ...own };
    for (const key of keys) (next as Record<string, unknown>)[key] = stepped[key];
    appendWritingRun(runs, piece.start, piece.end, next);
  }
  for (const run of block.runs ?? []) appendWritingRun(runs, Math.max(end, run.start), run.end, inline(run));
  return withFormatting(block, runs, block.layout ?? []);
}

/** A heading or list pasted between words needs its own paragraph. Otherwise
 * the host layout would erase the heading or its generated list marker. */
export function fitWritingFragment(value: string, at: TextRange, input: WritingFragment): WritingFragment {
  const structured = (index: number) => input.layout?.some((item) => item.index === index && (item.title || item.list));
  const before = at.start > 0 && value[at.start - 1] !== '\n' && structured(0);
  const after = at.end < value.length && value[at.end] !== '\n' && structured(input.paragraphs.length - 1);
  if (!before && !after) return input;
  return {
    paragraphs: [...(before ? [''] : []), ...input.paragraphs, ...(after ? [''] : [])],
    runs: before ? input.runs?.map((run) => ({ ...run, start: run.start + 1, end: run.end + 1 })) : input.runs,
    layout: before ? input.layout?.map((item) => ({ ...item, index: item.index + 1 })) : input.layout,
  };
}

/** Rebase once against the actual replacement range. Repeated words can otherwise move the wrong runs. */
export function replaceWriting(block: FreeTextBlock, { start, end }: TextRange, input: string | WritingFragment, typing?: WritingStyle): FreeTextBlock {
  const inserted = typeof input === 'string' ? input : freeValue(input);
  const old = freeValue(block);
  const value = old.slice(0, start) + inserted + old.slice(end);
  const shift = inserted.length - (end - start);
  const runs: WritingRun[] = [];
  for (const run of block.runs ?? []) appendWritingRun(runs, run.start, Math.min(start, run.end), inline(run));
  if (typeof input === 'string') {
    appendWritingRun(runs, start, start + inserted.length, typing ?? writingState(block, { start, end }).style);
  } else {
    for (const run of input.runs ?? []) appendWritingRun(runs, start + run.start, start + run.end, inline(run));
  }
  for (const run of block.runs ?? []) appendWritingRun(runs, Math.max(end, run.start) + shift, run.end + shift, inline(run));

  const first = paragraphAt(old, start);
  const last = paragraphAt(old, end);
  const added = inserted.split('\n').length - 1;
  const layout = (block.layout ?? []).filter((item) => item.index < first || (typeof input === 'string' && item.index === first) || item.index > last)
    .map((item) => item.index > last ? { ...item, index: item.index + first + added - last } : item);
  if (typeof input !== 'string') {
    // Keep the host paragraph's layout wherever unselected text survives.
    const styles = new Map(input.layout?.map(({ index, ...props }) => [index, props]));
    const keepsBefore = Boolean(start && old[start - 1] !== '\n');
    if (old[end] && old[end] !== '\n') {
      // An instruction cut in two by a paste keeps its points once, on the half before; a page break stays before the first.
      const { points, pointsWritten, pageBreak: _break, ...props } = paragraphStyle(block, last);
      const kept = keepsBefore && first === last && added > 0 ? props : clean({ ...props, points, pointsWritten });
      // A page break the pasted text starts its last paragraph with stays: the host's words after the caret go to that page.
      styles.set(added, added > 0 && styles.get(added)?.pageBreak ? { ...kept, pageBreak: true } : kept);
    }
    if (keepsBefore) styles.set(0, paragraphStyle(block, first));
    else if (paragraphStyle(block, first).pageBreak) styles.set(0, { ...styles.get(0), pageBreak: true });
    // Words put in an empty paragraph that carries points are that paragraph's, as if typed there.
    const { points: given, pointsWritten: own } = paragraphStyle(block, first);
    if (given && !own && !keepsBefore && start === end && (!old[end] || old[end] === '\n')) styles.set(0, { points: given, ...styles.get(0) });
    for (const [index, props] of styles) {
      if (Object.keys(props).length) layout.push({ ...props, index: first + index });
    }
    layout.sort((a, b) => a.index - b.index);
  } else if (added) {
    // A new paragraph takes its alignment and list, never its heading, its colour, its lines, its points or its page break.
    const { title: _title, points, pointsWritten, pageBreak: _break, keepNext: _keep, shading: _shading, lines: _lines, ...attrs } = paragraphStyle(block, first);
    if (Object.keys(attrs).length) {
      for (let i = 1; i <= added; i++) layout.push({ ...attrs, index: first + i });
    }
    // Enter at the very start of an instruction: its points go down with its words.
    const paragraphStart = start ? old.lastIndexOf('\n', start - 1) + 1 : 0;
    if (points && start === paragraphStart) {
      // Copies: the block's own layout is the undo history's too.
      const at = (index: number) => layout.findIndex((item) => item.index === index);
      const host = at(first);
      if (host >= 0) { const { points: _gone, pointsWritten: _own, ...rest } = layout[host]; layout[host] = rest; }
      const below = at(first + added);
      if (below >= 0) layout[below] = { ...layout[below], ...clean({ points, pointsWritten }) };
      else layout.push({ index: first + added, ...clean({ points, pointsWritten }) });
    }
    layout.sort((a, b) => a.index - b.index);
    for (let i = layout.length - 1; i >= 0; i--) if (Object.keys(layout[i]).length === 1) layout.splice(i, 1);
  }
  return withFormatting({ ...block, paragraphs: value.split('\n').map((p) => p.replaceAll('\u2028', '\n')) }, runs, layout);
}

/** Two text blocks as one, the second's paragraphs after the first's, each keeping its styles. */
export function joinWriting(first: FreeTextBlock, second: FreeTextBlock): FreeTextBlock {
  const shift = freeValue(first).length + 1;
  const runs = [...(first.runs ?? [])];
  for (const run of second.runs ?? []) appendWritingRun(runs, run.start + shift, run.end + shift, inline(run));
  const layout = [...(first.layout ?? []), ...(second.layout ?? []).map((item) => ({ ...item, index: item.index + first.paragraphs.length }))];
  return withFormatting({ ...first, paragraphs: [...first.paragraphs, ...second.paragraphs] }, runs, layout);
}

export function sliceWriting(block: FreeTextBlock, start: number, end: number): FreeTextBlock {
  const value = freeValue(block);
  const first = paragraphAt(value, start);
  const paragraphs = value.slice(start, end).split('\n').map((p) => p.replaceAll('\u2028', '\n'));
  const layout = (block.layout ?? []).filter((item) => item.index >= first && item.index < first + paragraphs.length)
    .map((item) => ({ ...item, index: item.index - first }));
  const runs: WritingRun[] = [];
  for (const run of writingPieces(block, { start, end })) appendWritingRun(runs, run.start - start, run.end - start, inline(run));
  return withFormatting({ ...block, paragraphs }, runs, layout);
}

/**
 * Word's Ctrl+Enter: the words after the caret begin a new page. At a
 * paragraph's start it marks that paragraph, or takes its page break away
 * when it has one; elsewhere it cuts the paragraph there, the selection
 * replaced. `caret`: where the cursor goes, the new page's first word.
 */
export function breakPage(block: FreeTextBlock, at: TextRange): { block: FreeTextBlock; caret: number } {
  const value = freeValue(block);
  const start = Math.min(at.start, at.end);
  const end = Math.max(at.start, at.end);
  const index = paragraphAt(value, start);
  const paragraphStart = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
  if (start === end && start === paragraphStart) {
    const on = paragraphStyle(block, index).pageBreak;
    return { block: formatWriting(block, { start, end }, { paragraph: { pageBreak: on ? undefined : true } }), caret: start };
  }
  const split = replaceWriting(block, { start, end }, '\n');
  return { block: formatWriting(split, { start: start + 1, end: start + 1 }, { paragraph: { pageBreak: true } }), caret: start + 1 };
}
