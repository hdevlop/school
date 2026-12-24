import { strFromU8, unzipSync } from 'fflate';
import { EXAM_PAPER_PICTURE_MARKS, examPaperPictureMark } from '@sms/contracts';

/**
 * A Word file (.docx) as text: one line per paragraph, a table's row as its
 * cells separated by tabs (as Word copies a table) in reading order, and
 * Word's own numbering written back in front of its paragraphs (« 1) »,
 * « a) », « أ) »), since the file stores that number apart from the words,
 * and a mark where each picture stands (« [picture 2] »), numbered in the
 * order the pictures first appear.
 */

const ARABIC_ABJAD = ['أ', 'ب', 'ج', 'د', 'ه', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل', 'م', 'ن'];
const ARABIC_ALPHA = ['أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص'];

/** How each list level is numbered: by list (numId), then level, its format (decimal, lowerLetter…). */
type Numbering = Map<string, Map<number, string>>;

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/giu, (_, entity: string) => {
  if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? '';
  return String.fromCodePoint(entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
});

const valueOf = (tag: string) => /\bw:val="([^"]*)"/u.exec(tag)?.[1] ?? '';

/** The formats of numbering.xml's lists: each numId points at an abstract list, whose levels have a format. */
export function readNumbering(xml: string): Numbering {
  const abstract = new Map<string, Map<number, string>>();
  for (const [, id, body] of xml.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/gu)) {
    const levels = new Map<number, string>();
    for (const [, level, inner] of body.matchAll(/<w:lvl\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/gu)) {
      levels.set(Number(level), valueOf(/<w:numFmt\b[^>]*>/u.exec(inner)?.[0] ?? '') || 'decimal');
    }
    abstract.set(id, levels);
  }
  const numbering: Numbering = new Map();
  for (const [, id, body] of xml.matchAll(/<w:num\b[^>]*w:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/gu)) {
    const levels = abstract.get(valueOf(/<w:abstractNumId\b[^>]*>/u.exec(body)?.[0] ?? ''));
    if (levels) numbering.set(id, levels);
  }
  return numbering;
}

function label(format: string, count: number): string {
  const letter = (letters: readonly string[]) => letters[(count - 1) % letters.length];
  switch (format) {
    case 'lowerLetter': return `${String.fromCharCode(96 + ((count - 1) % 26) + 1)})`;
    case 'upperLetter': return `${String.fromCharCode(64 + ((count - 1) % 26) + 1)})`;
    case 'arabicAbjad': return `${letter(ARABIC_ABJAD)})`;
    case 'arabicAlpha': return `${letter(ARABIC_ALPHA)})`;
    case 'bullet': case 'none': return '';
    default: return `${count})`;
  }
}

const ARABIC_LETTER = /[\u0600-\u06FF]/gu;
const LATIN_LETTER = /[A-Za-z\u00C0-\u024F]/gu;

/**
 * A table's rows with their cells in reading order. Word keeps a row's cells
 * from left to right unless the table is laid out right to left (bidiVisual);
 * a table of Arabic words laid out left to right is read from its right cell.
 */
function tableRows(rows: string[][], rightToLeft: boolean): string[][] {
  if (rightToLeft) return rows;
  const text = rows.flat().join(' ');
  const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
  return arabic > (text.match(LATIN_LETTER)?.length ?? 0) ? rows.map((cells) => [...cells].reverse()) : rows;
}

const TOKENS = /<(\/?)(w:p|w:tbl|w:tr|w:tc|w:t|w:tab|w:br|w:cr|w:ilvl|w:numId|w:bidiVisual|wp:extent|a:blip|v:imagedata|a:t|a:p)\b([^>]*?)(\/?)>|([^<]+)|<[^>]*>/gu;

/** A picture's mark in the text, from its relationship id and its width as placed in the file (in EMU), or '' to leave it out. */
export type PictureMark = (id: string, width: number | null) => string;

