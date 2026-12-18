import { strFromU8, unzipSync } from 'fflate';
import {
  EXAM_PAPER_LIMITS, freeCellLength, freeTextFits, type WritingLayout, type WritingRun, type WritingStyle,
} from '@sms/contracts';
import { appendWritingRun, type WritingFragment } from './writingFormat';
import { equationText, symbolCharacter } from './docxMath';
import { EXPONENT, joinMath, scriptCharacters } from './writingMath';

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
  'header', 'pageLayout', 'fonts', 'headerLike', 'tableAsText', 'tableFrame', 'mergedCells', 'nestedTable', 'cellLines',
  'picture', 'linkedPicture', 'pictureFormat', 'floatingPicture', 'inlinePicture', 'croppedPicture',
  'mathConverted', 'equation', 'equationPicture', 'chart', 'shapes', 'object', 'objectPicture', 'symbol',
  'textBox', 'pageBreak', 'footnote',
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
export type DocxNote = { kind: DocxNoteKind; near: string };

export type DocxAlign = 'left' | 'center' | 'right';
/**
 * What the file holds, in reading order. A table's columns are in Word's
 * order, `rightToLeft` when Word lays them out from the right. A picture names
 * one of the file's pictures (one placed twice is named twice), its width as
 * placed in millimetres and its width over its height as shown, when known.
 */
export type DocxItem =
  | { kind: 'text'; fragment: WritingFragment }
  | { kind: 'table'; rows: string[][]; align: DocxAlign[]; header: boolean; rightToLeft: boolean }
  | { kind: 'picture'; picture: number; width: number | null; ratio: number | null; align: DocxAlign; near: string };
/** A picture of the file, as stored: drawn and made small by the browser before it is placed. */
export type DocxPicture = { mediaType: string; bytes: Uint8Array };
export type DocxWriting = { items: DocxItem[]; pictures: DocxPicture[]; notes: DocxNote[] };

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
 * as they are, a letter's place not being the paper's to change.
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
  hidden?: boolean; rtl?: boolean;
  /** Raised or lowered, as Word sets a power or an index. */
  script?: 'superscript' | 'subscript';
  /** The font named for Latin text and for Arabic, when named (a theme's font is not). */
  font?: string; fontCs?: string;
};
type NumberRef = { id: string; level: number };
type ParaProps = { jc?: string; bidi?: boolean; line?: number; title?: boolean; num?: NumberRef; pageBreakBefore?: boolean };
type Style = { type: string; basedOn?: string; title: boolean; para: ParaProps; run: RunProps };

const defined = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

function runProps(rPr: XmlNode | undefined): RunProps {
  if (!rPr) return {};
  const size = Number(val(child(rPr, 'w:sz')));
  const sizeCs = Number(val(child(rPr, 'w:szCs')));
  return defined({
    bold: onOff(child(rPr, 'w:b')), boldCs: onOff(child(rPr, 'w:bCs')),
    italic: onOff(child(rPr, 'w:i')), italicCs: onOff(child(rPr, 'w:iCs')),
    underline: onOff(child(rPr, 'w:u')),
    size: size > 0 ? size : undefined, sizeCs: sizeCs > 0 ? sizeCs : undefined,
    hidden: onOff(child(rPr, 'w:vanish')) || onOff(child(rPr, 'w:specVanish')) || undefined,
    rtl: onOff(child(rPr, 'w:rtl')) || onOff(child(rPr, 'w:cs')) || undefined,
    script: ['superscript', 'subscript'].includes(val(child(rPr, 'w:vertAlign')) ?? '') ? val(child(rPr, 'w:vertAlign')) as 'superscript' | 'subscript' : undefined,
    font: child(rPr, 'w:rFonts')?.attrs['w:ascii'] || child(rPr, 'w:rFonts')?.attrs['w:hAnsi'] || undefined,
    fontCs: child(rPr, 'w:rFonts')?.attrs['w:cs'] || undefined,
  });
}

function paraProps(pPr: XmlNode | undefined): ParaProps {
  if (!pPr) return {};
  const spacing = child(pPr, 'w:spacing');
  const rule = spacing?.attrs['w:lineRule'];
  const line = Number(spacing?.attrs['w:line']);
  const numPr = child(pPr, 'w:numPr');
  const numId = val(child(numPr, 'w:numId'));
  return defined({
    jc: val(child(pPr, 'w:jc')),
    bidi: onOff(child(pPr, 'w:bidi')),
    line: line > 0 && (!rule || rule === 'auto') ? line / 240 : undefined,
    num: numId !== undefined ? { id: numId, level: Number(val(child(numPr, 'w:ilvl'))) || 0 } : undefined,
    pageBreakBefore: onOff(child(pPr, 'w:pageBreakBefore')),
  });
}

