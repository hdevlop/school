import { EXAM_PAPER_LIMITS, FREE_IMAGE_MM, WRITING_LIMITS, type WritingLayout, type WritingRun, type WritingStyle } from '@sms/contracts';
import type { DocxAlign, DocxCellPicture, DocxItem, DocxWriting } from './docxWriting';
import type { TableContent, TablePaste } from './freeTable';
import { pastedPictures, type PastedPicture } from './wordPictures';
import { readCopiedWriting } from './writingCopy';
import { INDENT_MM, pastedColor, pastedHighlight } from './writingColors';
import { writingFontOf } from './writingFonts';
import { ownCellLayout, withCellWriting } from './tableWriting';
import { appendWritingRun, freeValue, sliceWriting, type WritingFragment } from './writingFormat';

export type PasteWarning = 'pasteTable' | 'pasteObjects' | 'pastePartial' | 'pasteMenu' | 'pasteSimplified' | 'pasteTextOnly';
/** `word`: a text with pictures, its words, tables and pictures in order, placed as a Word file's are; `content` is then its words alone. */
export type PasteResult = { content: WritingFragment | string; grid?: TablePaste; word?: DocxWriting; warning?: PasteWarning };

export const plainWriting = (text: string) => text.replace(/\r\n?|\u2029/g, '\n').replace(/\v/g, '\u2028');

/**
 * A picture copied on its own (a screenshot, a browser's \u00ab Copier l'image \u00bb, a
 * picture copied in Word): its file, or a PNG, JPEG or WebP embedded in the
 * HTML. Null when the clipboard has text to read: the picture is then one of
 * that text (Excel's cells drawn), not what was copied. Word's pictures among
 * text are read by readWritingPaste.
 */
export function pastedPicture(data: DataTransfer): Blob | null {
  if (data.getData('text/plain').trim()) return null;
  const file = Array.from(data.files).find((item) => item.type.startsWith('image/'));
  if (file) return file;
  const embedded = /<img\b[^>]*?\bsrc\s*=\s*["']?data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)/i.exec(data.getData('text/html'));
  if (!embedded) return null;
  try {
    const bytes = Uint8Array.from(atob(embedded[2].replace(/\s/g, '')), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: embedded[1].toLowerCase() });
  } catch {
    return null;
  }
}

/**
 * The clipboard read by the page itself, for a paste chosen in a menu. The
 * browser then gives the words, their HTML and a picture copied alone, not
 * the RTF Word's pictures among words are in.
 */
export async function readClipboard(): Promise<DataTransfer> {
  // `unsanitized` is newer than the browser types this project is checked with.
  const clipboard = navigator.clipboard as Clipboard & { read(options?: { unsanitized: string[] }): Promise<ClipboardItems> };
  // As copied where the browser allows it: cleaned, Word's lists and the trace of its pictures are gone.
  const items = await clipboard.read({ unsanitized: ['text/html'] }).catch(() => clipboard.read());
  const data = new DataTransfer();
  for (const item of items) {
    for (const type of item.types) {
      if (type.startsWith('image/')) data.items.add(new File([await item.getType(type)], 'picture', { type }));
      else if (type === 'text/plain' || type === 'text/html') data.setData(type, await (await item.getType(type)).text());
    }
  }
  return data;
}

const blocks = /^(p|div|section|article|blockquote|pre|h[1-6]|li|ol|ul|tr|figure|figcaption|address|header|footer|center)$/;
const skip = /^(v:shapetype|script|style|link|meta|title|base|head|xml|template|noscript|source|track|param|input|button|select|textarea)$/;
const objects = /^(img|picture|svg|canvas|video|audio|object|embed|iframe|math|v:.*|o:oleobject|m:omath)$/;

