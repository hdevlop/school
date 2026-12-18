import {
  EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_SIZE_VALUES, graphemeBounds,
  type ExamPaperTextStyle, type FreeImageBlock, type FreeLinesBlock, type FreeTableBlock, type FreeTextBlock, type WritingLayout, type WritingRun, type WritingStyle,
} from '@sms/contracts';

export type TextRange = { start: number; end: number };
export type WritingCommand =
  | { toggle: ExamPaperTextStyle }
  | { size: -1 | 1 }
  | { paragraph: WritingLayout }
  /** The instruction's points, or none: on the last paragraph the selection reaches, never on several. */
  | { points: number | null }
  /** The points typed in that instruction, « (2 pts) », made its points: the typed text goes. */
  | { typedPoints: true };
/** `points`: those of the instruction the selection ends in; `typed`, points typed in it while it has none. */
export type WritingState = { style: WritingStyle; paragraph: WritingLayout; points?: number; typed?: TypedPoints };
export type TypedPoints = { start: number; end: number; text: string; value: number };

// « (2 pts) », « (1,5 point) », « (2p) », « (2 ن) », « (1.5 نقطة) »: a number and a word for points, in brackets.
export const TYPED_POINTS = /[(（]\s*([0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?)\s*(?:pts?|points?|p|ن|نقط(?:ة|تان|ات)?)\s*\.?\s*[)）]/giu;

/**
 * Points typed in the instruction the selection ends in, which the author may
 * turn into its points: the last such mark, when it is a whole number of
 * halves above 0 and the paragraph has no points yet. With it goes the space
 * that separates it from the words.
 */
export function typedPoints(block: FreeTextBlock, range: TextRange): TypedPoints | undefined {
  const text = freeValue(block);
  const index = paragraphAt(text, Math.max(range.start, range.end - 1));
  if (paragraphStyle(block, index).points) return undefined;
  const base = index ? nthBreak(text, index) + 1 : 0;
  const paragraph = text.slice(base, text.indexOf('\n', base) < 0 ? text.length : text.indexOf('\n', base));
  const mark = [...paragraph.matchAll(TYPED_POINTS)].at(-1);
  if (!mark) return undefined;
  const value = Number(mark[1].replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[,٫]/, '.'));
  if (!(value > 0 && value <= EXAM_PAPER_LIMITS.points && Number.isInteger(value * 2))) return undefined;
  let start = mark.index;
  let end = start + mark[0].length;
  if (/\s/u.test(paragraph[start - 1] ?? '')) start--;
  else if (/\s/u.test(paragraph[end] ?? '')) end++;
  return { start: base + start, end: base + end, text: mark[0], value };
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
const paragraphAt = (text: string, offset: number) => text.slice(0, offset).split('\n').length - 1;
const clean = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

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
  if (end <= start || !(style.bold || style.italic || style.underline || style.size)) return;
  const last = runs.at(-1);
  if (last && last.end === start && last.bold === style.bold && last.italic === style.italic &&
      last.underline === style.underline && last.size === style.size) last.end = end;
  else runs.push({ ...clean(style), start, end });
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
  for (const run of pieces) {
    for (const key of ['bold', 'italic', 'underline', 'size'] as const) if (run[key] !== style[key]) delete style[key];
  }
  return clean({ paragraph, points, typed: typedPoints(block, range), style });
}

export function changeStyle(style: WritingStyle, command: Exclude<WritingCommand, { paragraph: WritingLayout } | { points: number | null } | { typedPoints: true }>): WritingStyle {
  if ('toggle' in command) return clean({ ...style, [command.toggle]: style[command.toggle] ? undefined : true });
  const sizes = EXAM_PAPER_TEXT_SIZE_VALUES;
  const index = Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(style.size ?? 'normal') + command.size));
  return { ...style, size: sizes[index] };
}

