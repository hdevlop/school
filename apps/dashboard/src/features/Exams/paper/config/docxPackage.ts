import { strToU8, zipSync } from 'fflate';
import type { FreeCellSides, FreeLinesRuling, FreeTableLine, FreeTableLook, WritingLayout } from '@sms/contracts';
import { NUMBER_MM, RUNNING_MM, type PageFrame, type PageSetup } from './paperPage';
import { headerStyle } from './printedHeader';
import { schoolYears } from './schoolYears';

/**
 * A Word file (.docx) written from blocks: paragraphs with their runs,
 * tables, pictures and Word's own equations, lists and page breaks. Only
 * what the blocks hold is written: no author, no comments, no hidden text,
 * no part of the app's own data.
 */

/** Millimetres in Word's units. */
const TWIP_MM = 1440 / 25.4;
const EMU_MM = 36000;
export const twips = (mm: number) => Math.round(mm * TWIP_MM);
/** Where a list's words begin, and how far before them its number stands. */
const LIST_MM = { left: 7, hanging: 5 } as const;

export type DocxRunStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: 'single' | 'dotted' | 'double';
  /** In points. Arabic words take a little more, Word's Arabic font being drawn small; `exact`: this size for both, as the teacher set it. */
  size?: number;
  exact?: boolean;
  /** An instruction's points, for the import to read them as points again. */
  points?: boolean;
  /** Six hexadecimal digits. */
  color?: string;
  vertAlign?: 'superscript' | 'subscript';
  strike?: boolean;
  /** A font by Word's name, for Latin and Arabic words alike. */
  font?: string;
  /** One of Word's highlight colours, by its name. */
  highlight?: string;
  /** Words written right to left (Arabic): Word then orders and shapes them as such. */
  rtl?: boolean;
  /** Without Arabic of their own (« [ », « ① »), in a line of it: what the words around them send right to left is (`directedRuns`). */
  follows?: boolean;
};

export type DocxRun =
  | ({ text: string } & DocxRunStyle)
  /** One of Word's equations, as OMML inside `m:oMath`. */
  | { math: string }
  /** A picture of the file's (`DocxWriter.picture`), in millimetres. */
  | ({ picture: number; width: number; height: number } & DocxPictureLook)
  /** A frame drawn around the words of its line, in millimetres, its top so far under the line's. */
  | { box: DocxBox; width: number; height: number; down: number }
  /** The words after it begin under any picture beside these. */
  | { clear: true };

/** A frame with round corners, or a speech bubble. */
export type DocxBox = 'round' | 'bubble';

/** The height of a paragraph that only holds what stands over a table. */
export const OVER_ANCHOR_MM = 0.35;

export type DocxPictureLook = {
  /** Cut from each side, in per cent of the picture. */
  crop?: { left: number; top: number; right: number; bottom: number };
  /** At this side of the page, its paragraph's words beside it. */
  wrap?: 'left' | 'right';
  /** The side it stands at, at the foot of its page. */
  foot?: 'left' | 'center' | 'right';
  /** Over its paragraph's words or behind them: from the writing's left side and from its paragraph's top, in millimetres. */
  over?: { layer: 'front' | 'behind'; x: number; y: number };
  /** The line around it, in points. */
  border?: { width: number; color: string; shadow?: true };
};

export type DocxAlign = 'left' | 'center' | 'right' | 'justify';

export type DocxParagraph = {
  kind: 'p';
  runs: DocxRun[];
  /** As it shows on the page, whatever the paragraph's direction. */
  align?: DocxAlign;
  rtl?: boolean;
  /** Written left to right whatever its words: said, not left to Word's usual. */
  ltr?: boolean;
  /** A heading Word lists in its navigation pane (outline level 1). */
  title?: boolean;
  pageBreakBefore?: boolean;
  keepNext?: boolean;
  /** Line spacing, as a multiple of a line. */
  line?: number;
  /** An exact line height, in millimetres: an answer line. */
  exact?: number;
  /** Room before and after, in points. */
  before?: number;
  after?: number;
  /** A line under each line of the paragraph: lines to write on. */
  ruled?: 'dotted' | 'single';
  /** A line of an answer area, or its empty box: the import makes it one again. */
  answer?: FreeLinesRuling;
  /** A list's number or bullet (`DocxWriter.list`). */
  list?: number;
  /** Indented from the start of the line, in millimetres; a list's number with it. */
  indent?: number;
  /** Indented from the end of the line, in millimetres. */
  indentEnd?: number;
  /** The first line further in, in millimetres; below zero, a hanging one. Not in a list, whose number hangs. */
  firstLine?: number;
  /** Word's tab stops, in order: their place from the start of the line, in millimetres. */
  tabs?: { at: number; kind: 'start' | 'center' | 'end' | 'decimal' | 'bar'; leader?: string }[];
  shading?: string;
  /** Lines over and under it, in points. */
  lines?: WritingLayout['lines'];
};