const firstFont = (family: string) => family.split(',')[0].replace(/["']/gu, '').trim();

/**
 * The fonts a Word document writes in by default, Latin and Arabic. Word puts
 * them on some lines by name (the last one, copied in part), where they are no
 * more the teacher's choice than on the lines without.
 */
function usualFonts(html: string): string[] {
  const normal = /p\.MsoNormal[^{]*\{([^}]*)\}/iu.exec(html)?.[1] ?? '';
  return [...normal.matchAll(/(?:^|[\s;])(?:mso-bidi-)?font-family\s*:\s*([^;]+)/giu)].map((found) => firstFont(found[1]).toLowerCase());
}

/** `usual`: an office editor's words, whose fonts and sizes were chosen except its usual fonts; null for a web page's, which are the page's own. */
function emphasis(el: HTMLElement, parent: WritingStyle, usual: string[] | null): WritingStyle {
  const style = { ...parent };
  const { fontWeight, fontStyle, textDecorationLine, fontSize, fontFamily, color, backgroundColor } = el.style;
  if (/^(b|strong)$/.test(el.localName)) style.bold = true;
  if (/^(i|em)$/.test(el.localName)) style.italic = true;
  if (el.localName === 'u') style.underline = true;
  if (fontWeight) style.bold = fontWeight === 'bold' || Number(fontWeight) >= 600 ? true : undefined;
  if (fontStyle) style.italic = /italic|oblique/.test(fontStyle) ? true : undefined;
  if (textDecorationLine) style.underline = textDecorationLine.includes('underline') ? true : undefined;
  if (/^\d+(\.\d+)?(px|pt)$/.test(fontSize)) {
    const pt = parseFloat(fontSize) * (fontSize.endsWith('px') ? 0.75 : 1);
    const plain = pt >= 10 && pt < 13;
    if (usual) {
      style.size = undefined;
      style.pt = plain ? undefined : Math.min(WRITING_LIMITS.pt.max, Math.max(WRITING_LIMITS.pt.min, Math.round(pt * 2) / 2));
    } else style.size = plain ? undefined : pt < 10 ? 'small' : pt < 15 ? 'large' : pt < 17 ? 'xlarge' : 'xxlarge';
  }
  if (color) style.color = pastedColor(color) ?? undefined;
  if (backgroundColor) style.highlight = pastedHighlight(backgroundColor) ?? undefined;
  if (el.localName === 'mark' && !backgroundColor) style.highlight = 'yellow';
  if (usual && fontFamily) style.font = usual.includes(firstFont(fontFamily).toLowerCase()) ? undefined : writingFontOf(firstFont(fontFamily));
  return style;
}

function paragraph(el: HTMLElement, parent: WritingLayout, fromWord: boolean): WritingLayout {
  const props = { ...parent };
  const dir = el.style.direction || el.dir;
  if (dir === 'ltr' || dir === 'rtl') props.direction = dir;
  const align = el.style.textAlign || el.getAttribute('align')?.toLowerCase();
  if (align === 'left' || align === 'center' || align === 'right' || align === 'justify') props.align = align;
  if (el.localName === 'center') props.align = 'center';
  if (/^h[1-6]$/.test(el.localName) || /\bMso(Title|Heading\d+)\b/i.test(el.className)) props.title = true;
  if (fromWord && el.localName === 'p' && !/mso-list/iu.test(el.getAttribute('style') ?? '')) {
    const side = /^([\d.]+)(pt|cm|in)$/u.exec(props.direction === 'rtl' ? el.style.marginRight : el.style.marginLeft);
    const steps = side ? Math.round((Number(side[1]) * { pt: 25.4 / 72, cm: 10, in: 25.4 }[side[2] as 'pt']) / INDENT_MM) : 0;
    if (steps > 0) props.indent = Math.min(WRITING_LIMITS.indent, steps);
  }
  const height = el.style.lineHeight;
  if (/^\d+(\.\d+)?%?$/.test(height)) {
    const ratio = parseFloat(height) / (height.endsWith('%') ? 100 : 1);
    props.spacing = ratio >= 1.8 ? 'airy' : ratio >= 1.4 ? 'normal' : 'compact';
  }
  return props;
}

type Row = { text: string; runs: WritingRun[]; props: WritingLayout; marker?: string; wordList?: boolean };
type List = { bullet: boolean; next: number; step: number };

/** Read only text and supported properties. Template contents belong to an inert
 * document. No pasted node, stylesheet, URL or HTML is mounted in the editor. */
export function readWritingPaste(data: DataTransfer, plainOnly = false): PasteResult {
  const plain = plainWriting(data.getData('text/plain'));
  const html = data.getData('text/html');
  if (plainOnly && plain) return { content: plain };
  let hasObjects = data.files.length > 0;
  if (!html) return { content: plain, warning: hasObjects ? 'pasteObjects' : undefined };
  if (html.length > 4_000_000) return { content: plain, warning: 'pasteTextOnly' };

  const template = document.implementation.createHTMLDocument('').createElement('template');
  template.innerHTML = html;
  const copied = plainOnly ? null : readCopiedWriting(template.content, plain);
  if (copied) return { content: copied };
  const fromWord = /schemas-microsoft-com:office|\bclass="?Mso/iu.test(html);
  const usual = fromWord ? usualFonts(html) : null;
  const readable = plainOnly ? null : pastedPictures(template.content, html, data.getData('text/rtf'), FREE_IMAGE_MM.width);
  const pictures: { start: number; picture: PastedPicture; align: DocxAlign }[] = [];
  // Pictures in a table's cells: in the cells of one read as a table (`below` the words before them), else after it.
  const inCells: (Omit<(typeof pictures)[number], 'start'> & { below: boolean })[] = [];
  let tableDepth = 0;
  const rows: Row[] = [];
  let current: Row | undefined;
  const tables: PastedTable[] = [];
  /** Where the cell being read began among the rows. */
  let cellStart = 0;
  let unsupportedTable = false;
  let space = false;
  // The style of the text a pending space came from: Word writes "par <u>ordre</u>",
  // and the space before "ordre" is not underlined.
  let spaceStyle: WritingStyle = {};
  let simplified = false;
  let tooDeep = false;
  function row(props: WritingLayout) {
    if (!current) {
      current = { text: '', runs: [], props: { ...props } };
      rows.push(current);
    }
    return current;
  }
  function flush() { current = undefined; space = false; }
  function put(text: string, props: WritingLayout, style: WritingStyle) {
    const line = row(props);
    const start = line.text.length;
    line.text += text;
    appendWritingRun(line.runs, start, line.text.length, style);
  }
  function add(text: string, props: WritingLayout, style: WritingStyle, preserve: boolean) {
    if (preserve) {
      if (text) put(text, props, style);
      return;
    }
    text = text.replace(/[ \r\n\t\f]+/g, ' ');
    const lead = text.startsWith(' ');
    const trail = text.length > 1 && text.endsWith(' ');
    text = text.slice(lead ? 1 : 0, trail ? -1 : undefined);
    if (!text) {
      if (lead && !space) { space = true; spaceStyle = style; }
      return;
    }
    const lineStart = !current?.text || current.text.endsWith('\n');
    if ((space || lead) && !lineStart) put(' ', props, space ? spaceStyle : style);
    put(text, props, style);
    space = trail;
    spaceStyle = style;
  }
  function picture(found: PastedPicture, props: WritingLayout) {
    const align = found.beside ?? (props.align === 'left' || props.align === 'center' || props.align === 'right' ? props.align
      : props.direction === 'rtl' ? 'right' : 'left');
    if (tableDepth) { inCells.push({ picture: found, align, below: rows.slice(cellStart).some((line) => line.text.trim()) }); return; }
    // One among the words cuts them there; a floating one leaves its paragraph whole, before it.
    if (!found.floating) flush();
    pictures.push({ start: current ? rows.length - 1 : rows.length, picture: found, align });
  }
  function afterTable() {
    if (tableDepth) return;
    pictures.push(...inCells.splice(0).map(({ below: _below, ...item }) => ({ start: rows.length, ...item })));
  }
  function walk(node: Node, props: WritingLayout, style: WritingStyle, list?: List, preserve = false, depth = 0) {
    if (depth > 100) { tooDeep = true; return; }
    if (node.nodeType === Node.TEXT_NODE) {
      add(node.textContent ?? '', props, style, preserve);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.localName;
    if (skip.test(tag) || el.hidden || el.getAttribute('aria-hidden') === 'true') return;
    if (objects.test(tag)) {
      const found = readable?.get(el);
      if (found) picture(found, props); else hasObjects = true;
      return;
    }
    const css = el.getAttribute('style') ?? '';
    if (!el.style || el.style.display === 'none' || el.style.visibility === 'hidden' || /mso-hide\s*:\s*all/i.test(css)) return;
    if (tag === 'table') {
      const table = el as HTMLTableElement;
      const first = table.rows[0];
      const width = first?.cells.length;
      if (!width || table.caption || table.querySelector('table') ||
          Array.from(table.rows).some((tr) => tr.cells.length !== width ||
            Array.from(tr.cells).some((cell) => cell.colSpan !== 1 || cell.rowSpan !== 1))) {
        unsupportedTable = true;
      } else {
        flush();
        let data: TableContent = {
          header: !!table.tHead || !!first.querySelector('th, b, strong') || first.style.fontWeight === 'bold',
          align: Array.from(first.cells, (cell) => {
            const align = cell.style.textAlign || cell.querySelector('p')?.style.textAlign || cell.align;
            return align === 'left' || align === 'right' ? align : 'center';
          }),
          rows: [],
        };
        const placed: PastedTable = { start: rows.length, table: data, rightToLeft: el.closest('[dir]')?.getAttribute('dir')?.toLowerCase() === 'rtl', pictures: [] };
        tables.push(placed);
        tableDepth += 1;
        for (const tr of table.rows) {
          const written = Array.from(tr.cells, (cell, column) => {
            const start = rows.length;
            const before = inCells.length;
            cellStart = start;
            walk(cell, {}, {}, undefined, false, depth + 1);
            flush();
            for (const { picture: found, align, below } of inCells.splice(before)) {
              placed.pictures.push({ row: data.rows.length, column, picture: found, ...(align !== data.align[column] ? { align } : {}), ...(below ? { below: true as const } : {}) });
            }
            return cellOf(rows.splice(start));
          });
          const row = data.rows.length;
          data = { ...data, rows: [...data.rows, written.map(() => '')] };
          written.forEach((fragment, column) => { data = withCellWriting(data, { row, column }, pastedCell(fragment, data.align[column], data.header && row === 0)); });
          rows.push({ text: data.rows[row].join('\t'), props: {}, runs: [] });
        }
        placed.table = data;
        tableDepth -= 1;
        afterTable();
        return;
      }
    }
    if (/mso-list\s*:\s*ignore/i.test(css)) {
      row(props).marker = el.textContent?.trim();
      return;
    }
    if (tag === 'br') { add('\n', props, style, true); space = false; return; }
    if ((tag === 'td' || tag === 'th') && el.previousElementSibling && current) add('\t', props, {}, true);
    if (tag === 'o:p' && !el.textContent?.trim()) return;
    if (/^(del|s|strike|sup|sub)$/.test(tag) || el.style.textDecorationLine.includes('line-through') ||
        (el.style.color && pastedColor(el.style.color) === undefined) ||
        (el.style.backgroundColor && pastedHighlight(el.style.backgroundColor) === undefined) || el.style.verticalAlign === 'super' || el.style.verticalAlign === 'sub') simplified = true;

    const block = blocks.test(tag);
    if (block) flush();
    const first = rows.length;
    const placed = pictures.length + inCells.length;
    const attrs = block ? paragraph(el, props, fromWord) : props;
    const inline = emphasis(el, style, usual);
    const pre = preserve || tag === 'pre' || el.style.whiteSpace.startsWith('pre') || /mso-spacerun\s*:\s*yes/i.test(css);
    let marker: string | undefined;
    if (tag === 'ul' || tag === 'ol') {
      if (list) simplified = true;
      const reversed = el.hasAttribute('reversed');
      const start = el.hasAttribute('start') ? (el as HTMLOListElement).start : reversed ? el.children.length : 1;
      list = { bullet: tag === 'ul', next: start, step: reversed ? -1 : 1 };
      if (tag === 'ol' && el.hasAttribute('type') && el.getAttribute('type') !== '1') simplified = true;
    } else if (tag === 'li' && list) {
      if (el.hasAttribute('value')) list.next = (el as HTMLLIElement).value;
      marker = list.bullet ? '•' : list.next + '.';
      list.next += list.step;
    }
    if (tag === 'table') { tableDepth += 1; cellStart = rows.length; }
    for (const child of el.childNodes) walk(child, attrs, inline, list, pre, depth + 1);
    if (tag === 'table') { tableDepth -= 1; flush(); afterTable(); }
    if (!block) return;
    // An empty line, but not one that held a picture alone.
    if (first === rows.length && placed === pictures.length + inCells.length && /^(p|li|h[1-6])$/.test(tag)) row(attrs);
    const line = rows[first];
    if (line && marker) line.marker = marker;
    if (line && /mso-list\s*:\s*l\d+/i.test(css)) line.wordList = true;
    if (line && line.text === '\n' && el.children.length === 1 && el.firstElementChild?.localName === 'br') {
      line.text = '';
      line.runs = [];
    }
    flush();
  }
  for (const node of template.content.childNodes) walk(node, {}, {});
  if (tooDeep || rows.length > EXAM_PAPER_LIMITS.freeLines) return { content: plain, warning: 'pasteTextOnly' };

  const pictured = pictures.length > 0 || tables.some((table) => table.pictures.length);
  // Some browsers strip Word's conditional marker spans. Recover only the
  // prefix of a matching list line, never guess from an ordinary "1.".
  const plainLines = plain.trimEnd().split('\n');
  if (rows.some((line) => line.wordList && !line.marker)) {
    for (const [index, line] of rows.entries()) {
      if (!line.wordList || line.marker) continue;
      const src = plainLines[index]?.trim();
      const body = line.text.trim();
      if (src && body && src.endsWith(body)) {
        const marker = src.slice(0, -body.length).trim();
        if (marker && !/\s/.test(marker)) line.marker = marker;
      }
      if (!line.marker && !/^\s*\d+[.)]\s/.test(line.text)) {
        if (plain && !pictured) return { content: plain, warning: hasObjects ? 'pasteObjects' : 'pasteTextOnly' };
        simplified = true;
      }
    }
  }

  const { fragment, readable: lines } = convertRows(rows);
  const fallback = plain || lines.join('\n');
  if (pictured) {
    return {
      content: fallback, word: withPictures(rows, tables, pictures),
      warning: hasObjects || unsupportedTable ? 'pastePartial' : simplified ? 'pasteSimplified' : undefined,
    };
  }
  if (hasObjects) return { content: fallback, warning: 'pasteObjects' };
  if (plainOnly) return { content: fallback };
  if (unsupportedTable || tables.length > 1) return { content: fallback, warning: 'pasteTable' };
  if (tables.length) {
    const { start, table } = tables[0];
    const surrounding = (part: Row[]) => part.some((line) => line.text.trim()) ? convertRows(part).fragment : undefined;
    const grid = { table, before: surrounding(rows.slice(0, start)), after: surrounding(rows.slice(start + table.rows.length)) };
    return { content: fallback, grid, warning: simplified ? 'pasteSimplified' : undefined };
  }
  if (!fragment.paragraphs.some(Boolean)) return { content: plain, warning: plain ? 'pasteTextOnly' : undefined };
  const compact = (text: string) => text.replace(/[\s\u200e\u200f\u202a-\u202e]/g, '');
  const visible = compact(lines.join(''));
  const source = compact(plain);
  if (visible && source.length > visible.length && source.includes(visible)) {
    return { content: plain, warning: 'pasteTextOnly' };
  }
  return { content: fragment, warning: simplified ? 'pasteSimplified' : undefined };
}

/** A clipboard read: what it holds for the paper, with what is lost to agree to first (`warning`), or why there is nothing to take. */
export type TakenPaste =
  | { kind: 'refused'; reason: 'pasteKeys' | 'pastePicture' | 'pasteEmpty'; warning?: undefined }
  | { kind: 'picture'; file: Blob; warning?: undefined }
  | { kind: 'word'; word: DocxWriting; warning?: PasteWarning }
  | { kind: 'table'; grid: TablePaste; warning?: PasteWarning }
  | { kind: 'words'; content: WritingFragment | string; warning?: PasteWarning };

/**
 * What a paste puts where the teacher writes. `takes`: what that place can
 * hold beside words (a cell holds words alone). `fromMenu`: the page read the
 * clipboard itself, and is not given Word's pictures: only Ctrl+V brings them.
 */
export function takePaste(data: DataTransfer, { plainOnly = false, fromMenu = false, takes = {} }: {
  plainOnly?: boolean; fromMenu?: boolean; takes?: { picture?: boolean; table?: boolean; word?: boolean };
} = {}): TakenPaste {
  const { content, warning: found, grid, word } = readWritingPaste(data, plainOnly);
  const file = !word && !plainOnly && takes.picture ? pastedPicture(data) : null;
  if (file) return { kind: 'picture', file };
  const missing = word && !takes.word ? found ?? 'pasteObjects' : found;
  const warning = fromMenu && (missing === 'pasteObjects' || missing === 'pastePartial') ? 'pasteMenu' : missing;
  if (word && takes.word) return { kind: 'word', word, warning };
  if (grid && takes.table) return { kind: 'table', grid, warning };
  if (!content || (typeof content === 'string' && warning && !content.trim())) {
    return { kind: 'refused', reason: warning === 'pasteMenu' ? 'pasteKeys' : found === 'pasteObjects' ? 'pastePicture' : 'pasteEmpty' };
  }
  return { kind: 'words', content, warning };
}

/** A table as pasted, from which row, and the pictures of its cells. */
type PastedTable = {
  start: number; table: TableContent; rightToLeft: boolean;
  pictures: (Pick<DocxCellPicture, 'row' | 'column' | 'align' | 'below'> & { picture: PastedPicture })[];
};

/** The pasted rows cut at the tables and pictures among them; blank lines beside these are left out, as the import does. */
function withPictures(rows: Row[], tables: PastedTable[],
  placed: { start: number; picture: PastedPicture; align: DocxAlign }[]): DocxWriting {
  const items: DocxItem[] = [];
  const pictures = placed.map((item) => item.picture);
  let from = 0;
  const words = (to: number) => {
    const part = rows.slice(from, to);
    const start = part.findIndex((line) => line.text.trim());
    if (start >= 0) items.push({ kind: 'text', fragment: convertRows(part.slice(start, part.findLastIndex((line) => line.text.trim()) + 1)).fragment });
  };
  const cuts = [...placed.map((item, index) => ({ ...item, index })), ...tables].sort((a, b) => a.start - b.start || Number('table' in a) - Number('table' in b));
  for (const cut of cuts) {
    words(cut.start);
    from = cut.start;
    if ('table' in cut) {
      const { pictures: _none, ...table } = cut.table;
      const own = cut.pictures.map(({ picture: { width, ratio, crop, ...found }, ...place }): DocxCellPicture => ({
        ...place, picture: pictures.push({ width, ratio, crop, ...found }) - 1, width, ratio, ...(crop ? { crop } : {}),
      }));
      items.push({ kind: 'table', ...table, rightToLeft: cut.rightToLeft, ...(own.length ? { pictures: own } : {}) });
      from += cut.table.rows.length;
      continue;
    }
    const { width, ratio, crop, beside } = cut.picture;
    items.push({ kind: 'picture', picture: cut.index, width, ratio, align: cut.align, near: '', ...(crop ? { crop } : {}), ...(beside ? { wrap: true as const } : {}) });
  }
  words(rows.length);
  return { items, pictures: pictures.map(({ mediaType, bytes }) => ({ mediaType, bytes })), notes: [] };
}

/** The pictures copied, alone or among words: what a question's own picture can be taken from. */
export function copiedPictures(data: DataTransfer): Blob[] {
  const { word } = readWritingPaste(data);
  if (word) return word.pictures.map(({ mediaType, bytes }) => new Blob([bytes.slice().buffer], { type: mediaType }));
  const alone = pastedPicture(data);
  return alone ? [alone] : [];
}

/** A pasted cell's lines as one piece of writing, without the blank space around them. */
function cellOf(rows: Row[]): WritingFragment {
  const { fragment } = convertRows(rows.length ? rows : [{ text: '', runs: [], props: {} }]);
  const block = { id: 'cell', kind: 'text' as const, partId: null, beforeQuestionId: null, ...fragment };
  const value = freeValue(block);
  const start = value.length - value.trimStart().length;
  return value.trim() ? sliceWriting(block, start, value.trimEnd().length) : { paragraphs: [''] };
}

/** Its formatting where it is its own: a heading row is bold by itself, and a column has its alignment. */
function pastedCell({ paragraphs, runs, layout }: WritingFragment, align: DocxAlign, heading: boolean): WritingFragment {
  const kept: WritingRun[] = [];
  for (const run of runs ?? []) appendWritingRun(kept, run.start, run.end, heading ? { ...run, bold: undefined } : run);
  return { paragraphs, runs: kept, layout: layout?.map(({ index, ...props }) => ({ index, ...ownCellLayout(props, paragraphs[index], align) })).filter((item) => Object.keys(item).length > 1) };
}

function convertRows(rows: Row[]) {
  const paragraphs: string[] = [];
  const runs: WritingRun[] = [];
  const layout: NonNullable<WritingFragment['layout']> = [];
  const readable: string[] = [];
  let number = 0;
  let offset = 0;
  for (const { text, props: own, marker, runs: spans } of rows) {
    // A copy: rows are read more than once, whole then cut around a table or a picture, and a list counts again each time.
    const props = { ...own };
    let prefix = '';
    if (marker && /^[•·▪◦●○\uf0b7\uf0a7-]$/.test(marker)) props.list = 'bullet';
    else if (marker === (number + 1) + '.') props.list = 'number';
    else if (marker) prefix = marker + ' ';
    number = props.list === 'number' ? number + 1 : 0;
    readable.push((marker ? marker + ' ' : '') + text);
    if (Object.keys(props).length) layout.push({ index: paragraphs.length, ...props });
    paragraphs.push(prefix + text);
    offset += prefix.length;
    for (const run of spans) appendWritingRun(runs, offset + run.start, offset + run.end, run);
    offset += text.length + 1;
  }
  return { fragment: { paragraphs, runs, layout }, readable };
}
