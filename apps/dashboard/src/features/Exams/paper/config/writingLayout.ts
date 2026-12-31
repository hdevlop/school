import type { WritingLayout, WritingLine, WritingStyle } from '@sms/contracts';

/** A line of Word's, as a share of the words' size: what `lineSpacing: { lines: 1 }` draws. */
export const WORD_LINE = 1.15;
/** A line of Calibri, Word's own font, is taller than those of the others. */
export const CALIBRI_LINE = 1.22;
/** The paper's own steps of line spacing, as shares of the words' size. */
export const SPACING_LINE = { compact: 1.2, normal: 1.5, airy: 2 } as const;
/** The compact step as Word counts it, in its own lines, taller than the letters' size: as high there as on the sheet, so a full page stays one. */
export const WORD_COMPACT = Math.round((SPACING_LINE.compact / WORD_LINE) * 100) / 100;
/** One step of `indent`, Word's 1.27 cm, in points. */
export const INDENT_STEP_PT = 36;
/** Words below or above the line: smaller, and moved, not set on another line, so the line keeps its height. */
export const SCRIPT_SCALE = 0.65;
export const SCRIPT_SHIFT = { super: '-0.5em', sub: '0.22em' } as const;

/** A paragraph's line height as CSS: said exactly (`lineSpacing`), else one of the paper's steps, else the paper's own. */
export function lineHeightOf({ spacing, lineSpacing }: Pick<WritingLayout, 'spacing' | 'lineSpacing'>): number | string | undefined {
  if (lineSpacing) return 'pt' in lineSpacing ? `${lineSpacing.pt}pt` : Math.round(lineSpacing.lines * WORD_LINE * 10_000) / 10_000;
  return spacing && SPACING_LINE[spacing];
}

/** A paragraph's indents in points: its start said exactly over its steps, its end, its first line (below zero, hanging). */
export function indentsOf({ indent, indentStart, indentEnd, firstLine }: Pick<WritingLayout, 'indent' | 'indentStart' | 'indentEnd' | 'firstLine'>) {
  return { start: indentStart ?? (indent ?? 0) * INDENT_STEP_PT, end: indentEnd ?? 0, firstLine: firstLine ?? 0 };
}

/** The lines through or under words, as CSS. */
export function decorationOf({ underline, strike }: Pick<WritingStyle, 'underline' | 'strike'>): string | undefined {
  return [underline && 'underline', strike && 'line-through'].filter(Boolean).join(' ') || undefined;
}

/** Millimetres in a point. */
export const MM_PER_PT = 25.4 / 72;

/** A paragraph's colour and the lines over and under it, as CSS; those of the part that begins it and ends it. */
export function paragraphBoxOf({ shading, lines }: Pick<WritingLayout, 'shading' | 'lines'>, begins = true, ends = true) {
  const [top, bottom] = [begins ? lines?.top : undefined, ends ? lines?.bottom : undefined];
  const drawn = (line: WritingLine) => `${line.width}pt solid #${line.color}`;
  return {
    ...(shading ? { backgroundColor: `#${shading}`, printColorAdjust: 'exact' as const } : {}),
    ...(top ? { borderTop: drawn(top), paddingTop: `${top.space ?? 0}pt` } : {}),
    ...(bottom ? { borderBottom: drawn(bottom), paddingBottom: `${bottom.space ?? 0}pt` } : {}),
  };
}
