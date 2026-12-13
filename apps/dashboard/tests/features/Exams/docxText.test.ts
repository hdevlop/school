import { describe, expect, it } from 'bun:test';
import { strToU8, zipSync } from 'fflate';
import { documentText, docxText } from '@/features/Exams/paper/config/docxText';
import { parsePastedPaper } from '@/features/Exams/paper/config/pasteQuestions';

const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (text: string, list?: { id: string; level?: number }) =>
  `<w:p><w:pPr>${list ? `<w:numPr><w:ilvl w:val="${list.level ?? 0}"/><w:numId w:val="${list.id}"/></w:numPr>` : ''}</w:pPr>${run(text)}</w:p>`;
const table = (rows: string[][]) =>
  `<w:tbl><w:tblPr/>${rows.map((cells) => `<w:tr><w:trPr/>${cells.map((cell) => `<w:tc><w:tcPr/>${para(cell)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
const documentXml = (body: string) => `<?xml version="1.0"?><w:document><w:body>${body}<w:sectPr/></w:body></w:document>`;

const NUMBERING = `<w:numbering>
  <w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="8"><w:lvl w:ilvl="0"><w:numFmt w:val="arabicAbjad"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>
</w:numbering>`;

describe('a Word file read as pasted questions', () => {
  it('writes one line per paragraph and decodes what Word escapes', () => {
    expect(documentText(documentXml(para('Le chat &amp; le chien') + para('') + para('Fin &lt;3&gt;')))).toBe('Le chat & le chien\n\nFin <3>');
  });

  it('gives each table row its cells separated by tabs, as Word copies a table', () => {
    expect(documentText(documentXml(para('Complète le tableau :') + table([['Singulier', 'Pluriel'], ['un chat', '']]))))
      .toBe('Complète le tableau :\nSingulier\tPluriel\nun chat\t');
  });

  it('reads an Arabic table laid out left to right from its right cell, and one laid out right to left as stored', () => {
    // The paper shows « خرج » on the right with its model answer under it: it is read first.
    expect(documentText(documentXml(table([['حضر', 'سمع', 'عمل', 'خرج'], ['', '', '', 'استخرج']]))))
      .toBe('خرج\tعمل\tسمع\tحضر\nاستخرج\t\t\t');
    const rightToLeft = table([['أنا', 'أنت']]).replace('<w:tblPr/>', '<w:tblPr><w:bidiVisual/></w:tblPr>');
    expect(documentText(documentXml(rightToLeft))).toBe('أنا\tأنت');
  });

  it('writes back the numbers Word keeps apart from the words', async () => {
    const file = zipSync({
      'word/document.xml': strToU8(documentXml(
        para('Qui organise la fête ? (2p)', { id: '1' })
        + para('les parents', { id: '1', level: 1 })
        + para('l’école *', { id: '1', level: 1 })
        + para('Complète : Les enfants ______ des arbres.', { id: '1' })
        + para('أكمل', { id: '2' }) + para('أتمم', { id: '2' }),
      )),
      'word/numbering.xml': strToU8(NUMBERING),
    });
    const text = docxText(file);
    expect(text).toBe('1) Qui organise la fête ? (2p)\na) les parents\nb) l’école *\n2) Complète : Les enfants ______ des arbres.\nأ) أكمل\nب) أتمم');
    const pasted = parsePastedPaper(text);
    expect(pasted.questions[0].type).toBe('mcq');
    expect(pasted.questions).toHaveLength(2);
  });

  it('refuses a file that is not a Word document', () => {
    expect(() => docxText(zipSync({ 'other.txt': strToU8('x') }))).toThrow('not-docx');
  });
});