/** One English Metric Unit, Word's measure of a drawing, in millimetres. */
const EMU_MM = 1 / 36_000;

/**
 * document.xml's words as lines; `numbering` from readNumbering restores the
 * lists' numbers, `picture` writes each picture's mark where it stands.
 */
export function documentText(xml: string, numbering: Numbering = new Map(), picture: PictureMark = () => ''): string {
  // A drawing Word also keeps in an older form (mc:Fallback) is read once, as drawn.
  const body = (/<w:body\b[^>]*>([\s\S]*)<\/w:body>/u.exec(xml)?.[1] ?? xml).replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/gu, '');
  const lines: string[] = [];
  const counters = new Map<string, number[]>();
  let paragraph = '';
  let inText = false;
  let list: { id: string; level: number } = { id: '', level: 0 };
  // Tables: the depth, the row being read, the cell's paragraphs.
  let depth = 0;
  let row: string[] = [];
  let cell: string[] = [];
  let rows: string[][] = [];
  let rightToLeft = false;
  // The size of the drawing being read, given before its picture.
  let extent: number | null = null;

  for (const [, closing, name, attributes, selfClosing, text] of body.matchAll(TOKENS)) {
    if (text !== undefined) { if (inText) paragraph += decode(text); continue; }
    if (!name) continue;
    const ends = closing === '/';
    const empty = selfClosing === '/';
    switch (name) {
      // A drawn shape's words (a title in a banner) are read where the shape stands, its paragraphs apart.
      case 'w:t': case 'a:t': inText = !ends && !empty; break;
      case 'a:p': if (ends) paragraph += ' '; break;
      case 'w:tab': if (!ends) paragraph += depth ? ' ' : '\t'; break;
      case 'w:br': case 'w:cr': if (!ends) paragraph += depth ? ' ' : '\n'; break;
      case 'w:ilvl': list.level = Number(valueOf(attributes)) || 0; break;
      case 'w:numId': list.id = valueOf(attributes); break;
      case 'w:p': {
        if (!ends) { paragraph = ''; list = { id: '', level: 0 }; if (!empty) break; }
        const format = list.id && list.id !== '0' ? numbering.get(list.id)?.get(list.level) ?? 'decimal' : null;
        let number = '';
        if (format) {
          const counts = counters.get(list.id) ?? [];
          counts[list.level] = (counts[list.level] ?? 0) + 1;
          counts.length = list.level + 1;
          counters.set(list.id, counts);
          number = label(format, counts[list.level]);
        }
        const words = paragraph.trim();
        const line = number && words ? `${number} ${words}` : words;
        if (depth) cell.push(line);
        else lines.push(line);
        paragraph = '';
        break;
      }
      case 'w:tbl':
        if (!ends && !empty && ++depth === 1) { rows = []; rightToLeft = false; }
        if (ends && --depth === 0) lines.push(...tableRows(rows, rightToLeft).map((cells) => cells.join('\t')));
        break;
      case 'wp:extent': extent = Number(/\bcx="(\d+)"/u.exec(attributes)?.[1]) || null; break;
      case 'a:blip': case 'v:imagedata': {
        const id = /\br:(?:embed|id)="([^"]+)"/u.exec(attributes)?.[1];
        const mark = id && !ends ? picture(id, name === 'a:blip' ? extent : null) : '';
        if (mark) paragraph += ` ${mark} `;
        extent = null;
        break;
      }
      case 'w:bidiVisual': if (depth === 1 && !ends) rightToLeft = !/^(0|false|off)$/iu.test(valueOf(attributes)); break;
      case 'w:tr': if (depth !== 1) break; if (ends) rows.push(row); else row = []; break;
      case 'w:tc':
        if (depth !== 1) break;
        if (ends) row.push(cell.filter(Boolean).join(' ').replace(/\s+/gu, ' ').trim());
        else cell = [];
        break;
    }
  }
  // Blank lines around the words go; a row's empty last cell keeps its tab.
  return lines.join('\n').replace(/\n{3,}/gu, '\n\n').replace(/^\n+|\n+$/gu, '');
}