/** Clamp a selection to whole characters, including Arabic diacritics. */
export function wholeCharacters(value: string, range: TextRange) {
  const bounds = graphemeBounds(value);
  const start = bounds.findLast((offset) => offset <= range.start) ?? 0;
  const end = bounds.find((offset) => offset >= range.end) ?? value.length;
  return { start, end };
}

export function formatWriting(block: FreeTextBlock, selection: TextRange, command: WritingCommand): FreeTextBlock {
  const text = freeValue(block);
  const { start, end } = wholeCharacters(text, selection);
  if ('typedPoints' in command) {
    const mark = typedPoints(block, { start, end });
    if (!mark) return block;
    const removed = replaceWriting(block, mark, '');
    return formatWriting(removed, { start: mark.start, end: mark.start }, { points: mark.value });
  }
  if ('points' in command) {
    const index = paragraphAt(text, Math.max(start, end - 1));
    const others = (block.layout ?? []).filter((item) => item.index !== index);
    const attrs = clean({ ...paragraphStyle(block, index), points: command.points ?? undefined });
    const layout = Object.keys(attrs).length ? [...others, { ...attrs, index }].sort((a, b) => a.index - b.index) : others;
    return withFormatting(block, block.runs ?? [], layout);
  }
  if ('paragraph' in command) {
    const first = paragraphAt(text, start);
    const last = paragraphAt(text, Math.max(start, end - 1));
    const layout = new Map(block.layout?.map(({ index, ...attrs }) => [index, attrs]));
    for (let index = first; index <= last; index++) {
      const attrs = clean({ ...layout.get(index), ...command.paragraph });
      if (Object.keys(attrs).length) layout.set(index, attrs);
      else layout.delete(index);
    }
    return withFormatting(block, block.runs ?? [], Array.from(layout, ([index, attrs]) => ({ index, ...attrs })).sort((a, b) => a.index - b.index));
  }
  if (start === end) return block;
  const style = changeStyle(writingState(block, { start, end }).style, command);
  const key = 'toggle' in command ? command.toggle : 'size';
  const runs: WritingRun[] = [];
  for (const run of block.runs ?? []) appendWritingRun(runs, run.start, Math.min(start, run.end), inline(run));
  for (const piece of writingPieces(block, { start, end })) {
    appendWritingRun(runs, piece.start, piece.end, { ...inline(piece), [key]: style[key] });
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
      const { points, pageBreak: _break, ...props } = paragraphStyle(block, last);
      const kept = keepsBefore && first === last && added > 0 ? props : clean({ ...props, points });
      // A page break the pasted text starts its last paragraph with stays: the host's words after the caret go to that page.
      styles.set(added, added > 0 && styles.get(added)?.pageBreak ? { ...kept, pageBreak: true } : kept);
    }
    if (keepsBefore) styles.set(0, paragraphStyle(block, first));
    else if (paragraphStyle(block, first).pageBreak) styles.set(0, { ...styles.get(0), pageBreak: true });
    for (const [index, props] of styles) {
      if (Object.keys(props).length) layout.push({ ...props, index: first + index });
    }
    layout.sort((a, b) => a.index - b.index);
  } else if (added) {
    // A new paragraph takes its alignment and list, never its heading, its points or its page break.
    const { title: _title, points, pageBreak: _break, ...attrs } = paragraphStyle(block, first);
    if (Object.keys(attrs).length) {
      for (let i = 1; i <= added; i++) layout.push({ ...attrs, index: first + i });
    }
    // Enter at the very start of an instruction: its points go down with its words.
    const paragraphStart = start ? old.lastIndexOf('\n', start - 1) + 1 : 0;
    if (points && start === paragraphStart) {
      // Copies: the block's own layout is the undo history's too.
      const at = (index: number) => layout.findIndex((item) => item.index === index);
      const host = at(first);
      if (host >= 0) { const { points: _gone, ...rest } = layout[host]; layout[host] = rest; }
      const below = at(first + added);
      if (below >= 0) layout[below] = { ...layout[below], points };
      else layout.push({ index: first + added, points });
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