export type DocxCell = {
  blocks: DocxBlock[];
  shading?: string;
  /** Columns this cell spans. */
  span?: number;
  /** Merged with cells under it: the first of them, or one it covers. */
  vMerge?: 'restart' | 'continue';
  align?: 'top' | 'center' | 'bottom';
  /** Lines of its own, over its table's; null: none at that side. */
  lines?: FreeCellSides<FreeTableLine | null>;
};

export type DocxTable = {
  kind: 'table';
  rows: DocxCell[][];
  /** Each column's width, in millimetres. */
  widths: number[];
  borders: 'all' | 'none' | 'outside' | 'rows';
  /** The first row repeats on each page the table goes on to. */
  header?: boolean;
  /** Columns from the right, as a right-to-left paper sets them. */
  rtl?: boolean;
  /** A row's least height, in millimetres. */
  rowHeight?: number;
  /** Each row's own least height, in millimetres, over `rowHeight`. */
  rowHeights?: readonly (number | null)[];
  /** Rows are kept whole on a page. */
  cantSplit?: boolean;
  align?: 'left' | 'center' | 'right';
  /** How far its first edge stands from the writing's, in millimetres. */
  indent?: number;
  /** Room over and under its cells' words, in millimetres; none: Word's. */
  padding?: number;
  /** How its lines are drawn, and the room at each side of its cells' words, over `padding`. */
  look?: Pick<FreeTableLook, 'outside' | 'inside' | 'padding'>;
  /** Each cell framed by itself, apart from the others. */
  boxes?: DocxBox;
};

export type DocxBlock = DocxParagraph | DocxTable;

export type DocxImage = { bytes: Uint8Array; type: 'png' | 'jpeg' };

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const WPS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/** Text as XML: escaped, and without the characters XML cannot hold. */
export function xmlText(text: string) {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/gu, '')
    .replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
}

/**
 * Styles of the file's own, without any formatting, for the import to read it
 * back as it was, also after Word saved it: the first says the app wrote it,
 * so its usual size is the paper's; the second marks words at an exact size,
 * which may be the usual one; then an instruction's points, and each line of
 * an answer area, by its ruling. The last is in an answer key alone: its
 * answers are not to be read into a pupils' paper unawares.
 */
export const PAPER_STYLE = 'ExamPaperText';
export const EXACT_SIZE_STYLE = 'ExamPaperExactSize';
export const POINTS_STYLE = 'ExamPaperPoints';
export const ANSWER_STYLES = { dotted: 'ExamPaperAnswerDotted', seyes: 'ExamPaperAnswerSeyes', seyes_large: 'ExamPaperAnswerSeyesLarge', box: 'ExamPaperAnswerBox' } as const satisfies Record<FreeLinesRuling, string>;
export const KEY_STYLE = 'ExamPaperKey';
/** What the frames around a table's cells are named: the import tells them from the shapes of a teacher's own. */
export const BOX_NAME = 'ExamPaperBox';
/** How they are drawn, and how much of its cell's width each takes, as on the paper. */
const BOXES = {
  round: { shape: 'roundRect', adjust: '<a:gd name="adj" fmla="val 16667"/>', share: 0.74 },
  bubble: { shape: 'wedgeEllipseCallout', adjust: '<a:gd name="adj1" fmla="val -36000"/><a:gd name="adj2" fmla="val 72000"/>', share: 0.2 },
} as const satisfies Record<DocxBox, { shape: string; adjust: string; share: number }>;
/** The least a cell framed by itself is high, in millimetres; a line of its words, and how far down it their middle is, for each point of their size. */
const BOX_MM = { row: 8, line: 0.51, middle: 0.2 } as const;
/** The frame around each page, 5 mm from its edges, as the paper prints it. Word prints a double line filled: as thin as this, it is no heavier than the paper's. */
const PAGE_FRAME: Record<PageFrame, string> = {
  usual: 'w:val="double" w:sz="4" w:space="14" w:color="1F2937"',
  thick: 'w:val="single" w:sz="24" w:space="13" w:color="111827"',
  // Said, not left out: a copy that says nothing is one made before a paper had a choice.
  none: 'w:val="nil"',
};
/** A table's heading row, and other cells and lines set apart, where nothing else is chosen. */
export const GREY = 'F3F4F6';
/** An answer line's height, in millimetres: an empty box is as many of them high. */
export const ANSWER_LINE_MM = 7.5;
/** Half points added for Arabic words. */
export const CS_MORE = 3;
/** A table's words, in points: as the paper prints them, whatever size its other words are set to. */
export const TABLE_PT = 10.5;

export const FONTS = { latin: 'Times New Roman', arabic: 'Simplified Arabic' } as const;

function runProperties(style: DocxRunStyle) {
  let out = style.points ? `<w:rStyle w:val="${POINTS_STYLE}"/>` : style.exact ? `<w:rStyle w:val="${EXACT_SIZE_STYLE}"/>` : '';
  if (style.font) {
    const font = xmlText(style.font);
    out += `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`;
  }
  if (style.bold) out += '<w:b/><w:bCs/>';
  if (style.italic) out += '<w:i/><w:iCs/>';
  if (style.strike) out += '<w:strike/>';
  if (style.color) out += `<w:color w:val="${style.color}"/>`;
  if (style.size) {
    const half = Math.round(style.size * 2);
    out += `<w:sz w:val="${half}"/><w:szCs w:val="${style.exact ? half : half + CS_MORE}"/>`;
  }
  if (style.highlight) out += `<w:highlight w:val="${style.highlight}"/>`;
  if (style.underline) out += `<w:u w:val="${style.underline}"/>`;
  if (style.vertAlign) out += `<w:vertAlign w:val="${style.vertAlign}"/>`;
  if (style.rtl) out += '<w:rtl/>';
  return out ? `<w:rPr>${out}</w:rPr>` : '';
}

