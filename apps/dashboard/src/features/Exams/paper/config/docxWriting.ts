import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  EXAM_PAPER_LIMITS, EXAM_PAPER_PAGE, EXAM_PAPER_TEXT_SCALE, EXAM_PAPER_TEXT_SIZE_VALUES, FREE_CELL_LINES, FREE_CELL_PICTURE, FREE_CELL_ROOM_MAX, FREE_IMAGE_BORDER, FREE_IMAGE_CROP_MAX, FREE_LINES, FREE_TABLE_LINE, FREE_TABLE_PADDING_MAX, FREE_TABLE_SIZE, WRITING_HIGHLIGHT_VALUES, WRITING_LIMITS, freeCellLength, freeTableShapeFits, freeTextFits, type ExamPaperMargins, type ExamPaperOrientation, type FreeImageBlock, type FreeImageCrop, type FreeLinesBlock, type FreeTableBlock, type FreeTableBorders, type FreeTableLine, type FreeTableLook, type WritingHighlight, type WritingLayout, type WritingRun, type WritingStyle, type WritingTabKind, type WritingTabLeader, type WritingTabStop,
} from '@sms/contracts';
import { ANSWER_LINE_MM, ANSWER_STYLES, BOX_NAME, CS_MORE, EXACT_SIZE_STYLE, FONTS, GREY, KEY_STYLE, OVER_ANCHOR_MM, PAPER_STYLE, POINTS_STYLE, TABLE_PT, twips, xmlText } from './docxPackage';
import { cellSides, describeLook, linesAt, type DrawnLook } from 'najm-editor';
import { normalWidths } from './freeTable';
import { ownCellLayout, withCellWriting } from './tableWriting';
import { appendWritingRun, pointsMark, type WritingFragment } from './writingFormat';
import { writingFontOf } from './writingFonts';
import { INDENT_MM, cssColor, writingColorOf } from './writingColors';
import { DRAWN_MARK_MM, DRAWN_MARK_PT, DRAWN_MARKS, circledNumber, lineWidth, markSpots, type DrawnMarkKind } from './docxMarks';
import { equationRuns, equationText, symbolCharacter } from './docxMath';
import { CALIBRI_LINE, INDENT_STEP_PT, WORD_COMPACT, WORD_LINE, indentsOf } from './writingLayout';
import { signatureAmong } from './printedHeader';
import { isYearsLabel, schoolYears } from './schoolYears';
import { EXPONENT, joinMath, scriptCharacters } from './writingMath';
import { clampMargin, type PageFrame } from './paperPage';
import { cutLines, joinTables, layoutMerges, visualRows, type CellSegment, type InnerTable, type Layout, type LayoutCell, type OuterCell, type PlacedBox } from './docxLayout';

/**
 * A Word file (.docx) read in the browser, with no AI and nothing sent, as
 * what the paper's free writing holds, in reading order: paragraphs with their
 * bold, italic, underline and sizes, headings, alignment, right-to-left
 * direction, spacing, soft breaks, bullets and numbering; tables, as editable
 * cells; pictures, at their place and width. What the paper cannot hold is
 * told, where it stands, before anything is imported, with what it becomes.
 * Nothing is guessed: typed numbers, « (2 pts) » and answers stay words.
 */

/** Why a file is refused, as the import tells the teacher. */
export type DocxRefusal = 'notDocx' | 'damaged' | 'protected' | 'macro' | 'tooLarge' | 'empty' | 'tooLong';
export class DocxRefused extends Error {
  constructor(readonly reason: DocxRefusal) { super(reason); }
}

/** What the import changes or leaves out, each where it stands, in the order the preview lists them. */
export const DOCX_NOTE_KINDS = [
  'answerKey', 'header', 'footer', 'pageLayout', 'pageMixed', 'pageColumns', 'columnsTable', 'fonts', 'headerLike', 'tableAsText', 'tableFrame', 'mergedCells', 'nestedTable', 'nestedApart', 'cellLines',
  'picture', 'linkedPicture', 'pictureFormat', 'floatingPicture', 'floatingBeside', 'inlinePicture', 'croppedPicture',
  'mathConverted', 'equation', 'equationPicture', 'chart', 'shapes', 'object', 'objectPicture', 'symbol',
  'textBox', 'boxTable', 'pageBreak', 'footnote', 'strike', 'tracked', 'comment',
] as const;
export type DocxNoteKind = (typeof DOCX_NOTE_KINDS)[number];

/**
 * What the paper cannot draw stands in the text as one of these characters
 * (Unicode's private use), where it was, so the teacher can find it: the
 * import writes a word in its place, or nothing, as the teacher chooses
 * (fillDocxGaps). Never left in what is saved.
 */
export const DOCX_GAPS = { equation: '\uE000', chart: '\uE001', shapes: '\uE002', object: '\uE003', symbol: '\uE004' } as const;
export type DocxGap = keyof typeof DOCX_GAPS;
export const DOCX_GAP_PATTERN = /[\uE000-\uE004]/gu;
/**
 * `near`: the words of the paragraph it stands in or after (a table's first
 * row), cut short; empty at the start of the file. A `fonts` note names a
 * font instead.
 */
/** `settled`: what it told of is on the paper after all. */
export type DocxNote = { kind: DocxNoteKind; near: string; settled?: true };

export type DocxAlign = 'left' | 'center' | 'right';
/** One of the file's pictures in a table's cell, over its words or under them. */
export type DocxCellPicture = {
  row: number; column: number; picture: number; width: number | null; ratio: number | null;
  align?: DocxAlign; below?: true; crop?: FreeImageCrop;
};
/**
 * What the file holds, in reading order. A table's columns are in Word's
 * order, `rightToLeft` when Word lays them out from the right; `layout`: it
 * sets words and pictures on the page (a frame, boxes side by side), and is no
 * grid the exam asks about. A picture names
 * one of the file's pictures (one placed twice is named twice), its width as
 * placed in millimetres and its width over its height as shown, when known.
 */
export type DocxItem =
  | { kind: 'text'; fragment: WritingFragment }
  | ({ kind: 'table'; rows: string[][]; align: DocxAlign[]; header: boolean; rightToLeft: boolean; pictures?: DocxCellPicture[]; layout?: true } & Pick<FreeTableBlock, 'placement' | 'widths' | 'heights' | 'merges' | 'borders' | 'shading' | 'look' | 'cellLooks' | 'formats'>)
  /** An answer area of the paper's own Word copy. */
  | Pick<FreeLinesBlock, 'kind' | 'count' | 'ruling' | 'keep'>
  | { kind: 'picture'; picture: number; width: number | null; ratio: number | null; align: DocxAlign; near: string; crop?: FreeImageCrop; wrap?: true; inset?: { left: number; top: number }; over?: DocxOver } & Pick<FreeImageBlock, 'foot' | 'border'>;
/** A picture of the file, as stored: drawn and made small by the browser before it is placed. */
/** Over the words after it or behind them: from the writing's left side and from the top of those words, in millimetres. */
export type DocxOver = { layer: 'front' | 'behind'; x: number; y: number };
export type DocxPicture = { mediaType: string; bytes: Uint8Array };
/**
 * Word's page, as the paper could take it: offered, never applied by itself.
 * `header` and `footer` are its running lines (not a school's header, which
 * the paper prints its own way), its page number apart. `clamped`: a margin
 * brought to what a paper may have.
 */
export type DocxPage = {
  orientation: ExamPaperOrientation; margins: ExamPaperMargins; clamped: boolean;
  header?: string; footer?: string; numbers?: 'total' | 'number';
};
export type DocxWriting = {
  /** The paper's own Word copy: the header that opens it is the one the paper prints. */
  own?: true;
  /** The signature of the header the paper wrote at the top of its own copy (`printedHeader.ts`). */
  headerSignature?: string;
  items: DocxItem[]; pictures: DocxPicture[]; notes: DocxNote[]; page?: DocxPage;
  /** The border around its pages, as the paper could have it; absent when the paper's own copy says none of it. */
  frame?: PageFrame };

/** Where the picture a drawing names is: one of the file's, by number, or why it cannot be imported. */
export type PictureLookup = (id: string) => number | 'linkedPicture' | 'pictureFormat' | 'picture';

/** The file and what it may unpack to, checked before anything is read. */
export const DOCX_LIMITS = {
  fileBytes: 25 * 1024 * 1024,
  entries: 3000,
  /** document.xml, styles.xml, numbering.xml, each header, unpacked. */
  partBytes: 24 * 1024 * 1024,
  /** Every entry of the package together, as it says it unpacks. */
  totalBytes: 200 * 1024 * 1024,
  /** One picture: larger ones, and those of more pixels, are left out and told. */
  pictureBytes: 20 * 1024 * 1024,
  pictureSide: 12_000,
  picturePixels: 50_000_000,
} as const;

// ---------------------------------------------------------------------------
// XML: a small, strict reader. Word's parts are well formed; nothing is fetched,
// no entity but the five predefined and character references is expanded.
// ---------------------------------------------------------------------------

type XmlNode = { name: string; attrs: Record<string, string>; children: (XmlNode | string)[] };

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (text: string) => text.includes('&') ? text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/giu, (_, entity: string) => {
  if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? '';
  const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}) : text;

const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gu;
const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;

/**
 * The XML of one part, refused as damaged (`DocxRefused('damaged')`) unless
 * every character belongs to a tag, a comment, an instruction or text,
 * every element closes where it should, and one element holds it all: a file
 * cut short, edited by hand or two run together is not read halfway, its
 * last words silently missing.
 */
export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  let next = 0;
  for (const match of xml.matchAll(TOKEN)) {
    const [whole, cdata, closing, name, attributes, empty, text] = match;
    if (match.index !== next) throw new DocxRefused('damaged');
    next = match.index + whole.length;
    const top = stack[stack.length - 1];
    if (text !== undefined) {
      // Words belong inside the document's element; around it, only blank space.
      if (top === root && text.trim()) throw new DocxRefused('damaged');
      top.children.push(decode(text));
      continue;
    }
    if (cdata !== undefined) { top.children.push(cdata); continue; }
    if (!name) { if (/^<!DOCTYPE/iu.test(whole)) throw new DocxRefused('notDocx'); continue; }
    if (closing) {
      if (stack.length < 2 || top.name !== name) throw new DocxRefused('damaged');
      stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const [, key, double, single] of (attributes ?? '').matchAll(ATTRIBUTE)) attrs[key] = decode(double ?? single ?? '');
    const node: XmlNode = { name, attrs, children: [] };
    // One document element: a second one beside it is a second file's, run together.
    if (top === root && elements(root).length) throw new DocxRefused('damaged');
    top.children.push(node);
    if (!empty) stack.push(node);
  }
  if (next !== xml.length || stack.length !== 1 || !elements(root).length) throw new DocxRefused('damaged');
  return root;
}

const elements = (node: XmlNode | undefined) => (node?.children.filter((child): child is XmlNode => typeof child !== 'string') ?? []);
const child = (node: XmlNode | undefined, name: string) => elements(node).find((item) => item.name === name);
const find = (node: XmlNode, name: string): XmlNode | undefined => {
  for (const item of elements(node)) {
    if (item.name === name) return item;
    const found = find(item, name);
    if (found) return found;
  }
  return undefined;
};
const val = (node: XmlNode | undefined) => node?.attrs['w:val'];
/**
 * Words Word raises or lowers, as the paper writes them: a power's digits
 * raised (« m² », « 10⁻³ »), a decimal or a calculation with « ^ »
 * (« ^1.5 », « ^(n+1) »), an index lowered. Words (« 1er », « XIXe ») stay
 * as they are, raised as writing is (see `isScripted`).
 */
function scripted(text: string, raised: boolean) {
  if (!text.trim()) return text;
  const characters = scriptCharacters(text, raised);
  if (characters) return characters;
  if (!raised) return text;
  if (EXPONENT.test(text) && !/^[A-Za-z]$/u.test(text)) return `^${text}`;
  // Letters alone are a word's end (« er », « ème »); with a digit or a sign they are mathematics (« 2x+1 », « n-1 »).
  if (/^[\p{L}\s]+$/u.test(text)) return text;
  return /^[A-Za-z\d\s+\-−×*/=().,]+$/u.test(text) ? `^(${text.trim()})` : text;
}

/** Letters raised or lowered that no character of their own says: a word's end (« 6ème », « 1er »). */
const isScripted = (text: string) => /\p{L}/u.test(text) && /^[\p{L}\s]+$/u.test(text) && text.normalize('NFKC') === text;

/** Every element of that name a node holds, at any depth, in document order. */
const all = (node: XmlNode, name: string): XmlNode[] => elements(node).flatMap((item) => [...(item.name === name ? [item] : []), ...all(item, name)]);
/** How many elements of that name a node holds, at any depth. */
const count = (node: XmlNode, name: string): number => elements(node).reduce((sum, item) => sum + (item.name === name ? 1 : 0) + count(item, name), 0);
/** Word's on/off properties: present means on, unless its value says off. */
const onOff = (node: XmlNode | undefined) => node ? !/^(0|false|off|none)$/iu.test(val(node) ?? '') : undefined;

// ---------------------------------------------------------------------------
// Styles: a paragraph's and a run's properties, from the document's defaults,
// its styles (each based on another) and the direct formatting, in that order.
// ---------------------------------------------------------------------------

type RunProps = {
  bold?: boolean; boldCs?: boolean; italic?: boolean; italicCs?: boolean; underline?: boolean;
  /** Half points, as Word stores sizes; the complex-script size for Arabic. */
  size?: number; sizeCs?: number;
  /** Marked by the paper's own Word copy: this size was set by the teacher. */
  exact?: true;
  /** A shape written as a character: its size is the shape's, and says nothing of the words'. */
  drawn?: true;
  /** Marked by it too: an instruction's points. */
  points?: true;
  strike?: boolean;
  hidden?: boolean; rtl?: boolean;
  /** Raised or lowered, as Word sets a power or an index. */
  script?: 'superscript' | 'subscript';
  /** The font named for Latin text and for Arabic, when named (a theme's font is not). */
  font?: string; fontCs?: string;
  /** Word's colour (six digits, or « auto ») and highlight, by its names. */
  color?: string; highlight?: string;
};
type NumberRef = { id: string; level: number };
type ParaProps = {
  /** From the line's start, and how far before it the first line begins (after it, below zero); from its end; in twips. */
  left?: number; hanging?: number; right?: number;
  /** A line's height said in points, or at `least` so much; null where a multiple says it instead. */
  height?: { pt: number; least?: true } | null;
  /** Room before and after, in twips, when Word states it. */
  before?: number; after?: number;
  jc?: string; bidi?: boolean; line?: number; title?: boolean; num?: NumberRef; pageBreakBefore?: boolean; keepNext?: boolean;
  /** Tab stops by their place, in twips; null: one its style has, taken away. */
  tabs?: Map<number, Omit<WritingTabStop, 'at'> | null>;
  /** No room between paragraphs of its style. */
  contextual?: boolean;
  /** The colour behind it, and the lines over and under it; null: none, whatever its style has. */
  shading?: string | null; lines?: WritingLayout['lines'] | null;
};
type Style = { type: string; basedOn?: string; title: boolean; para: ParaProps; run: RunProps; borders?: XmlNode; margins?: XmlNode };

/** The side a floating picture stands at when Word runs the words beside it; none for one over, under or between them. */
function besideOf(anchor: XmlNode, width: number): 'left' | 'right' | undefined {
  const wrap = ['wp:wrapSquare', 'wp:wrapTight', 'wp:wrapThrough'].map((name) => child(anchor, name)).find(Boolean);
  if (!wrap) return undefined;
  if (wrap.attrs.wrapText === 'right') return 'left';
  if (wrap.attrs.wrapText === 'left') return 'right';
  const place = child(anchor, 'wp:positionH');
  const text = (name: string) => child(place, name)?.children.filter((item) => typeof item === 'string').join('').trim() ?? '';
  const align = text('wp:align');
  if (align) return align === 'left' || align === 'inside' ? 'left' : align === 'right' || align === 'outside' ? 'right' : undefined;
  // From the page's edge, or from its margin: the half its middle falls in.
  const middle = (Number(text('wp:posOffset')) || 0) * EMU_MM + width / 2;
  return middle < (place?.attrs.relativeFrom === 'page' ? 105 : 85) ? 'left' : 'right';
}

/** How far from its cell's edge a floating picture's middle is, in millimetres, when Word gives it by a distance from there. */
function middleInCell(anchor: XmlNode, width: number) {
  const place = child(anchor, 'wp:positionH');
  const offset = child(place, 'wp:posOffset')?.children.filter((item) => typeof item === 'string').join('').trim();
  return offset && place?.attrs.relativeFrom === 'column' ? (Number(offset) || 0) * EMU_MM + width / 2 : undefined;
}

/** Whether a border is seen: one that is drawn, and not in the paper's white. */
const drawnLine = (line: XmlNode) => !/^(nil|none)$/u.test(val(line) ?? 'none') && !/^f{6}$/iu.test(line.attrs['w:color'] ?? '');
/** A table's line as the paper draws it: solid, Word's eighths of a point in points, its « auto » black. Null: none. */
function lineOf(line: XmlNode | undefined): FreeTableLine | null {
  if (!line || !drawnLine(line)) return null;
  const color = line.attrs['w:color']?.toLowerCase() ?? '';
  return { width: Math.min(FREE_TABLE_LINE.max, Math.max(FREE_TABLE_LINE.min, (Number(line.attrs['w:sz']) || 4) / 8)), color: /^[0-9a-f]{6}$/u.test(color) ? color : '000000' };
}
/** The room cells give their words, in millimetres, the last that says a side winning; Word's usual is some 1.9 at the sides. */
function cellMargins(said: readonly (XmlNode | undefined)[]): NonNullable<FreeTableLook['padding']> {
  const side = (usual: number, ...names: string[]) => {
    const found = said.map((node) => elements(node).find((item) => names.includes(item.name))).findLast((item) => item !== undefined);
    return Math.round(Math.min(FREE_CELL_ROOM_MAX, Math.max(0, found ? (Number(found.attrs['w:w']) || 0) / twips(1) : usual)) * 100) / 100;
  };
  return { top: side(0, 'w:top'), end: side(1.9, 'w:right', 'w:end'), bottom: side(0, 'w:bottom'), start: side(1.9, 'w:left', 'w:start') };
}
/** Where a cell's words stand in its height. */
const uprightOf = (tcPr: XmlNode | undefined) => ({ center: 'middle', both: 'middle', bottom: 'bottom' } as const)[val(child(tcPr, 'w:vAlign')) ?? ''] ?? 'top';
/** A paragraph with a line on its four sides: Word draws one frame around those that follow one another. */
function framedParagraph(node: XmlNode) {
  const pPr = node.name === 'w:p' ? child(node, 'w:pPr') : undefined;
  const borders = child(pPr, 'w:pBdr');
  return Boolean(borders) && !child(pPr, 'w:sectPr') && ['w:top', 'w:left', 'w:bottom', 'w:right'].every((side) => elements(child(borders, side) && borders).some((line) => line.name === side && drawnLine(line)));
}

/** A cell's or a paragraph's colour, none for white and for one too dark to read the paper's black words on. */
function cellShade(shd: XmlNode | undefined) {
  const fill = shd?.attrs['w:fill']?.toLowerCase();
  if (!fill || !/^[0-9a-f]{6}$/u.test(fill) || fill === 'ffffff') return undefined;
  const [red, green, blue] = [0, 2, 4].map((at) => parseInt(fill.slice(at, at + 2), 16));
  return red * 0.299 + green * 0.587 + blue * 0.114 >= 110 ? fill : undefined;
}

const defined = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

/** The fonts a file names by their part in its theme (« minorHAnsi »), as Word does for a paper left in its usual font. */
type Theme = Readonly<Record<string, string>>;
function readTheme(xml: string | undefined): Theme {
  const theme: Record<string, string> = {};
  if (!xml) return theme;
  const root = parseXml(xml);
  for (const part of ['major', 'minor']) {
    const fonts = find(root, `a:${part}Font`);
    const latin = child(fonts, 'a:latin')?.attrs.typeface;
    // Its Arabic font is one of its own, or the one it names for the script.
    const arabic = child(fonts, 'a:cs')?.attrs.typeface || elements(fonts).find((font) => font.attrs.script === 'Arab')?.attrs.typeface;
    if (latin) theme[`${part}HAnsi`] = theme[`${part}Ascii`] = latin;
    if (arabic) theme[`${part}Bidi`] = arabic;
  }
  return theme;
}

function runProps(rPr: XmlNode | undefined, theme: Theme): RunProps {
  if (!rPr) return {};
  const fonts = child(rPr, 'w:rFonts')?.attrs ?? {};
  // Said both ways, the theme's is the one Word shows.
  const font = (name: string) => theme[fonts[`${name}Theme`] ?? ''] || fonts[name] || undefined;
  const size = Number(val(child(rPr, 'w:sz')));
  const sizeCs = Number(val(child(rPr, 'w:szCs')));
  return defined({
    bold: onOff(child(rPr, 'w:b')), boldCs: onOff(child(rPr, 'w:bCs')),
    italic: onOff(child(rPr, 'w:i')), italicCs: onOff(child(rPr, 'w:iCs')),
    underline: onOff(child(rPr, 'w:u')),
    size: size > 0 ? size : undefined, sizeCs: sizeCs > 0 ? sizeCs : undefined,
    strike: onOff(child(rPr, 'w:strike')) || onOff(child(rPr, 'w:dstrike')) || undefined,
    hidden: onOff(child(rPr, 'w:vanish')) || onOff(child(rPr, 'w:specVanish')) || undefined,
    rtl: onOff(child(rPr, 'w:rtl')) || onOff(child(rPr, 'w:cs')) || undefined,
    script: ['superscript', 'subscript'].includes(val(child(rPr, 'w:vertAlign')) ?? '') ? val(child(rPr, 'w:vertAlign')) as 'superscript' | 'subscript' : undefined,
    font: font('w:ascii') ?? font('w:hAnsi'),
    fontCs: theme[fonts['w:cstheme'] ?? ''] || fonts['w:cs'] || undefined,
    color: val(child(rPr, 'w:color')) || undefined,
    highlight: val(child(rPr, 'w:highlight')) || undefined,
  });
}

/** The lines over and under a paragraph; none for one with a line between paragraphs too: lines to write on. */
function linesOf(borders: XmlNode): WritingLayout['lines'] | null {
  const between = child(borders, 'w:between');
  if (between && drawnLine(between)) return null;
  const [top, bottom] = ['w:top', 'w:bottom'].map((name) => {
    const node = child(borders, name);
    const line = lineOf(node);
    const space = Math.min(WRITING_LIMITS.lineSpace, Math.max(0, Number(node?.attrs['w:space']) || 0));
    return line && { ...line, ...(space ? { space } : {}) };
  });
  return top || bottom ? { ...(top ? { top } : {}), ...(bottom ? { bottom } : {}) } : null;
}
function paraProps(pPr: XmlNode | undefined): ParaProps {
  if (!pPr) return {};
  const spacing = child(pPr, 'w:spacing');
  const rule = spacing?.attrs['w:lineRule'];
  const line = Number(spacing?.attrs['w:line']);
  const numPr = child(pPr, 'w:numPr');
  const numId = val(child(numPr, 'w:numId'));
  const ind = child(pPr, 'w:ind');
  const amount = (value: string | undefined) => (value !== undefined && Number.isFinite(Number(value)) ? Number(value) : undefined);
  const first = amount(ind?.attrs['w:firstLine']);
  const [shd, borders] = [child(pPr, 'w:shd'), child(pPr, 'w:pBdr')];
  const room = (side: 'before' | 'after') => (onOff({ name: '', attrs: { 'w:val': spacing?.attrs[`w:${side}Autospacing`] ?? '0' }, children: [] }) ? undefined : amount(spacing?.attrs[`w:${side}`]));
  return defined({
    left: amount(ind?.attrs['w:start'] ?? ind?.attrs['w:left']), hanging: amount(ind?.attrs['w:hanging']) ?? (first === undefined ? undefined : -first),
    right: amount(ind?.attrs['w:end'] ?? ind?.attrs['w:right']),
    before: room('before'), after: room('after'),
    jc: val(child(pPr, 'w:jc')),
    bidi: onOff(child(pPr, 'w:bidi')),
    line: line > 0 && (!rule || rule === 'auto') ? line / 240 : undefined,
    height: !(line > 0) ? undefined : rule === 'exact' ? { pt: line / 20 } : rule === 'atLeast' ? { pt: line / 20, least: true as const } : null,
    num: numId !== undefined ? { id: numId, level: Number(val(child(numPr, 'w:ilvl'))) || 0 } : undefined,
    pageBreakBefore: onOff(child(pPr, 'w:pageBreakBefore')),
    keepNext: onOff(child(pPr, 'w:keepNext')),
    tabs: tabStops(child(pPr, 'w:tabs')),
    contextual: onOff(child(pPr, 'w:contextualSpacing')),
    shading: shd && (cellShade(shd) ?? null), lines: borders && linesOf(borders),
  });
}

/** Word's names for how a tab stop holds its words, and for what fills the room before it. */
const TAB_KINDS: Record<string, WritingTabKind> = { left: 'start', start: 'start', num: 'start', center: 'center', right: 'end', end: 'end', decimal: 'decimal', bar: 'bar' };
const TAB_LEADERS: Record<string, WritingTabLeader> = { dot: 'dot', hyphen: 'hyphen', underscore: 'underscore', heavy: 'underscore', middleDot: 'middleDot' };
function tabStops(node: XmlNode | undefined): ParaProps['tabs'] {
  const stops: NonNullable<ParaProps['tabs']> = new Map();
  for (const { name, attrs } of elements(node)) {
    const at = Number(attrs['w:pos']);
    if (name !== 'w:tab' || !Number.isFinite(at)) continue;
    const kind = TAB_KINDS[attrs['w:val'] ?? ''];
    const leader = TAB_LEADERS[attrs['w:leader'] ?? ''];
    if (attrs['w:val'] === 'clear') stops.set(at, null);
    else if (kind) stops.set(at, { kind, ...(leader ? { leader } : {}) });
  }
  return stops.size ? stops : undefined;
}
/** The stops a paragraph has: its styles', then its own, those taken away left out, as the paper keeps them. */
function layoutTabs(levels: readonly ParaProps[]): WritingTabStop[] {
  const stops = new Map(levels.flatMap(({ tabs }) => [...(tabs ?? [])]));
  return [...stops].flatMap(([at, stop]) => (stop && at > 0 && at / 20 <= WRITING_LIMITS.length ? [{ at: at / 20, ...stop }] : []))
    .sort((a, b) => a.at - b.at).slice(0, WRITING_LIMITS.tabs);
}

/** Word's own heading styles, in any interface language: « heading 1 », « Title », « Titre 1 », « عنوان 1 ». */
const HEADING_NAME = /^(heading\s*\d|title|subtitle|titre(\s*\d)?|sous-titre|título|titulo|subtítulo|عنوان(\s*\d)?)$/iu;

type Styles = {
  theme: Theme;
  defaults: { run: RunProps; para: ParaProps };
  paragraphDefault?: string;
  byId: Map<string, Style>;
};

