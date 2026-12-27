import type { DocxBlock } from './docxPackage';

/**
 * The header the paper prints at the top of its Word copy, told again when the
 * file comes back. Its words are signed in the file (a style's name, which
 * Word keeps): the header is left out of an import unasked only when it is, to
 * the word, the one the paper wrote. Lines a teacher wrote that look like one,
 * or a header changed in Word, never are.
 */
const STYLE = /^ExamPaperHeader([0-9a-f]{8})$/u;

/** Whatever Word may set otherwise: spaces, and the dots to write on. */
const wordsOf = (text: string) => text.replace(/[.…_]{2,}|…/gu, ' ').split(/\s+/u).filter(Boolean);

/** The same words in the same order, with as many pictures: « Groupe A matin, B soir » is not « B matin, A soir ». */
export function headerSignature(texts: readonly string[], pictures: number): string {
  let hash = 0x811c9dc5;
  for (const character of [...texts.flatMap(wordsOf), `${pictures}`].join('\n')) hash = Math.imul(hash ^ character.codePointAt(0)!, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function signatureOfBlocks(blocks: readonly DocxBlock[]): string {
  const texts: string[] = [];
  let pictures = 0;
  const walk = (block: DocxBlock) => {
    if (block.kind === 'table') { block.rows.flat().forEach((cell) => cell.blocks.forEach(walk)); return; }
    texts.push(block.runs.map((run) => ('text' in run ? run.text : '')).join(''));
    pictures += block.runs.filter((run) => 'picture' in run).length;
  };
  blocks.forEach(walk);
  return headerSignature(texts, pictures);
}

export const headerStyle = (signature: string) => `ExamPaperHeader${signature}`;

/** The signature among a file's styles, if the paper wrote one. */
export function signatureAmong(styles: Iterable<string>): string | undefined {
  for (const style of styles) {
    const found = STYLE.exec(style);
    if (found) return found[1];
  }
  return undefined;
}
