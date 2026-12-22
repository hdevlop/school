import type { ReactNode } from 'react';
import { EXAM_PAPER_TEXT_SCALE, type FreeTextBlock, type WritingRun } from '@sms/contracts';
import { WRITING_FONTS } from '../config/writingFonts';
import { HIGHLIGHT_CSS } from '../config/writingColors';
import { SCRIPT_SCALE, SCRIPT_SHIFT, decorationOf, indentsOf, lineHeightOf } from '../config/writingLayout';
import { writingPieces } from '../config/writingFormat';
import { leftToRight, mathTokens, type MathPart, type MathToken } from '../config/writingMath';
import type { RowRange } from '../config/paperPages';

/** All three surfaces (typing, measurement, print) render the same paragraph
 * and span styles. Offsets include one unit for each paragraph separator. */
export function WritingText({ block, range, points, listFrom = 0 }: {
  block: FreeTextBlock; range?: RowRange;
  /** The number of the list item before this block, when its list goes on from one cut by a question or a block (`listStarts`). */
  listFrom?: number;
  /** An instruction's points as the paper prints them; nothing where the paper hides points. Drawn by CSS, outside the text and its offsets. */
  points?: (value: number) => string | undefined;
}) {
  const layouts = new Map(block.layout?.map(({ index, ...props }) => [index, props]));
  let next = 0;
  let number = listFrom;
  return block.paragraphs.map((paragraph, index) => {
    const attrs = layouts.get(index) ?? {};
    const base = next;
    const limit = base + paragraph.length;
    next = limit + 1;
    number = attrs.list === 'number' ? number + 1 : 0;
    const start = Math.max(base, range?.from ?? 0);
    const end = Math.min(limit, range?.to ?? limit);
    if (start > limit || (range?.to != null && base >= range.to)) return null;
    const marker = start > base ? undefined : number ? number + '.' : attrs.list ? '•' : undefined;
    const indents = indentsOf(attrs);
    const trailingBreak = end === limit && paragraph.endsWith('\n') && (range?.to == null || range.to > end);
    return (
      <div key={index} data-paragraph={start} data-marker={marker} data-list={attrs.list} data-align={attrs.list && attrs.align} dir={attrs.direction ?? 'auto'}
        data-page-break={attrs.pageBreak && start === base ? '' : undefined}
        data-points={attrs.points && start === base ? points?.(attrs.points) : undefined}
        style={{
          textAlign: attrs.align, lineHeight: lineHeightOf(attrs), fontWeight: attrs.title ? 700 : undefined, fontSize: attrs.title ? '1.35em' : undefined,
          marginInlineStart: indents.start ? `${indents.start}pt` : undefined, marginInlineEnd: indents.end ? `${indents.end}pt` : undefined,
          // A list's marker stands in its own room: its first line is where the others are.
          textIndent: indents.firstLine && !attrs.list && start === base ? `${indents.firstLine}pt` : undefined,
          // A paragraph a page cuts keeps its room before on the first page, its room after on the last.
          marginBlockStart: attrs.before && start === base ? `${attrs.before}pt` : undefined,
          marginBlockEnd: attrs.after && end === limit ? `${attrs.after}pt` : undefined,
        }}>
        <MathRun text={paragraph.slice(start - base, end - base)} from={start} runs={writingPieces(block, { start, end })} />
        {(start === end || trailingBreak) && <br data-offset={end} />}
      </div>
    );
  });
}

const runStyle = (run: WritingRun) => {
  const scale = run.script ? SCRIPT_SCALE : 1;
  return {
    fontWeight: run.bold ? 700 : undefined, fontStyle: run.italic ? 'italic' : undefined,
    textDecoration: decorationOf(run),
    fontSize: run.pt ? `${run.pt * scale}pt` : run.size ? EXAM_PAPER_TEXT_SCALE[run.size] * scale + 'em' : run.script ? `${scale}em` : undefined,
    fontFamily: run.font ? WRITING_FONTS[run.font].stack : undefined,
    color: run.color ? `#${run.color}` : undefined,
    backgroundColor: run.highlight ? HIGHLIGHT_CSS[run.highlight] : undefined,
    // Moved, not set on another line: the line keeps its height, and the pages their breaks.
    ...(run.script ? { position: 'relative' as const, top: SCRIPT_SHIFT[run.script], lineHeight: 0 } : {}),
  } as const;
};

/**
 * A paragraph's words (or the part of it a page row shows) with its
 * mathematics drawn (writingMath), a fraction in a root as it is written. The
 * mathematics is found in the whole text first, then each piece of it takes
 * the formatting of its characters: a bold last digit stays in « x^12 »'s
 * exponent. In an Arabic line an expression reads from left to right, its
 * operands in the order written. Every character stays in the text, in order,
 * each in a span that names its offset, so the caret and the selection map to
 * the text as elsewhere; what only marks the notation (« / », « ^ », « _ »,
 * grouping brackets) is there but takes no room.
 */
function MathRun({ text, from, runs }: { text: string; from: number; runs: WritingRun[] }) {
  // The characters `start` to `end` (from the text's start), a span for each formatting they hold.
  const styled = (start: number, end: number, className?: string) => runs.flatMap((run) => {
    const a = Math.max(start, run.start - from);
    const b = Math.min(end, run.end - from);
    // A mark of the notation takes no room: no size of its own over the class that hides it.
    return a < b ? [<span key={`${className ?? 't'}${a}`} className={className} data-offset={from + a} style={className === 'm-hide' ? undefined : runStyle(run)}>{text.slice(a, b)}</span>] : [];
  });
  const hidden = (at: number) => styled(at, at + 1, 'm-hide');
  const operand = ({ start, end, grouped, inner }: MathPart) => (grouped
    ? [hidden(start), drawn(start + 1, end - 1, inner), hidden(end - 1)]
    : [styled(start, end)]);
  const token = (token: MathToken): ReactNode[] => {
    switch (token.kind) {
      case 'fraction': return [
        <span key={`f${token.start}`} className="frac" dir="ltr">
          <span>{operand(token.num)}</span>
          {hidden(token.num.end)}
          <span>{operand(token.den)}</span>
        </span>,
      ];
      case 'power': return [hidden(token.start), <sup key={`p${token.start}`}>{operand(token.exponent)}</sup>];
      case 'index': return [hidden(token.start), <sub key={`i${token.start}`}>{operand(token.index)}</sub>];
      // A root over a fraction takes its height.
      case 'root': return [
        styled(token.start, token.start + 1, hasFraction(token.radicand.inner) ? 'm-tall' : undefined),
        <span key={`r${token.start}`} className="m-root">{operand(token.radicand)}</span>,
      ];
    }
  };
  const drawn = (start: number, end: number, tokens: readonly MathToken[]): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let last = start;
    for (const item of tokens) {
      if (item.start < start || item.end > end) continue;
      nodes.push(styled(last, item.start), token(item));
      last = item.end;
    }
    nodes.push(styled(last, end));
    return nodes;
  };
  const tokens = mathTokens(text);
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const line of leftToRight(text)) {
    nodes.push(drawn(last, line.start, tokens), <span key={`l${line.start}`} className="m-ltr">{drawn(line.start, line.end, tokens)}</span>);
    last = line.end;
  }
  nodes.push(drawn(last, text.length, tokens));
  return nodes;
}

const hasFraction = (tokens: readonly MathToken[]): boolean => tokens.some((token) => token.kind === 'fraction' || (token.kind === 'root' && hasFraction(token.radicand.inner)));