function readStyles(xml: string | undefined, theme: Theme): Styles {
  const styles: Styles = { theme, defaults: { run: {}, para: {} }, byId: new Map() };
  if (!xml) return styles;
  const root = parseXml(xml);
  const defaults = find(root, 'w:docDefaults');
  styles.defaults.run = runProps(find(child(defaults, 'w:rPrDefault') ?? { name: '', attrs: {}, children: [] }, 'w:rPr'), theme);
  styles.defaults.para = paraProps(find(child(defaults, 'w:pPrDefault') ?? { name: '', attrs: {}, children: [] }, 'w:pPr'));
  for (const node of elements(find(root, 'w:styles'))) {
    if (node.name !== 'w:style') continue;
    const id = node.attrs['w:styleId'];
    if (!id) continue;
    const type = node.attrs['w:type'] ?? 'paragraph';
    const name = val(child(node, 'w:name')) ?? '';
    const pPr = child(node, 'w:pPr');
    const outline = Number(val(child(pPr, 'w:outlineLvl')));
    styles.byId.set(id, {
      type,
      basedOn: val(child(node, 'w:basedOn')),
      title: HEADING_NAME.test(name.trim()) || /^(heading|titre)\d$/iu.test(id) || (Number.isInteger(outline) && outline >= 0 && outline < 9),
      para: paraProps(pPr),
      run: runProps(child(node, 'w:rPr'), theme),
      borders: child(child(node, 'w:tblPr'), 'w:tblBorders'),
      margins: child(child(node, 'w:tblPr'), 'w:tblCellMar'),
    });
    if (type === 'paragraph' && /^(1|true|on)$/iu.test(node.attrs['w:default'] ?? '')) styles.paragraphDefault = id;
  }
  return styles;
}

/** A style with those it is based on, the nearest last, so it wins. */
function styleChain(styles: Styles, id: string | undefined): Style[] {
  const chain: Style[] = [];
  const seen = new Set<string>();
  for (let at = id; at && !seen.has(at) && chain.length < 20; at = styles.byId.get(at)?.basedOn) {
    seen.add(at);
    const style = styles.byId.get(at);
    if (style) chain.unshift(style);
  }
  return chain;
}

// ---------------------------------------------------------------------------
// Numbering: each list's levels, their format, their text (« %1. », « %1) »)
// and where they start; a list may start a level again elsewhere.
// ---------------------------------------------------------------------------

/** `left`: where its words begin, in twips. `bold`: what the level says of its numbers, over their paragraph's mark. */
type Level = { format: string; text: string; start: number; left?: number; hanging?: number; bold?: boolean; /** A bullet the paper has none like: « ❖ ». */ sign?: string };
type Lists = Map<string, Map<number, Level>>;

/** Wingdings' bullets that are no dot nor square, by their code. */
const WINGDINGS_BULLETS: Record<number, string> = { 0x76: '❖', 0xd8: '➢', 0xfc: '✓', 0xe0: '→', 0xe8: '➔', 0xab: '★', 0x71: '❑', 0x6f: '□', 0xa8: '□' };
const OWN_BULLETS = new Set([...Object.values(WINGDINGS_BULLETS), '✔', '☐', '➤', '✦', '⇒']);
/** The sign a list's bullet draws when the paper's own dot does not stand for it. */
function bulletSign(level: XmlNode) {
  const text = val(child(level, 'w:lvlText')) ?? '';
  const font = child(child(level, 'w:rPr'), 'w:rFonts')?.attrs['w:ascii'] ?? '';
  const sign = /^wingdings$/iu.test(font) ? WINGDINGS_BULLETS[(text.codePointAt(0) ?? 0) & 0xff] : text;
  return sign && OWN_BULLETS.has(sign) ? sign : undefined;
}

function readLists(xml: string | undefined): Lists {
  const lists: Lists = new Map();
  if (!xml) return lists;
  const root = find(parseXml(xml), 'w:numbering');
  const abstract = new Map<string, Map<number, Level>>();
  const levelOf = (node: XmlNode): Level => ({
    format: val(child(node, 'w:numFmt')) ?? 'decimal',
    text: val(child(node, 'w:lvlText')) ?? '',
    start: Number(val(child(node, 'w:start')) ?? 1) || 0,
    left: paraProps(child(node, 'w:pPr')).left, hanging: paraProps(child(node, 'w:pPr')).hanging,
    bold: onOff(child(child(node, 'w:rPr'), 'w:b')),
    sign: val(child(node, 'w:numFmt')) === 'bullet' ? bulletSign(node) : undefined,
  });
  for (const node of elements(root)) {
    if (node.name !== 'w:abstractNum') continue;
    const levels = new Map<number, Level>();
    for (const level of elements(node)) {
      if (level.name === 'w:lvl') levels.set(Number(level.attrs['w:ilvl']) || 0, levelOf(level));
    }
    abstract.set(node.attrs['w:abstractNumId'], levels);
  }
  for (const node of elements(root)) {
    if (node.name !== 'w:num') continue;
    const levels = new Map(abstract.get(val(child(node, 'w:abstractNumId')) ?? '') ?? []);
    for (const override of elements(node)) {
      if (override.name !== 'w:lvlOverride') continue;
      const index = Number(override.attrs['w:ilvl']) || 0;
      const replaced = child(override, 'w:lvl');
      const start = val(child(override, 'w:startOverride'));
      const level = replaced ? levelOf(replaced) : levels.get(index);
      if (level) levels.set(index, start !== undefined ? { ...level, start: Number(start) || 0 } : level);
    }
    lists.set(node.attrs['w:numId'], levels);
  }
  return lists;
}