/** A .docx file's text; throws when the file is not one. */
export const docxText = (bytes: Uint8Array): string => docxPaper(bytes).text;

/**
 * The words at the top of a .docx file: its pages' own headers, where many
 * papers print their class and subject, then the document. Its pictures are
 * left out. Throws when the file is not one.
 */
export function docxTopText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: (file) => /^word\/(?:document|header\d*)\.xml$/u.test(file.name) });
  if (!files['word/document.xml']) throw new Error('not-docx');
  return Object.keys(files).sort((one, other) => Number(one === 'word/document.xml') - Number(other === 'word/document.xml'))
    .map((name) => documentText(strFromU8(files[name]))).filter(Boolean).join('\n');
}

/** A picture of a Word file: its bytes, their kind, and its width as placed on the page in millimetres (null when unknown). */
export interface DocxPicture {
  mediaType: string;
  bytes: Uint8Array;
  width: number | null;
}

/** The kinds of picture a Word file holds, by extension: those a browser draws. */
const PICTURE_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp',
};

/** document.xml.rels: each picture's relationship id and the file it points to, inside the package. */
export function pictureTargets(xml: string): Map<string, string> {
  const targets = new Map<string, string>();
  for (const [tag] of xml.matchAll(/<Relationship\b[^>]*>/gu)) {
    const id = /\bId="([^"]+)"/u.exec(tag)?.[1];
    const target = /\bTarget="([^"]+)"/u.exec(tag)?.[1];
    if (!id || !target || /\bTargetMode="External"/u.test(tag) || !/\/relationships\/image"/u.test(tag)) continue;
    targets.set(id, target.startsWith('/') ? target.slice(1) : `word/${target}`);
  }
  return targets;
}

/**
 * A .docx file's text, with a mark where each picture stands, and the
 * pictures: a picture placed twice is one picture, marked twice; one the
 * browser cannot draw (a Windows metafile) is marked without a number.
 * Throws when the file is not one.
 */
export function docxPaper(bytes: Uint8Array): { text: string; pictures: DocxPicture[] } {
  const files = unzipSync(bytes, {
    filter: (file) => ['word/document.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels'].includes(file.name) || file.name.startsWith('word/media/'),
  });
  const document = files['word/document.xml'];
  if (!document) throw new Error('not-docx');
  const numbering = files['word/numbering.xml'] ? readNumbering(strFromU8(files['word/numbering.xml'])) : new Map();
  const targets = files['word/_rels/document.xml.rels'] ? pictureTargets(strFromU8(files['word/_rels/document.xml.rels'])) : new Map<string, string>();
  const pictures: DocxPicture[] = [];
  const numbers = new Map<string, number>();
  const mark: PictureMark = (id, width) => {
    const target = targets.get(id);
    const data = target ? files[target] : undefined;
    if (!target || !data) return '';
    const mediaType = PICTURE_TYPES[target.split('.').pop()?.toLowerCase() ?? ''];
    if (!mediaType) return examPaperPictureMark();
    if (!numbers.has(target)) {
      pictures.push({ mediaType, bytes: data, width: width === null ? null : Math.round(width * EMU_MM) });
      numbers.set(target, pictures.length);
    }
    return examPaperPictureMark(numbers.get(target));
  };
  return { text: documentText(strFromU8(document), numbering, mark), pictures };
}

/**
 * The text with its pictures numbered again: `numbers` gives each picture's
 * new number by its old one; a picture without one keeps a mark without a
 * number, a picture the model is told it cannot see.
 */
export const renumberPictures = (text: string, numbers: ReadonlyMap<number, number>) =>
  text.replace(EXAM_PAPER_PICTURE_MARKS, (_, number: string) => examPaperPictureMark(numbers.get(Number(number))));