/** A run's words: a line feed a line break in the paragraph, a tab Word's tab. */
function textRun(run: { text: string } & DocxRunStyle) {
  const props = runProperties(run);
  return run.text.split('\n').map((line, index) => {
    const parts = line.split('\t').map((part, at) => (at ? '<w:tab/>' : '') + (part ? `<w:t xml:space="preserve">${xmlText(part)}</w:t>` : '')).join('');
    return `<w:r>${props}${index ? '<w:br/>' : ''}${parts}</w:r>`;
  }).join('');
}

/**
 * Neighbouring words in the same formatting as one run, as Word writes them:
 * where the paper split its words (a word to mark, a blank's answer) leaves no
 * trace in the pupils' copy.
 */
function mergedRuns(runs: readonly DocxRun[]): DocxRun[] {
  const out: DocxRun[] = [];
  for (const run of runs) {
    const previous = out.at(-1);
    if (previous && 'text' in previous && 'text' in run && runProperties(previous) === runProperties(run)) {
      out[out.length - 1] = { ...previous, text: previous.text + run.text };
    } else {
      out.push(run);
    }
  }
  return out;
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;

/** An item's number at the start of an Arabic line: « 2- », « 3) ». */
const LINE_LABEL = new RegExp(`(?<=^|\\n)[ \\u00a0]*\\p{N}{1,3}[ \\u00a0]*[-–.)/:]+(?=[ \\u00a0]*[«"(]?${ARABIC.source})`, 'gu');

/**
 * Runs holding Arabic and Latin words cut between them. Word orders a whole
 * run marked right to left as such, Latin words included: « مرحبا ABC » in a
 * left-to-right paragraph would show ABC first. As a browser does, spaces and
 * signs go with the words on both sides when these agree, else with the
 * paragraph; a number with the word before it. An item's number goes with the
 * Arabic words it opens, or Word shows its sign on its other side: « -2 ».
 * A run of signs alone, set apart by its formatting, is cut the same way when
 * it `follows` the words around it: its brackets and spaces would change sides.
 */
export function directedRuns(runs: readonly DocxRun[], rtl: boolean): DocxRun[] {
  // Anything but words (an equation, a picture) stands as one sign.
  const characters = runs.flatMap((run) => ('text' in run ? run.text.split('') : 'box' in run ? [] : ['\uFFFC']));
  // Word turns the two years of a right-to-left run round, « 2027/2026 »: they are written left to right.
  const years = runs.some((run) => 'text' in run && (run.rtl || run.follows)) ? schoolYears(characters.join('')) : [];
  const labels = rtl ? Array.from(characters.join('').matchAll(LINE_LABEL), ({ 0: label, index }) => ({ start: index, end: index + label.length })) : [];
  if (!years.length && !labels.length && !runs.some((run) => 'text' in run && run.follows) && !runs.some((run) => 'text' in run && run.rtl && /\p{L}/u.test(run.text.replace(new RegExp(ARABIC, 'gu'), '')))) return [...runs];
  const base = rtl ? 'R' : 'L';
  const sides: ('R' | 'L' | null)[] = [];
  let strong: 'R' | 'L' = base;
  for (const character of characters) {
    if (character === '\n') strong = base;
    else if (ARABIC.test(character)) strong = 'R';
    else if (/\p{L}/u.test(character)) strong = 'L';
    sides.push(character === '\n' ? base : /[\p{L}\p{N}\p{M}]/u.test(character) || ARABIC.test(character) ? strong : null);
  }
  // A number written against a Latin word goes with it: « 1h », « 3cm ».
  for (const { 0: number, index } of characters.map((character) => character[0]).join('').matchAll(/\p{N}+(?:[.,:]\p{N}+)*(?=\p{L})/gu)) {
    if (sides[index + number.length] === 'L') sides.fill('L', index, index + number.length);
  }
  for (let at = 0; at < sides.length; at++) {
    if (sides[at]) continue;
    let end = at;
    while (end < sides.length && !sides[end]) end++;
    const before = sides[at - 1] ?? base;
    sides.fill(before === (sides[end] ?? base) ? before : base, at, end);
    at = end;
  }
  for (const { start, end } of years) sides.fill('L', start, end);
  let from = 0;
  return runs.flatMap((run): DocxRun[] => {
    if (!('text' in run)) { from += 'box' in run ? 0 : 1; return [run]; }
    const start = from;
    from += run.text.length;
    if (!run.rtl && !run.follows) {
      const label = labels.find((item) => item.start < from && start < item.end);
      if (!label) return [run];
      const cuts = [0, Math.max(0, label.start - start), Math.min(run.text.length, label.end - start), run.text.length];
      return cuts.slice(1).flatMap((end, index): DocxRun[] => (end > cuts[index] ? [{ ...run, text: run.text.slice(cuts[index], end), ...(index === 1 ? { rtl: true } : {}) }] : []));
    }
    const { rtl: _rtl, ...plain } = run;
    const pieces: { text: string; side: 'R' | 'L' | null }[] = [];
    run.text.split('').forEach((character, index) => {
      const side = sides[start + index];
      const last = pieces.at(-1);
      if (last?.side === side) last.text += character; else pieces.push({ text: character, side });
    });
    return pieces.map(({ text, side }) => (side === 'L' ? { ...plain, text } : { ...run, rtl: true, text }));
  });
}

/** Words in an equation: a run of OMML. Word slants them all unless told their style, and forgets a plain italic there. */
export const mathRun = (text: string, style: DocxRunStyle = {}) =>
  `<m:r><m:rPr><m:sty m:val="${style.bold ? (style.italic ? 'bi' : 'b') : style.italic ? 'i' : 'p'}"/></m:rPr>${runProperties({ ...style, size: style.size })}<m:t xml:space="preserve">${xmlText(text)}</m:t></m:r>`;

export class DocxWriter {
  private readonly images: DocxImage[] = [];
  private readonly lists: { bullet: boolean; start: number }[] = [];
  private drawings = 0;

  /** A picture the file holds, to place with a picture run. */
  picture(image: DocxImage) {
    return this.images.push(image) - 1;
  }

  /** A list: numbered from `start`, or bulleted. Its id, for its paragraphs (Word's start at 1). */
  list(bullet: boolean, start = 1) {
    return this.lists.push({ bullet, start });
  }

  private drawing(index: number, width: number, height: number, { crop, wrap, foot, over, border }: DocxPictureLook) {
    const id = ++this.drawings;
    const cx = Math.max(1, Math.round(width * EMU_MM));
    const cy = Math.max(1, Math.round(height * EMU_MM));
    const cut = crop ? `<a:srcRect l="${Math.round(crop.left * 1000)}" t="${Math.round(crop.top * 1000)}" r="${Math.round(crop.right * 1000)}" b="${Math.round(crop.bottom * 1000)}"/>` : '';
    // The room of what is drawn over its edges.
    const edge = border ? Math.round((border.width / 2 + (border.shadow ? 5 : 0)) * 12_700) : 0;
    const size = `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="${edge}" t="${edge}" r="${edge}" b="${edge}"/>`;
    const line = border ? `<a:ln w="${Math.round(border.width * 12_700)}"><a:solidFill><a:srgbClr val="${border.color.toUpperCase()}"/></a:solidFill><a:miter lim="800000"/></a:ln>`
      + (border.shadow ? '<a:effectLst><a:outerShdw blurRad="50800" dist="38100" dir="2700000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="43000"/></a:srgbClr></a:outerShdw></a:effectLst>' : '') : '';
    const open = over
      ? `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${id}" behindDoc="${over.layer === 'behind' ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>`
        + `<wp:positionH relativeFrom="column"><wp:posOffset>${Math.round(over.x * EMU_MM)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${Math.round(over.y * EMU_MM)}</wp:posOffset></wp:positionV>${size}<wp:wrapNone/>`
      : wrap
      ? `<wp:anchor distT="0" distB="36000" distL="144000" distR="144000" simplePos="0" relativeHeight="${id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="0"><wp:simplePos x="0" y="0"/>`
        + `<wp:positionH relativeFrom="column"><wp:align>${wrap}</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>`
        + `${size}<wp:wrapSquare wrapText="bothSides"/>`
      : foot
        ? `<wp:anchor distT="0" distB="0" distL="144000" distR="144000" simplePos="0" relativeHeight="${id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="0"><wp:simplePos x="0" y="0"/>`
          + `<wp:positionH relativeFrom="margin"><wp:align>${foot}</wp:align></wp:positionH><wp:positionV relativeFrom="margin"><wp:align>bottom</wp:align></wp:positionV>${size}<wp:wrapTopAndBottom/>`
        : `<wp:inline distT="0" distB="0" distL="0" distR="0">${border ? size : `<wp:extent cx="${cx}" cy="${cy}"/>`}`;
    return `<w:r><w:drawing>${open}`
      + `<wp:docPr id="${id}" name="Image ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${index + 1}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="rIdImage${index + 1}"/>${cut}<a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${line}</pic:spPr>`
      + `</pic:pic></a:graphicData></a:graphic></wp:${over || wrap || foot ? 'anchor' : 'inline'}></w:drawing></w:r>`;
  }

  /** A frame around the words of its line, behind them: they stay the cell's own. */
  private frame({ box, width, height, down }: Extract<DocxRun, { box: DocxBox }>) {
    const id = ++this.drawings;
    const { shape, adjust } = BOXES[box];
    const size = `cx="${Math.round(width * EMU_MM)}" cy="${Math.round(height * EMU_MM)}"`;
    return '<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>'
      + `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${id}" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>`
      + '<wp:positionH relativeFrom="column"><wp:align>center</wp:align></wp:positionH>'
      + `<wp:positionV relativeFrom="line"><wp:posOffset>${Math.round(down * EMU_MM)}</wp:posOffset></wp:positionV>`
      + `<wp:extent ${size}/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="${BOX_NAME} ${id}"/><wp:cNvGraphicFramePr/>`
      + `<a:graphic><a:graphicData uri="${WPS}"><wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm>`
      + `<a:prstGeom prst="${shape}"><a:avLst>${adjust}</a:avLst></a:prstGeom><a:noFill/><a:ln w="9525"><a:solidFill><a:srgbClr val="222222"/></a:solidFill></a:ln></wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic>`
      + '</wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>';
  }

  /** A cell's paragraphs, a frame drawn around them: `width` and `height`, its cell's, in millimetres. */
  private framed(blocks: readonly DocxBlock[], box: DocxBox, width: number, height: number): DocxBlock[] {
    const words = blocks.filter((block) => block.kind === 'p');
    const size = Math.max(0, ...words.flatMap(({ runs }) => runs.map((run) => ('text' in run ? run.size ?? 0 : 0)))) || TABLE_PT;
    const line = size * BOX_MM.line;
    const tall = Math.max(height, words.length * line);
    // From the first line, over the middle of them all.
    const down = ((words.length - 1) * line) / 2 + size * BOX_MM.middle - tall / 2;
    return blocks.map((block) => (block === words[0] ? { ...words[0], runs: [{ box, width: width * BOXES[box].share, height: tall, down }, ...words[0].runs] } : block));
  }

  private paragraph(paragraph: DocxParagraph) {
    let props = '';
    if (paragraph.title) props += '<w:pStyle w:val="PaperTitle"/>';
    else if (paragraph.answer) props += `<w:pStyle w:val="${ANSWER_STYLES[paragraph.answer]}"/>`;
    if (paragraph.keepNext) props += '<w:keepNext/>';
    if (paragraph.pageBreakBefore) props += '<w:pageBreakBefore/>';
    if (paragraph.list) props += `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${paragraph.list}"/></w:numPr>`;
    if (paragraph.ruled) {
      const line = `w:val="${paragraph.ruled}" w:sz="6" w:space="1" w:color="000000"`;
      props += `<w:pBdr><w:bottom ${line}/><w:between ${line}/></w:pBdr>`;
    }
    else if (paragraph.lines) {
      const drawn = (side: 'top' | 'bottom') => { const line = paragraph.lines?.[side]; return line ? `<w:${side} w:val="single" w:sz="${Math.max(2, Math.round(line.width * 8))}" w:space="${Math.round(line.space ?? 0)}" w:color="${line.color.toUpperCase()}"/>` : ''; };
      props += `<w:pBdr>${drawn('top')}${drawn('bottom')}</w:pBdr>`;
    }
    if (paragraph.shading) props += `<w:shd w:val="clear" w:color="auto" w:fill="${paragraph.shading}"/>`;
    // Word's « left » and « right » are a paragraph's start and end, from the right in an Arabic one.
    if (paragraph.tabs?.length) props += `<w:tabs>${paragraph.tabs.map(({ at, kind, leader }) => `<w:tab w:val="${kind === 'start' ? 'left' : kind === 'end' ? 'right' : kind}"${leader ? ` w:leader="${leader}"` : ''} w:pos="${twips(at)}"/>`).join('')}</w:tabs>`;
    if (paragraph.rtl) props += '<w:bidi/>';
    else if (paragraph.ltr) props += '<w:bidi w:val="0"/>';
    const spacing = [
      paragraph.before !== undefined ? `w:before="${Math.round(paragraph.before * 20)}"` : '',
      paragraph.after !== undefined ? `w:after="${Math.round(paragraph.after * 20)}"` : '',
      paragraph.exact ? `w:line="${twips(paragraph.exact)}" w:lineRule="exact"` : paragraph.line ? `w:line="${Math.round(paragraph.line * 240)}" w:lineRule="auto"` : '',
    ].filter(Boolean).join(' ');
    if (spacing) props += `<w:spacing ${spacing}/>`;
    const ind = [
      paragraph.indent ? `w:left="${twips((paragraph.list ? LIST_MM.left : 0) + paragraph.indent)}"` : '',
      paragraph.indentEnd ? `w:right="${twips(paragraph.indentEnd)}"` : '',
      paragraph.indent && paragraph.list ? `w:hanging="${twips(LIST_MM.hanging)}"`
        : !paragraph.list && paragraph.firstLine ? (paragraph.firstLine < 0 ? `w:hanging="${twips(-paragraph.firstLine)}"` : `w:firstLine="${twips(paragraph.firstLine)}"`) : '',
    ].filter(Boolean).join(' ');
    if (ind) props += `<w:ind ${ind}/>`;
    if (paragraph.align) {
      // In a right-to-left paragraph Word's « left » is its start, the right of the page.
      const flip = { left: 'right', right: 'left' } as const;
      const side = paragraph.align === 'justify' ? 'both' : paragraph.rtl && paragraph.align !== 'center' ? flip[paragraph.align] : paragraph.align;
      props += `<w:jc w:val="${side}"/>`;
    }
    // Word draws an item's number as its paragraph's mark is: as large as its first words, in their font, and bold with them.
    const lead = paragraph.list ? paragraph.runs.find((run) => !('box' in run)) : undefined;
    if (lead && 'text' in lead) props += runProperties({ bold: lead.bold, font: lead.font, size: lead.size, exact: lead.exact });
    const runs = mergedRuns(directedRuns(paragraph.runs, Boolean(paragraph.rtl))).map((run) => {
      if ('math' in run) return `<m:oMath>${run.math}</m:oMath>`;
      if ('picture' in run) return this.drawing(run.picture, run.width, run.height, run);
      if ('box' in run) return this.frame(run);
      if ('clear' in run) return '<w:r><w:br w:type="textWrapping" w:clear="all"/></w:r>';
      return textRun(run);
    }).join('');
    return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${runs}</w:p>`;
  }

  private table(table: DocxTable) {
    const width = table.widths.reduce((sum, column) => sum + column, 0);
    const none = 'w:val="nil"';
    const drawn = (own: FreeTableLine = { width: 0.75, color: '000000' }) => `w:val="single" w:sz="${Math.round(own.width * 8)}" w:space="0" w:color="${own.color}"`;
    const [line, inside] = [drawn(table.look?.outside), drawn(table.look?.inside)];
    // Word's left is where the columns begin, whatever their direction.
    const sides = [['top', 'top'], ['left', 'start'], ['bottom', 'bottom'], ['right', 'end']] as const;
    const edge = table.borders === 'none' || table.boxes ? none : line;
    const across = table.boxes ? none : table.borders === 'all' || table.borders === 'rows' ? inside : none;
    const down = table.boxes ? none : table.borders === 'all' ? inside : none;
    const side = table.borders === 'rows' ? none : edge;
    let props = '';
    if (table.rtl) props += '<w:bidiVisual/>';
    props += `<w:tblW w:w="${twips(width)}" w:type="dxa"/>`;
    if (table.align) props += `<w:jc w:val="${table.align}"/>`;
    if (table.boxes) props += `<w:tblCellSpacing w:w="${twips(1.5)}" w:type="dxa"/>`;
    if (table.indent) props += `<w:tblInd w:w="${twips(table.indent)}" w:type="dxa"/>`;
    props += `<w:tblBorders><w:top ${edge}/><w:left ${side}/><w:bottom ${edge}/><w:right ${side}/><w:insideH ${across}/><w:insideV ${down}/></w:tblBorders>`;
    props += '<w:tblLayout w:type="fixed"/>';
    const room = (side: string) => (table.padding ? `<w:${side} w:w="${twips(table.padding)}" w:type="dxa"/>` : '');
    const margins = table.look?.padding;
    props += margins ? `<w:tblCellMar>${sides.map(([name, at]) => `<w:${name} w:w="${twips(margins[at])}" w:type="dxa"/>`).join('')}</w:tblCellMar>` : `<w:tblCellMar>${room('top')}<w:left w:w="${twips(1.5)}" w:type="dxa"/>${room('bottom')}<w:right w:w="${twips(1.5)}" w:type="dxa"/></w:tblCellMar>`;
    const grid = table.widths.map((column) => `<w:gridCol w:w="${twips(column)}"/>`).join('');
    const rows = table.rows.map((row, index) => {
      let rowProps = '';
      if (table.cantSplit) rowProps += '<w:cantSplit/>';
      const height = table.rowHeights?.[index] ?? table.rowHeight;
      if (height) rowProps += `<w:trHeight w:val="${twips(height)}" w:hRule="atLeast"/>`;
      if (table.header && index === 0) rowProps += '<w:tblHeader/>';
      let column = 0;
      const cells = row.map((cell) => {
        const span = cell.span ?? 1;
        const cellWidth = table.widths.slice(column, column + span).reduce((sum, value) => sum + value, 0);
        column += span;
        let cellProps = `<w:tcW w:w="${twips(cellWidth)}" w:type="dxa"/>`;
        if (span > 1) cellProps += `<w:gridSpan w:val="${span}"/>`;
        if (cell.vMerge) cellProps += cell.vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>';
        if (cell.lines && !table.boxes) cellProps += `<w:tcBorders>${sides.map(([name, at]) => { const own = cell.lines![at]; return own === undefined ? '' : `<w:${name} ${own ? drawn(own) : none}/>`; }).join('')}</w:tcBorders>`;
        if (cell.shading) cellProps += `<w:shd w:val="clear" w:color="auto" w:fill="${cell.shading}"/>`;
        if (cell.align) cellProps += `<w:vAlign w:val="${cell.align}"/>`;
        // A cell ends with a paragraph, as Word requires.
        const blocks = cell.blocks.at(-1)?.kind === 'p' ? cell.blocks : [...cell.blocks, { kind: 'p', runs: [] } as DocxParagraph];
        const held = table.boxes ? this.framed(blocks, table.boxes, cellWidth, height ?? BOX_MM.row) : blocks;
        return `<w:tc><w:tcPr>${cellProps}</w:tcPr>${this.blocks(held)}</w:tc>`;
      }).join('');
      return `<w:tr>${rowProps ? `<w:trPr>${rowProps}</w:trPr>` : ''}${cells}</w:tr>`;
    }).join('');
    return `<w:tbl><w:tblPr>${props}</w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`;
  }

  private blocks(blocks: readonly DocxBlock[]): string {
    return blocks.map((block, index) => {
      if (block.kind !== 'p') return this.table(block);
      // The line that keeps a table apart from what follows: not before a page break, which does, or a table that fills
      // its page would send it alone to the next, and what follows to the one after.
      const next = blocks[index + 1];
      if (!block.runs.length && !block.pageBreakBefore && blocks[index - 1]?.kind === 'table' && next?.kind === 'p' && next.pageBreakBefore) return '';
      return this.paragraph(block);
    }).join('');
  }

  /**
   * A page's running line, as Word keeps it: its words where the line starts,
   * or in its middle; the page's number, Word's own field, at its end, or in
   * the middle with no words.
   */
  private running(part: 'hdr' | 'ftr', text: string, rtl: boolean, page: PageSetup) {
    const size: DocxRunStyle = { size: 8.5, color: '4B5563' };
    const words = text ? textRun({ text, ...size, ...(rtl ? { rtl: true } : {}) }) : '';
    // Each piece of a field has the number's look: Word writes its result as its code is.
    const look = runProperties(size);
    const mark = (type: string) => `<w:r>${look}<w:fldChar w:fldCharType="${type}"/></w:r>`;
    const code = (words: string) => `<w:r>${look}<w:instrText xml:space="preserve">${words}</w:instrText></w:r>`;
    const field = (name: string) => mark('begin') + code(` ${name} `) + mark('separate') + textRun({ text: '1', ...size }) + mark('end');
    const numbered = part === 'ftr' && page.numbers !== 'none';
    const total = field('PAGE') + textRun({ text: ' / ', ...size }) + field('NUMPAGES');
    // `auto`: on a paper of several pages only, which Word alone can count. Its result, where a reader works none out, is the number itself.
    const digits = !numbered ? '' : page.numbers === 'number' ? field('PAGE') : page.numbers === 'total' ? total
      : mark('begin') + code(' IF ') + field('NUMPAGES') + code(' &gt; 1 "') + total + code('" "" ') + mark('separate') + total + mark('end');
    // In a line written from the right, Word would turn « 1 / 3 » to « 3 / 1 ».
    const number = digits && rtl && text ? `<w:bdo w:val="ltr">${digits}</w:bdo>` : digits;
    const apart = Boolean(text) && numbered;
    const props = (apart ? `<w:tabs><w:tab w:val="right" w:pos="${twips(page.textWidth)}"/></w:tabs>` : '') + (rtl && text ? '<w:bidi/>' : '')
      + '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' + (part === 'hdr' || !text ? '<w:jc w:val="center"/>' : '');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:${part} xmlns:w="${W}" xmlns:r="${R}"><w:p><w:pPr>${props}</w:pPr>${words}${apart ? '<w:r><w:tab/></w:r>' : ''}${number}</w:p></w:${part}>`;
  }

  /**
   * The file: an A4 page as the paper's, upright or on its side, its margins
   * and its running lines (the top one after the first page); `rtl`, a page
   * written right to left. `title` is the file's own, as Word shows it;
   * `size` and `titleSize`, its usual size and a heading's, in points;
   * `header`, the signature of the paper's own header, when it opens with it.
   */
  build(blocks: readonly DocxBlock[], { rtl, title, language, size, titleSize, page, key = false, header }: { rtl: boolean; title: string; language: string; size: number; titleSize: number; page: PageSetup; key?: boolean; header?: string }): Uint8Array {
    const sizes = (points: number) => `<w:sz w:val="${Math.round(points * 2)}"/><w:szCs w:val="${Math.round(points * 2) + CS_MORE}"/>`;
    const body = this.blocks(blocks.length ? blocks : [{ kind: 'p', runs: [] }]);
    const turned = page.orientation === 'landscape';
    const { top, right, bottom, left } = page.margins;
    const numbered = page.numbers !== 'none';
    // The foot is the first page's too, where the top line is not: Word keeps a first page's lines apart.
    const runners = [
      ...(page.header ? [{ name: 'header1', kind: 'header', on: 'default', xml: this.running('hdr', page.header, rtl, page) }] : []),
      ...(page.footer || numbered ? (['default', ...(page.header ? ['first'] : [])]).map((on, index) => (
        { name: `footer${index + 1}`, kind: 'footer', on, xml: this.running('ftr', page.footer, rtl, page) })) : []),
    ];
    const section = `<w:sectPr>${runners.map(({ name, kind, on }) => `<w:${kind}Reference w:type="${on}" r:id="rId_${name}"/>`).join('')}`
      + `<w:pgSz w:w="${turned ? 16838 : 11906}" w:h="${turned ? 11906 : 16838}"${turned ? ' w:orient="landscape"' : ''}/>`
      + `<w:pgMar w:top="${twips(top)}" w:right="${twips(right)}" w:bottom="${twips(bottom)}" w:left="${twips(left)}" w:header="${twips(page.header ? RUNNING_MM.top : 5)}" w:footer="${twips(page.footer ? RUNNING_MM.bottom : numbered ? NUMBER_MM.bottom : 5)}" w:gutter="0"/>`
      + `<w:pgBorders w:offsetFrom="page">${['top', 'left', 'bottom', 'right'].map((side) => `<w:${side} ${PAGE_FRAME[page.frame]}/>`).join('')}</w:pgBorders>`
      + `${page.header ? '<w:titlePg/>' : ''}${rtl ? '<w:bidi/>' : ''}</w:sectPr>`;
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:m="${M}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}" xmlns:wps="${WPS}" xmlns:mc="${MC}"><w:body>${body}${section}</w:body></w:document>`;
    const lang = language === 'ar' ? 'ar-MA' : 'fr-FR';
    // The usual room around paragraphs is a hair off the sizes a teacher can set: room set to as much stays
    // the paragraph's own, read back here and once Word saved the file.
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="${W}">`
      + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONTS.latin}" w:hAnsi="${FONTS.latin}" w:eastAsia="${FONTS.latin}" w:cs="${FONTS.arabic}"/>`
      + `${sizes(size)}<w:lang w:val="${lang}" w:bidi="ar-MA"/></w:rPr></w:rPrDefault>`
      + '<w:pPrDefault><w:pPr><w:spacing w:after="41" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
      + '<w:style w:type="paragraph" w:styleId="PaperTitle"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
      + '<w:pPr><w:keepNext/><w:spacing w:before="121" w:after="81"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/>' + sizes(titleSize) + '</w:rPr></w:style>'
      + `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${PAPER_STYLE}"><w:name w:val="${PAPER_STYLE}"/><w:basedOn w:val="Normal"/></w:style>`
      + [...Object.values(ANSWER_STYLES), ...(key ? [KEY_STYLE] : []), ...(header ? [headerStyle(header)] : [])].map((style) => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${style}"><w:name w:val="${style}"/><w:basedOn w:val="Normal"/></w:style>`).join('')
      + [EXACT_SIZE_STYLE, POINTS_STYLE].map((style) => `<w:style w:type="character" w:customStyle="1" w:styleId="${style}"><w:name w:val="${style}"/></w:style>`).join('')
      + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>'
      + '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
      + '</w:styles>';
    const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="${W}">`
      + [false, true].map((bullet, index) => `<w:abstractNum w:abstractNumId="${index}"><w:multiLevelType w:val="singleLevel"/>`
        + `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${bullet ? 'bullet' : 'decimal'}"/><w:lvlText w:val="${bullet ? '•' : '%1.'}"/><w:lvlJc w:val="left"/>`
        + `<w:pPr><w:ind w:left="${twips(LIST_MM.left)}" w:hanging="${twips(LIST_MM.hanging)}"/></w:pPr></w:lvl></w:abstractNum>`).join('')
      + this.lists.map((list, index) => `<w:num w:numId="${index + 1}"><w:abstractNumId w:val="${list.bullet ? 1 : 0}"/>`
        + (list.bullet ? '' : `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${list.start}"/></w:lvlOverride>`) + '</w:num>').join('')
      + '</w:numbering>';
    const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="709"/>`
      + '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
    const media = this.images.map((image, index) => ({ name: `media/image${index + 1}.${image.type === 'png' ? 'png' : 'jpeg'}`, image }));
    const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rIdStyles" Type="${R}/styles" Target="styles.xml"/>`
      + `<Relationship Id="rIdNumbering" Type="${R}/numbering" Target="numbering.xml"/>`
      + `<Relationship Id="rIdSettings" Type="${R}/settings" Target="settings.xml"/>`
      + runners.map(({ name, kind }) => `<Relationship Id="rId_${name}" Type="${R}/${kind}" Target="${name}.xml"/>`).join('')
      + media.map(({ name }, index) => `<Relationship Id="rIdImage${index + 1}" Type="${R}/image" Target="${name}"/>`).join('')
      + '</Relationships>';
    const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
      + '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
      + '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
      + runners.map(({ name, kind }) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`).join('')
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '</Types>';
    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/>`
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      + '</Relationships>';
    // The file's title, and nothing about who wrote it.
    const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">'
      + `<dc:title>${xmlText(title)}</dc:title></cp:coreProperties>`;
    return zipSync({
      '[Content_Types].xml': strToU8(types),
      '_rels/.rels': strToU8(rootRels),
      'docProps/core.xml': strToU8(core),
      'word/document.xml': strToU8(document),
      'word/styles.xml': strToU8(styles),
      'word/numbering.xml': strToU8(numbering),
      'word/settings.xml': strToU8(settings),
      'word/_rels/document.xml.rels': strToU8(documentRels),
      ...Object.fromEntries(runners.map(({ name, xml }) => [`word/${name}.xml`, strToU8(xml)])),
      ...Object.fromEntries(media.map(({ name, image }) => [`word/${name}`, image.bytes])),
    }, { level: 6 });
  }
}
