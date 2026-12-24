import { docxTopText } from '../paper/config/docxText';
import { isDocx } from '../paper/config/paperImport';
import { openPdf } from '../paper/config/paperImportPictures';

/**
 * The words at the top of a paper, for its heading to be read
 * (paperHeading): a Word file's, or a PDF's first page. Nothing leaves the
 * browser. A photo or a scanned PDF has no words to read: ''.
 */

type PdfWord = { str: string; transform: number[]; width: number };
/** The share of the first page a heading stands in. */
const TOP = 0.45;
/** Words this close in height, in points, are on one line. */
const SAME_LINE = 4;

/** A page's words as lines, from the top; an Arabic line from its right. */
export function pdfLines(items: readonly PdfWord[]): string[] {
  const lines: { y: number; words: PdfWord[] }[] = [];
  for (const word of [...items].filter(({ str }) => str.trim()).sort((one, other) => other.transform[5] - one.transform[5])) {
    const line = lines.at(-1);
    if (line && line.y - word.transform[5] <= SAME_LINE) line.words.push(word);
    else lines.push({ y: word.transform[5], words: [word] });
  }
  return lines.map(({ words }) => {
    const text = words.map(({ str }) => str).join('');
    const arabic = (text.match(/\p{Script=Arabic}/gu)?.length ?? 0) > (text.match(/\p{Script=Latin}/gu)?.length ?? 0);
    const start = ({ transform, width }: PdfWord) => (arabic ? -(transform[4] + width) : transform[4]);
    const ordered = [...words].sort((one, other) => start(one) - start(other));
    return ordered.map((word, at) => {
      const before = ordered[at - 1];
      // A word cut in pieces is one again: only a gap between two pieces is a space.
      const gap = before ? start(word) - (start(before) + before.width) : 0;
      return `${gap > 1 ? ' ' : ''}${word.str}`;
    }).join('');
  });
}

async function pdfTopText(file: Blob): Promise<string> {
  const { document, close } = await openPdf(file);
  try {
    const page = await document.getPage(1);
    const [, bottom, , top] = page.view;
    const { items } = await page.getTextContent();
    const words = items.filter((item): item is typeof item & PdfWord => 'str' in item && item.transform[5] >= top - (top - bottom) * TOP);
    return pdfLines(words).join('\n');
  } finally {
    await close();
  }
}

const read = new WeakMap<File, Promise<string>>();

/** Read once for each file; a file that cannot be read has no heading, and the import itself says so. */
export function paperTopText(files: readonly File[]): Promise<string> {
  const [file] = files;
  if (files.length !== 1 || !(isDocx(file) || file.type === 'application/pdf')) return Promise.resolve('');
  let text = read.get(file);
  if (!text) {
    text = (isDocx(file) ? file.arrayBuffer().then((bytes) => docxTopText(new Uint8Array(bytes))) : pdfTopText(file)).catch(() => '');
    read.set(file, text);
  }
  return text;
}
