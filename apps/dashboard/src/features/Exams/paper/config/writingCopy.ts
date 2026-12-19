import {
  EXAM_PAPER_SPACING_VALUES, EXAM_PAPER_TEXT_SCALE, EXAM_PAPER_TEXT_SIZE_VALUES, WRITING_FONT_VALUES, WRITING_HIGHLIGHT_VALUES, WRITING_LIMITS, freeTextFits,
  type FreeTextBlock, type WritingLayout, type WritingRun, type WritingStyle,
} from '@sms/contracts';
import { freeValue, sliceWriting, writingPieces, type TextRange, type WritingFragment } from './writingFormat';
import { HIGHLIGHT_CSS, INDENT_MM, writingColorOf } from './writingColors';
import { WRITING_FONTS } from './writingFonts';

/**
 * Words copied from free writing, for the clipboard: HTML any editor reads
 * (Word, a message), which also says exactly what was copied, for a paste on
 * a paper to give it back as it was.
 */

/** Where the HTML says what was copied. */
const COPIED = 'data-exam-writing';
/** The paper's usual size in points, what « larger » is a share of elsewhere. */
const USUAL_PT = 11.5;

/**
 * What a selection copies: its words, their formatting and their paragraphs'.
 * Never an instruction's points or a page break: these stay with the
 * paragraph they were given to, and pasting words does not change a total.
 */
export function copiedWriting(block: FreeTextBlock, { start, end }: TextRange): WritingFragment {
  const { paragraphs, runs, layout } = sliceWriting(block, start, end);
  const kept = (layout ?? []).flatMap(({ points: _points, pageBreak: _break, ...item }) => (Object.keys(item).length > 1 ? [item] : []));
  return { paragraphs, ...(runs?.length ? { runs } : {}), ...(kept.length ? { layout: kept } : {}) };
}

export const escaped = (text: string) => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
const css = (rules: Record<string, string | undefined>) => {
  const said = Object.entries(rules).flatMap(([name, value]) => (value ? [`${name}:${value}`] : [])).join(';');
  return said && ` style="${escaped(said)}"`;
};

function spanStyle({ bold, italic, underline, size, pt, font, color, highlight }: WritingStyle) {
  return css({
    'font-weight': bold && 'bold', 'font-style': italic && 'italic', 'text-decoration': underline && 'underline',
    'font-size': pt ? `${pt}pt` : size && size !== 'normal' ? `${Math.round(USUAL_PT * EXAM_PAPER_TEXT_SCALE[size] * 2) / 2}pt` : undefined,
    'font-family': font && WRITING_FONTS[font].stack, color: color && `#${color}`, background: highlight && HIGHLIGHT_CSS[highlight],
  });
}

/** Written words as HTML any editor reads. */
export function writingBody(fragment: WritingFragment): string {
  const block: FreeTextBlock = { partId: null, beforeQuestionId: null, ...fragment, id: 'copy', kind: 'text' };
  const value = freeValue(block);
  const layouts = new Map(fragment.layout?.map((item) => [item.index, item]));
  let start = 0;
  let list: string | undefined;
  let html = '';
  fragment.paragraphs.forEach((paragraph, index) => {
    const layout: WritingLayout = layouts.get(index) ?? {};
    const words = writingPieces(block, { start, end: start + paragraph.length })
      .map((piece) => `<span${spanStyle(piece)}>${escaped(value.slice(piece.start, piece.end)).replaceAll('\u2028', '<br>')}</span>`).join('');
    start += paragraph.length + 1;
    const wanted = layout.list && (layout.list === 'number' ? 'ol' : 'ul');
    if (list !== wanted) html += `${list ? `</${list}>` : ''}${wanted ? `<${wanted}>` : ''}`;
    list = wanted;
    const tag = wanted ? 'li' : layout.title ? 'h2' : 'p';
    html += `<${tag} dir="${layout.direction ?? 'auto'}"${css({
      'text-align': layout.align, 'margin-inline-start': layout.indent && !wanted ? `${layout.indent * INDENT_MM}mm` : undefined,
      'margin-top': layout.before ? `${layout.before}pt` : undefined, 'margin-bottom': layout.after ? `${layout.after}pt` : undefined,
      'line-height': layout.spacing && { compact: '1.2', normal: '1.5', airy: '2' }[layout.spacing],
    })}>${words || '<br>'}</${tag}>`;
  });
  return html + (list ? `</${list}>` : '');
}

/** The copied words as HTML, which also says exactly what was copied. */
export const writingHtml = (fragment: WritingFragment) =>
  `<div ${COPIED}="${escaped(JSON.stringify(fragment))}" style="white-space:pre-wrap">${writingBody(fragment)}</div>`;

const one = <T extends string>(values: readonly T[], value: unknown) => values.find((item) => item === value);
const yes = (value: unknown) => (value === true ? true as const : undefined);
const within = (value: unknown, min: number, max: number) => (typeof value === 'number' && value >= min && value <= max && Number.isInteger(value * 2) ? value : undefined);
const said = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? value as Record<string, unknown> : {});
const bare = (text: string) => text.replace(/\s+/gu, '');

/**
 * What a paper's copy holds, read back whole; null for any other HTML, and
 * for one that does not say the words the clipboard shows (`plain`). Nothing
 * of it is trusted: only the formatting a paper has is taken.
 */
export function readCopiedWriting(content: ParentNode, plain: string): WritingFragment | null {
  const source = content.querySelector(`[${COPIED}]`)?.getAttribute(COPIED);
  if (!source) return null;
  let read: Record<string, unknown>;
  try { read = record(JSON.parse(source)); } catch { return null; }
  const { paragraphs } = read;
  if (!Array.isArray(paragraphs) || !paragraphs.length || paragraphs.some((item) => typeof item !== 'string' || /[\r\u0000\u2028\u2029]/u.test(item))) return null;
  const fragment: WritingFragment = { paragraphs };
  const value = freeValue(fragment);
  if (bare(value) !== bare(plain)) return null;
  const runs = (Array.isArray(read.runs) ? read.runs : []).map(record).map((run): WritingRun => said({
    start: Number(run.start), end: Number(run.end),
    bold: yes(run.bold), italic: yes(run.italic), underline: yes(run.underline),
    size: one(EXAM_PAPER_TEXT_SIZE_VALUES, run.size), pt: within(run.pt, WRITING_LIMITS.pt.min, WRITING_LIMITS.pt.max), font: one(WRITING_FONT_VALUES, run.font),
    color: typeof run.color === 'string' ? writingColorOf(run.color) : undefined, highlight: one(WRITING_HIGHLIGHT_VALUES, run.highlight),
  }));
  const layout = (Array.isArray(read.layout) ? read.layout : []).map(record).map((item) => said({
    index: Number(item.index), title: yes(item.title), align: one(['left', 'center', 'right', 'justify'], item.align), direction: one(['ltr', 'rtl'], item.direction),
    spacing: one(EXAM_PAPER_SPACING_VALUES, item.spacing), list: one(['bullet', 'number'], item.list),
    indent: Number.isInteger(item.indent) ? within(item.indent, 1, WRITING_LIMITS.indent) : undefined,
    before: within(item.before, 0, WRITING_LIMITS.space), after: within(item.after, 0, WRITING_LIMITS.space),
  }));
  if (![...runs.flatMap((run) => [run.start, run.end]), ...layout.map((item) => item.index)].every((place) => Number.isInteger(place) && place >= 0)) return null;
  if (runs.length) fragment.runs = runs;
  if (layout.length) fragment.layout = layout;
  return freeTextFits([{ kind: 'text', ...fragment }]) ? fragment : null;
}