const ABJAD = ['أ', 'ب', 'ج', 'د', 'ه', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل', 'م', 'ن', 'س', 'ع', 'ف', 'ص', 'ق', 'ر', 'ش', 'ت', 'ث', 'خ', 'ذ', 'ض', 'ظ', 'غ'];
const ALPHA = ['أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي'];

function roman(value: number) {
  const numerals: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let rest = value;
  let text = '';
  for (const [amount, letters] of numerals) while (rest >= amount) { text += letters; rest -= amount; }
  return text;
}

function letters(value: number, alphabet: readonly string[]) {
  if (value < 1) return String(value);
  const index = (value - 1) % alphabet.length;
  return alphabet[index].repeat(Math.floor((value - 1) / alphabet.length) + 1);
}

const LATIN = 'abcdefghijklmnopqrstuvwxyz'.split('');

function formatNumber(format: string, value: number) {
  switch (format) {
    case 'lowerLetter': return letters(value, LATIN);
    case 'upperLetter': return letters(value, LATIN).toUpperCase();
    case 'lowerRoman': return roman(value);
    case 'upperRoman': return roman(value).toUpperCase();
    case 'arabicAbjad': return letters(value, ABJAD);
    case 'arabicAlpha': return letters(value, ALPHA);
    case 'decimalZero': return String(value).padStart(2, '0');
    case 'hindiNumbers': case 'arabicIndic': return String(value).replace(/\d/gu, (digit) => String.fromCharCode(0x660 + Number(digit)));
    case 'none': return '';
    default: return String(value);
  }
}



// ---------------------------------------------------------------------------
// The document read as paragraphs, tables and pictures, in reading order.
// ---------------------------------------------------------------------------

/** `clear`: a break that only sends what follows under a picture beside. `math`: an equation converted, kept apart from the words beside it where they would change it, `parts` its formatting. */
/** An empty circle or box Word draws, by where it floats from its paragraph (null: in the line of words), and what is told of it while it has no place. */
type DrawnMark = { kind: DrawnMarkKind; place: PlacedBox | null; height: number; width: number; note?: DocxNote; /** A number the shape holds, in its colour. */ number?: string; color?: string };
/** A shape Word draws, the `nth` of the file, and what is told of it while it is not on the paper. */
type Connector = { drawing: XmlNode; note: DocxNote; nth: number };
/** The same as a picture of itself, one of the file's; `over`: it takes no room there. In millimetres. */
type DrawnShape = { picture: number; width: number; ratio: number; align: DocxAlign; inset?: { left: number; top: number }; over?: DocxOver };
/** The shapes a first reading finds for the paper to hold, and, for the next, what became of them. */
type Shapes = { found: Connector[]; drawn?: ReadonlyMap<number, DrawnShape>; section?: XmlNode; theme?: string; boxes?: CellBoxes };
/** The empty boxes drawn in the line of a table's cells, to write in: each look once (`found`), how many there are, and, for the next reading, its picture. */
type CellBoxes = { found: Map<string, XmlNode>; count: number; drawn?: ReadonlyMap<string, Pick<DrawnShape, 'picture' | 'width' | 'ratio'>> };
type Piece = { text: string; props: RunProps; math?: true; clear?: true; mark?: DrawnMark; connector?: Connector; parts?: { text: string; props: RunProps }[] };
/** An equation's piece as the pieces its formatting cuts it into; a space put before it goes with the first. */
const formatted = ({ parts, ...piece }: Piece): Piece[] => {
  if (!parts?.length) return [piece];
  const added = piece.text.slice(0, piece.text.length - parts.reduce((sum, part) => sum + part.text.length, 0));
  return parts.map((part, index) => ({ text: index ? part.text : added + part.text, props: part.props }));
};
type Marker = { bullet: true } | { label: string; value: number; plain: boolean; bold?: boolean; /** Where a sign written before its words stands, as Word's list says it. */ at?: { left: number; hanging: number } };
/** `base`: the formatting its style gives, what its words have over it being their own. */
type Paragraph = { type: 'paragraph'; pieces: Piece[]; layout: WritingLayout; base?: RunProps; /** What an empty line is written in. */ mark?: { size: number; font?: string }; marker?: Marker; /** How far its next line stands from its words, and how tall its own is, as Word sets them: room in points, a share of a line. */ after?: number; line?: number };
type TableItem = Extract<DocxItem, { kind: 'table' }>;
type PictureItem = Extract<DocxItem, { kind: 'picture' }>;
type LinesItem = Extract<DocxItem, { kind: 'lines' }>;
/** The rulings of an answer area, by the style its lines have in the paper's own copy. */
const ANSWER_RULINGS = new Map<string | undefined, LinesItem['ruling']>(Object.entries(ANSWER_STYLES).map(([ruling, style]) => [style, ruling as LinesItem['ruling']]));
/** `cells`: the paragraphs each cell's words are, by row: their formatting is read with the whole file's. */
type TableEntry = TableItem & { type: 'table'; cells: Paragraph[][][] };
/** `float`: where the page shows it, when it floats over or between the words. */
type PictureEntry = PictureItem & { type: 'picture'; float?: PlacedBox; middle?: number };
/** `column`: where Word's next column begins, taken away once its section is read. */
type Entry = Paragraph | TableEntry | (LinesItem & { type: 'lines' }) | PictureEntry | { type: 'column' };
/** `at`: how many of its paragraph's pieces come before an inline picture; a floating one has none, and where it floats, when Word says it. */
type PendingPicture = Pick<PictureItem, 'picture' | 'width' | 'ratio' | 'crop' | 'over'> & { at?: number; beside?: 'left' | 'right'; floating?: true; float?: PlacedBox; middle?: number; foot?: 'left' | 'center' | 'right'; border?: FreeImageBlock['border'] };
/** Words a cell holds, with the pictures over or under them, and where they stand. `aside`: its one picture stands at that side of them in Word, its `middle` that far from the cell's edge when Word says it. */
type Cell = { lines: Paragraph[]; pictures: Omit<DocxCellPicture, 'row' | 'column'>[]; align?: DocxAlign; aside?: { side: 'left' | 'right'; middle?: number } };
const NO_CELL: Cell = { lines: [], pictures: [] };
/** A box Word draws: what it holds, whether it draws its edge, where it stands. `gap`: the mark left for an empty one. */
type DrawnBox = { node: XmlNode; framed: boolean; filled: boolean; place: (PlacedBox & { /** In its paragraph's line. */ inline?: true }) | null; gap?: Piece; note?: DocxNote; bubble?: boolean; color?: string; look?: BoxLook };
/** How Word draws a box: its line, its colour, the room over and under its words in millimetres, and where they stand in it. */
type BoxLook = { line?: FreeTableLine; fill?: string; room: number; middle: boolean };
/** A text in a frame longer than this is a page of the exam framed, not a framed text: its words are read as any others. */
const FRAME_LINES = 24;
/** A box this narrow marks a place on the page (a number in a star): it is no cell of its own. In millimetres. */
const LABEL_BOX_MM = 14;
/** The least an empty box side by side with others is wide to write a number in: a smaller one is ticked, a mark like any other. */
const NUMBER_BOX_MM = 8;
/** The least an empty box is wide and high for a pupil to answer in it, and a box with words to frame them as the page is wide. */
const ANSWER_BOX_MM = { width: 40, height: 10 } as const;
const WIDE_BOX_MM = 85;
/** The width of a Word page's writing, as most exams set it, in millimetres. */
const WRITING_MM = 180;

/** Where a page break stands among a paragraph's pieces while it is read. */
const PAGE_BREAK = '\f';
/** Where a column ends among them. */
const COLUMN_BREAK = '\u000e';
const BREAKS = new Set([PAGE_BREAK, COLUMN_BREAK]);

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;
const LATIN_LETTER = /[A-Za-zÀ-ɏ]/gu;
const ARABIC_LETTERS = new RegExp(ARABIC.source, 'gu');

/** Arabic is drawn with Word's complex-script properties: its own bold, italic and size. */
function complexScript(text: string, props: RunProps) {
  if (props.rtl) return true;
  const arabic = text.match(ARABIC_LETTERS)?.length ?? 0;
  return arabic > 0 && arabic >= (text.match(LATIN_LETTER)?.length ?? 0);
}

/** The first letter that has a direction: what the paper goes by where a paragraph says none. */
const startsRtl = (text: string) => {
  const first = /[A-Za-zÀ-ɏ]/u.exec(text);
  const arabic = ARABIC.exec(text);
  return arabic !== null && (first === null || arabic.index < first.index);
};
/** Every word under a node, in order. */
const spoken = (node: XmlNode): string => node.children.map((item) => (typeof item !== 'string' ? spoken(item) : node.name === 'w:t' || node.name === 'm:t' ? item : '')).join('');

/** Only formatting or white space may stand in an unused answer area. Read pictures, symbols and breaks normally. */
function emptyAnswer(node: XmlNode): boolean {
  return elements(node).every((item) => {
    switch (item.name) {
      case 'w:pPr': case 'w:rPr': case 'w:bookmarkStart': case 'w:bookmarkEnd': case 'w:proofErr': return true;
      case 'w:r': return emptyAnswer(item);
      case 'w:t': return !spoken(item).trim();
      default: return false;
    }
  });
}

function excerpt(text: string) {
  // Where something was left out, the excerpt shows « … ».
  const words = text.replace(DOCX_GAP_PATTERN, '…').replace(/\s+/gu, ' ').trim();
  return words.length > 48 ? `${words.slice(0, 47).trimEnd()}…` : words;
}

const isParagraph = (entry: Entry | undefined): entry is Paragraph => entry?.type === 'paragraph';
const wordsOf = (paragraph: Paragraph) => paragraph.pieces.map((piece) => piece.text).join('');
/** A cell's line without the spaces at its end; a tab there is a line to write on (`cellParagraphs`). */
const cellLine = (paragraph: Paragraph) => wordsOf(paragraph).replace(/[^\S\t]+$/u, '');
/**
 * A cell's paragraphs as the paper keeps them: one for each line (a soft
 * break ends one), its tabs a space each, those a line of dots fills (« Nom
 * ........ ») as they are, the blank ones at its edges left out. A list counts from 1 in each cell; any other label is
 * written as Word shows it. `own`: in the paper's own copy, a cell without
 * words keeps its blank lines, formatted for what will be written there.
 */
function cellParagraphs(paragraphs: readonly Paragraph[], own = false): Paragraph[] {
  const lines: Paragraph[] = [];
  let counted = 0;
  for (const { pieces, layout, base, marker } of paragraphs) {
    const list = !marker ? undefined : 'bullet' in marker ? 'bullet' as const : marker.plain && marker.value === counted + 1 ? 'number' as const : undefined;
    counted = list === 'number' ? counted + 1 : 0;
    const all: Piece[] = marker && 'label' in marker && !list ? [{ text: `${marker.label} `, props: pieces[0]?.props ?? {} }, ...pieces] : pieces;
    let line: Paragraph = { type: 'paragraph', pieces: [], layout: { ...layout, ...(list ? { list } : {}) }, base };
    lines.push(line);
    const filled = layout.tabs?.some((stop) => stop.leader);
    for (const piece of all) {
      (filled ? piece.text : piece.text.replace(/\t/gu, ' ')).split('\n').forEach((part, index) => {
        if (index) {
          line = { type: 'paragraph', pieces: [], layout, base };
          lines.push(line);
        }
        const text = line.pieces.length ? part : part.replace(/^[^\S\t]+/u, '');
        if (text) line.pieces.push({ ...piece, text });
      });
    }
  }
  const written = lines.map(worded);
  if (own && !written.includes(true)) return lines;
  return lines.slice(Math.max(0, written.indexOf(true)), written.lastIndexOf(true) + 1);
}
/** A line with the spaces typed to set its words apart single, for a cell that has no room for them. */
function singleSpaced(line: Paragraph): Paragraph {
  let after = true;
  return { ...line, pieces: line.pieces.flatMap((piece) => {
    const text = piece.text.replace(/[ \u00a0]+/gu, ' ').slice(after && /^[ \u00a0]/u.test(piece.text) ? 1 : 0);
    if (text) after = text.endsWith(' ');
    return text ? [{ ...piece, text }] : [];
  }) };
}
const isBold = (piece: Piece) => Boolean(complexScript(piece.text, piece.props) ? piece.props.boldCs : piece.props.bold);
/** Where a paragraph's words stand: Word's « start » is the right of a right-to-left paragraph. */
const sideOf = (layout: WritingLayout): DocxAlign =>
  layout.align === 'center' || layout.align === 'left' || layout.align === 'right' ? layout.align : layout.direction === 'rtl' ? 'right' : 'left';

const inOrder = (a: { row: number; column: number }, b: { row: number; column: number }) => a.row - b.row || a.column - b.column;
const worded = (paragraph: Paragraph) => Boolean(wordsOf(paragraph).trim());
const allBold = (lines: readonly Paragraph[]) => lines.filter(worded).every((paragraph) => paragraph.layout.title
  || paragraph.pieces.every((piece) => !piece.text.trim() || isBold(piece)));
const cellTextOf = (cell: Cell) => cell.lines.map(wordsOf).join(' ').replace(/\s+/gu, ' ').trim();
const segmentsText = (segments: readonly CellSegment<Cell>[]): string => segments
  .map((segment) => ('content' in segment ? cellTextOf(segment.content) : segment.table.cells.map((cell) => cellTextOf(cell.content)).filter(Boolean).join(' | '))).filter(Boolean).join(' ');

/**
 * Words and pictures in the order a cell has them: pictures over its words,
 * the words, pictures under them. Cut where words follow the pictures under
 * the ones before; a cell that opens with a picture has each picture go with
 * the words after it, and those after its last words under these.
 */
function cellSegments(group: readonly (Paragraph | PictureEntry)[], own = false): Cell[] {
  const first = group.find((entry) => entry.type === 'picture' || worded(entry));
  if (!first) {
    const lines = own ? cellParagraphs(group.filter((entry) => entry.type === 'paragraph'), own) : [];
    return lines.length ? [{ lines, align: sideOf(lines[0].layout), pictures: [] }] : [];
  }
  const last = group.findLastIndex((entry) => entry.type === 'paragraph' && worded(entry));
  type Part = { over: PictureEntry[]; lines: Paragraph[]; under: PictureEntry[] };
  const parts: Part[] = [{ over: [], lines: [], under: [] }];
  group.forEach((entry, index) => {
    let part = parts[parts.length - 1];
    const said = part.lines.some(worded);
    const next = entry.type === 'picture' ? first.type === 'picture' && said && index < last : part.under.length > 0 && worded(entry);
    if (next) parts.push(part = { over: [], lines: [], under: [] });
    if (entry.type === 'paragraph') part.lines.push(entry);
    else (said && !next ? part.under : part.over).push(entry);
  });
  return parts.map(({ over, lines, under }) => {
    const kept = cellParagraphs(lines, own);
    const words = kept.find(worded);
    const [only, ...others] = [...over, ...under];
    const aside = words && !others.length && only?.wrap && only.align !== 'center' ? { side: only.align, middle: only.middle } : undefined;
    const shown = ({ picture, width, ratio, crop, align }: PictureEntry) => ({ picture, width, ratio, align, ...(crop ? { crop } : {}) });
    return {
      lines: kept, align: words ? sideOf(words.layout) : over[0]?.align, ...(aside ? { aside } : {}),
      pictures: [...over.map(shown), ...under.map((item) => ({ ...shown(item), below: true as const }))],
    };
  });
}

/** The room the paper's Word copy gives a table's words: at the sides, and over and under when the table is placed. */
const usualRoom = ({ top, end, bottom, start }: NonNullable<FreeTableLook['padding']>, upright: number) =>
  [end - CELL_SIDE_MM, start - CELL_SIDE_MM, top - upright, bottom - upright].every((off) => Math.abs(off) < 0.06);

/** The entry a table inside a cell was read as, for when it cannot be joined to the one around it. */
const entryOf = new WeakMap<InnerTable<Cell>, TableEntry>();
/** A table read inside a cell, as a layout of its cells: each once, a merged one whole. `turned` says it runs from the right until the table around it is known. */
function innerTable(entry: TableEntry): InnerTable<Cell> {
  const { merges = [], shading = [], pictures = [], align } = entry;
  const cells = entry.cells.flatMap((row, at) => row.flatMap((lines, column) => {
    const merge = merges.find((item) => at >= item.row && at < item.row + item.rows && column >= item.column && column < item.column + item.columns);
    if (merge && (merge.row !== at || merge.column !== column)) return [];
    const fill = shading.find((item) => item.row === at && item.column === column)?.color;
    const own = pictures.filter((item) => item.row === at && item.column === column).map(({ row: _row, column: _column, ...picture }) => ({ align: align[column], ...picture }));
    const words = lines.find(worded);
    const content: Cell = { lines, pictures: own, align: words ? sideOf(words.layout) : own[0]?.align };
    const upright = entry.cellLooks?.find((item) => item.row === at && item.column === column)?.vertical ?? entry.look?.vertical ?? 'top';
    return [{ row: at, column, rows: merge?.rows ?? 1, columns: merge?.columns ?? 1, content, ...(fill ? { fill } : {}), lines: cellSides({ ...entry, rows: entry.cells }, { row: at, column }), vertical: upright }];
  }));
  const table: InnerTable<Cell> = {
    cells, rows: entry.rows.length, widths: entry.widths ?? align.map(() => 100 / align.length), heights: entry.heights ?? entry.rows.map(() => null),
    // Lines some of its cells have make it a grid, whatever the others have.
    ...(entry.borders && !entry.cellLooks?.some((item) => item.lines) ? { borders: entry.borders } : {}), turned: entry.rightToLeft,
  };
  entryOf.set(table, entry);
  return table;
}

const pictureEntry = ({ below: _below, align, ...picture }: Cell['pictures'][number], near: string): PictureEntry => ({ type: 'picture', kind: 'picture', ...picture, align: align ?? 'center', near });
/** A row's least height as the paper's, in millimetres; none under the least one it sets. */
function rowHeight(trPr: XmlNode | undefined) {
  const height = Number(val(child(trPr, 'w:trHeight'))) / twips(1);
  // The lowest there is, written in Word's own units, is a hair under itself.
  return height >= FREE_TABLE_SIZE.rowMin - 0.05 ? Math.min(FREE_TABLE_SIZE.rowMax, Math.round(height * 2) / 2) : null;
}
/** An empty box to answer in, as many writing lines high. */
const boxLines = (height: number) => Math.min(FREE_LINES.max, Math.max(FREE_LINES.min, Math.round(height / ANSWER_LINE_MM) || FREE_LINES.initial));

/** One English Metric Unit, Word's measure of a drawing, in millimetres; a point in millimetres. */
const EMU_MM = 1 / 36_000;
const POINT_MM = 25.4 / 72;
/** A placed row's cells: the room at each side of their words, and what a picture's needs beside its width (`cellRoom`). */
const CELL_SIDE_MM = 1.5;
const CELL_ROOM_MM = 4.5;
const tenth = (value: number) => Math.round(value * 10) / 10;
/** A piece's size in points, as the file has it. */
const pointsOf = (piece: Piece) => sizeOf(piece) / 2;
/** Spaces typed to set words apart on their line, and a blank to write on. */
const SPACED = /\S\s{8,}\S/u;
const DOTS = /^[._…]{5,}$/u;
const INDENT_TWIPS = twips(INDENT_MM);
/** The most a paragraph's indents take of its line, in points, in the writing (some 540 wide) and in a cell: more is kept as steps. */
const INDENTS_PT = 400;
const CELL_INDENTS_PT = 100;
/** What Word's older drawings are made of. */
const VML_NAMES = ['v:shape', 'v:line', 'v:group', 'v:rect', 'v:oval', 'v:roundrect', 'v:polyline', 'v:arc', 'v:curve'];

function startsPage(node: XmlNode): boolean {
  const first = (item: XmlNode): string | undefined => {
    if (item.name === 'w:lastRenderedPageBreak' || item.name === 'w:drawing' || (item.name === 'w:t' && spoken(item).trim())) return item.name;
    for (const inner of elements(item)) {
      const found = first(inner);
      if (found) return found;
    }
  };
  return first(node) === 'w:lastRenderedPageBreak';
}

/**
 * A right-to-left run holding « 2024/2023 » shows « 2023/2024 » in Word, which
 * turns the two years round; the paper prints them as they are written. They
 * are put in the order Word shows, the one a school year goes in. Only where
 * nothing but a school year can be meant: alone on their line, or after words
 * that say so. Two numbers of a calculation, « 2027/2026 + 1 », stay as written.
 */
function yearsAsShown(pieces: Piece[]) {
  const written = pieces.map((piece) => piece.text).join('');
  let shown = written;
  let from = 0;
  const turned = pieces.flatMap((piece) => { const start = from; from += piece.text.length; return piece.props.rtl && !piece.math ? [{ start, end: from }] : []; });
  const right = (at: number) => turned.some(({ start, end }) => start <= at && at < end);
  for (const { start, end, first, last } of schoolYears(written)) {
    if (first > last && right(start) && right(end - 1) && isYearsLabel(written, start, end)) shown = shown.slice(0, start) + `${last}/${first}` + shown.slice(end);
  }
  if (shown === written) return;
  from = 0;
  for (const piece of pieces) { const { length } = piece.text; piece.text = shown.slice(from, from + length); from += length; }
}

/**
 * A row that only sets words on the page (a letterhead's, with no lines),
 * where a logo stands beside the words of its cell: the logo has a column of
 * its own, at its side, as Word shows it. Over them, it would send them under
 * the row's other logo. `wide`: the row's width, in millimetres.
 */
function withAsides(layout: Layout<Cell>, wide: number, rightToLeft: boolean): Layout<Cell> {
  if (layout.rows !== 1 || layout.borders !== 'none' || layout.cells.some((cell) => cell.columns !== 1)) return layout;
  const cells: typeof layout.cells = [];
  const widths: number[] = [];
  for (const cell of layout.cells) {
    const { aside, ...content } = cell.content;
    const [picture] = content.pictures;
    const whole = layout.widths[cell.column];
    const share = aside && picture?.width ? ((picture.width + CELL_ROOM_MM) / wide) * 100 : 0;
    // Its words keep the most of it, as they have in Word.
    if (!share || share > whole / 2) { cells.push({ ...cell, column: widths.length }); widths.push(whole); continue; }
    const words = { ...cell, content: { ...content, pictures: [] } };
    const { below: _below, ...shown } = picture;
    const side = aside?.middle === undefined ? aside!.side : aside.middle < (whole * wide) / 200 ? 'left' : 'right';
    const logo = { ...cell, content: { lines: [], pictures: [{ ...shown, align: side }], align: side } };
    // A row from the right begins there.
    const first = (side === 'left') !== rightToLeft;
    for (const [item, width] of first ? [[logo, share], [words, whole - share]] as const : [[words, whole - share], [logo, share]] as const) {
      cells.push({ ...item, column: widths.length });
      widths.push(width);
    }
  }
  return widths.length > layout.widths.length && widths.length <= EXAM_PAPER_LIMITS.freeTableColumns ? { ...layout, cells, widths } : layout;
}

class DocumentReader {
  readonly entries: Entry[] = [];
  readonly notes: DocxNote[] = [];
  private counters = new Map<string, number[]>();
  private current: Paragraph | null = null;
  /** Text boxes and pictures met in the paragraph being read: they follow it. */
  private boxes: DrawnBox[] = [];
  private pending: PendingPicture[] = [];
  /** What the table being read says of its cells' paragraphs, over the file's defaults and under their own styles. */
  private tablePara: ParaProps = {};
  /** Inside a field's instruction, which Word replaces with its result. */
  private inField = false;
  /** An equation on its own line was read in the paragraph: where Word places it. */
  private displayMath: 'left' | 'center' | 'right' | null = null;
  /** A page break read: the next paragraph with words begins a page; blank lines before it are left out. */
  private breakNext = false;
  /** The file's sections, in order, the one being read, and where it begins; the first words of each. */
  sections: XmlNode[] = [];
  readonly sectionWords: string[] = [];
  private sectionStart = 0;
  /** The fonts the file's words are written in, by name. */
  readonly fonts = new Set<string>();
  /** The lines of numbers read from shapes that float over other words: the paragraph they float from, each number, and what was told of them. */
  private numbers = new Map<Paragraph, { from: Paragraph; marks: Piece[]; notes: DocxNote[] }>();

  /** `inCell`: reading a table's cell, which holds words only. */
  constructor(private styles: Styles, private lists: Lists, private pictures: PictureLookup, private inCell = false, private cellBoxes?: CellBoxes) {}

  /** The usual sizes of a file the paper itself was copied to; none for any other. */
  paperCopy() {
    return this.styles.byId.has(PAPER_STYLE) ? this.styles.defaults.run : undefined;
  }

  /** What the paper signed its own header with, when it wrote one. */
  headerSignature() {
    return this.paperCopy() && signatureAmong(this.styles.byId.keys());
  }

  /** Whether the file is the paper's own answer key. */
  answerKey() {
    return this.styles.byId.has(KEY_STYLE);
  }

  /** The words of the last paragraph read. */
  private near() {
    const paragraph = this.entries.findLast((entry): entry is Paragraph => isParagraph(entry) && Boolean(wordsOf(entry).trim()));
    return excerpt(paragraph ? wordsOf(paragraph) : '');
  }

  /** Notes met in the paragraph being read: they are placed by its words once it is read, else by the paragraph before. */
  /** The shapes drawn so far. */
  private shapes = 0;
  private open: DocxNote[] = [];

  private note(kind: DocxNoteKind, near?: string) {
    const note = { kind, near: near ?? '' };
    if (near === undefined && this.current) this.open.push(note);
    else if (near === undefined) note.near = this.near();
    this.notes.push(note);
  }

  body(node: XmlNode) {
    const items = elements(node);
    for (let index = 0; index < items.length; index++) {
      let end = index;
      if (!this.inCell) while (items[end] && framedParagraph(items[end])) end += 1;
      if (end === index) { this.block(items[index]); continue; }
      const inside = items.slice(index, end);
      if (paraProps(child(inside[0], 'w:pPr')).pageBreakBefore) this.breakNext = true;
      this.breakHere();
      if (!this.framed({ name: 'w:tc', attrs: {}, children: inside }, {})) {
        for (const item of inside) this.block(item);
        this.note('tableFrame');
      }
      index = end - 1;
    }
  }

  /**
   * A line of words between two lines drawn across the page, as under a
   * school's header (« Nom et prénom : …… / 20 »): a row with a line over it and
   * one under it, what a tab sends to the right in a cell of its own there.
   */
  private band(node: XmlNode) {
    const pPr = child(node, 'w:pPr');
    const borders = child(pPr, 'w:pBdr');
    if (this.inCell || this.paperCopy() || !borders || framedParagraph(node) || !spoken(node).trim()) return false;
    const [over, under] = ['w:top', 'w:bottom'].map((name) => child(borders, name));
    if (!over || !under || !drawnLine(over) || !drawnLine(under)) return false;
    if (['w:numPr', 'w:sectPr', 'w:pageBreakBefore'].some((name) => child(pPr, name)) || ['w:drawing', 'w:pict', 'w:object', 'w:br'].some((name) => find(node, name))) return false;
    const element = (name: string, attrs: Record<string, string> = {}, children: XmlNode[] = []): XmlNode => ({ name, attrs, children });
    const look = elements(pPr).filter((item) => !['w:pBdr', 'w:tabs', 'w:spacing', 'w:ind', 'w:jc'].includes(item.name));
    const words = elements(node).filter((item) => item.name !== 'w:pPr');
    const stops = elements(child(pPr, 'w:tabs')).filter((stop) => val(stop) !== 'clear');
    // One tab, to a stop at the right: the words after it stand there.
    const at = words.findIndex((item) => item.name === 'w:r' && child(item, 'w:tab'));
    const ends = stops.length === 1 && /^(right|end)$/u.test(val(stops[0]) ?? '') && at >= 0 && all(node, 'w:tab').length === stops.length + 1 && !onOff(child(pPr, 'w:bidi'));
    const paragraph = (runs: XmlNode[], side?: string) => element('w:p', {}, [element('w:pPr', {}, [...look, element('w:spacing', { 'w:before': '0', 'w:after': '0' }), ...(side ? [element('w:jc', { 'w:val': side })] : elements(pPr).filter((item) => item.name === 'w:jc'))]), ...runs]);
    let cells = [paragraph(words)];
    if (ends) {
      const run = words[at];
      const cut = run.children.findIndex((item) => typeof item !== 'string' && item.name === 'w:tab');
      const rPr = elements(run).filter((item) => item.name === 'w:rPr');
      cells = [paragraph([...words.slice(0, at), { ...run, children: run.children.slice(0, cut) }]), paragraph([{ ...run, children: [...rPr, ...run.children.slice(cut + 1)] }, ...words.slice(at + 1)], 'right')];
      if (!cells.every((cell) => spoken(cell).trim())) return false;
    }
    const room = (line: XmlNode) => String((Number(line.attrs['w:space']) || 1) * 20);
    const none = (name: string) => element(name, { 'w:val': 'nil' });
    this.table(element('w:tbl', {}, [
      element('w:tblPr', {}, [
        element('w:tblBorders', {}, [over, none('w:left'), under, none('w:right'), none('w:insideH'), none('w:insideV')]),
        element('w:tblCellMar', {}, [element('w:top', { 'w:w': room(over) }), element('w:left', { 'w:w': '0' }), element('w:bottom', { 'w:w': room(under) }), element('w:right', { 'w:w': '0' })]),
      ]),
      element('w:tblGrid', {}, (cells.length > 1 ? ['7000', '3000'] : ['10000']).map((width) => element('w:gridCol', { 'w:w': width }))),
      element('w:tr', {}, cells.map((cell) => element('w:tc', {}, [cell]))),
    ]));
    return true;
  }

  private block(node: XmlNode) {
    switch (node.name) {
      case 'w:p': if (!this.band(node)) this.paragraph(node); break;
      case 'w:tbl': this.table(node); break;
      case 'w:sdt': this.body(child(node, 'w:sdtContent') ?? node); break;
      case 'w:customXml': case 'w:ins': case 'w:smartTag': this.body(node); break;
      case 'mc:AlternateContent': this.body(child(node, 'mc:Choice') ?? node); break;
      case 'm:oMathPara': this.note('equation'); break;
      case 'w:altChunk': this.note('object'); break;
    }
  }

  // ---- tables ------------------------------------------------------------

  /** The lines a table draws, its own or its style's, the nearest winning; undefined: every one, or not said. */
  private tableBorders(tblPr: XmlNode | undefined): FreeTableBorders | undefined {
    const said = [...styleChain(this.styles, val(child(tblPr, 'w:tblStyle'))).map((style) => style.borders), child(tblPr, 'w:tblBorders')].filter((node) => node !== undefined);
    if (!said.length) return undefined;
    const drawn = (...names: string[]) => {
      const line = said.map((node) => elements(node).find((item) => names.includes(item.name))).findLast((item) => item !== undefined);
      return line !== undefined && drawnLine(line);
    };
    const [across, down] = [drawn('w:insideH'), drawn('w:insideV')];
    if (down) return undefined;
    if (across) return drawn('w:left', 'w:start') && drawn('w:right', 'w:end') ? undefined : 'rows';
    return drawn('w:top') || drawn('w:bottom') || drawn('w:left', 'w:start') || drawn('w:right', 'w:end') ? 'outside' : 'none';
  }

  /** Whether a table, or its style, says what lines it draws. */
  private saysBorders(tblPr: XmlNode | undefined) {
    return this.saidOf(tblPr, 'borders').some((node) => node !== undefined);
  }

  /** What a table's styles, then the table, say of its lines or of its cells' room. */
  private saidOf(tblPr: XmlNode | undefined, part: 'borders' | 'margins') {
    return [...styleChain(this.styles, val(child(tblPr, 'w:tblStyle'))).map((style) => style[part]), child(tblPr, part === 'borders' ? 'w:tblBorders' : 'w:tblCellMar')];
  }

  /** The line at each side of a cell: its own, said or refused, else its table's. `last`: the lowest of those merged under it. */
  private sidesOf({ row, column, rows, columns }: Pick<LayoutCell<Cell>, 'row' | 'column' | 'rows' | 'columns'>, { tall, wide, said, first, last }: { tall: number; wide: number; said: (XmlNode | undefined)[]; first?: XmlNode; last?: XmlNode }) {
    const of = (tcPr: XmlNode | undefined, names: string[], inside?: string) => {
      const around = said.map((node) => elements(node).find((item) => (inside ? item.name === inside : names.includes(item.name)))).findLast((item) => item !== undefined);
      return lineOf(elements(child(tcPr, 'w:tcBorders')).find((item) => names.includes(item.name)) ?? around);
    };
    return {
      top: of(first, ['w:top'], row ? 'w:insideH' : undefined), bottom: of(last, ['w:bottom'], row + rows < tall ? 'w:insideH' : undefined),
      start: of(first, ['w:left', 'w:start'], column ? 'w:insideV' : undefined), end: of(first, ['w:right', 'w:end'], column + columns < wide ? 'w:insideV' : undefined),
    };
  }

  /** How a table is drawn. The paper's own usual look, in its own copy, is not said. */
  private lookOf({ outside, inside, vertical, padding }: FreeTableLook): FreeTableLook | undefined {
    const own = Boolean(this.paperCopy());
    const usual = (line: FreeTableLine | undefined) => own && line?.width === 0.75 && line.color === '000000';
    const look: FreeTableLook = {
      ...(outside && !usual(outside) ? { outside } : {}), ...(inside && !usual(inside) ? { inside } : {}), ...(vertical ? { vertical } : {}),
      ...(padding && !(own && usualRoom(padding, 0)) ? { padding } : {}),
    };
    return Object.keys(look).length ? look : undefined;
  }

  private rowsOf(node: XmlNode): XmlNode[] {
    return elements(node).flatMap((item) => item.name === 'w:tr' ? [item]
      : item.name === 'w:sdt' ? this.rowsOf(child(item, 'w:sdtContent') ?? item)
      : item.name === 'w:customXml' ? this.rowsOf(item) : []);
  }

  private cellsOf(row: XmlNode): XmlNode[] {
    return elements(row).flatMap((item) => item.name === 'w:tc' ? [item]
      : item.name === 'w:sdt' ? this.cellsOf(child(item, 'w:sdtContent') ?? item)
      : item.name === 'w:customXml' ? this.cellsOf(item) : []);
  }

  /** What a cell holds, from top to bottom: its words with their pictures, and the tables inside it. Kept apart from the file's until `take`. */
  private readCell(cell: XmlNode, para: ParaProps = this.tablePara) {
    const inner = new DocumentReader(this.styles, this.lists, this.pictures, true, this.cellBoxes);
    inner.tablePara = para;
    // A list goes on counting from one cell to the next, and after the table.
    inner.counters = new Map([...this.counters].map(([id, counts]) => [id, [...counts]]));
    inner.body(cell);
    const segments: CellSegment<Cell>[] = [];
    let group: (Paragraph | PictureEntry)[] = [];
    const close = () => { segments.push(...cellSegments(group, Boolean(this.paperCopy())).map((content) => ({ content }))); group = []; };
    for (const entry of inner.entries) {
      if (entry.type === 'table') { close(); segments.push({ table: innerTable(entry) }); }
      else if (entry.type === 'paragraph' || entry.type === 'picture') group.push(entry);
    }
    close();
    return {
      segments, entries: inner.entries,
      take: () => {
        this.notes.push(...inner.notes);
        for (const font of inner.fonts) this.fonts.add(font);
        this.counters = inner.counters;
      },
    };
  }

  private table(node: XmlNode) {
    // A bilingual exam can start its second section with another pupil identification row.
    if (!this.inCell && this.entries.length && startsPage(node) && HEADER_WORDS.test(spoken(node).slice(0, 180))) this.breakNext = true;
    this.breakHere();
    const added = this.entries.length;
    this.tableOf(node);
    const entry = this.entries[added];
    if (!this.inCell && this.entries.length === added + 1 && entry?.type === 'table') this.placeTable(entry, node);
  }

  /** A table narrower than the writing keeps its width, its place and its rows' height; one as wide is the paper's own. */
  private placeTable(table: TableEntry, node: XmlNode) {
    const tblPr = child(node, 'w:tblPr');
    const boxes = Number(child(tblPr, 'w:tblCellSpacing')?.attrs['w:w']) > 0 && Boolean(this.paperCopy());
    const place = this.tablePlace(node, table.rightToLeft, boxes);
    if (!place) return;
    const padding = Math.min(FREE_TABLE_PADDING_MAX, tenth(((Number(child(child(tblPr, 'w:tblCellMar'), 'w:top')?.attrs['w:w']) || 0) / 20) * POINT_MM));
    table.placement = { ...place, padding, ...(boxes ? { boxes: all(node, 'a:prstGeom').some((shape) => shape.attrs.prst === 'wedgeEllipseCallout') ? 'bubble' as const : 'round' as const } : {}) };
    // Boxes are drawn as such; and the room its copy gave a placed table is the one said of its place.
    if (boxes) { delete table.look; delete table.cellLooks; }
    if (table.look?.padding && this.paperCopy() && usualRoom(table.look.padding, padding)) {
      const { padding: _padding, ...look } = table.look;
      if (Object.keys(look).length) table.look = look; else delete table.look;
    }
  }

  /** Where a table narrower than the writing stands across it, and how wide it is, in percent; null for one as wide. `always`: whatever its width. */
  private tablePlace(node: XmlNode, rightToLeft: boolean, always = false): { left: number; width: number } | null {
    const tblPr = child(node, 'w:tblPr');
    const said = child(tblPr, 'w:tblW');
    const grid = elements(child(node, 'w:tblGrid')).filter((item) => item.name === 'w:gridCol').map((item) => Number(item.attrs['w:w']));
    if (!grid.length || !grid.every((width) => width > 0)) return null;
    const across = this.writingWidth();
    const mm = (twip: unknown) => ((Number(twip) || 0) / 20) * POINT_MM;
    const width = said?.attrs['w:type'] === 'pct' ? Number(said.attrs['w:w']) / 50 : (mm(grid.reduce((sum, value) => sum + value, 0)) / across) * 100;
    if (!(width >= 1) || (width > 92 && !always)) return null;
    const float = child(tblPr, 'w:tblpPr');
    const jc = float?.attrs['w:tblpXSpec'] ?? val(child(tblPr, 'w:jc'));
    const margin = mm(child(this.sections[this.sectionWords.length], 'w:pgMar')?.attrs['w:left']);
    const from = ((float ? mm(float.attrs['w:tblpX']) - (float.attrs['w:horzAnchor'] === 'page' ? margin : 0) : mm(child(tblPr, 'w:tblInd')?.attrs['w:w'])) / across) * 100;
    // An indent and a side are counted from where the columns begin; a floating table's place, from the left.
    const turned = rightToLeft && !float;
    const start = jc === 'center' ? (100 - width) / 2 : jc === 'right' || jc === 'end' ? 100 - width : from;
    // One a little past the writing's far edge, as Word lets it, keeps its place and ends there.
    const over = !turned && start > 0 && start + width > 100 && start + width < 108;
    const wide = tenth(Math.min(100, over ? 100 - start : width));
    const left = tenth(Math.min(100 - wide, Math.max(0, turned && jc !== 'center' ? 100 - start - width : start)));
    return { left, width: wide };
  }

  private tableOf(node: XmlNode) {
    const noted = this.notes.length;
    // A row deleted in a tracked change is gone, as its words are.
    const all = this.rowsOf(node);
    const rows = all.filter((row) => !child(child(row, 'w:trPr'), 'w:del'));
    if (rows.length < all.length) this.note('tracked');
    const firstCells = rows[0] ? this.cellsOf(rows[0]) : [];
    const tblPr = child(node, 'w:tblPr');
    const rightToLeft = onOff(child(tblPr, 'w:bidiVisual')) === true;
    const tablePara: ParaProps = Object.assign({}, ...styleChain(this.styles, val(child(tblPr, 'w:tblStyle'))).map((style) => style.para));
    if (rows.length === 1 && firstCells.length === 1) { this.frame(firstCells[0], rows[0], node, tablePara); return; }

    type Outer = OuterCell<Cell>;
    const cells: Outer[] = [];
    const heights: (number | null)[] = [];
    let cellLines = false;
    const ends = new Map<Outer, { first?: XmlNode; last?: XmlNode }>();
    let header = false;
    let width = 0;
    rows.forEach((row, index) => {
      const trPr = child(row, 'w:trPr');
      if (index === 0 && onOff(child(trPr, 'w:tblHeader'))) header = true;
      let column = Number(val(child(trPr, 'w:gridBefore'))) || 0;
      heights.push(rowHeight(trPr));
      for (const tc of this.cellsOf(row)) {
        const tcPr = child(tc, 'w:tcPr');
        const span = Math.max(1, Math.min(64, Number(val(child(tcPr, 'w:gridSpan'))) || 1));
        const vMerge = child(tcPr, 'w:vMerge');
        // A cell merged with the one above holds nothing of its own: the words stay in the first.
        const below = Boolean(vMerge) && (val(vMerge) ?? 'continue') !== 'restart';
        const read = this.readCell(tc, tablePara);
        read.take();
        const at = column;
        const above = below ? cells.find((cell) => cell.column === at && cell.columns === span && cell.row + cell.rows === index) : undefined;
        if (above) { above.rows += 1; ends.get(above)!.last = tcPr; }
        else {
          const fill = cellShade(child(tcPr, 'w:shd'));
          const cell: Outer = {
            row: index, column, rows: 1, columns: span, segments: below ? [] : read.segments, vertical: uprightOf(tcPr),
            // The paper's own copy: the grey a heading row has by itself is not a colour chosen for it.
            ...(fill && !(header && index === 0 && this.paperCopy() && fill === GREY.toLowerCase()) ? { fill } : {}),
          };
          cells.push(cell);
          ends.set(cell, { first: tcPr, last: tcPr });
        }
        if (elements(child(tcPr, 'w:tcBorders')).some(drawnLine)) cellLines = true;
        column += span;
      }
      width = Math.max(width, column + (Number(val(child(trPr, 'w:gridAfter'))) || 0));
    });
    const near = excerpt(cells.filter((cell) => cell.row === 0).map((cell) => segmentsText(cell.segments)).filter(Boolean).join(' | '));
    // What a cell left out with no words of its own beside it is placed by the table.
    for (const note of this.notes.slice(noted)) if (!note.near) note.near = near;
    if (!width || !rows.length) return;

    const said = this.saidOf(tblPr, 'borders');
    for (const cell of cells) cell.lines = this.sidesOf(cell, { tall: rows.length, wide: width, said, ...ends.get(cell) });
    const gridColumns = elements(child(node, 'w:tblGrid')).filter((item) => item.name === 'w:gridCol').map((item) => Number(item.attrs['w:w']));
    const widths = gridColumns.length === width && gridColumns.every((value) => value > 0) ? gridColumns : Array.from({ length: width }, () => 1);
    const total = widths.reduce((sum, value) => sum + value, 0);
    const outer = {
      cells, rows: rows.length, widths: widths.map((value) => (value / total) * 100), heights,
      borders: cellLines ? undefined : this.tableBorders(tblPr), padding: cellMargins(this.saidOf(tblPr, 'margins')),
    };
    const plain = cells.every((cell) => cell.segments.length <= 1 && !cell.segments.some((segment) => 'table' in segment));
    if (plain) {
      const read = { ...outer, cells: cells.map(({ segments: [segment], ...cell }) => ({ ...cell, content: segment && 'content' in segment ? segment.content : NO_CELL })) };
      const layout = gridColumns.length === width ? withAsides(read, (total / 20) * POINT_MM, rightToLeft) : read;
      if (!this.place(layout, { rightToLeft, header, near })) this.asLines(layout, near);
      return;
    }
    // Tables inside this one, or words between pictures: one table with a row or a column for each, or its contents one after the other.
    const nested = cells.some((cell) => cell.segments.some((segment) => 'table' in segment));
    const inner = cells.flatMap((cell) => cell.segments.flatMap((segment) => ('table' in segment ? [segment.table] : [])));
    for (const table of inner) table.turned = table.turned !== rightToLeft;
    const joined = joinTables(outer, NO_CELL);
    // Told apart from a table of the exam's own: nothing in it is a grid, only words set on the page.
    const words = inner.every((table) => table.borders === 'none' || table.borders === 'outside');
    const place = { rightToLeft, header, near, ...(words ? { layout: true as const } : {}) };
    // A cell of more lines than one holds has them joined, told, as in a table without others inside.
    if (joined && (this.place(joined, { ...place, whole: true }) || this.place(joined, { ...place, whole: 'merges' }))) {
      if (nested) this.note('nestedTable', near);
      return;
    }
    for (const cell of cells) {
      for (const segment of cell.segments) {
        if ('content' in segment) this.spread(segment.content);
        else this.entries.push(entryOf.get(segment.table)!);
      }
    }
    this.note('nestedApart', near);
  }

  /** A table of one cell: a frame around a text, kept with its words when a table holds them; else its words alone. */
  private frame(cell: XmlNode, row: XmlNode, node: XmlNode, para: ParaProps) {
    const tblPr = child(node, 'w:tblPr');
    // Inside a cell it is only more of its words.
    if (this.inCell) { this.body(cell); return; }
    // The paper's own empty box to answer in, as many lines high as its row.
    const [line, ...more] = elements(cell).filter((item) => item.name !== 'w:tcPr');
    if (line?.name === 'w:p' && !more.length && ANSWER_RULINGS.get(val(child(child(line, 'w:pPr'), 'w:pStyle'))) === 'box' && emptyAnswer(line)) {
      const height = Number(val(child(child(row, 'w:trPr'), 'w:trHeight'))) / twips(1);
      this.answer({ kind: 'lines', ruling: 'box', count: boxLines(height), ...(paraProps(child(line, 'w:pPr')).keepNext ? { keep: true } : {}) });
      return;
    }
    const tcPr = child(cell, 'w:tcPr');
    const lines = elements(child(tcPr, 'w:tcBorders')).some(drawnLine);
    // A frame Word draws: by its own lines, or its style's. With none, the cell only holds the words together.
    const said = lines || (this.saysBorders(tblPr) && this.tableBorders(tblPr) !== 'none');
    const fill = cellShade(child(tcPr, 'w:shd'));
    if ((said || fill) && this.framed(cell, { fill, height: rowHeight(child(row, 'w:trPr')), borders: said ? undefined : 'none', para, vertical: uprightOf(tcPr), padding: cellMargins(this.saidOf(tblPr, 'margins')),
      lines: this.sidesOf({ row: 0, column: 0, rows: 1, columns: 1 }, { tall: 1, wide: 1, said: this.saidOf(tblPr, 'borders'), first: tcPr, last: tcPr }) })) return;
    const start = this.entries.length;
    this.body(cell);
    if (this.setIn(this.entries.slice(start), node)) return;
    const first = this.entries.slice(start).find((entry): entry is Paragraph => isParagraph(entry) && Boolean(wordsOf(entry).trim()));
    this.note('tableFrame', excerpt(first ? wordsOf(first) : ''));
  }

  /**
   * Words a table without lines only held together, narrower than the page:
   * they stand where it did, by their indents. False, nothing changed, when
   * it was as wide as the writing or they are not words alone.
   */
  private setIn(entries: readonly Entry[], node: XmlNode): boolean {
    const place = this.tablePlace(node, onOff(child(child(node, 'w:tblPr'), 'w:bidiVisual')) === true);
    if (!place || !entries.some((entry) => isParagraph(entry) && worded(entry))) return false;
    const points = (percent: number) => Math.round((((percent / 100) * this.writingWidth()) / POINT_MM) * 20) / 20;
    const sides = { left: points(place.left), right: points(100 - place.left - place.width) };
    if (!entries.every((entry): entry is Paragraph => isParagraph(entry) && !entry.marker && !entry.layout.list)) return false;
    const layouts = entries.map((entry): WritingLayout | null => {
      const rtl = entry.layout.direction ? entry.layout.direction === 'rtl' : startsRtl(wordsOf(entry));
      const { indent: _indent, indentStart: _start, indentEnd: _end, ...layout } = entry.layout;
      const own = indentsOf(entry.layout);
      const start = own.start + (rtl ? sides.right : sides.left);
      const end = own.end + (rtl ? sides.left : sides.right);
      return start + end + Math.max(0, own.firstLine) > INDENTS_PT ? null : { ...layout, ...(start < 1 ? {} : { indentStart: start }), ...(end < 1 ? {} : { indentEnd: end }) };
    });
    if (layouts.some((layout) => !layout)) return false;
    entries.forEach((entry, index) => { entry.layout = layouts[index]!; });
    return true;
  }

  /** A text in a frame as a table of one column; false, nothing read, when it is a whole page's or a cell cannot hold it. */
  private framed(cell: XmlNode, { fill, height = null, borders, lines: sides, vertical, padding, para }: { para?: ParaProps; fill?: string; height?: number | null; borders?: 'none' } & Pick<LayoutCell<Cell>, 'lines' | 'vertical'> & Pick<Layout<Cell>, 'padding'>) {
    const read = this.readCell(cell, para);
    const { segments } = read;
    const lines = segments.reduce((sum, segment) => sum + ('content' in segment ? segment.content.lines.length : segment.table.rows), 0);
    // A picture alone is kept as large as it is, not as small as a cell's.
    if (!segmentsText(segments) || lines > FRAME_LINES || read.entries.some((entry) => isParagraph(entry) && (entry.layout.pageBreak || entry.layout.title))) return false;
    const outer = { cells: [{ row: 0, column: 0, rows: 1, columns: 1, segments, ...(fill ? { fill } : {}), ...(sides ? { lines: sides } : {}), ...(vertical ? { vertical } : {}) }], rows: 1, widths: [100], heights: [segments.length === 1 ? height : null], borders, ...(padding ? { padding } : {}) };
    const joined = joinTables<Cell>(outer, NO_CELL);
    const text = segmentsText(segments);
    if (!joined || !this.place(joined, { rightToLeft: false, header: false, near: excerpt(text), whole: true, layout: true })) return false;
    read.take();
    if (segments.some((segment) => 'table' in segment)) this.note('nestedTable', excerpt(text));
    return true;
  }

  /**
   * A layout put as a table of the paper. False, nothing put, when the paper's
   * table cannot hold it. `whole`: neither its lines are joined nor its merges
   * left out to make it fit (`merges`: its lines may be). `layout`: it sets
   * words on the page, and is no grid of the exam's own.
   */
  private place(layout: Layout<Cell>, { rightToLeft, header, near, whole, layout: set }: { rightToLeft: boolean; header: boolean; near: string; whole?: true | 'merges'; layout?: true }): boolean {
    let { cells, rows, heights, borders } = layout;
    const width = layout.widths.length;
    if (width > EXAM_PAPER_LIMITS.freeTableColumns) return false;
    const limit = freeCellLength(width);
    const length = (lines: readonly Paragraph[]) => lines.reduce((sum, line) => sum + cellLine(line).length + 1, -1);
    const fits = (lines: readonly Paragraph[]) => lines.length <= FREE_CELL_LINES && length(lines) <= limit;
    let joined = false;
    cells = cells.map((cell) => (length(cell.content.lines) <= limit ? cell : { ...cell, content: { ...cell.content, lines: cell.content.lines.map(singleSpaced) } }));
    const firstRow = cells.filter((cell) => cell.row === 0);

    // A cell as wide as the table with more words than one holds goes on in rows under it.
    for (let next = 0; next < cells.length; next++) {
      const cell = cells[next];
      if (cell.rows !== 1 || cell.columns !== width || fits(cell.content.lines)) continue;
      const lines = cell.content.lines.filter((line) => wordsOf(line).trim());
      const pieces = fits(lines) ? [lines] : cutLines(lines, (line) => cellLine(line).length, width);
      if (!pieces) continue;
      const { pictures } = cell.content;
      const at = cell.row;
      const added = pieces.length - 1;
      const under = pictures.filter((picture) => picture.below);
      cells = cells.flatMap((item) => (item === cell ? pieces.map((piece, index) => ({
        ...item, row: at + index, ...(item.lines ? { lines: linesAt(item.lines, { top: index === 0, bottom: index === added }) } : {}), content: { ...item.content, lines: piece, pictures: [...(index ? [] : pictures.filter((picture) => !picture.below)), ...(index === added ? under : [])] },
      })) : [item.row > at ? { ...item, row: item.row + added } : item]));
      rows += added;
      next += added;
      heights = heights.toSpliced(at, 1, ...pieces.map((_, index) => (index ? null : added ? null : heights[at])));
      if (added && (borders ?? 'all') === 'all' && width === 1) borders = 'outside';
    }
    // So does one beside others, a text to read by its picture: what stands beside it goes down over all its rows.
    for (let at = 0; at < rows; at++) {
      const cuts = new Map(cells.flatMap((cell) => {
        const { lines } = cell.content;
        if (cell.row !== at || cell.rows !== 1 || cell.columns === width || length(lines) <= limit) return [];
        const pieces = cutLines(lines.filter(worded), (line) => cellLine(line).length, width);
        return pieces ? [[cell, pieces] as const] : [];
      }));
      const added = Math.max(0, ...[...cuts.values()].map((pieces) => pieces.length - 1));
      if (!added || rows + added > EXAM_PAPER_LIMITS.freeTableRows) continue;
      cells = cells.flatMap((item): LayoutCell<Cell>[] => {
        const pieces = cuts.get(item);
        if (!pieces) return [item.row > at ? { ...item, row: item.row + added } : item.row + item.rows > at ? { ...item, rows: item.rows + added } : item];
        const { pictures } = item.content;
        const last = pieces.length - 1;
        return pieces.map((lines, index) => ({
          ...item, row: at + index, rows: index === last ? 1 + added - last : 1,
          ...(item.lines ? { lines: linesAt(item.lines, { top: index === 0, bottom: index === last }) } : {}),
          // Its words stay together, in the middle of what stands beside them: at its top, a taller picture would leave room between them.
          ...(last ? { vertical: index === 0 ? 'bottom' as const : index === last ? 'top' as const : 'middle' as const } : {}),
          content: { ...item.content, lines, pictures: pictures.filter((picture) => (picture.below ? index === last : index === 0)) },
        }));
      });
      rows += added;
      heights = heights.toSpliced(at, 1, ...Array.from({ length: added + 1 }, () => null));
      at += added;
    }

    const content = cells.map((cell) => {
      const { lines } = cell.content;
      if (lines.length <= FREE_CELL_LINES) return { ...cell, lines };
      // Without its blank lines first; still too many, one after the other.
      const worded = lines.filter((line) => wordsOf(line).trim());
      if (worded.length <= FREE_CELL_LINES) return { ...cell, lines: worded };
      joined = true;
      return { ...cell, lines: [{ ...worded[0], layout: { ...worded[0].layout, list: undefined }, pieces: worded.flatMap((line, index) => (index ? [{ text: ' ', props: {} }, ...line.pieces] : line.pieces)) }] };
    });
    if ((whole === true && joined) || rows > EXAM_PAPER_LIMITS.freeTableRows) return false;
    const kept: Paragraph[][][] = Array.from({ length: rows }, () => Array.from({ length: width }, () => []));
    for (const cell of content) kept[cell.row][cell.column] = cell.lines;
    const values = kept.map((row) => row.map((lines) => lines.map(cellLine).join('\n')));
    if (!values.every((row) => row.every((value) => value.length <= limit && !/[\r\u0000\u2028\u2029]/u.test(value)))) return false;

    // Not said to be a heading: bold words alone make it one, a picture among them does not.
    const headed = firstRow.filter((cell) => cell.content.lines.some(worded));
    if (!header && rows > 1 && !firstRow.some((cell) => cell.content.pictures.length)) {
      // Words all bold, down to the last row, say nothing of the first.
      const under = cells.filter((cell) => cell.row > 0 && cell.content.lines.some(worded));
      header = headed.length > 0 && headed.every((cell) => allBold(cell.content.lines)) && (Boolean(this.paperCopy()) || !(under.length > 0 && under.every((cell) => allBold(cell.content.lines))));
    }
    const merges = layoutMerges({ cells });
    // A heading merged down over the rows under it cannot repeat on each page: the merge is kept, as Word showed it.
    if (merges.some((merge) => merge.row === 0 && merge.rows > 1)) header = false;
    // Each column's alignment: the one most of its cells have, those with something in them first; the header row's when the body says nothing.
    const align = Array.from({ length: width }, (_, column): DocxAlign => {
      const sides = cells.filter((cell) => cell.column === column && cell.content.align);
      const most = (blank: boolean) => {
        const counts = new Map<DocxAlign, number>();
        for (const { row, content: { align: side, lines, pictures: own } } of sides) {
          if (!(header && row === 0) && blank === !(own.length || lines.some(worded))) counts.set(side!, (counts.get(side!) ?? 0) + 1);
        }
        // Blank cells that do not agree say nothing of their column: the paper's usual, if one has it.
        return [...counts].sort((a, b) => b[1] - a[1] || (blank ? Number(b[0] === 'center') - Number(a[0] === 'center') : 0))[0]?.[0];
      };
      return most(false) ?? most(true) ?? (header ? sides.find((cell) => cell.row === 0)?.content.align : undefined) ?? 'center';
    });
    const normal = width > 1 && layout.widths.some((value) => Math.abs(value - 100 / width) > 1) ? normalWidths(layout.widths) : undefined;
    // Around one cell, « outside » and « all » are the same lines: the file says which it was.
    const { borders: lined, cellLooks, ...drawn } = cells.every((cell) => cell.lines) ? describeLook(cells, rows, width) : { borders } as DrawnLook;
    borders = lined ?? (cells.length === 1 && borders === 'outside' ? borders : undefined);
    const look = this.lookOf({ ...drawn, padding: layout.padding });
    const shading = cells.flatMap(({ row, column, fill }) => (fill ? [{ row, column, color: fill }] : [])).sort(inOrder);
    const pictures = cells.flatMap(({ row, column, content: { pictures: own } }) => own.map(({ align: side, ...picture }): DocxCellPicture => ({
      row, column, ...picture, ...(side && side !== align[column] ? { align: side } : {}),
    }))).sort(inOrder);
    const table = {
      kind: 'table' as const, rows: values, align, header,
      // Columns a little off from equal are equal columns.
      ...(normal ? { widths: normal } : {}),
      ...(heights.some((value) => value !== null) ? { heights } : {}),
      ...(borders ? { borders } : {}), ...(look ? { look } : {}), ...(shading.length ? { shading } : {}), ...(pictures.length ? { pictures } : {}), ...(set ? { layout: set } : {}),
    };
    const shaped = { ...table, ...(merges.length ? { merges } : {}), ...(cellLooks ? { cellLooks } : {}) };
    const { pictures: _pictures, ...shape } = shaped;
    const fitsMerged = freeTableShapeFits(shape);
    if (whole && !fitsMerged) return false;
    this.entries.push({ type: 'table', ...(fitsMerged ? shaped : table), cells: kept, rightToLeft });
    if (!fitsMerged) this.note('mergedCells', near);
    if (joined) this.note('cellLines', near);
    return true;
  }

  /** Too wide, too long or too wordy for the paper's table: a row to a line, its cells apart by a tab, as Word copies one; its pictures after it. */
  private asLines(layout: Layout<Cell>, near: string) {
    for (let row = 0; row < layout.rows; row++) {
      const line = Array.from({ length: layout.widths.length }, (_, column) => {
        const cell = layout.cells.find((item) => item.row === row && item.column === column);
        return cell ? cell.content.lines.map((item) => wordsOf(item).trimEnd()).join(' ').replace(/[\n\t]/gu, ' ') : '';
      }).join('\t');
      if (line.trim()) this.entries.push({ type: 'paragraph', pieces: [{ text: line, props: {} }], layout: {} });
    }
    for (const cell of layout.cells) for (const picture of cell.content.pictures) this.entries.push(pictureEntry(picture, near));
    this.note('tableAsText', near);
  }

  /** What a cell held, on its own: its words, its pictures over or under them. */
  private spread({ lines, pictures }: Cell) {
    const near = excerpt(lines.map(wordsOf).join(' '));
    this.entries.push(...pictures.filter((picture) => !picture.below).map((picture) => pictureEntry(picture, near)), ...lines,
      ...pictures.filter((picture) => picture.below).map((picture) => pictureEntry(picture, near)));
  }

  /** A row without lines, or a framed one, of words and pictures Word shows side by side; false when the paper's table cannot hold it. */
  private row(cells: readonly Cell[], { widths, rightToLeft, borders, height = null }: { widths: readonly number[]; rightToLeft: boolean; borders?: FreeTableBorders; height?: number | null }) {
    const total = widths.reduce((sum, width) => sum + width, 0);
    return this.place({
      cells: cells.map((content, column) => ({ row: 0, column, rows: 1, columns: 1, content })), rows: 1,
      widths: widths.map((width) => (width / total) * 100), heights: [height], ...(borders ? { borders } : {}),
    }, { rightToLeft, header: false, near: excerpt(cells.map(cellTextOf).join(' ')), whole: true, layout: true });
  }

  // ---- paragraphs --------------------------------------------------------

  /** How many of the paper's steps a paragraph is set in: from the margin, or, a list's, from where its first level stands. */
  private indentSteps(para: ParaProps, direct: ParaProps, inherited: ParaProps) {
    const levels = para.num && para.num.id !== '0' ? this.lists.get(para.num.id) : undefined;
    const from = levels
      ? (direct.left ?? levels.get(para.num!.level)?.left ?? inherited.left ?? 0) - (levels.get(0)?.left ?? 720)
      : (para.left ?? 0) - Math.max(0, para.hanging ?? 0);
    return Math.min(WRITING_LIMITS.indent, Math.max(0, Math.round(from / INDENT_TWIPS)));
  }

  /**
   * A paragraph's indents as Word says them. A list's own are where its
   * marker stands, which the paper draws its way: its steps are kept. A line
   * Word begins or ends in its margin begins or ends at the paper's, whose
   * frame stands there; and room is left to write in.
   */
  private indents(para: ParaProps, direct: ParaProps, inherited: ParaProps): Pick<WritingLayout, 'indent' | 'indentStart' | 'indentEnd' | 'firstLine'> {
    const points = (value: number | undefined) => Math.round(value ?? 0) / 20;
    const end = Math.max(0, points(para.right));
    const listed = Boolean(para.num && para.num.id !== '0');
    const start = Math.max(0, points(para.left));
    // The paper's own copy says what the paper had, as wide as it was.
    const own = this.paperCopy();
    const first = own ? -points(para.hanging) : Math.max(-start, -points(para.hanging));
    const steps = this.indentSteps(para, direct, inherited);
    const wide = !own && start + Math.max(0, first) + end > (this.inCell ? CELL_INDENTS_PT : INDENTS_PT);
    if (listed || wide) return { ...(steps ? { indent: steps } : {}), ...(wide || end < 1 ? {} : { indentEnd: end }) };
    // A whole step is said as one: what the paper's own tools set.
    const whole = start / INDENT_STEP_PT;
    return {
      ...(start < 1 ? {} : Number.isInteger(whole) && whole <= WRITING_LIMITS.indent ? { indent: whole } : { indentStart: start }),
      ...(end < 1 ? {} : { indentEnd: end }), ...(Math.abs(first) < 1 ? {} : { firstLine: first }),
    };
  }

  /**
   * A line's height said in points, kept but where it would cut its own words
   * (Word cuts them; a pupil has to read them) or a fraction. « At least » is
   * one only where it is more than the words take.
   */
  private lineHeight({ pt, least }: NonNullable<ParaProps['height']>, { pieces, base, layout }: Paragraph): WritingLayout['lineSpacing'] {
    const words = pieces.filter((piece) => piece.text.trim());
    const rtl = layout.direction === 'rtl' || startsRtl(words.map((piece) => piece.text).join(''));
    const size = Math.max(...(words.length ? words.map(pointsOf) : [(base?.size ?? 22) / 2]));
    const taken = least ? size * (rtl ? 1.5 : WORD_LINE) : words.length && !this.paperCopy() ? size * (rtl ? 1.2 : 1) : 0;
    if (pt < taken || (words.some((piece) => piece.math) && !this.paperCopy())) return undefined;
    return { pt: Math.min(WRITING_LIMITS.linePt.max, Math.max(WRITING_LIMITS.linePt.min, Math.round(pt * 20) / 20)) };
  }

  /** An answer area, or one more line of the one just before. */
  private answer(item: LinesItem) {
    const last = this.entries.at(-1);
    if (last?.type === 'lines' && item.ruling !== 'box' && last.ruling === item.ruling && last.count < FREE_LINES.max && !this.breakNext) { last.count += 1; return; }
    this.breakHere();
    this.entries.push({ type: 'lines', ...item });
  }

  /** What the paragraph just read drew its lines as (`box`); a table or a picture after it is told by the entries. */
  private ruled: string | undefined;
  /**
   * A paragraph's colour, and the lines over and under it: once around those
   * alike that follow one another, as Word draws them. In a cell they are
   * read from the paper's own copy only, any other's being the cell's to have.
   */
  private box(node: XmlNode, layout: WritingLayout, para: ParaProps) {
    const above = this.ruled;
    this.ruled = undefined;
    if ((this.inCell && !this.paperCopy()) || framedParagraph(node)) return;
    // The grey the paper's own copy puts behind a part's heading is its look, not the writing's.
    if (para.shading && !(this.paperCopy() && para.shading === GREY.toLowerCase())) layout.shading = para.shading;
    if (!para.lines) return;
    const { top, bottom } = para.lines;
    this.ruled = JSON.stringify([top, bottom, para.left, para.right, para.hanging]);
    const last = this.entries.at(-1);
    const goesOn = above === this.ruled && last?.type === 'paragraph';
    if (goesOn && last.layout.lines) last.layout = defined({ ...last.layout, lines: last.layout.lines.top && { top: last.layout.lines.top } });
    const lines = defined({ top: goesOn ? undefined : top, bottom });
    if (Object.keys(lines).length) layout.lines = lines;
  }

  private paragraph(node: XmlNode) {
    const pPr = child(node, 'w:pPr');
    const direct = paraProps(pPr);
    const styleId = val(child(pPr, 'w:pStyle')) ?? this.styles.paragraphDefault;
    // A line to write on, left empty; one a teacher wrote on is words.
    const ruling = this.inCell ? undefined : ANSWER_RULINGS.get(styleId);
    if (ruling && ruling !== 'box' && emptyAnswer(node)) {
      this.answer({ kind: 'lines', ruling, count: 1, ...(direct.keepNext ? { keep: true } : {}) });
      return;
    }
    const chain = styleChain(this.styles, styleId);
    const para: ParaProps = Object.assign({}, this.styles.defaults.para, this.tablePara, ...chain.map((style) => style.para), direct);
    const runBase: RunProps = Object.assign({}, this.styles.defaults.run, ...chain.map((style) => style.run));
    const outline = Number(val(child(pPr, 'w:outlineLvl')));
    const title = chain.some((style) => style.title) || (Number.isInteger(outline) && outline >= 0 && outline < 9);

    const layout: WritingLayout = {};
    if (title) layout.title = true;
    // A paragraph told to go left to right keeps it. In the paper's own copy, one that says nothing goes so too (those
    // that go right to left say it, and Word leaves the usual out when it saves): said here where its words alone would not.
    const own = Boolean(this.paperCopy());
    if (para.bidi) layout.direction = 'rtl';
    else if (para.bidi === false || (own && startsRtl(spoken(node)))) layout.direction = 'ltr';
    // Word's « left » and « right » are a right-to-left paragraph's start and end.
    const jc = para.jc;
    if (jc === 'center') layout.align = 'center';
    else if (jc === 'both' || jc === 'distribute' || jc?.endsWith('Kashida')) layout.align = 'justify';
    else if (jc === 'right' || jc === 'end') layout.align = para.bidi ? 'left' : 'right';
    else if ((jc === 'left' || jc === 'start') && (own || para.bidi === false)) layout.align = para.bidi ? 'right' : 'left';
    const inherited: ParaProps = Object.assign({}, this.styles.defaults.para, this.tablePara, ...chain.map((style) => style.para));
    // Word's lines are single where nothing says how tall they are: said of words, as the paper's own are taller. A cell's and
    // Arabic's keep the paper's, and so does a blank line, the room to write in.
    const unsaid = para.line === undefined && !own && !this.inCell && !para.height;
    if (unsaid && !para.bidi) {
      const words = spoken(node).trim();
      if (words && !startsRtl(words)) layout.spacing = 'compact';
    }
    if (para.line !== undefined) {
      const lines = Math.min(WRITING_LIMITS.lines.max, Math.max(WRITING_LIMITS.lines.min, Math.round(para.line * 100) / 100));
      const words = spoken(node).trim();
      // The paper's own copy says its three steps as WORD_COMPACT (1.2 in older ones), 1.5 and 2: another is one said exactly.
      if (own && !this.inCell && direct.line !== undefined && ![WORD_COMPACT, 1.2, 1.5, 2].includes(lines)) layout.lineSpacing = { lines };
      // A Word file's, as it says (1.08, 1.15, 1.75), or its pages end elsewhere: Word's single, 1.5 and double are the paper's own
      // steps. Not a blank line, the room to write in, nor Arabic, whose letters need the paper's own.
      else if (!own && para.line > 1.05 && ![1.5, 2].includes(lines) && words && !para.bidi && !startsRtl(words)) layout.lineSpacing = { lines };
      else if (para.line >= 1.8) layout.spacing = 'airy';
      else if (para.line >= 1.4) layout.spacing = 'normal';
      // Tight, or tightened by the paragraph itself to what the paper's compact is (1.2): a file's usual 1.15 is not.
      else if (para.line <= 1.05 || (direct.line !== undefined && direct.line <= 1.22 && direct.line < (inherited.line ?? 1))) layout.spacing = 'compact';
    }
    Object.assign(layout, this.indents(para, direct, inherited));
    // Room the paragraph sets itself. What its style puts after it is kept too: without it the lines of a list to match,
    // or to answer under, close up. In a heading or the paper's own copy, that is the paper's own spacing.
    for (const side of ['before', 'after'] as const) {
      const styled = side === 'after' && !own && !title;
      const room = styled ? (para.contextual ? undefined : para.after) : direct[side];
      const points = Math.min(WRITING_LIMITS.space, Math.round((room ?? 0) / 10) / 2);
      if (points > 0 && (styled || room !== inherited[side])) layout[side] = points;
    }

    this.box(node, layout, para);

    const paragraph: Paragraph = { type: 'paragraph', pieces: [], layout, base: runBase, after: para.contextual ? 0 : (para.after ?? 0) / 20, line: para.line ?? 1 };
    const markLook = runProps(child(pPr, 'w:rPr'), this.styles.theme);
    const hiddenMark = markLook.hidden;
    paragraph.mark = { size: markLook.size ?? runBase.size ?? 22, font: markLook.font ?? runBase.font };
    this.current = paragraph;
    this.boxes = [];
    this.pending = [];
    this.open = [];
    this.inField = false;
    this.displayMath = null;
    this.inline(node, runBase);
    // Its tab stops say nothing where it has no tab.
    const tabs = paragraph.pieces.some((piece) => piece.text.includes('\t')) ? layoutTabs([this.styles.defaults.para, ...chain.map((style) => style.para), direct]) : [];
    if (tabs.length) layout.tabs = tabs;
    // In the paper's own copy its title's style says it of every title.
    if (!this.inCell && (own ? direct : para).keepNext) layout.keepNext = true;
    // An answer line's height is its ruling's, not that of words written on it.
    const height = para.height && !ANSWER_RULINGS.has(styleId) && this.lineHeight(para.height, paragraph);
    if (height) { layout.lineSpacing = height; delete layout.spacing; }
    const row = this.boxRows(paragraph, para.bidi === true);
    // An equation on its own line is centred, as Word shows it, where the paragraph sets no alignment of its own.
    if (this.displayMath === 'center' && !layout.align && para.jc === undefined) layout.align = 'center';
    // One picture has the paragraph's words beside it, and goes before them; any other comes after, told.
    // In the paper's own copy, what stands over the words is held by their first paragraph, or by one that is there for it.
    for (const { floating: _floating, foot: _foot, beside: _beside, float: _float, at: _at, middle: _middle, ...picture } of this.pending.filter((item) => item.over)) this.entries.push({ type: 'picture', kind: 'picture', ...picture, near: this.near(), align: 'left' });
    if (this.pending.length && this.pending.every((item) => item.over) && !paragraph.pieces.length && isOverAnchor(pPr)) { this.current = null; this.pending = []; return; }
    this.pending = this.pending.filter((item) => !item.over);
    const [beside, ...more] = this.pending.filter((item) => item.beside);
    for (const _ of more) this.note('floatingPicture');
    let pictures = this.pending.filter((item) => item !== beside);
    this.pending = [];
    // Pictures side by side, with no words among them: a row of them.
    const beforeRows = pictures;
    const sideBySide = paragraph.pieces.some((piece) => piece.text.trim() || BREAKS.has(piece.text)) ? [] : pictureRows(pictures, para.bidi === true);
    pictures = pictures.filter((item) => !sideBySide.some((found) => found.pictures.includes(item)));
    for (const item of beforeRows) if (item.floating && !item.beside && !item.foot && pictures.includes(item)) this.note('floatingPicture');
    this.current = null;
    if (paragraph.pieces.at(-1)?.clear) paragraph.pieces.pop();
    this.takePoints(paragraph);
    yearsAsShown(paragraph.pieces);

    // An equation beside words or another equation keeps its meaning: « 2 » then the equation « 1/3 » is not 21/3.
    paragraph.pieces.forEach((piece, index) => {
      if (!piece.math) return;
      const before = paragraph.pieces.slice(0, index).map((item) => item.text).join('');
      if (joinMath(before, piece.text) !== before + piece.text) piece.text = ' ' + piece.text;
      const next = paragraph.pieces[index + 1];
      if (next && !next.math && !BREAKS.has(next.text) && joinMath(before + piece.text, next.text) !== before + piece.text + next.text) next.text = ' ' + next.text;
    });
    // Word's page breaks cut the paragraph: what follows each begins a page. A picture among the words cuts it too,
    // standing between them as in Word, on its own line (told); one at the end, or floating, comes after the words.
    type Chunk = { pieces: Piece[]; pageBreak: boolean; column?: true };
    type Part = Chunk | { picture: PendingPicture };
    const parts: Part[] = [];
    let chunk: Chunk = { pieces: [], pageBreak: false };
    const later: PendingPicture[] = [];
    const wordsAfter = (from: number) => {
      for (const piece of paragraph.pieces.slice(from)) {
        if (BREAKS.has(piece.text)) return false;
        if (piece.text.trim()) return true;
      }
      return false;
    };
    const placeAt = (at: number) => {
      for (const picture of pictures.filter((item) => item.at === at)) {
        if (!wordsAfter(at)) { later.push(picture); continue; }
        if (chunk.pieces.some((piece) => piece.text.trim())) this.note('inlinePicture', excerpt(chunk.pieces.map((piece) => piece.text).join('')));
        parts.push(chunk, { picture });
        chunk = { pieces: [], pageBreak: false };
      }
    };
    paragraph.pieces.forEach((piece, index) => {
      placeAt(index);
      if (!BREAKS.has(piece.text)) { chunk.pieces.push(piece); return; }
      parts.push(chunk);
      chunk = { pieces: [], ...(piece.text === PAGE_BREAK ? { pageBreak: true } : { pageBreak: false, column: true }) };
    });
    placeAt(paragraph.pieces.length);
    parts.push(chunk);
    later.push(...pictures.filter((item) => item.at === undefined));
    const segments = parts.flatMap((part) => ('pieces' in part ? [part.pieces] : []));
    const text = segments.map((pieces) => pieces.map((piece) => piece.text).join('')).join(' ');
    const place = text.trim() ? excerpt(text) : this.near();
    for (const note of this.open) note.near = place;
    this.open = [];
    const hidden = Boolean(hiddenMark) && !text;
    const marker = para.num && para.num.id !== '0' && !hidden ? this.number(para.num) : undefined;
    // Word writes a number as its level says, else as its paragraph's mark is.
    if (marker && 'label' in marker) marker.bold ??= this.runStyle(child(pPr, 'w:rPr'), runBase).bold;
    if (marker) paragraph.marker = marker;
    // The paper sets its own lists in; a sign it writes as words stands where Word has it, its next lines under the first.
    if (marker && 'label' in marker && marker.at && !this.inCell && !paragraph.layout.title) {
      const direct = paraProps(pPr);
      const { indent: _indent, indentStart: _start, firstLine: _first, ...layout } = paragraph.layout;
      paragraph.layout = { ...layout, ...this.indents({ ...marker.at, ...defined({ left: direct.left, hanging: direct.hanging, right: direct.right }) }, {}, {}) };
    }
    // Where Word last happened to begin a page says nothing here: words keep their size, and flow under another header.
    if (para.pageBreakBefore && !this.inCell && !hidden) this.breakNext = true;
    // A paragraph Word hides (its mark and all its words) is not shown; one holding pictures alone is where they stand;
    // one that only ends where a page break is, neither. Its number goes to its first words.
    const near = excerpt(text);
    const hasWords = (part: Part) => 'pieces' in part && part.pieces.some((piece) => piece.text.trim());
    const lead = Math.max(0, parts.findIndex(hasWords));
    const picture = (item: PendingPicture) => {
      const { at: _at, beside: side, floating: _floating, float, foot, ...shown } = item;
      this.breakHere();
      const placed: PictureEntry = { type: 'picture', kind: 'picture', ...shown, near, ...(item === beside && side ? { align: side, wrap: true as const } : { align: float ? floatSide(float) : sideOf(layout), ...(float ? { float } : {}) }) };
      this.entries.push(placed);
      if (foot) this.feet.set(placed, foot);
    };
    if (beside) picture(beside);
    const alone = !beside && !sideBySide.length && !row.length && !own && !title && !hidden;
    if (alone && this.lineRow(paragraph, pictures, para.bidi === true || (para.bidi === undefined && startsRtl(text)))) {
      const section = child(pPr, 'w:sectPr');
      if (section) this.endSection(section);
      return;
    }
    parts.forEach((part, index) => {
      if (!('pieces' in part)) { picture(part.picture); return; }
      if (part.pageBreak) this.breakNext = true;
      if (part.column) this.entries.push({ type: 'column' });
      if (hidden) return;
      if (index === lead) {
        paragraph.pieces = part.pieces;
        if (hasWords(part) || marker || (!pictures.length && !beside && !sideBySide.length && !row.length && parts.length === 1)) this.add(paragraph);
      } else if (hasWords(part)) {
        this.add({ type: 'paragraph', pieces: part.pieces, layout: defined({ ...layout, lines: undefined }), base: runBase });
      }
    });
    // A picture at the end of its words, or floating, comes after them, placed as its paragraph is.
    later.forEach(picture);
    for (const found of sideBySide) {
      this.breakHere();
      const cells = found.pictures.map(({ picture: number, width, ratio, crop }): Cell => ({ lines: [], align: 'center', pictures: [{ picture: number, width, ratio, ...(crop ? { crop } : {}) }] }));
      const wide = found.pictures.map((item) => item.width ?? WRITING_MM / found.pictures.length);
      if (!this.row(cells, { widths: wide, rightToLeft: found.rightToLeft, borders: 'none' })) found.pictures.forEach(picture);
    }
    this.putBoxes(row, para.bidi === true, paragraph);
    const section = child(pPr, 'w:sectPr');
    if (section && !this.inCell) this.endSection(section);
  }

  /** The points the paper's own copy printed after an instruction, as a teacher may have changed them: points again, not words. */
  private takePoints(paragraph: Paragraph) {
    const { pieces, layout } = paragraph;
    const at = this.inCell ? -1 : pieces.findIndex((piece) => piece.props.points);
    if (at < 0) return;
    // Word goes on with their formatting in what is typed after them: only the mark itself is points.
    const from = pieces.slice(0, at).reduce((sum, piece) => sum + piece.text.length, 0);
    const mark = pointsMark(wordsOf(paragraph), from);
    if (!mark) return;
    layout.points = mark.value;
    // Before the dots a tab draws to the end of the line, they stay where they are written: at its end, the dots would have no room left.
    if (/^\s*\t\s*$/u.test(wordsOf(paragraph).slice(mark.end))) { layout.pointsWritten = true; return; }
    let start = 0;
    paragraph.pieces = pieces.map((piece) => {
      const own = start;
      start += piece.text.length;
      return { ...piece, text: piece.text.slice(0, Math.max(0, mark.start - own)) + piece.text.slice(Math.max(0, mark.end - own)) };
    }).filter((piece) => piece.text);
  }

  /** A paragraph read: after a page break, the first with words begins the page, blank lines before it left out. */
  private add(paragraph: Paragraph) {
    paragraph.pieces = paragraph.pieces.flatMap(formatted);
    if (this.breakNext) {
      if (!paragraph.marker && !wordsOf(paragraph).trim()) return;
      paragraph.layout = { ...paragraph.layout, pageBreak: true };
      this.breakNext = false;
    }
    this.entries.push(paragraph);
  }

  /** A table or a picture after a page break: an empty line holds the break, the page beginning with it. */
  private breakHere() {
    if (!this.breakNext) return;
    this.breakNext = false;
    this.entries.push({ type: 'paragraph', pieces: [], layout: { pageBreak: true } });
  }

  /**
   * The paragraph's boxes in the rows the page shows them in. An empty one
   * that goes in a row, or that a pupil answers in, is kept: its mark, left
   * where it stood, goes.
   */
  private boxRows(paragraph: Paragraph, bidi: boolean): DrawnBox[][] {
    const rows = visualRows(this.boxes, (box) => box.place);
    this.boxes = [];
    const label = (box: DrawnBox) => Boolean(box.place && box.place.width < (box.filled ? LABEL_BOX_MM : NUMBER_BOX_MM));
    return rows.flatMap((row) => {
      const keeps = row.length > 1 ? !row.some(label) && (row.some((box) => box.filled) || row.every((box) => box.framed && box.place!.height >= FREE_TABLE_SIZE.rowMin))
        : Boolean(row[0].framed && row[0].place && row[0].place.width >= ANSWER_BOX_MM.width && row[0].place.height >= ANSWER_BOX_MM.height);
      const kept = keeps ? row : row.filter((box) => box.filled);
      for (const box of kept) {
        if (!box.gap) continue;
        paragraph.pieces = paragraph.pieces.filter((piece) => piece !== box.gap);
        this.notes.splice(this.notes.indexOf(box.note!), 1);
        this.open = this.open.filter((note) => note !== box.note);
      }
      // Marks on the page (« 1 », « 2 »), in the order they are read.
      return kept.length ? [row.length > 1 && row.every(label) && bidi ? [...kept].reverse() : kept] : [];
    });
  }

  /** The boxes after their paragraph: side by side, a row of cells; as wide as the page, a frame; any other, its words. */
  private putBoxes(rows: readonly DrawnBox[][], bidi: boolean, from: Paragraph) {
    for (const row of rows) {
      const [box] = row;
      if (row.length > 1 && !row.some((item) => item.filled && item.place && item.place.width < LABEL_BOX_MM)) {
        // A box's words stand in its middle: no room under them.
        const read = row.map((item) => this.readCell(item.node, { after: 0 }));
        const cells = read.map(({ segments }) => (segments.length === 0 ? NO_CELL : segments.length === 1 && 'content' in segments[0] ? { ...segments[0].content, align: 'center' as const } : null));
        this.breakHere();
        const height = Math.max(...row.map((item) => (item.filled ? 0 : item.place!.height)));
        if (cells.every((cell) => cell !== null) && this.row(cells, {
          widths: row.map((item) => item.place!.width), rightToLeft: false, ...(row.some((item) => item.framed) ? {} : { borders: 'none' }),
          height: height >= FREE_TABLE_SIZE.rowMin ? Math.min(FREE_TABLE_SIZE.rowMax, Math.round(height)) : null,
        })) {
          for (const item of read) item.take();
          this.apart(row);
          this.note('boxTable', excerpt(cells.map((cell) => cellTextOf(cell!)).join(' ')) || undefined);
          continue;
        }
      }
      if (row.length === 1 && !box.filled) { this.answer({ kind: 'lines', ruling: 'box', count: boxLines(box.place!.height) }); continue; }
      if (row.length === 1 && box.framed && box.place && box.place.width >= WIDE_BOX_MM) {
        this.breakHere();
        const { line, fill, middle } = box.look ?? {};
        if (this.framed(box.node, { ...(line ? { lines: { top: line, end: line, bottom: line, start: line } } : {}), ...(fill ? { fill } : {}), ...(middle ? { vertical: 'middle' as const } : {}) })) {
          this.boxPlace(box, from.layout);
          this.note('boxTable');
          continue;
        }
      }
      const start = this.entries.length;
      const noted = this.notes.length;
      for (const item of row) {
        if (!item.filled) continue;
        this.note('textBox');
        this.body(item.node);
      }
      // Marks side by side (« 1 », « 2 », « 3 ») stay on one line.
      const marks = this.entries.slice(start);
      if (row.length > 1 && marks.every((entry): entry is Paragraph => isParagraph(entry) && wordsOf(entry).trim().length <= MARK_LENGTH)) {
        const [first, ...others] = marks.filter(worded);
        this.entries.splice(start, marks.length, { ...first, layout: { ...(bidi ? { direction: 'rtl' as const } : {}) }, pieces: [first, ...others].flatMap((entry, index) => (index ? [{ text: '    ', props: {} }, ...entry.pieces] : entry.pieces)) });
      }
      // Numbers in shapes over the words of the next line are written there, once it is read (placeMarks).
      const [group] = this.entries.slice(start);
      const numbers = marks.filter(isParagraph).filter(worded).map((entry) => circledNumber(wordsOf(entry)));
      if (!this.inCell && this.entries.length === start + 1 && isParagraph(group) && numbers.length === row.length && row.every((item, index) => item.framed && item.place && item.place.width < LABEL_BOX_MM && numbers[index])) {
        this.numbers.set(group, {
          from, notes: this.notes.slice(noted),
          marks: row.map(({ place, color }, index) => ({ text: '', props: {}, mark: { kind: 'round', place, width: place!.width, height: place!.height, number: numbers[index]!, ...(color ? { color } : {}) } })),
        });
      }
    }
  }

  /** The box just added as a table keeps the width and the place Word gave it, one as wide as the writing the paper's own. `from`: its paragraph's layout. */
  private boxPlace({ node, place, look }: DrawnBox, from: WritingLayout) {
    const table = this.entries.at(-1);
    const above = this.entries.at(-2);
    // A table has no room of its own over it: its paragraph's goes under the words above.
    if (place?.inline && from.before && isParagraph(above)) above.layout = { ...above.layout, after: Math.max(above.layout.after ?? 0, from.before) };
    if (this.inCell || !place || table?.type !== 'table' || table.cells.length !== 1) return;
    const across = this.writingWidth();
    const width = tenth((place.width / across) * 100);
    if (width > 92) return;
    // In its paragraph's line, it stands as the paragraph does.
    const side = sideOf(from);
    const start = place.inline ? (side === 'center' ? (100 - width) / 2 : side === 'right' ? 100 - width : 0) : (place.x / across) * 100;
    table.placement = { left: tenth(Math.min(100 - width, Math.max(0, start))), width, padding: tenth(Math.min(FREE_TABLE_PADDING_MAX, look?.room ?? 0)) };
    // As high as it was drawn, its words not cut where they take more.
    if (count(node, 'w:p') === 1 && place.height >= FREE_TABLE_SIZE.rowMin) table.heights = [Math.min(FREE_TABLE_SIZE.rowMax, Math.round(place.height * 2) / 2)];
  }

  /** The row of boxes just added stands as Word drew it: each a box of its own, over the place it had, not cells of one table. */
  private apart(row: readonly DrawnBox[]) {
    const table = this.entries.at(-1);
    if (table?.type !== 'table' || table.cells.length !== 1 || !row.every((box) => box.framed && box.place)) return;
    const across = this.writingWidth();
    const middles = row.map(({ place }) => place!.x + place!.width / 2);
    // Each cell goes half way to the next box; the first and the last as far on their other side.
    const inner = middles.slice(1).map((middle, index) => (middle + middles[index]) / 2);
    const edges = [Math.max(0, 2 * middles[0] - inner[0]), ...inner, Math.min(across, 2 * middles.at(-1)! - inner.at(-1)!)];
    const wide = edges.slice(1).map((edge, index) => edge - edges[index]);
    // Boxes that nearly touch leave no room to draw them apart.
    if (wide.some((width, index) => !(width > 0) || row[index].place!.width > width * 0.9)) return;
    const percent = (mm: number) => Math.round((mm / across) * 1000) / 10;
    const left = percent(edges[0]);
    const widths = normalWidths(wide);
    const bubble = row.every((box) => box.bubble && !box.filled);
    if (widths.some((width) => Math.abs(width - 100 / widths.length) > 1)) table.widths = widths; else delete table.widths;
    table.heights = [Math.min(FREE_TABLE_SIZE.rowMax, Math.max(FREE_TABLE_SIZE.rowMin, Math.round(Math.max(...row.map((box) => box.place!.height)))))];
    for (const line of table.cells.flat(2)) line.layout = { ...line.layout, align: 'center' };
    table.align = table.align.map(() => 'center');
    table.placement = { left, width: Math.min(100 - left, percent(edges.at(-1)! - edges[0])), padding: 0, boxes: bubble ? 'bubble' : 'round' };
  }

  /**
   * Words with their pictures on the same line, before or after them, as Word
   * shows them (« ...... يعيش الذئب ؟ » and its picture): a row without lines,
   * as wide as they are, at the side the paragraph stands. False, nothing put,
   * when they take more than a line or a picture stands among the words.
   */
  private lineRow(paragraph: Paragraph, pictures: readonly PendingPicture[], rightToLeft: boolean) {
    const { pieces, layout } = paragraph;
    if (this.inCell || !pictures.length || pieces.some((piece) => /[\n\r]/u.test(piece.text) || BREAKS.has(piece.text))) return false;
    const first = pieces.findIndex((piece) => piece.text.trim());
    const last = pieces.findLastIndex((piece) => piece.text.trim());
    if (first < 0) return false;
    const inline = pictures.every((item) => item.at !== undefined && !item.floating && item.width !== null && item.width <= FREE_CELL_PICTURE.max && item.width / (item.ratio ?? 1) <= FREE_CELL_PICTURE.height);
    const before = pictures.filter((item) => item.at! <= first);
    const after = pictures.filter((item) => item.at! > last);
    if (!inline || (before.length ? after.length : after.length !== pictures.length) || before.length + after.length !== pictures.length) return false;
    if (this.wordsWidth(paragraph, pointsOf) + pictures.reduce((sum, item) => sum + item.width!, 0) > this.writingWidth()) return false;
    const { before: over = 0, after: under = 0, indent: _indent, ...look } = layout;
    const side = sideOf(layout);
    const cells: Cell[] = [
      { lines: [{ ...paragraph, layout: look }], align: side, pictures: [] },
      ...pictures.map(({ picture, width, ratio, crop }): Cell => ({ lines: [], align: 'center', pictures: [{ picture, width, ratio, ...(crop ? { crop } : {}) }] })),
    ];
    const order = <T,>(all: T[]) => (before.length ? [...all.slice(1), all[0]] : all);
    this.breakHere();
    if (!this.row(order(cells), { widths: order([CELL_ROOM_MM, ...pictures.map((item) => item.width! + CELL_ROOM_MM)]), rightToLeft, borders: 'none' })) return false;
    const table = this.entries.at(-1);
    if (table?.type !== 'table') return true;
    table.placement = { left: 0, width: 100, padding: Math.min(FREE_TABLE_PADDING_MAX, tenth(((over + under) / 2) * POINT_MM)), middle: true };
    // How wide its words print is known once the file's usual size is.
    this.lineRows.push((usual) => {
      const drawn = pictures.map((item) => item.width! + CELL_ROOM_MM);
      const room = WRITING_MM - drawn.reduce((sum, width) => sum + width, 0);
      // The spaces typed between the words and the picture keep them apart.
      const words = Math.min(room, this.wordsWidth(paragraph, this.paperCopy() ? (piece) => (sizeOf(piece) / usual(piece)) * PAPER_PT[script(piece)] : pointsOf) + 2 * CELL_SIDE_MM);
      const wide = [words, ...drawn];
      const width = tenth((wide.reduce((sum, value) => sum + value, 0) / WRITING_MM) * 100);
      table.widths = normalWidths(order(wide));
      table.placement = { ...table.placement!, width, left: tenth(side === 'right' ? 100 - width : side === 'center' ? (100 - width) / 2 : 0) };
    });
    return true;
  }

  private lineRows: ((usual: (piece: Piece) => number) => void)[] = [];

  /** About how wide a paragraph's words are on one line, in millimetres. */
  private wordsWidth({ pieces, marker }: Paragraph, points: (piece: Piece) => number) {
    return lineWidth([...(marker && pieces[0] ? [{ text: '00- ', pt: points(pieces[0]) }] : []), ...pieces.map((piece) => ({ text: piece.text, pt: points(piece) }))]) * POINT_MM;
  }

  /** The rows of words beside their picture, as wide as they print. */
  fitRows() {
    const usual = usualOf(writingOf(this.entries));
    for (const fit of this.lineRows) fit(usual);
  }

  /**
   * Words set apart on their line with spaces, the blanks to answer in under
   * them: Word had no room left for the blanks and went to the next line. The
   * paper's line is longer, so it is told where to.
   */
  breakBlanks() {
    if (this.paperCopy()) return;
    const across = this.writingWidth() / POINT_MM;
    const broken = this.entries.flatMap((entry): Entry[] => {
      if (!isParagraph(entry) || entry.layout.title || indentsOf(entry.layout).start || entry.layout.firstLine || entry.marker) return [entry];
      const text = wordsOf(entry);
      if (!SPACED.test(text) || /[\t\n\r]/u.test(text)) return [entry];
      const cut = (to: number, from = 0) => {
        let at = 0;
        return entry.pieces.flatMap((piece) => {
          const start = at;
          at += piece.text.length;
          const own = piece.text.slice(Math.max(0, from - start), Math.max(0, to - start));
          return own ? [{ ...piece, text: own }] : [];
        });
      };
      const wide = (to: number) => lineWidth(cut(to).map((piece) => ({ text: piece.text, pt: pointsOf(piece) })));
      let before = '';
      for (const token of text.matchAll(/\S+/gu)) {
        if (wide(token.index + token[0].length) > across * 1.03) {
          if (!DOTS.test(token[0]) || !before || DOTS.test(before)) return [entry];
          const { after, ...first } = entry.layout;
          const { before: _before, pageBreak: _pageBreak, ...second } = entry.layout;
          return [{ ...entry, pieces: cut(token.index), layout: first }, { ...entry, pieces: cut(text.length, token.index), layout: { ...second, ...(after ? { after } : {}) } }];
        }
        before = token[0];
      }
      return [entry];
    });
    this.entries.splice(0, this.entries.length, ...broken);
  }

  // ---- sections ------------------------------------------------------------

  /**
   * A section ends here: its columns, when Word says where each begins, stand
   * side by side in a table without lines; the next one begins a page unless
   * it goes on in this one.
   */
  endSection(section: XmlNode) {
    const start = this.sectionStart;
    const own = this.entries.slice(start);
    const near = excerpt(own.flatMap((entry) => (isParagraph(entry) ? wordsOf(entry) : entry.type === 'table' ? entry.rows.flat().join(' ') : [])).find((words) => words.trim()) ?? '');
    this.sectionWords.push(near);
    if (columnsOf(section) > 1 && own.length) {
      this.entries.splice(start, own.length, ...own.filter((entry) => entry.type !== 'column'));
      this.note(this.besideColumns(own, onOff(child(section, 'w:bidi')) === true, start) ? 'columnsTable' : 'pageColumns', near);
    }
    this.sectionStart = this.entries.length;
    const next = this.sections[this.sectionWords.length];
    const type = val(child(next, 'w:type'));
    if (next && type !== 'continuous' && type !== 'nextColumn') this.breakNext = true;
  }

  /** The section's columns as a table's, a row to each paragraph; false when Word does not say where they begin, or a table cannot hold them. */
  private besideColumns(own: readonly Entry[], rightToLeft: boolean, start: number) {
    const columns: (Paragraph | PictureEntry)[][] = [[]];
    for (const entry of own) {
      if (entry.type === 'column') columns.push([]);
      else if (entry.type === 'paragraph' || entry.type === 'picture') columns[columns.length - 1].push(entry);
      else return false;
    }
    if (columns.length < 2) return false;
    const read = columns.map((entries) => cellSegments(entries).flatMap((cell): Cell[] => {
      const lines = cell.lines.filter(worded);
      if (lines.length < 2) return [{ ...cell, lines }];
      return lines.map((line, index) => ({ lines: [line], align: sideOf(line.layout), pictures: cell.pictures.filter((picture) => (picture.below ? index === lines.length - 1 : index === 0)) }));
    }));
    const rows = Math.max(...read.map((cells) => cells.length));
    const added = this.entries.length;
    const first = own.find(isParagraph);
    if (!this.place({
      cells: Array.from({ length: rows }, (_, row) => read.map((cells, column) => ({ row, column, rows: 1, columns: 1, content: cells[row] ?? NO_CELL }))).flat(),
      rows, widths: columns.map(() => 100 / columns.length), heights: Array.from({ length: rows }, () => null), borders: 'none',
    }, { rightToLeft, header: false, near: '', whole: true, layout: true })) return false;
    const [table] = this.entries.splice(added, 1);
    // The page its first paragraph began, the table begins.
    this.entries.splice(start, this.entries.length - start, ...(first?.layout.pageBreak ? [{ type: 'paragraph' as const, pieces: [], layout: { pageBreak: true as const } }] : []), table);
    return true;
  }

  /** The pictures Word keeps at the foot of their page, and at which side. */
  private readonly feet = new Map<Entry, 'left' | 'center' | 'right'>();

  /**
   * Such a picture stands at the foot of its page here too when nothing is
   * written after it on that page, its own paragraph apart: it goes after
   * those words, and the blank lines under it go. Any other stays in place.
   */
  settleFeet() {
    for (const [entry, side] of this.feet) {
      const at = this.entries.indexOf(entry);
      if (at < 0 || !('type' in entry) || entry.type !== 'picture') continue;
      if (this.paperCopy()) { Object.assign(entry, { align: side, foot: true }); continue; }
      const next = this.entries.findIndex((item, index) => index > at && isParagraph(item) && Boolean(item.layout.pageBreak));
      const after = this.entries.slice(at + 1, next < 0 ? undefined : next);
      const words = entry.wrap ? after.slice(0, 1).filter((item) => isParagraph(item) && worded(item)) : [];
      if (after.slice(words.length).some((item) => !isParagraph(item) || worded(item) || item.marker)) continue;
      delete entry.wrap;
      Object.assign(entry, { align: side, foot: true });
      this.entries.splice(at, after.length + 1, ...words, entry);
    }
  }

  /** The side of the page a drawing stands at when Word keeps it at the foot of it, wherever its paragraph is. */
  private footOf(anchor: XmlNode, width: number, height: number): 'left' | 'center' | 'right' | undefined {
    const twip = (node: XmlNode | undefined, name: string) => (Number(node?.attrs[name]) || 0) / 20 * POINT_MM;
    const section = this.sections[Math.min(this.sectionWords.length, this.sections.length - 1)];
    const margins = child(section, 'w:pgMar');
    const page = twip(child(section, 'w:pgSz'), 'w:h') || 297;
    const [top, bottom] = margins ? [twip(margins, 'w:top'), twip(margins, 'w:bottom')] : [25.4, 25.4];
    const said = (node: XmlNode | undefined, name: string) => child(node, name)?.children.filter((item) => typeof item === 'string').join('').trim() ?? '';
    const down = child(anchor, 'wp:positionV');
    const from = down?.attrs.relativeFrom;
    if (from !== 'margin' && from !== 'page') return undefined;
    const align = said(down, 'wp:align');
    if (align && align !== 'bottom') return undefined;
    if (!align) {
      const writing = page - top - bottom;
      const y = (Number(said(down, 'wp:posOffset')) || 0) * EMU_MM - (from === 'page' ? top : 0);
      if (y < writing / 2 || y + height < writing - FOOT_MM) return undefined;
    }
    const across = child(anchor, 'wp:positionH');
    const to = said(across, 'wp:align');
    if (to) return to === 'left' || to === 'inside' ? 'left' : to === 'right' || to === 'outside' ? 'right' : 'center';
    const x = (Number(said(across, 'wp:posOffset')) || 0) * EMU_MM - (across?.attrs.relativeFrom === 'page' ? twip(margins, 'w:left') : 0);
    const middle = (x + width / 2) / this.writingWidth();
    return middle < 0.38 ? 'left' : middle > 0.62 ? 'right' : 'center';
  }

  /** The width of the file's writing, in millimetres. */
  private writingWidth() {
    const section = this.sections[0];
    const twip = (node: XmlNode | undefined, name: string) => Number(node?.attrs[name]) || 0;
    const margins = child(section, 'w:pgMar');
    const width = (twip(child(section, 'w:pgSz'), 'w:w') - twip(margins, 'w:left') - twip(margins, 'w:right')) / 20 * POINT_MM;
    return width > 40 ? width : WRITING_MM;
  }

  /**
   * The empty circles and boxes drawn over the words, each written in the
   * space of the line it stands over (« نار ◯ نام »): that line is found by how
   * far under its paragraph it floats. One with no such place stays told.
   */
  placeMarks() {
    const { entries } = this;
    const written = (mark: DrawnMark): Piece => {
      const half = Math.round(Math.min(DRAWN_MARK_PT, mark.height / POINT_MM) * 2);
      if (mark.number) return { text: mark.number, props: { drawn: true, size: 30, sizeCs: 30, ...(mark.color ? { color: mark.color } : {}) } };
      return { text: DRAWN_MARKS[mark.kind], props: { drawn: true, size: half, sizeCs: half } };
    };
    const told = (mark: DrawnMark) => { const at = this.notes.indexOf(mark.note!); if (at >= 0) this.notes.splice(at, 1); };
    const height = (paragraph: Paragraph) => paragraph.layout.lineSpacing && 'pt' in paragraph.layout.lineSpacing ? paragraph.layout.lineSpacing.pt : WORD_LINE * (paragraph.line ?? 1) * Math.max(...(paragraph.pieces.some((piece) => !piece.mark)
      ? paragraph.pieces.filter((piece) => !piece.mark).map(pointsOf) : [(paragraph.base?.size ?? 22) / 2]));
    /** The line a mark that floats at `middle` points under this paragraph's top stands over. */
    const lineAt = (from: number, middle: number) => {
      const lines: { entry: Paragraph; away: number }[] = [];
      let top = 0;
      for (let index = from; index < Math.min(entries.length, from + 5); index++) {
        const entry = entries[index];
        if (!isParagraph(entry) || (index > from && entry.layout.pageBreak)) break;
        if (this.numbers.has(entry)) continue;
        const tall = height(entry);
        if (entry.pieces.some((piece) => !piece.mark && piece.text.trim())) lines.push({ entry, away: Math.abs(middle - top - tall / 2) / tall });
        top += tall + (entry.after ?? 0);
      }
      const near = lines.sort((a, b) => a.away - b.away)[0];
      return near && near.away <= 1 ? near.entry : null;
    };

    const over = new Map<Paragraph, Piece[]>();
    for (const [group, { from, marks }] of this.numbers) {
      const { y, height: tall } = marks[0].mark!.place!;
      const index = entries.indexOf(from);
      const line = lineAt(index < 0 ? entries.indexOf(group) : index, (y + tall / 2) / POINT_MM);
      if (line && line !== from) over.set(line, [...(over.get(line) ?? []), ...marks]);
    }
    for (const [index, entry] of entries.entries()) {
      if (!isParagraph(entry)) continue;
      entry.pieces = entry.pieces.map((piece) => {
        if (!piece.mark || piece.mark.place) return piece;
        told(piece.mark);
        return written(piece.mark);
      });
      for (const piece of entry.pieces) {
        const place = piece.mark?.place;
        const line = place && lineAt(index, (place.y + place.height / 2) / POINT_MM);
        if (line) over.set(line, [...(over.get(line) ?? []), piece]);
      }
    }
    const width = this.writingWidth() / POINT_MM;
    for (const [line, found] of over) {
      const rtl = startsRtl(wordsOf(line));
      const middle = ({ mark }: Piece) => { const at = (mark!.place!.x + mark!.place!.width / 2) / POINT_MM; return rtl ? width - at : at; };
      const marks = [...found].sort((a, b) => middle(a) - middle(b));
      const pieces = line.pieces.filter((piece) => !found.includes(piece));
      const side = sideOf(line.layout);
      const { start, firstLine } = indentsOf(line.layout);
      const indent = start + firstLine;
      const spots = markSpots({
        pieces: pieces.map((piece) => ({ text: piece.text, pt: pointsOf(piece) })), tabs: (line.layout.tabs ?? []).map((stop) => stop.at),
        lead: (total) => (side === 'center' ? (width - total) / 2 : side === (rtl ? 'right' : 'left') ? indent : width - total - indent),
      }, marks.map((piece) => ({ at: middle(piece), width: piece.mark!.width / POINT_MM, ...(piece.mark!.number ? { tight: true as const } : {}) })));
      if (!spots) continue;
      // From the last, so that the places before it still count.
      line.pieces = spots.reduceRight((now, { start, end, before, after }, order) => {
        const kept = (from: number, to: number) => {
          let at = 0;
          return now.flatMap((piece) => {
            const own = at;
            at += piece.text.length;
            const text = piece.text.slice(Math.max(0, from - own), Math.max(0, to - own));
            return text ? [text === piece.text ? piece : { ...piece, text }] : [];
          });
        };
        const { props } = kept(start, end)[0] ?? kept(0, start).at(-1) ?? now[0];
        const room = (length: number) => (length ? [{ text: ' '.repeat(length), props }] : []);
        return [...kept(0, start), ...room(before), written(marks[order].mark!), ...room(after), ...kept(end, Infinity)];
      }, pieces);
      for (const piece of marks) {
        const group = [...this.numbers].find(([, { marks: own }]) => own.includes(piece));
        if (group) {
          // Written in their line, they are no longer a line of numbers.
          for (const note of group[1].notes) if (this.notes.includes(note)) this.notes.splice(this.notes.indexOf(note), 1);
          this.numbers.delete(group[0]);
          entries.splice(entries.indexOf(group[0]), 1);
          continue;
        }
        if (piece.mark!.number) continue;
        told(piece.mark!);
        const from = entries.findIndex((entry) => isParagraph(entry) && entry.pieces.includes(piece));
        if (from < 0) continue;
        // The blank line that only held them goes: they are on the next one now.
        const holder = entries[from] as Paragraph;
        holder.pieces = holder.pieces.filter((item) => item !== piece);
        if (holder !== line && !worded(holder) && !holder.marker && !holder.layout.pageBreak) entries.splice(from, 1);
      }
    }
  }

  /**
   * Pictures floating beside a list of short words, one to each (« أصل كل صورة
   * باسمها »): pairs in a table without lines, the words at their side of the
   * page. After them they would no longer say which is whose.
   */
  pairFloats() {
    const kind = (entry: Entry): 'picture' | 'words' | 'blank' | null => {
      if (entry.type === 'picture') return entry.float && (entry.width ?? WRITING_MM) <= WRITING_MM / 2 ? 'picture' : null;
      if (!isParagraph(entry) || entry.marker || entry.layout.pageBreak || entry.layout.title) return null;
      const words = wordsOf(entry).trim();
      return !words ? 'blank' : words.length <= PAIR_WORDS ? 'words' : null;
    };
    for (let from = 0; from < this.entries.length; from++) {
      // The longest run of pictures and words that take turns, blank lines aside.
      const turns: number[] = [];
      let to = from;
      for (; to < this.entries.length; to++) {
        const now = kind(this.entries[to]);
        if (now === null || (now === 'blank' && !turns.length)) break;
        if (now === 'blank') continue;
        if (turns.length && kind(this.entries[turns[turns.length - 1]]) === now) break;
        turns.push(to);
      }
      // One more of the words than of the pictures: the first is what the list is told to do.
      if (turns.length % 2 && kind(this.entries[turns[0]]) === 'words') turns.shift();
      else if (turns.length % 2) turns.pop();
      if (turns.length < 4) continue;
      const entries = turns.map((index) => this.entries[index]);
      const pictures = entries.filter((entry): entry is PictureEntry => entry.type === 'picture');
      const middle = (entry: PictureEntry) => entry.float!.x + entry.float!.width / 2;
      if (pictures.some((entry) => Math.abs(middle(entry) - middle(pictures[0])) > WRITING_MM / 9)) continue;
      const words = entries.filter(isParagraph);
      // The words keep their side of the page, the pictures take the other.
      const side = sideOf(words[0].layout);
      const left = side === 'center' ? middle(pictures[0]) < WRITING_MM / 2 : side === 'right';
      // The pictures stay as far from the words as Word shows them: their column ends, or begins, where they do.
      const across = this.writingWidth();
      const edges = pictures.map(({ float }) => (left ? float!.x + float!.width : across - float!.x));
      const share = Math.min(80, Math.max(20, Math.round((Math.max(...edges) / across) * 100)));
      const widths = side === 'center' ? [50, 50] : left ? [share, 100 - share] : [100 - share, share];
      const toWords = side === 'center' ? 'center' as const : left ? 'right' as const : 'left' as const;
      const added = this.entries.length;
      const near = excerpt(words.map(wordsOf).join(' '));
      const placed = this.place({
        cells: words.flatMap((paragraph, row) => {
          const { picture, width, ratio, crop } = pictures[row];
          const cells: Cell[] = [{ lines: [], align: toWords, pictures: [{ picture, width, ratio, ...(crop ? { crop } : {}) }] }, { lines: cellParagraphs([paragraph]), align: sideOf(paragraph.layout), pictures: [] }];
          return (left ? cells : cells.reverse()).map((content, column) => ({ row, column, rows: 1, columns: 1, content }));
        }),
        rows: words.length, widths, heights: words.map(() => null), borders: 'none',
      }, { rightToLeft: false, header: false, near, whole: true, layout: true });
      if (!placed) continue;
      const [table] = this.entries.splice(added, 1);
      this.entries.splice(turns[0], turns[turns.length - 1] - turns[0] + 1, table);
      // They are no longer pictures put after their paragraph.
      for (let left = pictures.length; left > 0; left--) this.notes.splice(this.notes.findLastIndex((note) => note.kind === 'floatingPicture' && pictures.some((entry) => entry.near === note.near || !entry.near)), 1);
      this.note('floatingBeside', near);
      from = turns[0];
    }
  }

  private number(ref: NumberRef): Marker | undefined {
    const levels = this.lists.get(ref.id);
    const level = levels?.get(ref.level);
    if (!levels || !level) return undefined;
    if (level.format === 'bullet') return level.sign ? { label: level.sign, value: 0, plain: false, bold: false, at: { left: level.left ?? 0, hanging: level.hanging ?? 0 } } : { bullet: true };
    const counts = this.counters.get(ref.id) ?? [];
    counts[ref.level] = counts[ref.level] === undefined ? level.start : counts[ref.level] + 1;
    counts.length = ref.level + 1;
    this.counters.set(ref.id, counts);
    const label = level.text.replace(/%(\d)/gu, (_, digit: string) => {
      const index = Number(digit) - 1;
      const of = levels.get(index);
      return of ? formatNumber(index === ref.level ? level.format : of.format, counts[index] ?? of.start) : '';
    }).trim();
    if (!label) return undefined;
    return { label, value: counts[ref.level], plain: level.format === 'decimal' && level.text === `%${ref.level + 1}.`, bold: level.bold };
  }

  private inline(node: XmlNode, base: RunProps) {
    for (const item of elements(node)) {
      switch (item.name) {
        case 'w:r': this.run(item, base); break;
        // Tracked changes are read as accepted: what was added stays, what was deleted goes.
        case 'w:ins': case 'w:moveTo': this.note('tracked'); this.inline(item, base); break;
        case 'w:del': case 'w:moveFrom': this.note('tracked'); break;
        case 'w:hyperlink': case 'w:smartTag': case 'w:customXml': case 'w:fldSimple': case 'w:bdo': case 'w:dir':
          this.inline(item, base); break;
        case 'w:sdt': this.inline(child(item, 'w:sdtContent') ?? item, base); break;
        case 'mc:AlternateContent': this.inline(child(item, 'mc:Choice') ?? item, base); break;
        case 'm:oMath': this.equation(item, base); break;
        case 'm:oMathPara': {
          // An equation on its own line: centred, as Word shows it, unless its paragraph says otherwise.
          const jc = child(child(item, 'm:oMathParaPr'), 'm:jc')?.attrs['m:val'];
          this.displayMath = jc === 'left' || jc === 'right' ? jc : 'center';
          for (const math of elements(item)) if (math.name === 'm:oMath') this.equation(math, base);
          break;
        }
        // The paragraph's own properties are not text.
      }
    }
  }

  /** A Word equation, written as the paper's maths where it can be, else a gap told where it stands. */
  private equation(node: XmlNode, base: RunProps) {
    const text = equationText(node);
    if (text === null) { this.gap('equation'); return; }
    const parts = equationRuns(node, text).map((part) => {
      const run = part.run as XmlNode | undefined;
      const { hidden: _hidden, script: _script, ...props } = this.runStyle(child(run, 'w:rPr'), base);
      const style = child(child(run, 'm:rPr'), 'm:sty')?.attrs['m:val'];
      // Word slants an equation unless told otherwise: that is the teacher's italic only in the paper's own copy,
      // which says it of every run (Word leaves out the usual one when it saves).
      const italic = this.paperCopy() ? !style || style === 'i' || style === 'bi' : base.italic;
      Object.assign(props, { italic, italicCs: italic });
      if (style === 'b' || style === 'bi') Object.assign(props, { bold: true, boldCs: true });
      return { text: part.text, props };
    });
    this.current?.pieces.push({ text, props: base, math: true, parts });
    this.note('mathConverted');
  }

  /** Something the paper cannot draw: told, and marked where it stands. */
  private gap(kind: DocxGap) {
    this.note(kind);
    this.current?.pieces.push({ text: DOCX_GAPS[kind], props: {} });
  }

  private runStyle(rPr: XmlNode | undefined, base: RunProps): RunProps {
    const characterStyle = styleChain(this.styles, val(child(rPr, 'w:rStyle')));
    const props: RunProps = Object.assign({}, base, ...characterStyle.map((style) => style.run), runProps(rPr, this.styles.theme));
    const mark = val(child(rPr, 'w:rStyle'));
    if (mark === EXACT_SIZE_STYLE) props.exact = true;
    if (mark === POINTS_STYLE) props.points = true;
    return props;
  }

  private run(node: XmlNode, base: RunProps) {
    const props = this.runStyle(child(node, 'w:rPr'), base);
    if (props.hidden) return;
    const add = (written: string) => {
      if (!written || this.inField) return;
      let text = written;
      // A font of pictures (Wingdings, Webdings…) draws a sign where the text holds an ordinary letter, as do the
      // characters Word keeps for symbol fonts (U+F000–F0FF): neither is taken as the letter, each is a gap.
      const drawnIn = complexScript(written, props) ? props.fontCs ?? props.font : props.font;
      // (The Symbol font's own codes are read below, by its encoding.)
      if (!(props.font && /^symbol$/iu.test(props.font)) && ((drawnIn && PICTURE_FONT.test(drawnIn)) || /[\uF000-\uF0FF]/u.test(written))) {
        const pictured = drawnIn !== undefined && PICTURE_FONT.test(drawnIn);
        let plain = '';
        let inGap = false;
        for (const character of written) {
          if (/\s/u.test(character) || (!pictured && !/[\uF000-\uF0FF]/u.test(character))) { plain += character; inGap = false; continue; }
          // Signs side by side are one gap: one thing to redo there.
          if (inGap) continue;
          if (plain) this.current?.pieces.push({ text: plain, props });
          plain = '';
          inGap = true;
          this.gap('symbol');
        }
        if (plain) this.current?.pieces.push({ text: plain, props });
        return;
      }
      // Words in the Symbol font are its Greek letters and signs; a character it has no known one for is a gap.
      if (props.font && /^symbol$/iu.test(props.font)) {
        text = '';
        for (const character of written) {
          const mapped = symbolCharacter(character.codePointAt(0) ?? 0);
          if (mapped) text += mapped;
          else { if (text) this.current?.pieces.push({ text, props }); text = ''; this.gap('symbol'); }
        }
        if (!text) return;
      }
      this.current?.pieces.push({ text: props.script ? scripted(text, props.script === 'superscript') : text, props });
      const font = complexScript(text, props) ? props.fontCs ?? props.font : props.font;
      if (font && text.trim()) this.fonts.add(font);
    };
    for (const item of elements(node)) {
      switch (item.name) {
        case 'w:t': add(item.children.filter((part): part is string => typeof part === 'string').join('')); break;
        case 'w:tab': case 'w:ptab': add('\t'); break;
        case 'w:br':
          // A page break in a cell is not kept; elsewhere it cuts the paragraph (see paragraph).
          if (item.attrs['w:type'] === 'page') {
            if (this.inCell) this.note('pageBreak');
            else if (!this.inField) this.current?.pieces.push({ text: PAGE_BREAK, props });
          } else if (item.attrs['w:type'] === 'column' && !this.inCell && columnsOf(this.sections[this.sectionWords.length]) > 1) {
            if (!this.inField) this.current?.pieces.push({ text: COLUMN_BREAK, props });
          } else if (/^(all|left|right)$/u.test(item.attrs['w:clear'] ?? '') && !this.inField) this.current?.pieces.push({ text: '\n', props, clear: true });
          else add('\n');
          break;
        case 'w:cr': add('\n'); break;
        case 'w:noBreakHyphen': add('‑'); break;
        case 'w:sym': {
          // A sign from the Symbol font is known; from any other (Wingdings, …), it is a gap.
          const mapped = /^symbol$/iu.test(item.attrs['w:font'] ?? '') ? symbolCharacter(parseInt(item.attrs['w:char'] ?? '', 16)) : null;
          if (mapped && !this.inField) this.current?.pieces.push({ text: mapped, props });
          else if (!this.inField) this.gap('symbol');
          break;
        }
        case 'w:fldChar': {
          const type = item.attrs['w:fldCharType'];
          if (type === 'begin') this.inField = true;
          else if (type === 'separate' || type === 'end') this.inField = false;
          break;
        }
        case 'w:footnoteReference': case 'w:endnoteReference': this.note('footnote'); break;
        case 'w:commentReference': this.note('comment'); break;
        case 'w:drawing': case 'w:pict': case 'w:object': this.drawing(item, props); break;
        case 'mc:AlternateContent': this.run({ ...node, children: elements(child(item, 'mc:Choice') ?? item) }, base); break;
      }
    }
  }

  /** A picture, a chart or a shape: a picture follows its paragraph, a text box's words too, the rest is told. */
  private drawing(node: XmlNode, props: RunProps = {}) {
    // The frames of the paper's own boxes: said of their table (placeTable).
    if (this.paperCopy() && ownBox(node)) return;
    // An empty box in the line of a cell, to write in: a picture of it, there.
    const empty = this.inCell && this.cellBoxes && this.current && !this.paperCopy() ? emptyBox(node) : null;
    if (empty) {
      const { key, shape } = empty;
      const drawn = this.cellBoxes!.drawn?.get(key);
      if (drawn) { this.pending.push({ ...drawn, at: this.current!.pieces.length }); return; }
      this.cellBoxes!.count += 1;
      this.cellBoxes!.found.set(key, shape);
    }
    const boxes = drawnBoxes(node, this.boxes.length);
    if (boxes.length) {
      // An empty box (a square to write or tick in) has no words to keep: it is told where it stood, not left as blank lines,
      // unless its paragraph's boxes make a row, or it is large enough to answer in (boxRows).
      const empty = boxes.filter((box) => !box.filled);
      for (const box of empty) {
        if (!box.place || !this.current || (this.inCell && !box.framed)) continue;
        const gap: Piece = { text: DOCX_GAPS.shapes, props: {} };
        this.note('shapes');
        this.current.pieces.push(gap);
        Object.assign(box, { gap, note: this.notes[this.notes.length - 1] });
      }
      if (empty.some((box) => !box.gap)) this.gap('shapes');
      this.boxes.push(...boxes.filter((box) => box.filled || box.gap));
      return;
    }
    const blip = find(node, 'a:blip');
    const vml = find(node, 'v:imagedata');
    // A drawing canvas (Word's older « locked canvas »): its shapes' words are read as a text box's are, where it stands;
    // what is only drawn there (a line, an empty shape, a picture) has no picture to stand in.
    const canvas = find(node, 'lc:lockedCanvas');
    if (canvas) {
      const words = (item: XmlNode) => all(item, 'a:t').map((text) => text.children.filter((part): part is string => typeof part === 'string').join('')).join('');
      const lines = all(canvas, 'a:p').map(words).filter((line) => line.trim());
      if (lines.length) {
        this.current?.pieces.push({ text: lines.join('\n'), props });
        this.note('textBox');
      }
      const drawn = all(canvas, 'a:cxnSp').length + all(canvas, 'a:pic').length + all(canvas, 'a:sp').filter((shape) => !words(shape).trim()).length;
      if (drawn || !lines.length) this.gap('shapes');
      return;
    }
    if (find(node, 'c:chart')) { this.gap('chart'); return; }
    if (find(node, 'dgm:relIds')) { this.gap('shapes'); return; }
    if (node.name === 'w:object') {
      // An embedded object (an Equation Editor or MathType equation, another program's): its picture stands in, when a browser draws it.
      const program = find(node, 'o:OLEObject')?.attrs.ProgID ?? '';
      const equation = /^(equation|mathtype)|dsmt/iu.test(program);
      const id = vml?.attrs['r:id'];
      const found = id ? this.pictures(id) : null;
      if (typeof found !== 'number') { this.gap(equation ? 'equation' : 'object'); return; }
      this.note(equation ? 'equationPicture' : 'objectPicture');
    } else if (find(node, 'wps:wsp') || find(node, 'wpc:wpc') || count(node, 'a:blip') > 1
      || (!vml && VML_NAMES.some((name) => find(node, name)))) {
      // Shapes drawn in Word (lines, arrows, a figure built of them) have no picture to stand in; an empty circle or box
      // alone has a character that says it, once the line it stands over is read (placeMarks).
      this.gap('shapes');
      const mark = this.inCell ? null : drawnMark(node);
      const piece = this.current?.pieces.at(-1);
      if (mark && piece) piece.mark = { ...mark, note: this.notes.at(-1) };
      // It becomes a picture of itself where it stands (toItems).
      if (piece && !this.inCell) piece.connector = { drawing: node, note: this.notes.at(-1)!, nth: this.shapes++ };
      return;
    } else if (!blip && !vml) { this.gap('object'); return; }
    const id = blip?.attrs['r:embed'] ?? vml?.attrs['r:id'];
    if (!id) { this.note(blip?.attrs['r:link'] ? 'linkedPicture' : 'picture'); return; }
    const found = this.pictures(id);
    if (typeof found === 'string') { this.note(found); return; }

    let width: number | null = null;
    let ratio: number | null = null;
    const extent = find(node, 'wp:extent');
    const shapeStyle = find(node, 'v:shape')?.attrs.style ?? '';
    if (extent) {
      const cx = Number(extent.attrs.cx);
      const cy = Number(extent.attrs.cy);
      if (cx > 0) width = cx * EMU_MM;
      if (cx > 0 && cy > 0) ratio = cx / cy;
    } else if (shapeStyle) {
      const measure = (name: string) => {
        const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([\\d.]+)(pt|in|mm|cm|px)?`, 'iu').exec(shapeStyle);
        if (!match) return 0;
        const amount = Number(match[1]);
        const unit = match[2]?.toLowerCase() ?? 'pt';
        return amount * (unit === 'in' ? 25.4 : unit === 'mm' ? 1 : unit === 'cm' ? 10 : unit === 'px' ? 25.4 / 96 : POINT_MM);
      };
      const shown = { width: measure('width'), height: measure('height') };
      if (shown.width > 0) width = shown.width;
      if (shown.width > 0 && shown.height > 0) ratio = shown.width / shown.height;
    }
    // A picture cut in Word is cut as much here; one cut to almost nothing comes whole, its shape then its own.
    const cut = find(node, 'a:srcRect');
    const side = (name: string) => Math.max(0, Math.round((Number(cut?.attrs[name]) || 0) / 100) / 10);
    let crop: FreeImageCrop | undefined = { left: side('l'), top: side('t'), right: side('r'), bottom: side('b') };
    if (!Object.values(crop).some((value) => value > 0)) crop = undefined;
    else if (crop.left + crop.right > FREE_IMAGE_CROP_MAX || crop.top + crop.bottom > FREE_IMAGE_CROP_MAX) { this.note('croppedPicture'); ratio = null; crop = undefined; }
    const anchor = node.name === 'wp:anchor' ? node : find(node, 'wp:anchor');
    const beside = anchor && besideOf(anchor, width ?? 0);
    const floating = Boolean(anchor) || /position\s*:\s*absolute/iu.test(shapeStyle);
    const float = floating && !beside ? placeOf(anchor, width, ratio) : null;
    if (float && this.paperCopy() && !this.inCell && child(anchor, 'wp:wrapNone') && child(anchor, 'wp:positionV')?.attrs.relativeFrom === 'paragraph') {
      const border = borderOf(node);
      this.pending.push({ picture: found, width, ratio, ...(crop ? { crop } : {}), ...(border ? { border } : {}), floating: true, over: { layer: anchor!.attrs.behindDoc === '1' ? 'behind' : 'front', x: float.x, y: float.y } });
      return;
    }
    const middle = beside && this.inCell ? middleInCell(anchor!, width ?? 0) : undefined;
    const foot = anchor && !this.inCell && width && ratio ? this.footOf(anchor, width, width / ratio) : undefined;
    const border = borderOf(node);
    this.pending.push({ picture: found, width, ratio, ...(crop ? { crop } : {}), ...(beside ? { beside } : {}), ...(middle === undefined ? {} : { middle }), ...(floating ? { floating: true as const } : {}), ...(float ? { float } : {}), ...(foot ? { foot } : {}), ...(border && !this.inCell ? { border } : {}), ...(floating || !this.current ? {} : { at: this.current.pieces.length }) });
  }
}

/** The paragraph the paper's own copy makes for what stands over a table. */
const isOverAnchor = (pPr: XmlNode | undefined) => { const said = child(pPr, 'w:spacing')?.attrs; return said?.['w:lineRule'] === 'exact' && Number(said['w:line']) === twips(OVER_ANCHOR_MM); };
/** How close to the last line of its page a picture is at its foot. */
const FOOT_MM = 15;

/** The line drawn around a picture, and whether it has a shadow behind it. */
function borderOf(drawing: XmlNode): FreeImageBlock['border'] {
  const look = find(drawing, 'pic:spPr');
  const line = child(look, 'a:ln');
  const fill = child(line, 'a:solidFill');
  if (!line || !fill) return undefined;
  const color = child(fill, 'a:srgbClr')?.attrs.val?.toLowerCase() ?? '';
  const width = Math.round((Number(line.attrs.w ?? 9525) / 12_700) * 100) / 100;
  if (!(width > 0)) return undefined;
  const effects = child(look, 'a:effectLst');
  return {
    width: Math.min(FREE_IMAGE_BORDER.max, Math.max(FREE_IMAGE_BORDER.min, width)), color: /^[a-f0-9]{6}$/u.test(color) ? color : '000000',
    ...(effects && find(effects, 'a:outerShdw') ? { shadow: true as const } : {}),
  };
}

/** The words longer than this beside a floating picture are a text, not a name to pair with it. */
const PAIR_WORDS = 40;
/** The most a mark in a small box says. */
const MARK_LENGTH = 20;

/** Where a floating picture stands, in millimetres from its column's edge, when Word gives it by a distance. */
function placeOf(anchor: XmlNode | undefined, width: number | null, ratio: number | null): PlacedBox | null {
  if (!anchor || !width) return null;
  const offset = (name: string) => {
    const said = child(child(anchor, name), 'wp:posOffset')?.children.filter((item) => typeof item === 'string').join('').trim();
    return said ? Number(said) * EMU_MM : null;
  };
  const align = child(child(anchor, 'wp:positionH'), 'wp:align')?.children.filter((item) => typeof item === 'string').join('').trim();
  const x = offset('wp:positionH') ?? (align === 'left' ? 0 : align === 'center' ? (WRITING_MM - width) / 2 : align === 'right' ? WRITING_MM - width : null);
  const y = offset('wp:positionV');
  // From the page's edge rather than its writing's.
  const from = child(anchor, 'wp:positionH')?.attrs.relativeFrom === 'page' ? 20 : 0;
  return x === null || y === null ? null : { x: x - from, y, width, height: width / (ratio ?? 1) };
}
const floatSide = ({ x, width }: PlacedBox): DocxAlign => {
  const middle = (x + width / 2) / WRITING_MM;
  return middle < 0.38 ? 'left' : middle > 0.62 ? 'right' : 'center';
};

/** The pictures of a paragraph without words, in the rows the page shows: two or more side by side. */
function pictureRows(pictures: readonly PendingPicture[], bidi: boolean): { pictures: PendingPicture[]; rightToLeft: boolean }[] {
  const rows: { pictures: PendingPicture[]; rightToLeft: boolean }[] = [];
  // Among the words' line: as many as its width takes, then the next line.
  let line: PendingPicture[] = [];
  let used = 0;
  const close = () => { if (line.length > 1) rows.push({ pictures: line, rightToLeft: bidi }); line = []; used = 0; };
  for (const picture of pictures) {
    if (picture.floating) continue;
    const width = picture.width ?? WRITING_MM;
    if (line.length && used + width > WRITING_MM + 15) close();
    line.push(picture);
    used += width;
  }
  close();
  for (const row of visualRows(pictures.filter((item) => item.float), (item) => item.float!)) if (row.length > 1) rows.push({ pictures: row, rightToLeft: false });
  return rows;
}

/** The empty shapes a circle or a box to write in is drawn with: Word's names today, and in its older files. */
const MARK_SHAPES: Record<string, DrawnMarkKind> = {
  ellipse: 'round', flowChartConnector: 'round', 'v:oval': 'round',
  rect: 'square', roundRect: 'square', flowChartProcess: 'square', 'v:rect': 'square', 'v:roundrect': 'square',
};

/** A drawing that is one small empty circle or box, its edge drawn; null for any other. */
function drawnMark(node: XmlNode): DrawnMark | null {
  const shapes = all(node, 'wps:wsp');
  const old = VML_NAMES.flatMap((name) => all(node, name));
  if (shapes.length + old.length !== 1 || find(node, 'wpg:wgp') || find(node, 'wpc:wpc') || find(node, 'a:blip')) return null;
  let kind: DrawnMarkKind | undefined;
  let place: PlacedBox | null = null;
  let size: { width: number; height: number };
  if (old.length) {
    const [{ name, attrs }] = old;
    const style = attrs.style ?? '';
    kind = MARK_SHAPES[name];
    size = { width: styleLength(style, 'width') ?? 0, height: styleLength(style, 'height') ?? 0 };
    if (/^(f|false|0)$/iu.test(attrs.stroked ?? '') || /mso-position-(horizontal|vertical)-relative\s*:\s*(page|margin)/iu.test(style)) return null;
    if (/position\s*:\s*absolute/iu.test(style)) place = { x: styleLength(style, 'margin-left') ?? 0, y: styleLength(style, 'margin-top') ?? 0, ...size };
  } else {
    const properties = child(shapes[0], 'wps:spPr');
    const line = child(properties, 'a:ln');
    const extent = find(node, 'wp:extent');
    kind = MARK_SHAPES[child(properties, 'a:prstGeom')?.attrs.prst ?? ''];
    size = { width: (Number(extent?.attrs.cx) || 0) * EMU_MM, height: (Number(extent?.attrs.cy) || 0) * EMU_MM };
    if (line ? child(line, 'a:noFill') : !(Number(child(child(shapes[0], 'wps:style'), 'a:lnRef')?.attrs.idx) > 0)) return null;
    const anchor = find(node, 'wp:anchor');
    if (anchor) {
      // Placed from the page's top, it says nothing of the line it stands over.
      if (!/^(paragraph|line)$/u.test(child(anchor, 'wp:positionV')?.attrs.relativeFrom ?? 'paragraph')) return null;
      place = placeOf(anchor, size.width, size.width / size.height);
      if (!place) return null;
    }
  }
  const { min, max, ratio } = DRAWN_MARK_MM;
  const fits = Object.values(size).every((side) => side >= min && side <= max) && Math.max(size.width / size.height, size.height / size.width) <= ratio;
  return kind && fits ? { kind, place, ...size } : null;
}

/** The outlines a box to write in is drawn with. */
const BOX_OUTLINES = new Set(['rect', 'roundRect', 'ellipse', 'flowChartProcess', 'flowChartConnector', 'flowChartAlternateProcess']);

/**
 * One empty shape in the line of words, its edge drawn, of a size a cell
 * holds: the shape alone (without the text box that would hold words, for it
 * to be drawn as a picture), and what tells its look from another's.
 */
function emptyBox(node: XmlNode): { key: string; shape: XmlNode } | null {
  const inline = find(node, 'wp:inline');
  const shapes = all(node, 'wps:wsp');
  if (!inline || shapes.length !== 1 || find(node, 'wpg:wgp') || find(node, 'wpc:wpc') || find(node, 'a:blip') || find(node, 'm:oMath') || spoken(node).trim()) return null;
  const properties = child(shapes[0], 'wps:spPr');
  const line = child(properties, 'a:ln');
  if (!BOX_OUTLINES.has(child(properties, 'a:prstGeom')?.attrs.prst ?? '')) return null;
  if (line ? child(line, 'a:noFill') : !(Number(child(child(shapes[0], 'wps:style'), 'a:lnRef')?.attrs.idx) > 0)) return null;
  const extent = child(inline, 'wp:extent');
  const width = (Number(extent?.attrs.cx) || 0) * EMU_MM;
  const height = (Number(extent?.attrs.cy) || 0) * EMU_MM;
  if (!(width >= FREE_CELL_PICTURE.min && width <= FREE_CELL_PICTURE.max && height >= FREE_CELL_PICTURE.min && height <= FREE_CELL_PICTURE.height)) return null;
  const bare = (item: XmlNode): XmlNode => ({ ...item, children: item.children.filter((part) => typeof part === 'string' || part.name !== 'wps:txbx').map((part) => (typeof part === 'string' ? part : bare(part))) });
  const shape = bare(node);
  return { key: `${extent!.attrs.cx} ${extent!.attrs.cy} ${drawingXml(bare(shapes[0]))}`, shape };
}

/** How many columns a section is written in. */
function columnsOf(section: XmlNode | undefined) {
  const cols = child(section, 'w:cols');
  return Math.max(1, Number(cols?.attrs['w:num']) || 1, elements(cols).filter((item) => item.name === 'w:col').length);
}

/** A length in a shape's style (« margin-left:24.5pt »), in millimetres; null when it says none. */
function styleLength(style: string, name: string): number | null {
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*(-?[\\d.]+)(pt|in|mm|cm|px)?`, 'iu').exec(style);
  if (!match) return null;
  const unit = match[2]?.toLowerCase() ?? 'pt';
  return Number(match[1]) * (unit === 'in' ? 25.4 : unit === 'mm' ? 1 : unit === 'cm' ? 10 : unit === 'px' ? 25.4 / 96 : POINT_MM);
}

/** A frame the paper's own Word copy draws around a cell. */
const ownBox = (node: XmlNode) => Boolean(find(node, 'wp:docPr')?.attrs.name?.startsWith(BOX_NAME));

/** The older drawings' speech bubbles, by their kind. */
const VML_BUBBLES = new Set(['#_x0000_t61', '#_x0000_t62', '#_x0000_t63', '#_x0000_t106']);
const VML_SHAPES = new Set(['v:shape', 'v:rect', 'v:roundrect', 'v:oval']);
/** How a shape is drawn around its words, as far as it says it by plain colours. */
function boxLook(properties: XmlNode | undefined, body: XmlNode | undefined): BoxLook {
  const line = child(properties, 'a:ln');
  const color = child(child(line, 'a:solidFill'), 'a:srgbClr')?.attrs.val?.toLowerCase() ?? '';
  const fill = cellShade({ name: '', attrs: { 'w:fill': child(child(properties, 'a:solidFill'), 'a:srgbClr')?.attrs.val ?? '' }, children: [] });
  return {
    ...(/^[0-9a-f]{6}$/u.test(color) ? { line: { width: Math.min(FREE_TABLE_LINE.max, Math.max(FREE_TABLE_LINE.min, (Number(line?.attrs.w) || 9525) / 12_700)), color } } : {}),
    ...(fill ? { fill } : {}), room: (Number(body?.attrs.tIns ?? 45_720) || 0) * EMU_MM, middle: body?.attrs.anchor === 'ctr',
  };
}

/** The boxes with words or room for them a drawing holds, each where the page shows it. `order`: how many the paragraph has before it, for those in its line. */
function drawnBoxes(node: XmlNode, order: number): DrawnBox[] {
  const boxes: DrawnBox[] = [];
  const filled = (box: XmlNode) => all(box, 'w:t').some((text) => text.children.some((part) => typeof part === 'string' && part.trim()))
    || Boolean(find(box, 'w:drawing') || find(box, 'w:pict') || find(box, 'w:object') || find(box, 'm:oMath'));
  type Frame = { place: DrawnBox['place']; bubble?: boolean; color?: string; look?: BoxLook; /** A group's own units, from where, how large. */ units?: { x: number; y: number; across: number; down: number } };
  const within = (frame: Frame, x: number, y: number, width: number, height: number): PlacedBox | null => (frame.place && frame.units ? {
    x: frame.place.x + (x - frame.units.x) * frame.units.across, y: frame.place.y + (y - frame.units.y) * frame.units.down,
    width: width * frame.units.across, height: height * frame.units.down,
  } : frame.place);
  const numbers = (item: XmlNode | undefined, ...names: string[]) => names.map((name) => Number(item?.attrs[name]) || 0);
  const walk = (item: XmlNode, frame: Frame, framed: boolean) => {
    for (const inner of elements(item)) {
      if (inner.name === 'mc:Fallback') continue;
      if (inner.name === 'w:txbxContent') { boxes.push({ node: inner, framed, filled: filled(inner), place: frame.place, ...(frame.bubble ? { bubble: true } : {}), ...(frame.color ? { color: frame.color } : {}), ...(frame.look ? { look: frame.look } : {}) }); continue; }
      let next = frame;
      let edge = framed;
      if (inner.name === 'wp:anchor' || inner.name === 'wp:inline') {
        const [cx, cy] = numbers(child(inner, 'wp:extent'), 'cx', 'cy').map((value) => value * EMU_MM);
        next = { place: !cx || !cy ? null : inner.name === 'wp:anchor' ? placeOf(inner, cx, cx / cy)
          // In the line of words: one after the other, as they are read.
          : { x: (order + boxes.length) * WRITING_MM, y: 0, width: cx, height: cy, inline: true } };
      } else if (inner.name === 'wpg:wgp' || inner.name === 'wpg:grpSp') {
        const xfrm = child(child(inner, 'wpg:grpSpPr'), 'a:xfrm');
        const [x, y] = numbers(child(xfrm, 'a:off'), 'x', 'y');
        const [cx, cy] = numbers(child(xfrm, 'a:ext'), 'cx', 'cy');
        const [left, top] = numbers(child(xfrm, 'a:chOff'), 'x', 'y');
        const [across, down] = numbers(child(xfrm, 'a:chExt'), 'cx', 'cy');
        const place = within(frame, x, y, cx, cy);
        next = place && across && down ? { place, units: { x: left, y: top, across: place.width / across, down: place.height / down } } : { place: null };
      } else if (inner.name === 'wps:wsp') {
        const properties = child(inner, 'wps:spPr');
        const line = child(properties, 'a:ln');
        const [x, y] = numbers(child(child(properties, 'a:xfrm'), 'a:off'), 'x', 'y');
        const [cx, cy] = numbers(child(child(properties, 'a:xfrm'), 'a:ext'), 'cx', 'cy');
        next = {
          ...(frame.units ? { place: within(frame, x, y, cx, cy) } : frame),
          bubble: /^wedge|^cloudCallout$/u.test(child(properties, 'a:prstGeom')?.attrs.prst ?? ''), color: writingColorOf(find(line ?? { name: '', attrs: {}, children: [] }, 'a:srgbClr')?.attrs.val), look: boxLook(properties, child(inner, 'wps:bodyPr')),
        };
        edge = line ? !child(line, 'a:noFill') : (Number(child(child(inner, 'wps:style'), 'a:lnRef')?.attrs.idx) || 0) > 0;
      } else if (inner.name === 'v:group' || VML_SHAPES.has(inner.name)) {
        const style = inner.attrs.style ?? '';
        const plain = (name: string) => Number(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*(-?[\\d.]+)`, 'iu').exec(style)?.[1] ?? 0);
        const [width, height] = [styleLength(style, 'width'), styleLength(style, 'height')];
        const floats = /position\s*:\s*absolute/iu.test(style);
        const place = frame.units ? within(frame, plain('left'), plain('top'), plain('width'), plain('height'))
          : !width || !height ? null
            : floats ? { x: styleLength(style, 'margin-left') ?? 0, y: styleLength(style, 'margin-top') ?? 0, width, height }
              : { x: (order + boxes.length) * WRITING_MM, y: 0, width, height };
        const pair = (name: string) => (inner.attrs[name] ?? '').split(',').map((value) => Number(value) || 0);
        const [across, down] = pair('coordsize');
        const [left, top] = pair('coordorigin');
        next = inner.name === 'v:group' ? (place && across && down ? { place, units: { x: left ?? 0, y: top ?? 0, across: place.width / across, down: place.height / down } } : { place: null }) : { place, bubble: VML_BUBBLES.has(inner.attrs.type ?? ''), color: writingColorOf(cssColor((inner.attrs.strokecolor ?? '').split(' ')[0])) };
        edge = !/^(f|false|0)$/iu.test(inner.attrs.stroked ?? '');
      }
      walk(inner, next, edge);
    }
  };
  walk(node, { place: null }, false);
  return boxes;
}

// ---------------------------------------------------------------------------
// From entries to what the paper holds.
// ---------------------------------------------------------------------------

/** The paper's usual size, for Latin and Arabic words, in points. */
export const PAPER_PT = { latin: 11.5, cs: 12.5 } as const;

/**
 * A size read from Word, both in half points: the exact one, so that a paper
 * is as large as its teacher made it. `own`: the paper's own Word copy, whose
 * sizes that are not marked exact follow the paper's.
 */
function sizeStyle(half: number, usual: number, script: 'cs' | 'latin', own?: { exact: boolean }): Pick<WritingStyle, 'size' | 'pt'> {
  const exact = { pt: Math.min(WRITING_LIMITS.pt.max, Math.max(WRITING_LIMITS.pt.min, Math.round(half) / 2)) };
  if (!own || own.exact) return exact;
  if (Math.abs(half - usual) < 1) return {};
  const more = script === 'cs' ? 3 : 0;
  const named = EXAM_PAPER_TEXT_SIZE_VALUES.find((size) => Math.abs((usual - more) * EXAM_PAPER_TEXT_SCALE[size] + more - half) <= 1);
  return named === 'normal' ? {} : named ? { size: named } : exact;
}

const script = (piece: Piece) => (complexScript(piece.text, piece.props) ? 'cs' : 'latin');
/** A piece's size as the file has it, in half points; none where nothing in it says one. */
const saidSize = (piece: Piece) => (script(piece) === 'cs' ? piece.props.sizeCs ?? piece.props.size : piece.props.size);
const sizeOf = (piece: Piece) => saidSize(piece) ?? 22;
/** The size most of these words have, for each script. `of`: the paper's own copy says its own. */
function usualOf(paragraphs: readonly Paragraph[], of?: Pick<RunProps, 'size' | 'sizeCs'>) {
  const sizes = { cs: new Map<number, number>(), latin: new Map<number, number>() };
  for (const { pieces } of paragraphs) {
    for (const piece of pieces) {
      if (piece.props.drawn) continue;
      const counts = sizes[script(piece)];
      counts.set(sizeOf(piece), (counts.get(sizeOf(piece)) ?? 0) + piece.text.trim().length);
    }
  }
  const mostUsed = (counts: Map<number, number>) => [...counts].filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
  const latin = mostUsed(sizes.latin);
  const cs = mostUsed(sizes.cs);
  return (piece: Piece) => (of ? script(piece) === 'cs' ? of.sizeCs : of.size : script(piece) === 'cs' ? cs ?? latin : latin ?? cs) ?? 22;
}
/** The file's writing: its paragraphs, and the words a row only sets beside their picture. */
const writingOf = (entries: readonly Entry[]) => entries.flatMap((entry) => (isParagraph(entry) ? [entry]
  : entry.type === 'table' && entry.layout && entry.placement && !entry.placement.boxes ? entry.cells.flat(2) : []));

/** What begins an exercise or one of its questions: « Exercice 2 », « 6)Je trace », « 3- أرتب ». */
const NUMBERED = /^\s*[(]?(?:\d{1,2}|[٠-٩]{1,2}|[IVX]{1,4}|[a-hA-H])\s*[).:\-–](?!\d)/u;
const EXERCISE = /^\s*(?:exercices?|exercises?|ejercicios?|activit(?:é|e|y)s?|(?:ال)?تمرين|(?:ال)?نشاط)(?!\p{L})/iu;
/** As many lines as an instruction may have over what it is about. */
const INSTRUCTION_LINES = 8;

/**
 * An instruction stays on the page of what it is about, though few Word files
 * say so: an exercise's title and « 6)Je trace : » go with the line under
 * them, and all of a question written over a drawing, a table, a picture or
 * an answer area (`over`) goes with it, from its number down.
 */
function keepInstructions(fragment: WritingFragment, over: boolean): WritingFragment {
  const layouts = new Map(fragment.layout?.map(({ index, ...item }) => [index, item]));
  const lines = fragment.paragraphs;
  const starts = (index: number) => layouts.get(index)?.title || layouts.get(index)?.list === 'number' || NUMBERED.test(lines[index]) || EXERCISE.test(lines[index]);
  const asks = (index: number) => /[:：]\s*$/u.test(lines[index]);
  const kept = new Set(lines.flatMap((_, index) => (index < lines.length - 1 && !layouts.get(index + 1)?.pageBreak && (layouts.get(index)?.title || EXERCISE.test(lines[index]) || (starts(index) && asks(index))) ? [index] : [])));
  if (over) {
    let from: number | null = null;
    let worded = 0;
    for (let index = lines.length - 1; index >= 0 && worded < INSTRUCTION_LINES; index--) {
      if (lines[index].trim()) worded += 1;
      if (starts(index)) { from = index; break; }
      // Without a number: the line that asks, just over it.
      if (worded === 1 && from === null && lines[index].trim() && asks(index)) from = index;
      if (layouts.get(index)?.pageBreak) break;
    }
    if (from !== null) for (let index = from; index < lines.length; index++) kept.add(index);
  }
  if (!kept.size) return fragment;
  for (const index of kept) layouts.set(index, { ...layouts.get(index), keepNext: true });
  return { ...fragment, layout: [...layouts].sort(([a], [z]) => a - z).map(([index, item]) => ({ index, ...item })) };
}

/** `own`: the usual sizes of the paper's own Word copy. */
function toItems(entries: readonly Entry[], own?: Pick<RunProps, 'size' | 'sizeCs'>, shapes?: Shapes): DocxItem[] {
  // The document's usual size, for each script: Word sizes Arabic apart (14 pt beside 12 pt French reads
  // the same), and so does the paper. Each piece is measured against its own script's, a table's against the table's.
  const usual = usualOf(writingOf(entries), own);
  // In the paper's own copy, a table's words have their own size, whatever the writing's is.
  const ownTable = own && { size: TABLE_PT * 2, sizeCs: TABLE_PT * 2 + CS_MORE };
  const sized = (piece: Piece, from: number) => (piece.props.drawn ? { pt: piece.props.size! / 2 } : !own && !saidSize(piece) ? {} : sizeStyle(sizeOf(piece), from, script(piece), own && { exact: Boolean(piece.props.exact) }));

  const items: DocxItem[] = [];
  // The number the paper gives the next numbered paragraph: its lists go on counting past a table or a picture, as Word's do.
  let counted = 0;
  // A line holding a page break is not blank: the page begins there.
  const blank = (paragraph: Paragraph) => !paragraph.marker && !paragraph.layout.pageBreak && !paragraph.layout.lines && !paragraph.pieces.some((piece) => piece.text.trim());

  /** The next text begins under a drawing over it: its first lines are where it stands. */
  let keepStart = false;
  const text = (group: Paragraph[], keepEnd = false) => {
    // Blank lines at a text's edges are left out: a table or a picture takes their place, as on the paper.
    let first = 0;
    let last = group.length;
    while (!keepStart && first < last && blank(group[first])) first++;
    keepStart = false;
    while (!keepEnd && last > first && blank(group[last - 1])) last--;
    if (last > first) items.push({ kind: 'text', fragment: written(group.slice(first, last), usual) });
  };

  /** Paragraphs' words and formatting. `plain`: they are bold by themselves, a table's heading. `set`: a table only sets them on the page, whose words are smaller: they keep the writing's size. */
  function written(paragraphs: readonly Paragraph[], usual: (piece: Piece) => number, plain = false, set = false): WritingFragment {
    const texts: string[] = [];
    const runs: WritingRun[] = [];
    const layout: NonNullable<WritingFragment['layout']> = [];
    let offset = 0;
    for (const paragraph of paragraphs) {
      const props: WritingLayout = { ...paragraph.layout };
      let prefix = '';
      let boldPrefix = false;
      const marker = paragraph.marker;
      if (marker && 'bullet' in marker) props.list = 'bullet';
      else if (marker && 'label' in marker) {
        // The paper numbers « 1. », « 2. » after one another itself; any other label is written as Word shows it.
        if (marker.plain && marker.value === counted + 1) props.list = 'number';
        else {
          prefix = `${marker.label} `;
          boldPrefix = Boolean(marker.bold) && !props.title && !plain;
        }
      }
      counted = props.list === 'number' ? counted + 1 : 0;

      let value = prefix;
      for (const piece of paragraph.pieces) {
        // A heading's own colour and slant are the paper's; what its words have over their style is kept. Its size and font
        // go with the words around it, which have the file's: the paper's own copy alone leaves them to the paper.
        const base: Piece = { text: piece.text, props: paragraph.base ?? {} };
        const ownOf = <T,>(read: (from: Piece) => T) => (props.title && read(piece) === read(base) ? undefined : read(piece));
        const style: WritingStyle = defined({
          bold: !props.title && !plain && isBold(piece) ? true as const : undefined,
          italic: ownOf((from) => (complexScript(piece.text, piece.props) ? from.props.italicCs : from.props.italic)) ? true as const : undefined,
          underline: piece.props.underline ? true as const : undefined,
          strike: piece.props.strike && piece.text.trim() ? true as const : undefined,
          // Raised digits and signs are written as characters (see `scripted`), letters as they are, raised.
          script: piece.props.script && isScripted(piece.text) ? piece.props.script === 'superscript' ? 'super' as const : 'sub' as const : undefined,
          ...(set && piece.text.trim() ? { pt: PAPER_PT[script(piece)] } : {}),
          ...sized(piece, props.title ? sizeOf(base) : usual(piece)),
          // A font the paper offers is kept (the Word copy writes it); any other is the paper's own, and said.
          // Times is the copy's usual font for Latin words: chosen, it is the Arabic ones' too.
          font: own && piece.props.fontCs === FONTS.latin ? 'times' as const : writingFontOf((own ? ownOf : <T,>(read: (from: Piece) => T) => read(piece))((from) => (complexScript(piece.text, piece.props) ? from.props.fontCs ?? from.props.font : from.props.font))),
          color: writingColorOf(ownOf((from) => from.props.color)),
          highlight: (WRITING_HIGHLIGHT_VALUES as readonly string[]).includes(piece.props.highlight ?? '') ? piece.props.highlight as WritingHighlight : undefined,
        });
        // A list's label is as large as the words it stands before, and bold where Word's is.
        if (prefix && value === prefix && !own) appendWritingRun(runs, offset, offset + prefix.length, defined({ bold: boldPrefix ? true as const : undefined, pt: style.pt, font: style.font }));
        appendWritingRun(runs, offset + value.length, offset + value.length + piece.text.length, style);
        value += piece.text;
      }
      // Spaces Word leaves at a line's end show nothing; they go.
      const trimmed = value.replace(/[  ]+$/u, '');
      if (trimmed.length < value.length) {
        const end = offset + trimmed.length;
        for (let index = runs.length - 1; index >= 0 && runs[index].end > end; index--) {
          if (runs[index].start >= end) runs.splice(index, 1);
          else runs[index] = { ...runs[index], end };
        }
      }
      if (Object.keys(props).length) layout.push({ index: texts.length, ...props });
      texts.push(trimmed);
      offset += trimmed.length + 1;
    }
    const fragment: WritingFragment = { paragraphs: texts };
    if (runs.length) fragment.runs = runs;
    if (layout.length) fragment.layout = layout;
    return fragment;
  }

  /** A table with its cells' formatting. */
  const formatted = ({ cells, type: _type, ...table }: Extract<Entry, { type: 'table' }>): TableItem => {
    // Words a table only sets on the page (names beside pictures) are the writing's: measured against it, at its size.
    const set = Boolean(table.layout || table.placement) && !own;
    const usualHere = set ? usual : usualOf(cells.flat(2), ownTable);
    return cells.reduce<TableItem>((next, row, rowIndex) => row.reduce<TableItem>((done, paragraphs, column) => {
      if (!paragraphs.length) return done;
      const lines = paragraphs.map((paragraph) => {
        const { align } = paragraph.layout;
        // Kept blank, from the paper's own copy: it goes its table's way, or the one said. In a table from the right, a line that says none goes from the left.
        const blank = !worded(paragraph);
        const direction = paragraph.layout.direction ?? (blank && own && table.rightToLeft ? 'ltr' as const : undefined);
        const layout = { ...paragraph.layout, ...(direction ? { direction } : {}), align: align === 'justify' ? align : sideOf(paragraph.layout) };
        return { ...paragraph, layout: ownCellLayout(layout, wordsOf(paragraph), table.align[column], blank ? table.rightToLeft : undefined) };
      });
      counted = 0;
      return withCellWriting(done, { row: rowIndex, column }, written(lines, usualHere, table.header && rowIndex === 0, set));
    }, next), table);
  };

  /** How far under this line a drawing still stands, in points: its blank lines are as high as Word's, for it to be where it points. */
  let under = 0;
  const room = (paragraph: Paragraph) => {
    if (under <= 0) return;
    const said = paragraph.layout.lineSpacing;
    const pt = said && 'pt' in said ? said.pt : Math.round(((paragraph.mark?.size ?? 22) / 2) * (/^calibri/iu.test(paragraph.mark?.font ?? '') ? CALIBRI_LINE : WORD_LINE) * (paragraph.line ?? 1) * 20) / 20;
    if (!said && blank(paragraph)) { const { spacing: _spacing, ...layout } = paragraph.layout; paragraph.layout = { ...layout, lineSpacing: { pt } }; }
    under -= pt + (paragraph.after ?? 0);
  };
  let group: Paragraph[] = [];
  for (const entry of entries) {
    if (isParagraph(entry)) {
      const standing = shapes ? entry.pieces.filter((piece) => piece.connector && piece.text === DOCX_GAPS.shapes) : [];
      if (shapes && !shapes.drawn) for (const piece of standing) if (shapes.found.length < EXAM_PAPER_LIMITS.images) shapes.found.push(piece.connector!);
      const alone = standing.length === 1 && !entry.marker && !entry.layout.pageBreak && wordsOf(entry).trim() === DOCX_GAPS.shapes;
      let replaced = false;
      for (const piece of standing) {
        const { nth, note } = piece.connector!;
        const shape = shapes!.drawn?.get(nth);
        if (!shape || (!shape.over && !alone)) continue;
        const item: DocxItem = { kind: 'picture', ...shape, near: note.near };
        note.settled = true;
        // Preserve the writing space over a drawing. With its own room, the blanks underneath are replaced by its height.
        text(group, true);
        group = [];
        items.push(item);
        if (shape.over) { keepStart = true; under = Math.max(under, (shape.over.y + shape.width / shape.ratio) / POINT_MM); entry.pieces = entry.pieces.filter((other) => other !== piece); } else replaced = true;
      }
      room(entry);
      if (!replaced) group.push(entry);
      continue;
    }
    if (entry.type === 'picture' && entry.over) {
      const { type: _type, float: _float, ...picture } = entry;
      text(group, true);
      group = [];
      items.push(picture);
      keepStart = true;
      continue;
    }
    text(group);
    group = [];
    if (entry.type === 'table') {
      const before = counted;
      items.push(formatted(entry));
      counted = before;
    } else if (entry.type === 'lines') {
      const { type: _type, ...area } = entry;
      items.push(area);
    } else if (entry.type === 'picture') {
      const { type: _type, float: _float, ...picture } = entry;
      items.push(picture);
    }
  }
  text(group);
  if (own) return items;
  items.forEach((item, index) => {
    const next = items[index + 1];
    if (item.kind === 'text') item.fragment = keepInstructions(item.fragment, Boolean(next && next.kind !== 'text'));
  });
  return items;
}

// ---------------------------------------------------------------------------
// The file.
// ---------------------------------------------------------------------------

const THEME = /^word\/theme\/theme\d*\.xml$/u;
const PARTS = new Set(['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels']);
const HEADER = /^word\/header\d*\.xml$/u;
const FOOTER = /^word\/footer\d*\.xml$/u;
const MEDIA = /^word\/media\//u;
const MACRO = /^word\/vbaProject\.bin$|macroEnabled/iu;

/** The kinds of picture a browser draws, by extension; others (a Windows metafile, TIFF) are told and left out. */
const PICTURE_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp',
};

/** A picture's size in pixels from its first bytes (PNG, JPEG, GIF, BMP), before the browser decodes it; null when unknown. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47) return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) return { width: Math.abs(view.getInt32(18, true)), height: Math.abs(view.getInt32(22, true)) };
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) { at++; continue; }
      const marker = bytes[at + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
      at += 2 + view.getUint16(at + 2);
    }
  }
  return null;
}

/** A picture of more pixels than a device should be asked to draw. */
export function pictureTooLarge(bytes: Uint8Array): boolean {
  const size = pictureSize(bytes);
  return size !== null && (size.width > DOCX_LIMITS.pictureSide || size.height > DOCX_LIMITS.pictureSide
    || size.width * size.height > DOCX_LIMITS.picturePixels);
}

/** The file's pictures by relationship id: each target read once, numbered in the order first placed. */
function pictureLookup(rels: string | undefined, files: Record<string, Uint8Array>) {
  const pictures: DocxPicture[] = [];
  const numbers = new Map<string, number | 'pictureFormat' | 'picture'>();
  const targets = new Map<string, { target: string; external: boolean }>();
  for (const node of rels ? elements(find(parseXml(rels), 'Relationships')) : []) {
    if (node.name !== 'Relationship' || !/\/image$/u.test(node.attrs.Type ?? '')) continue;
    const target = node.attrs.Target ?? '';
    targets.set(node.attrs.Id, {
      target: target.startsWith('/') ? target.slice(1) : `word/${target}`.replace(/[^/]+\/\.\.\//gu, ''),
      external: node.attrs.TargetMode === 'External',
    });
  }
  const lookup: PictureLookup = (id) => {
    const found = targets.get(id);
    if (!found) return 'picture';
    if (found.external) return 'linkedPicture';
    const known = numbers.get(found.target);
    if (known !== undefined) return known;
    const mediaType = PICTURE_TYPES[found.target.split('.').pop()?.toLowerCase() ?? ''];
    const bytes = files[found.target];
    const result = !mediaType ? 'pictureFormat' : !bytes || pictureTooLarge(bytes) ? 'picture' : pictures.push({ mediaType, bytes }) - 1;
    numbers.set(found.target, result);
    return result;
  };
  return { pictures, lookup };
}

/** The file as the import reads it, or refused with why; reads nothing but the parts it needs. */
type WordExtras = { shapes: Shapes; letterhead?: DocxWriting };

export function readDocxWriting(bytes: Uint8Array, extras?: WordExtras): DocxWriting {
  if (bytes.byteLength > DOCX_LIMITS.fileBytes) throw new DocxRefused('tooLarge');
  // A password-protected Word file, or one from Word 97-2003, is an OLE container, not a ZIP package.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new DocxRefused('protected');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new DocxRefused('notDocx');

  let entries = 0;
  let total = 0;
  let macro = false;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        entries += 1;
        total += file.originalSize;
        if (entries > DOCX_LIMITS.entries || total > DOCX_LIMITS.totalBytes) throw new DocxRefused('tooLarge');
        if (MACRO.test(file.name)) macro = true;
        // A picture past its size is left out, and told where it stands.
        if (MEDIA.test(file.name)) return file.originalSize <= DOCX_LIMITS.pictureBytes;
        const wanted = PARTS.has(file.name) || THEME.test(file.name) || HEADER.test(file.name) || FOOTER.test(file.name)
          || Boolean(extras && /^word\/_rels\/header\d*\.xml\.rels$/u.test(file.name));
        if (wanted && file.originalSize > DOCX_LIMITS.partBytes) throw new DocxRefused('tooLarge');
        return wanted;
      },
    });
  } catch (error) {
    if (error instanceof DocxRefused) throw error;
    throw new DocxRefused('notDocx');
  }
  const text = (name: string) => files[name] ? strFromU8(files[name]) : undefined;
  if (macro || MACRO.test(text('[Content_Types].xml') ?? '')) throw new DocxRefused('macro');
  const document = text('word/document.xml');
  if (!document) throw new DocxRefused('notDocx');

  const { pictures, lookup } = pictureLookup(text('word/_rels/document.xml.rels'), files);
  const theme = text(Object.keys(files).find((name) => THEME.test(name)) ?? '');
  const result = docxWritingFrom(document, text('word/styles.xml'), text('word/numbering.xml'), lookup, theme, extras?.shapes);
  // The paper's own header (the school, the exam) stays: Word's page headers and footers are told, by their words, and offered with Word's page.
  // One that only numbers the pages says nothing that is lost.
  const running = (kind: 'header' | 'footer', part: RegExp) => [...new Set(Object.keys(files).filter((name) => part.test(name)).map((name) => runningLine(text(name)).text).filter(Boolean))]
    .map((near) => ({ kind, near }));
  result.notes.unshift(...running('header', HEADER), ...running('footer', FOOTER));
  const page = wordPage(document, text('word/_rels/document.xml.rels'), text, extras && ((path, section) => {
    if (!HEADER.test(path)) return;
    const header = text(path);
    // Its pages' border drawn by hand, as a shape behind them, where the file sets none of Word's.
    const drawn = header && result.frame === 'none' ? drawnFrame(parseXml(header), section) : null;
    if (drawn) result.frame = drawn;
    if (!header || !/<w:(?:tbl|t|drawing)\b/u.test(header)) return;
    try {
      const images = pictureLookup(text(path.replace('word/', 'word/_rels/') + '.rels'), files);
      const words = docxWritingFrom(header, text('word/styles.xml'), text('word/numbering.xml'), images.lookup, theme, undefined, 'w:hdr');
      // Plain running text already has a page setting. Offer complex letterheads separately.
      if (words.items.some((item) => item.kind !== 'text' || item.fragment.paragraphs.some((text) => HEADER_WORDS.test(text)))) {
        extras.letterhead = { ...words, pictures: images.pictures };
      }
    } catch (error) {
      // A header the paper cannot hold is already reported. Keep the usable body.
      if (!(error instanceof DocxRefused)) throw error;
    }
  }));
  return { ...result, pictures, ...(page ? { page } : {}) };
}

/**
 * document.xml, with its styles, lists and pictures, read as what the paper
 * holds; refused when it holds nothing to import, or more words or table
 * cells than a paper holds. Pictures are counted where they are placed.
 */
export function docxWritingFrom(document: string, styles?: string, numbering?: string, pictures: PictureLookup = () => 'picture', theme?: string, shapes?: Shapes, root = 'w:body'): DocxWriting {
  const reader = new DocumentReader(readStyles(styles, readTheme(theme)), readLists(numbering), pictures, false, shapes?.boxes);
  const body = find(parseXml(document), root);
  if (!body) throw new DocxRefused('notDocx');
  reader.sections = pageSections(body);
  reader.body(body);
  reader.endSection(reader.sections.at(-1) ?? body);
  reader.placeMarks();
  reader.pairFloats();
  reader.settleFeet();
  reader.breakBlanks();
  reader.fitRows();
  const layoutNotes = pageNotes(body, reader);
  const items = toItems(reader.entries, reader.paperCopy(), shapes);
  if (shapes) Object.assign(shapes, { section: reader.sections.at(-1), theme });
  const written = items.some((item) => item.kind !== 'text' || item.fragment.paragraphs.some((paragraph) => paragraph.trim()));
  if (!written) throw new DocxRefused('empty');
  const blocks: Parameters<typeof freeTextFits>[0][number][] = items.flatMap((item): Parameters<typeof freeTextFits>[0][number][] => item.kind === 'text' ? [{ kind: 'text' as const, ...item.fragment }]
    : item.kind === 'table' ? [{ kind: 'table' as const, rows: item.rows, align: item.align }] : item.kind === 'lines' ? [item] : []);
  if (!freeTextFits(blocks)) throw new DocxRefused('tooLong');
  const headerSignature = reader.headerSignature();
  // The paper's own copy that says nothing of its frame was made before it could.
  const frame = root === 'w:body' && (wordFrame(body) ?? (reader.paperCopy() ? null : 'none'));
  return {
    items, pictures: [], notes: [...layoutNotes, ...reader.notes.filter((note) => !note.settled)],
    ...(reader.paperCopy() ? { own: true as const } : {}), ...(headerSignature ? { headerSignature } : {}), ...(frame ? { frame } : {}),
  };
}

/** Each shape is given to najm-editor's import by itself: one it refuses cannot shift the next into the wrong question. */
function drawingXml(node: XmlNode): string {
  const attributes = Object.entries(node.attrs).map(([key, value]) => ` ${key}="${xmlText(value)}"`).join('');
  const inside = node.children.map((child) => typeof child === 'string' ? xmlText(child) : drawingXml(child)).join('');
  return `<${node.name}${attributes}>${inside}</${node.name}>`;
}

export async function readExamDocx(bytes: Uint8Array) {
  const extras: WordExtras = { shapes: { found: [], boxes: { found: new Map(), count: 0 } } };
  const { shapes } = extras;
  let body = readDocxWriting(bytes, extras);
  const boxes = shapes.boxes!;
  // More boxes than a paper's tables hold pictures: told where they stood, for the file's own pictures to come.
  const inCells = body.items.reduce((sum, item) => sum + (item.kind === 'table' ? item.pictures?.length ?? 0 : 0), 0);
  if (inCells + boxes.count > EXAM_PAPER_LIMITS.itemPictures) boxes.found.clear();
  if (!shapes.found.length && !boxes.found.size) return { body, letterhead: extras.letterhead };
  const { importDocx, DocxError } = await import('najm-editor/docx');
  // The page the shapes are placed on, for its writing to be as wide.
  const [size, margins] = ['w:pgSz', 'w:pgMar'].map((name) => child(shapes.section, name)?.attrs ?? {});
  const [wide, left, right] = ([[size['w:w'], 11_906], [margins['w:left'], 1440], [margins['w:right'], 1440]] as const).map(([said, usual]) => (Number(said) > 0 ? Number(said) : usual));
  const writing = ((wide - left - right) / 1440) * 25.4;
  const page = `<w:sectPr><w:pgSz w:w="${wide}" w:h="16838"/><w:pgMar w:top="1440" w:bottom="1440" w:left="${left}" w:right="${right}"/></w:sectPr>`;
  const theme: Record<string, Uint8Array> = shapes.theme ? {
    'word/theme/theme1.xml': strToU8(shapes.theme),
    'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="t" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>'),
  } : {};
  const drawn = new Map<number, DrawnShape>();
  const pictures: DocxPicture[] = [];
  /** A drawing as a picture of itself; null, told where it stood, when it is more than one or cannot be drawn. */
  const pictured = async (drawing: XmlNode) => {
    const xml = `<w:document><w:body><w:p><w:r>${drawingXml(drawing)}</w:r></w:p>${page}</w:body></w:document>`;
    try {
      const { document, assets } = await importDocx(zipSync({ 'word/document.xml': strToU8(xml), ...theme }, { level: 0 }));
      const images = document.blocks.filter((block) => block.kind === 'image');
      const [image] = images;
      if (images.length !== 1 || assets.length !== 1 || document.blocks.some((block) => block.kind !== 'image' && (block.kind !== 'text' || block.paragraphs.some((words) => words.trim())))) return null;
      return { image, picture: body.pictures.length + pictures.push({ bytes: assets[0].bytes, mediaType: assets[0].mediaType }) - 1 };
    } catch (error) {
      if (!(error instanceof DocxError)) throw error;
      return null;
    }
  };
  for (const { drawing, nth } of shapes.found) {
    const made = await pictured(drawing);
    if (!made) continue;
    const { image, picture } = made;
    const { inset } = image;
    drawn.set(nth, {
      picture, width: (image.width / 100) * writing, ratio: image.ratio, align: image.align,
      ...(!inset ? {} : image.over ? { over: { layer: image.over, x: (inset.left / 100) * writing, y: inset.top } } : { inset }),
    });
  }
  const drawnBox = new Map<string, Pick<DrawnShape, 'picture' | 'width' | 'ratio'>>();
  for (const [key, box] of boxes.found) {
    const made = await pictured(box);
    if (made) drawnBox.set(key, { picture: made.picture, width: (made.image.width / 100) * writing, ratio: made.image.ratio });
  }
  if (drawn.size || drawnBox.size) {
    // Read again, each at its place: the same shapes are found in the same order.
    shapes.drawn = drawn;
    boxes.drawn = drawnBox;
    body = readDocxWriting(bytes, extras);
    body.pictures.push(...pictures);
  }
  return { body, letterhead: extras.letterhead };
}

/** Fonts whose letters draw pictures (ticks, boxes, arrows, hands), not the letters stored. */
const PICTURE_FONT = /^(wingdings.*|webdings|marlett|zapf ?dingbats|mt extra|bookshelf symbol.*|ms outlook|segoe mdl2 assets)$/iu;

/** Fonts that only draw symbols: what they write is told as symbols already. */
const SYMBOL_FONT = /^(symbol|wingdings.*|webdings|marlett|mt extra)$/iu;
/**
 * The words that open a school's paper (the kingdom, the ministry, the
 * academy, the pupil's name and class), which the paper's own header prints.
 * « Nom et prénom » without its colon is the pupil's where it opens its line
 * and only the room to write in, a bar (« | », or « │ » as it is drawn), the
 * class or the mark follows.
 */
export const HEADER_WORDS = /(المملكة المغربية|وزارة التربية|الأكاديمية الجهوية|المديرية الإقليمية|السنة الدراسية|ال[اإ]سم\s*(الكامل|و\s*النسب)?\s*:|اسم التلميذ(?: ونسبه)?\s*:|رقم الامتحان\s*:|النسب\s*:|القسم\s*:|المستوى\s*:|royaume du maroc|minist[eè]re de l|acad[ée]mie r[ée]gionale|direction provinciale|ann[ée]e scolaire|\bnom\s*(et pr[ée]nom)?\s*:|\bpr[ée]nom\s*:|\bclasse\s*:|\bniveau\s*:|^\s*nom\s+et\s+pr[ée]noms?\s*(?=$|[|│.…_]|(?:classe|note)(?!\p{L}))|^\s*(?:ال[اإ]سم\s+(?:الكامل|و\s*النسب))\s*(?=$|[|│.…_]|(?:القسم|النقطة)(?!\p{L})))/iu;
/** How far into the file such words are looked for: the top of its first page. */
const HEADER_ENTRIES = 12;

/** The file's sections, each with its own page, in reading order. */
function pageSections(body: XmlNode) {
  const sections: XmlNode[] = [];
  const walk = (node: XmlNode) => {
    for (const item of elements(node)) {
      if (item.name === 'w:sectPr') sections.push(item);
      else walk(item);
    }
  };
  walk(body);
  return sections;
}

function isTurned(section: XmlNode) {
  const size = child(section, 'w:pgSz');
  const width = Number(size?.attrs['w:w']);
  const height = Number(size?.attrs['w:h']);
  return size?.attrs['w:orient'] === 'landscape' || (width > 0 && height > 0 && width > height);
}

/** A page's number in a running line, with the words that go with it: « Page 1 sur 3 », « 1 / 3 », « صفحة 1 من 3 ». */
const PAGE_FIELD = '\uE010';
const PAGES_FIELD = '\uE011';
const PAGE_WORDS = /(?:\b(?:page|pág(?:ina)?\.?|pagina|p\.)|الصفحة|صفحة)?\s*\uE010(?:\s*(?:\/|-|–|\b(?:sur|of|de)\b|من)\s*\uE011)?/giu;

/** A header's or a footer's words on one line, and the number it gives its pages. A field's last result is not its words. */
function runningLine(xml: string | undefined): { text: string; numbers?: 'total' | 'number' } {
  if (!xml) return { text: '' };
  const lines: string[] = [];
  const codes = { page: false, pages: false };
  const field = (code: string) => {
    if (/^\s*PAGE\b/iu.test(code)) { codes.page = true; return PAGE_FIELD; }
    if (/^\s*(NUMPAGES|SECTIONPAGES)\b/iu.test(code)) { codes.pages = true; return PAGES_FIELD; }
    return null;
  };
  // A complex field: its code, then its result, kept unless it is a page's number. `inner`, the page fields in its code.
  const open: { code: string; result: boolean; dropped: boolean; inner: string[] }[] = [];
  /** « IF NUMPAGES > 1 … »: numbered on several pages only, which is a paper's usual and nothing to set. */
  const several = (one: typeof open[number]) => /^\s*NUMPAGES\b/iu.test(one.inner[0] ?? '') && /^\s*IF\s*>\s*"?1\b/iu.test(one.code);
  const walk = (node: XmlNode) => {
    for (const item of elements(node)) {
      if (item.name === 'mc:Fallback' || item.name === 'w:pPr' || item.name === 'w:rPr' || item.name === 'w:del') continue;
      if (item.name === 'w:p') lines.push('');
      const add = (words: string) => { if (lines.length && !open.some((one) => !one.result || one.dropped)) lines[lines.length - 1] += words; };
      if (item.name === 'w:fldSimple') {
        const mark = field(item.attrs['w:instr'] ?? '');
        if (mark) { add(mark); continue; }
      } else if (item.name === 'w:fldChar') {
        const type = item.attrs['w:fldCharType'];
        const top = open.at(-1);
        if (type === 'begin') open.push({ code: '', result: false, dropped: false, inner: [] });
        else if (type === 'separate' && top) top.result = true;
        else if (type === 'end' && top) {
          open.pop();
          // In another field's code, it counts once that one is known.
          const outer = open.at(-1);
          if (outer && !outer.result) outer.inner.push(top.code, ...top.inner);
          else if (!open.some(several)) {
            if (!several(top)) top.inner.forEach(field);
            const mark = field(top.code);
            if (mark) add(mark);
          }
        }
        if (type === 'separate' && top) top.dropped = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/iu.test(top.code) || several(top);
        continue;
      } else if (item.name === 'w:instrText') {
        const top = open.at(-1);
        if (top) top.code += item.children.filter((piece) => typeof piece === 'string').join('');
        continue;
      } else if (item.name === 'w:t') { add(item.children.filter((piece) => typeof piece === 'string').join('')); continue; }
      else if (item.name === 'w:tab' || item.name === 'w:br' || item.name === 'w:ptab') { add(' '); continue; }
      walk(item);
    }
  };
  walk(parseXml(xml));
  // Word saves a number kept left to right between invisible marks: not words.
  const text = lines.map((line) => line.replace(/[\u202A-\u202E\u2066-\u2069]/gu, '').replace(PAGE_WORDS, ' ').replace(/[\uE010\uE011]/gu, ' ').replace(/\s+/gu, ' ').replace(/^[\s|–—-]+|[\s|–—-]+$/gu, ''))
    .filter(Boolean).join(' – ');
  return { text, ...(codes.page ? { numbers: codes.pages ? 'total' as const : 'number' as const } : {}) };
}

/**
 * The page of the file's first section, as the paper could take it: a paper
 * has one for all its pages. A running line longer than a paper's, or the
 * school's own header, is not offered. Null when Word says no page size.
 */
function wordPage(document: string, rels: string | undefined, part: (name: string) => string | undefined, onHeader?: (path: string, section: XmlNode) => void): DocxPage | null {
  const body = find(parseXml(document), 'w:body');
  const section = body && pageSections(body)[0];
  if (!section) return null;
  const targets = new Map((rels ? elements(find(parseXml(rels), 'Relationships')) : [])
    .filter((node) => node.attrs.TargetMode !== 'External').map((node) => [node.attrs.Id, node.attrs.Target ?? '']));
  const reference = (kind: 'header' | 'footer', type = 'default') => {
    const ref = elements(section).find((node) => node.name === `w:${kind}Reference` && (node.attrs['w:type'] ?? 'default') === type);
    const target = ref && targets.get(ref.attrs['r:id']);
    return target && (target.startsWith('/') ? target.slice(1) : `word/${target}`);
  };
  const first = onOff(child(section, 'w:titlePg')) ? reference('header', 'first') : reference('header');
  if (first) onHeader?.(first, section);
  const set = child(section, 'w:pgMar');
  if (!set || !child(section, 'w:pgSz')) return null;
  const mm = (side: string) => (Math.abs(Number(set.attrs[`w:${side}`] ?? 0)) * 25.4) / 1440;
  const asked = { top: mm('top'), right: mm('right'), bottom: mm('bottom'), left: mm('left') };
  if (Object.values(asked).some((value) => !Number.isFinite(value))) return null;
  const margins = { top: clampMargin(asked.top), right: clampMargin(asked.right), bottom: clampMargin(asked.bottom), left: clampMargin(asked.left) };
  const clamped = (Object.keys(asked) as (keyof typeof asked)[]).some((side) => Math.abs(asked[side] - margins[side]) > 0.1);
  const running = (kind: 'header' | 'footer') => {
    const path = reference(kind);
    return runningLine(path ? part(path) : undefined);
  };
  const header = running('header');
  const footer = running('footer');
  const fits = ({ text }: { text: string }) => Boolean(text) && text.length <= EXAM_PAPER_PAGE.running && !HEADER_WORDS.test(text);
  const numbers = footer.numbers ?? header.numbers;
  return {
    orientation: isTurned(section) ? 'landscape' : 'portrait', margins, clamped,
    ...(fits(header) ? { header: header.text } : {}), ...(fits(footer) ? { footer: footer.text } : {}), ...(numbers ? { numbers } : {}),
  };
}

/**
 * The border around the pages of the file's first section: a line of 2 pt or
 * more, or a pair with a thick one, is the paper's thick line; any other, its
 * usual one. Null when the file says nothing of it.
 */
function wordFrame(body: XmlNode): PageFrame | null {
  const section = pageSections(body)[0];
  const borders = section && child(section, 'w:pgBorders');
  if (!borders) return null;
  const drawn = elements(borders).filter(({ attrs }) => !/^(?:nil|none)$/u.test(attrs['w:val'] ?? 'nil'));
  // A line at the top or the foot alone is no frame.
  if (drawn.length < 3) return 'none';
  const thick = drawn.filter(({ attrs }) => /thick/iu.test(attrs['w:val']) || (/^(?:single|double|triple)$/u.test(attrs['w:val']) && Number(attrs['w:sz'] ?? 0) >= 16));
  return thick.length > drawn.length / 2 ? 'thick' : 'usual';
}

/** The least of the page, each way, a shape drawn around it takes. */
const PAGE_FRAME_SHARE = 0.85;
/** A border drawn as a shape around the page, in the header its pages repeat: null when there is none. Its weight counts as `wordFrame`'s does. */
function drawnFrame(header: XmlNode, section: XmlNode): PageFrame | null {
  const size = child(section, 'w:pgSz')?.attrs ?? {};
  const [across, down] = [Number(size['w:w']) || 11_906, Number(size['w:h']) || 16_838].map((twip) => (twip / 20) * POINT_MM);
  for (const anchor of all(header, 'wp:anchor')) {
    const shapes = all(anchor, 'wps:wsp');
    const properties = child(shapes[0], 'wps:spPr');
    const line = child(properties, 'a:ln');
    const extent = child(anchor, 'wp:extent')?.attrs ?? {};
    if (shapes.length !== 1 || !/^(?:rect|roundRect)$/u.test(child(properties, 'a:prstGeom')?.attrs.prst ?? '') || !line || child(line, 'a:noFill') || spoken(anchor).trim()) continue;
    if (Number(extent.cx) * EMU_MM < across * PAGE_FRAME_SHARE || Number(extent.cy) * EMU_MM < down * PAGE_FRAME_SHARE) continue;
    const { w, cmpd = 'sng' } = line.attrs;
    return /^thick/u.test(cmpd) || (cmpd === 'sng' && Number(w) >= 25_400) ? 'thick' : 'usual';
  }
  return null;
}

/**
 * What of Word's page the paper does not take: its fonts (the paper prints in
 * its own), a page on its side unless the teacher takes Word's page, some
 * pages turned and others not, columns, and lines at the top that look like
 * the school's header.
 */
function pageNotes(body: XmlNode, reader: DocumentReader): DocxNote[] {
  const notes: DocxNote[] = reader.answerKey() ? [{ kind: 'answerKey', near: '' }] : [];
  const sections = pageSections(body);
  const turned = sections.filter(isTurned).length;
  // Pages turned among others: where the first one unlike the file's first begins.
  if (turned && turned < sections.length) notes.push({ kind: 'pageMixed', near: reader.sectionWords[sections.findIndex((section) => isTurned(section) !== isTurned(sections[0]))] ?? '' });
  else if (turned) notes.push({ kind: 'pageLayout', near: '' });
  for (const font of [...reader.fonts].sort((a, b) => a.localeCompare(b))) {
    // The paper's own copy is written in the paper's own fonts.
    if (reader.paperCopy() && Object.values(FONTS).some((own) => own === font)) continue;
    if (!SYMBOL_FONT.test(font) && !writingFontOf(font)) notes.push({ kind: 'fonts', near: font });
  }
  let told = 0;
  for (const entry of reader.entries.slice(0, HEADER_ENTRIES)) {
    const lines = isParagraph(entry) ? [wordsOf(entry)] : entry.type === 'table' ? entry.rows.map((row) => row.join(' ')) : [];
    for (const line of lines) {
      if (told < 3 && HEADER_WORDS.test(line)) { notes.push({ kind: 'headerLike', near: excerpt(line) }); told += 1; }
    }
  }
  return notes;
}

/** The notes grouped by kind, in the order the import lists them, each with where it stands. */
export function groupDocxNotes(notes: readonly DocxNote[]) {
  return DOCX_NOTE_KINDS.flatMap((kind) => {
    const of = notes.filter((note) => note.kind === kind);
    return of.length ? [{ kind, count: of.length, near: [...new Set(of.map((note) => note.near))] }] : [];
  });
}