/** Word's own heading styles, in any interface language: « heading 1 », « Title », « Titre 1 », « عنوان 1 ». */
const HEADING_NAME = /^(heading\s*\d|title|subtitle|titre(\s*\d)?|sous-titre|título|titulo|subtítulo|عنوان(\s*\d)?)$/iu;

type Styles = {
  defaults: { run: RunProps; para: ParaProps };
  paragraphDefault?: string;
  byId: Map<string, Style>;
};

function readStyles(xml: string | undefined): Styles {
  const styles: Styles = { defaults: { run: {}, para: {} }, byId: new Map() };
  if (!xml) return styles;
  const root = parseXml(xml);
  const defaults = find(root, 'w:docDefaults');
  styles.defaults.run = runProps(find(child(defaults, 'w:rPrDefault') ?? { name: '', attrs: {}, children: [] }, 'w:rPr'));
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
      run: runProps(child(node, 'w:rPr')),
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

type Level = { format: string; text: string; start: number };
type Lists = Map<string, Map<number, Level>>;

function readLists(xml: string | undefined): Lists {
  const lists: Lists = new Map();
  if (!xml) return lists;
  const root = find(parseXml(xml), 'w:numbering');
  const abstract = new Map<string, Map<number, Level>>();
  const levelOf = (node: XmlNode): Level => ({
    format: val(child(node, 'w:numFmt')) ?? 'decimal',
    text: val(child(node, 'w:lvlText')) ?? '',
    start: Number(val(child(node, 'w:start')) ?? 1) || 0,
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

/** `math`: an equation converted, kept apart from the words beside it where they would change it. */
type Piece = { text: string; props: RunProps; math?: true };
type Marker = { bullet: true } | { label: string; value: number; plain: boolean };
type Paragraph = { type: 'paragraph'; pieces: Piece[]; layout: WritingLayout; marker?: Marker };
type TableItem = Extract<DocxItem, { kind: 'table' }>;
type PictureItem = Extract<DocxItem, { kind: 'picture' }>;
type Entry = Paragraph | (TableItem & { type: 'table' }) | (PictureItem & { type: 'picture' });
/** `at`: how many of its paragraph's pieces come before an inline picture; a floating one has none. */
type PendingPicture = Pick<PictureItem, 'picture' | 'width' | 'ratio'> & { at?: number };

/** Where a page break stands among a paragraph's pieces while it is read. */
const PAGE_BREAK = '\f';

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;
const LATIN_LETTER = /[A-Za-zÀ-ɏ]/gu;
const ARABIC_LETTERS = new RegExp(ARABIC.source, 'gu');

/** Arabic is drawn with Word's complex-script properties: its own bold, italic and size. */
function complexScript(text: string, props: RunProps) {
  if (props.rtl) return true;
  const arabic = text.match(ARABIC_LETTERS)?.length ?? 0;
  return arabic > 0 && arabic >= (text.match(LATIN_LETTER)?.length ?? 0);
}

function excerpt(text: string) {
  // Where something was left out, the excerpt shows « … ».
  const words = text.replace(DOCX_GAP_PATTERN, '…').replace(/\s+/gu, ' ').trim();
  return words.length > 48 ? `${words.slice(0, 47).trimEnd()}…` : words;
}

const isParagraph = (entry: Entry | undefined): entry is Paragraph => entry?.type === 'paragraph';
const wordsOf = (paragraph: Paragraph) => paragraph.pieces.map((piece) => piece.text).join('');
/** A paragraph's words as Word shows them, its list label first: what a table cell keeps. */
const shownWords = (paragraph: Paragraph) => {
  const marker = paragraph.marker;
  const label = !marker ? '' : 'bullet' in marker ? '• ' : `${marker.label} `;
  return label + wordsOf(paragraph);
};
const isBold = (piece: Piece) => Boolean(complexScript(piece.text, piece.props) ? piece.props.boldCs : piece.props.bold);
/** Where a paragraph's words stand: Word's « start » is the right of a right-to-left paragraph. */
const sideOf = (layout: WritingLayout): DocxAlign =>
  layout.align === 'center' || layout.align === 'left' || layout.align === 'right' ? layout.align : layout.direction === 'rtl' ? 'right' : 'left';

/** One English Metric Unit, Word's measure of a drawing, in millimetres; a point in millimetres. */
const EMU_MM = 1 / 36_000;
const POINT_MM = 25.4 / 72;

class DocumentReader {
  readonly entries: Entry[] = [];
  readonly notes: DocxNote[] = [];
  private counters = new Map<string, number[]>();
  private current: Paragraph | null = null;
  /** Text boxes and pictures met in the paragraph being read: they follow it. */
  private boxes: XmlNode[] = [];
  private pending: PendingPicture[] = [];
  /** Inside a field's instruction, which Word replaces with its result. */
  private inField = false;
  /** An equation on its own line was read in the paragraph: where Word places it. */
  private displayMath: 'left' | 'center' | 'right' | null = null;
  /** A page break read: the next paragraph with words begins a page; blank lines before it are left out. */
  private breakNext = false;
  /** The fonts the file's words are written in, by name. */
  readonly fonts = new Set<string>();

  /** `inCell`: reading a table's cell, which holds words only. */
  constructor(private styles: Styles, private lists: Lists, private pictures: PictureLookup, private inCell = false) {}

  /** The words of the last paragraph read. */
  private near() {
    const paragraph = this.entries.findLast((entry): entry is Paragraph => isParagraph(entry) && Boolean(wordsOf(entry).trim()));
    return excerpt(paragraph ? wordsOf(paragraph) : '');
  }

  /** Notes met in the paragraph being read: they are placed by its words once it is read, else by the paragraph before. */
  private open: DocxNote[] = [];

  private note(kind: DocxNoteKind, near?: string) {
    const note = { kind, near: near ?? '' };
    if (near === undefined && this.current) this.open.push(note);
    else if (near === undefined) note.near = this.near();
    this.notes.push(note);
  }

  body(node: XmlNode) {
    for (const item of elements(node)) this.block(item);
  }

  private block(node: XmlNode) {
    switch (node.name) {
      case 'w:p': this.paragraph(node); break;
      case 'w:tbl': this.table(node); break;
      case 'w:sdt': this.body(child(node, 'w:sdtContent') ?? node); break;
      case 'w:customXml': case 'w:ins': case 'w:smartTag': this.body(node); break;
      case 'mc:AlternateContent': this.body(child(node, 'mc:Choice') ?? node); break;
      case 'm:oMathPara': this.note('equation'); break;
      case 'w:altChunk': this.note('object'); break;
    }
  }

  // ---- tables ------------------------------------------------------------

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

  /** A cell's words, a paragraph or a soft break to a line, and whether they are all bold and where they stand. */
  private readCell(cell: XmlNode) {
    const inner = new DocumentReader(this.styles, this.lists, this.pictures, true);
    inner.body(cell);
    this.notes.push(...inner.notes);
    for (const font of inner.fonts) this.fonts.add(font);
    const paragraphs = inner.entries.filter(isParagraph);
    const lines = paragraphs.flatMap((paragraph) => shownWords(paragraph).replace(/\t/gu, ' ').split('\n'))
      .map((line) => line.replace(/[  ]+/gu, ' ').trim()).filter(Boolean);
    const written = paragraphs.filter((paragraph) => wordsOf(paragraph).trim());
    const bold = written.length > 0 && written.every((paragraph) => paragraph.layout.title
      || paragraph.pieces.every((piece) => !piece.text.trim() || isBold(piece)));
    return { lines, bold, align: written[0] ? sideOf(written[0].layout) : undefined };
  }

  private table(node: XmlNode) {
    this.breakHere();
    const noted = this.notes.length;
    const rows = this.rowsOf(node);
    const firstCells = rows[0] ? this.cellsOf(rows[0]) : [];
    // A table of one cell frames its words (a box around an instruction): they are read as they are, formatting and pictures kept.
    if (rows.length === 1 && firstCells.length === 1 && !this.inCell) {
      const start = this.entries.length;
      this.body(firstCells[0]);
      const first = this.entries.slice(start).find((entry): entry is Paragraph => isParagraph(entry) && Boolean(wordsOf(entry).trim()));
      this.note('tableFrame', excerpt(first ? wordsOf(first) : ''));
      return;
    }

    type Cell = { lines: string[]; bold: boolean; align?: DocxAlign };
    const blank: Cell = { lines: [], bold: false };
    let merged = false;
    let header = false;
    const grid: Cell[][] = rows.map((row, index) => {
      const trPr = child(row, 'w:trPr');
      if (index === 0 && onOff(child(trPr, 'w:tblHeader'))) header = true;
      const before = Number(val(child(trPr, 'w:gridBefore'))) || 0;
      const after = Number(val(child(trPr, 'w:gridAfter'))) || 0;
      const cells: Cell[] = Array.from({ length: before }, () => blank);
      for (const tc of this.cellsOf(row)) {
        const tcPr = child(tc, 'w:tcPr');
        const span = Math.max(1, Math.min(64, Number(val(child(tcPr, 'w:gridSpan'))) || 1));
        const vMerge = child(tcPr, 'w:vMerge');
        // A cell merged with the one above holds nothing of its own: the words stay in the first.
        const below = Boolean(vMerge) && (val(vMerge) ?? 'continue') !== 'restart';
        const read = this.readCell(tc);
        if (below || span > 1) merged = true;
        cells.push(below ? blank : read, ...Array.from({ length: span - 1 }, () => blank));
      }
      cells.push(...Array.from({ length: after }, () => blank));
      return cells;
    });
    const width = Math.max(0, ...grid.map((cells) => cells.length));
    for (const cells of grid) while (cells.length < width) cells.push(blank);
    const near = excerpt(grid[0]?.map((cell) => cell.lines.join(' ')).filter(Boolean).join(' | ') ?? '');
    // What a cell left out with no words of its own beside it is placed by the table.
    for (const note of this.notes.slice(noted)) if (!note.near) note.near = near;

    // A table inside a cell: its rows become the cell's lines.
    if (this.inCell) {
      for (const cells of grid) {
        const text = cells.map((cell) => cell.lines.join(' ')).filter(Boolean).join(' ');
        if (text) this.entries.push({ type: 'paragraph', pieces: [{ text, props: {} }], layout: {} });
      }
      this.note('nestedTable', near);
      return;
    }
    if (!width || !grid.length) return;

    let joined = false;
    const values = grid.map((cells) => cells.map((cell) => {
      if (cell.lines.length <= 4) return cell.lines.join('\n');
      joined = true;
      return cell.lines.join(' ');
    }));
    const fits = width <= EXAM_PAPER_LIMITS.freeTableColumns && values.length <= EXAM_PAPER_LIMITS.freeTableRows
      && values.every((cells) => cells.every((value) => value.length <= freeCellLength(width) && !/[\r\u0000\u2028\u2029]/u.test(value)));
    if (!fits) {
      // Too wide, too long or too wordy for the paper's table: a row to a line, its cells apart by a tab, as Word copies one.
      for (const cells of values) {
        const line = cells.map((value) => value.replace(/\n/gu, ' ')).join('\t');
        if (line.trim()) this.entries.push({ type: 'paragraph', pieces: [{ text: line, props: {} }], layout: {} });
      }
      this.note('tableAsText', near);
      return;
    }

    const firstRow = grid[0];
    if (!header && grid.length > 1) header = firstRow.some((cell) => cell.lines.length > 0) && firstRow.every((cell) => !cell.lines.length || cell.bold);
    // Each column's alignment: the one most of its cells have, the header row's when the body says nothing.
    const align = Array.from({ length: width }, (_, column): DocxAlign => {
      const counts = new Map<DocxAlign, number>();
      for (const cells of grid.slice(header ? 1 : 0)) {
        const cell = cells[column];
        if (cell.lines.length && cell.align) counts.set(cell.align, (counts.get(cell.align) ?? 0) + 1);
      }
      const best = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
      return best ?? (header ? firstRow[column].align : undefined) ?? 'center';
    });
    this.entries.push({
      type: 'table', kind: 'table', rows: values, align, header,
      rightToLeft: onOff(child(child(node, 'w:tblPr'), 'w:bidiVisual')) === true,
    });
    if (merged) this.note('mergedCells', near);
    if (joined) this.note('cellLines', near);
  }

  // ---- paragraphs --------------------------------------------------------

  private paragraph(node: XmlNode) {
    const pPr = child(node, 'w:pPr');
    const direct = paraProps(pPr);
    const styleId = val(child(pPr, 'w:pStyle')) ?? this.styles.paragraphDefault;
    const chain = styleChain(this.styles, styleId);
    const para: ParaProps = Object.assign({}, this.styles.defaults.para, ...chain.map((style) => style.para), direct);
    const runBase: RunProps = Object.assign({}, this.styles.defaults.run, ...chain.map((style) => style.run));
    const outline = Number(val(child(pPr, 'w:outlineLvl')));
    const title = chain.some((style) => style.title) || (Number.isInteger(outline) && outline >= 0 && outline < 9);

    const layout: WritingLayout = {};
    if (title) layout.title = true;
    if (para.bidi) layout.direction = 'rtl';
    // Word's « left » and « right » are a right-to-left paragraph's start and end.
    const jc = para.jc;
    if (jc === 'center') layout.align = 'center';
    else if (jc === 'both' || jc === 'distribute' || jc?.endsWith('Kashida')) layout.align = 'justify';
    else if (jc === 'right' || jc === 'end') layout.align = para.bidi ? 'left' : 'right';
    else if ((jc === 'left' || jc === 'start') && para.bidi === false) layout.align = 'left';
    if (para.line !== undefined) {
      if (para.line >= 1.8) layout.spacing = 'airy';
      else if (para.line >= 1.4) layout.spacing = 'normal';
      else if (para.line <= 1.05) layout.spacing = 'compact';
    }

    const paragraph: Paragraph = { type: 'paragraph', pieces: [], layout };
    const hiddenMark = runProps(child(pPr, 'w:rPr')).hidden;
    this.current = paragraph;
    this.boxes = [];
    this.pending = [];
    this.open = [];
    this.inField = false;
    this.displayMath = null;
    this.inline(node, runBase);
    // An equation on its own line is centred, as Word shows it, where the paragraph sets no alignment of its own.
    if (this.displayMath === 'center' && !layout.align && para.jc === undefined) layout.align = 'center';
    this.current = null;
    const pictures = this.pending;
    this.pending = [];

    // An equation beside words or another equation keeps its meaning: « 2 » then the equation « 1/3 » is not 21/3.
    paragraph.pieces.forEach((piece, index) => {
      if (!piece.math) return;
      const before = paragraph.pieces.slice(0, index).map((item) => item.text).join('');
      if (joinMath(before, piece.text) !== before + piece.text) piece.text = ' ' + piece.text;
      const next = paragraph.pieces[index + 1];
      if (next && !next.math && next.text !== PAGE_BREAK && joinMath(before + piece.text, next.text) !== before + piece.text + next.text) next.text = ' ' + next.text;
    });
    // Word's page breaks cut the paragraph: what follows each begins a page. A picture among the words cuts it too,
    // standing between them as in Word, on its own line (told); one at the end, or floating, comes after the words.
    type Part = { pieces: Piece[]; pageBreak: boolean } | { picture: PendingPicture };
    const parts: Part[] = [];
    let chunk: { pieces: Piece[]; pageBreak: boolean } = { pieces: [], pageBreak: false };
    const later: PendingPicture[] = [];
    const wordsAfter = (from: number) => {
      for (const piece of paragraph.pieces.slice(from)) {
        if (piece.text === PAGE_BREAK) return false;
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
      if (piece.text !== PAGE_BREAK) { chunk.pieces.push(piece); return; }
      parts.push(chunk);
      chunk = { pieces: [], pageBreak: true };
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
    if (marker) paragraph.marker = marker;
    if (para.pageBreakBefore && !this.inCell && !hidden) this.breakNext = true;
    // A paragraph Word hides (its mark and all its words) is not shown; one holding pictures alone is where they stand;
    // one that only ends where a page break is, neither. Its number goes to its first words.
    const near = excerpt(text);
    const hasWords = (part: Part) => 'pieces' in part && part.pieces.some((piece) => piece.text.trim());
    const lead = Math.max(0, parts.findIndex(hasWords));
    const picture = (item: PendingPicture) => {
      const { at: _at, ...shown } = item;
      this.breakHere();
      this.entries.push({ type: 'picture', kind: 'picture', ...shown, align: sideOf(layout), near });
    };
    parts.forEach((part, index) => {
      if (!('pieces' in part)) { picture(part.picture); return; }
      if (part.pageBreak) this.breakNext = true;
      if (hidden) return;
      if (index === lead) {
        paragraph.pieces = part.pieces;
        if (hasWords(part) || marker || (!pictures.length && parts.length === 1)) this.add(paragraph);
      } else if (hasWords(part)) {
        this.add({ type: 'paragraph', pieces: part.pieces, layout: { ...layout } });
      }
    });
    // A picture at the end of its words, or floating, comes after them, placed as its paragraph is.
    later.forEach(picture);
    this.flushBoxes();
  }

  /** A paragraph read: after a page break, the first with words begins the page, blank lines before it left out. */
  private add(paragraph: Paragraph) {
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

  private flushBoxes() {
    const boxes = this.boxes;
    this.boxes = [];
    for (const box of boxes) {
      this.note('textBox');
      this.body(box);
    }
  }

  private number(ref: NumberRef): Marker | undefined {
    const levels = this.lists.get(ref.id);
    const level = levels?.get(ref.level);
    if (!levels || !level) return undefined;
    if (level.format === 'bullet') return { bullet: true };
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
    return { label, value: counts[ref.level], plain: level.format === 'decimal' && level.text === `%${ref.level + 1}.` };
  }

  private inline(node: XmlNode, base: RunProps) {
    for (const item of elements(node)) {
      switch (item.name) {
        case 'w:r': this.run(item, base); break;
        case 'w:hyperlink': case 'w:smartTag': case 'w:customXml': case 'w:ins': case 'w:fldSimple': case 'w:bdo': case 'w:dir': case 'w:moveTo':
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
        // Deleted words (tracked changes) and the paragraph's own properties are not text.
      }
    }
  }

  /** A Word equation, written as the paper's maths where it can be, else a gap told where it stands. */
  private equation(node: XmlNode, base: RunProps) {
    const text = equationText(node);
    if (text === null) { this.gap('equation'); return; }
    this.current?.pieces.push({ text, props: base, math: true });
    this.note('mathConverted');
  }

  /** Something the paper cannot draw: told, and marked where it stands. */
  private gap(kind: DocxGap) {
    this.note(kind);
    this.current?.pieces.push({ text: DOCX_GAPS[kind], props: {} });
  }

  private run(node: XmlNode, base: RunProps) {
    const rPr = child(node, 'w:rPr');
    const characterStyle = styleChain(this.styles, val(child(rPr, 'w:rStyle')));
    const props: RunProps = Object.assign({}, base, ...characterStyle.map((style) => style.run), runProps(rPr));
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
          } else add('\n');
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
        case 'w:drawing': case 'w:pict': case 'w:object': this.drawing(item, props); break;
        case 'mc:AlternateContent': this.run({ ...node, children: elements(child(item, 'mc:Choice') ?? item) }, base); break;
      }
    }
  }

  /** A picture, a chart or a shape: a picture follows its paragraph, a text box's words too, the rest is told. */
  private drawing(node: XmlNode, props: RunProps = {}) {
    const boxes: XmlNode[] = [];
    const walk = (item: XmlNode) => {
      for (const inner of elements(item)) {
        if (inner.name === 'w:txbxContent') boxes.push(inner);
        else if (inner.name !== 'mc:Fallback') walk(inner);
      }
    };
    walk(node);
    if (boxes.length) {
      // An empty box (a square to write or tick in) has no words to keep: it is told where it stood, not left as blank lines.
      const filled = boxes.filter((box) => all(box, 'w:t').some((text) => text.children.some((part) => typeof part === 'string' && part.trim()))
        || find(box, 'w:drawing') || find(box, 'w:pict') || find(box, 'w:object'));
      this.boxes.push(...filled);
      if (filled.length < boxes.length) this.gap('shapes');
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
      const found = id && !this.inCell ? this.pictures(id) : null;
      if (typeof found !== 'number') { this.gap(equation ? 'equation' : 'object'); return; }
      this.note(equation ? 'equationPicture' : 'objectPicture');
    } else if (find(node, 'wps:wsp') || find(node, 'wpc:wpc') || count(node, 'a:blip') > 1
      || (!vml && ['v:shape', 'v:line', 'v:group', 'v:rect', 'v:oval', 'v:roundrect', 'v:polyline', 'v:arc', 'v:curve'].some((name) => find(node, name)))) {
      // Shapes drawn in Word (lines, arrows, a figure built of them) have no picture to stand in.
      this.gap('shapes');
      return;
    } else if (!blip && !vml) { this.gap('object'); return; }
    if (this.inCell) { this.note('picture'); return; }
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
    // A picture cut in Word comes whole: its shape is then the picture's own.
    const crop = find(node, 'a:srcRect');
    if (crop && ['l', 't', 'r', 'b'].some((side) => Number(crop.attrs[side]) > 0)) { this.note('croppedPicture'); ratio = null; }
    const floating = Boolean(find(node, 'wp:anchor')) || /position\s*:\s*absolute/iu.test(shapeStyle);
    if (floating) this.note('floatingPicture');
    this.pending.push({ picture: found, width, ratio, ...(floating || !this.current ? {} : { at: this.current.pieces.length }) });
  }
}

// ---------------------------------------------------------------------------
// From entries to what the paper holds.
// ---------------------------------------------------------------------------

/** A size as the paper names it, from its ratio to the document's usual size. */
function sizeClass(ratio: number): WritingStyle['size'] {
  if (ratio < 0.86) return 'small';
  if (ratio <= 1.12) return undefined;
  if (ratio <= 1.3) return 'large';
  if (ratio <= 1.55) return 'xlarge';
  return 'xxlarge';
}

function toItems(entries: readonly Entry[]): DocxItem[] {
  // The document's usual size, for each script: Word sizes Arabic apart (14 pt beside 12 pt French reads
  // the same), and so does the paper. Each piece is measured against its own script's.
  const sizes = { cs: new Map<number, number>(), latin: new Map<number, number>() };
  const script = (piece: Piece) => (complexScript(piece.text, piece.props) ? 'cs' : 'latin');
  const sizeOf = (piece: Piece) => (script(piece) === 'cs' ? piece.props.sizeCs ?? piece.props.size : piece.props.size) ?? 22;
  for (const entry of entries) {
    if (!isParagraph(entry)) continue;
    for (const piece of entry.pieces) {
      const of = sizes[script(piece)];
      of.set(sizeOf(piece), (of.get(sizeOf(piece)) ?? 0) + piece.text.trim().length);
    }
  }
  const mostUsed = (of: Map<number, number>) => [...of].filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
  const usualLatin = mostUsed(sizes.latin);
  const usualCs = mostUsed(sizes.cs);
  const usual = (piece: Piece) => (script(piece) === 'cs' ? usualCs ?? usualLatin : usualLatin ?? usualCs) ?? 22;

  const items: DocxItem[] = [];
  // The number the paper gives the next numbered paragraph: its lists go on counting past a table or a picture, as Word's do.
  let counted = 0;
  // A line holding a page break is not blank: the page begins there.
  const blank = (paragraph: Paragraph) => !paragraph.marker && !paragraph.layout.pageBreak && !paragraph.pieces.some((piece) => piece.text.trim());

  const text = (group: Paragraph[]) => {
    // Blank lines at a text's edges are left out: a table or a picture takes their place, as on the paper.
    let first = 0;
    let last = group.length;
    while (first < last && blank(group[first])) first++;
    while (last > first && blank(group[last - 1])) last--;
    const paragraphs = group.slice(first, last);
    if (!paragraphs.length) return;
    const texts: string[] = [];
    const runs: WritingRun[] = [];
    const layout: NonNullable<WritingFragment['layout']> = [];
    let offset = 0;
    for (const paragraph of paragraphs) {
      const props: WritingLayout = { ...paragraph.layout };
      let prefix = '';
      const marker = paragraph.marker;
      if (marker && 'bullet' in marker) props.list = 'bullet';
      else if (marker && 'label' in marker) {
        // The paper numbers « 1. », « 2. » after one another itself; any other label is written as Word shows it.
        if (marker.plain && marker.value === counted + 1) props.list = 'number';
        else prefix = `${marker.label} `;
      }
      counted = props.list === 'number' ? counted + 1 : 0;

      let value = prefix;
      for (const piece of paragraph.pieces) {
        const style: WritingStyle = props.title ? {} : defined({
          bold: isBold(piece) ? true as const : undefined,
          italic: (complexScript(piece.text, piece.props) ? piece.props.italicCs : piece.props.italic) ? true as const : undefined,
          underline: piece.props.underline ? true as const : undefined,
          size: sizeClass(sizeOf(piece) / usual(piece)),
        });
        // A heading keeps its underline: the paper draws it bold and large already.
        if (props.title && piece.props.underline) style.underline = true;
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
    items.push({ kind: 'text', fragment });
  };

  let group: Paragraph[] = [];
  for (const entry of entries) {
    if (isParagraph(entry)) { group.push(entry); continue; }
    text(group);
    group = [];
    if (entry.type === 'table') {
      const { type: _type, ...table } = entry;
      items.push(table);
    } else {
      const { type: _type, ...picture } = entry;
      items.push(picture);
    }
  }
  text(group);
  return items;
}

// ---------------------------------------------------------------------------
// The file.
// ---------------------------------------------------------------------------

const PARTS = new Set(['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels']);
const HEADER = /^word\/header\d*\.xml$/u;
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
    const size = bytes ? pictureSize(bytes) : null;
    const tooLarge = size !== null && (size.width > DOCX_LIMITS.pictureSide || size.height > DOCX_LIMITS.pictureSide
      || size.width * size.height > DOCX_LIMITS.picturePixels);
    const result = !mediaType ? 'pictureFormat' : !bytes || tooLarge ? 'picture' : pictures.push({ mediaType, bytes }) - 1;
    numbers.set(found.target, result);
    return result;
  };
  return { pictures, lookup };
}

/** The file as the import reads it, or refused with why; reads nothing but the parts it needs. */
export function readDocxWriting(bytes: Uint8Array): DocxWriting {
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
        const wanted = PARTS.has(file.name) || HEADER.test(file.name);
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
  const result = docxWritingFrom(document, text('word/styles.xml'), text('word/numbering.xml'), lookup);
  // The paper's own header (the school, the exam) stays: a Word page header is told, not imported.
  const headers = Object.keys(files).filter((name) => HEADER.test(name)).map(text);
  if (headers.some((xml) => xml && /<w:t\b[^>]*>[^<]*\S/u.test(xml))) result.notes.unshift({ kind: 'header', near: '' });
  return { ...result, pictures };
}

/**
 * document.xml, with its styles, lists and pictures, read as what the paper
 * holds; refused when it holds nothing to import, or more words or table
 * cells than a paper holds. Pictures are counted where they are placed.
 */
export function docxWritingFrom(document: string, styles?: string, numbering?: string, pictures: PictureLookup = () => 'picture'): DocxWriting {
  const reader = new DocumentReader(readStyles(styles), readLists(numbering), pictures);
  const body = find(parseXml(document), 'w:body');
  if (!body) throw new DocxRefused('notDocx');
  reader.body(body);
  const layoutNotes = pageNotes(body, reader);
  const items = toItems(reader.entries);
  const written = items.some((item) => item.kind !== 'text' || item.fragment.paragraphs.some((paragraph) => paragraph.trim()));
  if (!written) throw new DocxRefused('empty');
  const blocks: Parameters<typeof freeTextFits>[0][number][] = items.flatMap((item): Parameters<typeof freeTextFits>[0][number][] => item.kind === 'text' ? [{ kind: 'text' as const, ...item.fragment }]
    : item.kind === 'table' ? [{ kind: 'table' as const, rows: item.rows, align: item.align }] : []);
  if (!freeTextFits(blocks)) throw new DocxRefused('tooLong');
  return { items, pictures: [], notes: [...layoutNotes, ...reader.notes] };
}

/** Fonts whose letters draw pictures (ticks, boxes, arrows, hands), not the letters stored. */
const PICTURE_FONT = /^(wingdings.*|webdings|marlett|zapf ?dingbats|mt extra|bookshelf symbol.*|ms outlook|segoe mdl2 assets)$/iu;

/** Fonts that only draw symbols: what they write is told as symbols already. */
const SYMBOL_FONT = /^(symbol|wingdings.*|webdings|marlett|mt extra)$/iu;
/**
 * The words that open a school's paper (the kingdom, the ministry, the
 * academy, the pupil's name and class), which the paper's own header prints.
 */
export const HEADER_WORDS = /(المملكة المغربية|وزارة التربية|الأكاديمية الجهوية|المديرية الإقليمية|السنة الدراسية|ال[اإ]سم\s*(الكامل|و\s*النسب)?\s*:|اسم التلميذ(?: ونسبه)?\s*:|رقم الامتحان\s*:|النسب\s*:|القسم\s*:|المستوى\s*:|royaume du maroc|minist[eè]re de l|acad[ée]mie r[ée]gionale|direction provinciale|ann[ée]e scolaire|\bnom\s*(et pr[ée]nom)?\s*:|\bpr[ée]nom\s*:|\bclasse\s*:|\bniveau\s*:)/iu;
/** How far into the file such words are looked for: the top of its first page. */
const HEADER_ENTRIES = 12;

/**
 * What of Word's page the paper does not take: its fonts (the paper prints in
 * its own), a page turned or in columns (the paper is A4 portrait, one
 * column), and lines at the top that look like the school's header.
 */
function pageNotes(body: XmlNode, reader: DocumentReader): DocxNote[] {
  const notes: DocxNote[] = [];
  const sections: XmlNode[] = [];
  const walk = (node: XmlNode) => {
    for (const item of elements(node)) {
      if (item.name === 'w:sectPr') sections.push(item);
      else walk(item);
    }
  };
  walk(body);
  const turned = sections.some((section) => {
    const size = child(section, 'w:pgSz');
    const width = Number(size?.attrs['w:w']);
    const height = Number(size?.attrs['w:h']);
    return size?.attrs['w:orient'] === 'landscape' || (width > 0 && height > 0 && width > height);
  });
  const columns = sections.some((section) => Number(child(section, 'w:cols')?.attrs['w:num']) > 1);
  if (turned || columns) notes.push({ kind: 'pageLayout', near: '' });
  for (const font of [...reader.fonts].sort((a, b) => a.localeCompare(b))) {
    if (!SYMBOL_FONT.test(font)) notes.push({ kind: 'fonts', near: font });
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
