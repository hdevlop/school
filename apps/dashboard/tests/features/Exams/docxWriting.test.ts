import { describe, expect, it } from 'bun:test';
import { strToU8, zipSync } from 'fflate';
import { createQuestion, clearedPaper, emptyPaper, insertPaperQuestion, questionCount } from '@/features/Exams/paper/config/examPaperModel';
import { DocxRefused, docxWritingFrom, groupDocxNotes, readDocxWriting, type PictureLookup } from '@/features/Exams/paper/config/docxWriting';
import { withWritingBlock } from '@/features/Exams/paper/config/paperFreeText';
import { placeWordItems, resolveDocxPictures, wordCaret, type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`;
const r = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (runs: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
const list = (id: string, level = 0) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;

const STYLES = `<w:styles ${W}>
  <w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/><w:szCs w:val="28"/></w:rPr></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Consigne"><w:name w:val="Consigne"/><w:basedOn w:val="Normal"/><w:pPr><w:bidi/><w:jc w:val="left"/></w:pPr></w:style>
</w:styles>`;

const NUMBERING = `<w:numbering ${W}>
  <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="&#61623;"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="arabicAbjad"/><w:lvlText w:val="%1-"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
  <w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>
  <w:num w:numId="4"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"/></w:lvlOverride></w:num>
</w:numbering>`;

/** The owner's check: an introduction, a heading, an Arabic instruction, two list items, a typed « 3. », an underline and a closing line. */
const EXERCISE = doc([
  p(r('Lis attentivement chaque exercice.')),
  p(r('Exercice 1'), '<w:pStyle w:val="Titre1"/>'),
  p(r('رتب الأعداد التالية', '<w:bCs/>')),
  p(r('Range les nombres dans l’'), ''),
  p(r('12 – 7 – 30'), list('1')),
  p(r('45 – 9 – 18'), list('1')),
  p(r('3. Écris le plus grand.')),
  p(r('par ') + r('ordre décroissant', '<w:u w:val="single"/>') + r(' (2 pts)')),
  p(''),
  p(r('Bon courage !', '<w:i/>'), '<w:jc w:val="center"/>'),
].join(''));

const text = (fragment: { paragraphs: string[] }) => fragment.paragraphs.join('\n');
/** A file of words only, read as one text. */
const readText = (...args: Parameters<typeof docxWritingFrom>) => {
  const result = docxWritingFrom(...args);
  const [only] = result.items;
  if (result.items.length !== 1 || only.kind !== 'text') throw new Error(`Expected one text, got ${result.items.map((item) => item.kind)}`);
  return { ...result, fragment: only.fragment };
};
const drawing = (id: string, extent = '<wp:extent cx="3600000" cy="1800000"/>', wrap = 'wp:inline') =>
  `<w:r><w:drawing><${wrap}>${extent}<a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></${wrap}></w:drawing></w:r>`;
const tc = (body: string, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${body}</w:tc>`;
const tr = (cells: string, trPr = '') => `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${cells}</w:tr>`;
const tbl = (rows: string, tblPr = '') => `<w:tbl><w:tblPr>${tblPr}</w:tblPr>${rows}</w:tbl>`;

describe('a Word file read as free writing, without AI', () => {
  it('keeps the words, their order, the blank line and the typed numbers', () => {
    const { fragment, notes } = readText(EXERCISE, STYLES, NUMBERING);
    expect(fragment.paragraphs).toEqual([
      'Lis attentivement chaque exercice.', 'Exercice 1', 'رتب الأعداد التالية', 'Range les nombres dans l’',
      '12 – 7 – 30', '45 – 9 – 18', '3. Écris le plus grand.', 'par ordre décroissant (2 pts)', '', 'Bon courage !',
    ]);
    expect(notes).toEqual([]);
    // The points typed stay words: never an instruction's points.
    expect(fragment.layout?.some((item) => item.points)).toBe(false);
  });

  it('keeps headings, automatic numbering, alignment, underline, italic and Arabic bold', () => {
    const { fragment } = readText(EXERCISE, STYLES, NUMBERING);
    const layout = new Map(fragment.layout?.map(({ index, ...rest }) => [index, rest]));
    // Its file says nothing of its lines: Word's single, but for Arabic.
    expect(layout.get(1)).toEqual({ title: true, spacing: 'compact', keepNext: true });
    expect(layout.get(2)).toBeUndefined();
    expect(layout.get(4)).toEqual({ list: 'number', spacing: 'compact' });
    expect(layout.get(5)).toEqual({ list: 'number', spacing: 'compact' });
    expect(layout.get(6)).toEqual({ spacing: 'compact' });
    expect(layout.get(9)).toEqual({ align: 'center', spacing: 'compact' });
    const value = text(fragment);
    const styled = (words: string) => fragment.runs?.find((run) => value.slice(run.start, run.end) === words);
    expect(styled('ordre décroissant')).toMatchObject({ underline: true });
    expect(styled('Bon courage !')).toMatchObject({ italic: true });
    // Arabic at 14 pt beside French at 12 pt: each as large as in Word.
    expect(styled('Lis attentivement chaque exercice.')).toMatchObject({ pt: 12 });
    expect(styled('رتب الأعداد التالية')).toEqual({ bold: true, pt: 14, start: value.indexOf('رتب'), end: value.indexOf('رتب') + 'رتب الأعداد التالية'.length });
    // A heading is drawn bold by the paper, as large as in Word beside the words around it.
    expect(styled('Exercice 1')).toEqual({ pt: 16, start: value.indexOf('Exercice 1'), end: value.indexOf('Exercice 1') + 10 });
  });

  it('reads Word’s left and right as a right-to-left paragraph’s start and end', () => {
    const { fragment } = readText(doc(
      p(r('أكمل'), '<w:pStyle w:val="Consigne"/>')
      + p(r('أكتب'), '<w:bidi/><w:jc w:val="right"/>')
      + p(r('Écris'), '<w:jc w:val="right"/>'),
    ), STYLES);
    expect(fragment.layout).toEqual([
      { index: 0, direction: 'rtl' },
      { index: 1, direction: 'rtl', align: 'left' },
      { index: 2, align: 'right', spacing: 'compact' },
    ]);
  });

  it('writes the labels the paper cannot number itself, and bullets as bullets', () => {
    const { fragment } = readText(doc(
      p(r('Question'), list('1'))
      + p(r('les parents'), list('1', 1)) + p(r('l’école'), list('1', 1))
      + p(r('Suite'), list('1'))
      + p(r('أكمل'), list('3')) + p(r('أتمم'), list('3'))
      + p(r('point'), list('2'))
      + p(r('reprise'), list('4')),
    ), STYLES, NUMBERING);
    expect(fragment.paragraphs).toEqual(['Question', 'a) les parents', 'b) l’école', '2. Suite', 'أ- أكمل', 'ب- أتمم', 'point', '3. reprise']);
    expect(fragment.layout).toEqual([{ index: 0, list: 'number', spacing: 'compact' }, ...[1, 2, 3].map((index) => ({ index, spacing: 'compact' as const })), { index: 6, list: 'bullet', spacing: 'compact' }, { index: 7, spacing: 'compact' }]);
  });

  it('keeps soft breaks and tabs, leaves deleted and hidden words and field codes out', () => {
    const { fragment } = readText(doc(p(
      r('Nom :') + '<w:r><w:tab/></w:r>' + r('Classe') + '<w:r><w:br/></w:r>' + r('Date')
      + '<w:del><w:r><w:delText>supprimé</w:delText></w:r></w:del>'
      + r('caché', '<w:vanish/>')
      + '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>'
      + r(' 1') + '<w:r><w:fldChar w:fldCharType="end"/></w:r>',
    )));
    expect(fragment.paragraphs).toEqual(['Nom :\tClasse\nDate 1']);
  });

  it('keeps the size of all its words, the document’s usual one too', () => {
    const { fragment } = readText(doc(
      p(r('Un texte ordinaire assez long pour être le corps du document.', '<w:sz w:val="28"/>'))
      + p(r('Petit', '<w:sz w:val="20"/>') + r(' Grand', '<w:sz w:val="48"/>')),
    ));
    const value = text(fragment);
    expect(fragment.runs?.map((run) => [value.slice(run.start, run.end), run.pt, run.size])).toEqual([
      ['Un texte ordinaire assez long pour être le corps du document.', 14, undefined], ['Petit', 10, undefined], [' Grand', 24, undefined],
    ]);
  });

  it('never shows small words larger than those around them: 12 pt in a file of 16 pt stays the smaller', () => {
    const { fragment } = readText(doc(
      p(r('Un texte ordinaire assez long pour être le corps du document.', '<w:sz w:val="32"/>'))
      + p(r('Petit', '<w:sz w:val="24"/>') + r(' grand', '<w:sz w:val="40"/>')),
    ));
    expect(fragment.runs?.map((run) => run.pt ?? run.size)).toEqual([16, 12, 20]);
  });

  it('writes a list’s label as large as its words', () => {
    const { fragment } = readText(doc(p(r('Premier', '<w:b/><w:sz w:val="32"/>'), list('1', 1))), STYLES, NUMBERING);
    expect(fragment.paragraphs).toEqual(['a) Premier']);
    expect(fragment.runs).toEqual([{ start: 0, end: 3, pt: 16 }, { start: 3, end: 10, bold: true, pt: 16 }]);
  });

  it('writes a list’s label bold where Word’s is: as its paragraph’s mark, unless its level says otherwise', () => {
    const numbering = (level: string) => `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1)"/>${level}</w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
    const bold = (mark: string, level = '') => {
      const { fragment } = readText(doc(p(r('Calcule'), list('1') + mark)), STYLES, numbering(level));
      expect(fragment.paragraphs).toEqual(['1) Calcule']);
      return (fragment.runs ?? []).filter((run) => run.bold).map(({ start, end }) => [start, end]);
    };
    const [mark, off, on] = ['<w:rPr><w:b/></w:rPr>', '<w:rPr><w:b w:val="0"/></w:rPr>', '<w:rPr><w:b/></w:rPr>'];
    expect(bold(mark)).toEqual([[0, 3]]);
    expect(bold('')).toEqual([]);
    expect(bold(mark, off)).toEqual([]);
    expect(bold('', on)).toEqual([[0, 3]]);
  });

  it('takes the fonts a file names by its theme, as Word shows them', () => {
    const theme = '<a:theme xmlns:a="a"><a:themeElements><a:fontScheme><a:majorFont><a:latin typeface="Calibri Light"/><a:cs typeface=""/></a:majorFont>'
      + '<a:minorFont><a:latin typeface="Calibri"/><a:cs typeface=""/><a:font script="Jpan" typeface="MS Mincho"/><a:font script="Arab" typeface="Arial"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>';
    const styles = `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/><w:sz w:val="32"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/><w:rPr><w:rFonts w:asciiTheme="majorHAnsi" w:hAnsiTheme="majorHAnsi"/></w:rPr></w:style></w:styles>`;
    const read = (own: string, from?: string) => {
      const [item] = docxWritingFrom(doc(own), styles, undefined, undefined, from).items;
      return item.kind === 'text' ? item.fragment.runs?.map((run) => run.font) : null;
    };
    const words = p(r('Calcule')) + p(r('احسب')) + p(r('Titre'), '<w:pStyle w:val="Titre1"/>');
    expect(read(words, theme)).toEqual(['calibri', 'arial', 'calibri']);
    // A font said by name on the words themselves wins; a file with no theme says none.
    expect(read(p(r('Calcule', '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>')), theme)).toEqual(['arial']);
    expect(read(words)).toEqual([undefined, undefined, undefined]);
  });

  it('reads indents and the room a paragraph sets itself, and the room its style puts after it, but not before', () => {
    const { fragment } = readText(doc(
      p(r('Retrait'), '<w:ind w:left="1440"/>') + p(r('Petit retrait'), '<w:ind w:left="284"/>') + p(r('Suspendu'), '<w:ind w:left="720" w:hanging="720"/>')
      + p(r('Espace'), '<w:spacing w:before="240" w:after="120"/>') + p(r('Comme le style'), '<w:spacing w:after="200"/>')
      + p(r('Automatique'), '<w:spacing w:before="100" w:beforeAutospacing="1"/>') + p(r('Très loin'), '<w:ind w:start="9000"/>'),
    ), `<w:styles ${W}><w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="200"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`);
    expect(fragment.layout).toEqual([
      { index: 0, indent: 2, after: 10 }, { index: 1, indentStart: 14.2, after: 10 }, { index: 2, indent: 1, firstLine: -36, after: 10 }, { index: 3, before: 12, after: 6 },
      { index: 4, after: 10 }, { index: 5, after: 10 }, { index: 6, indent: 6, after: 10 },
    ].map((item) => ({ ...item, spacing: 'compact' as const })));
    // Word's « no space between paragraphs of the same style » closes them up.
    const { fragment: close } = readText(doc(p(r('Serré'), '<w:contextualSpacing/>')), `<w:styles ${W}><w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="200"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`);
    expect(close.layout).toEqual([{ index: 0, spacing: 'compact' }]);
  });

  it('keeps the line spacing Word’s usual says, for Latin words alone', () => {
    const styles = (line: number) => `<w:styles ${W}><w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;
    // A blank line is room to write in, and Arabic letters need the paper's own line.
    const words = p(r('Calcule')) + p('') + p(r('احسب'), '<w:bidi/>') + p(r('احسب'));
    const layout = (line: number) => readText(doc(words), styles(line)).fragment.layout?.map(({ index, spacing, lineSpacing }) => ({ index, spacing, lineSpacing }));
    expect(layout(259)?.filter((item) => item.lineSpacing)).toEqual([{ index: 0, spacing: undefined, lineSpacing: { lines: 1.08 } }]);
    expect(layout(276)?.[0].lineSpacing).toEqual({ lines: 1.15 });
    // The steps the paper has stay its own.
    expect(layout(240)?.[0]).toEqual({ index: 0, spacing: 'compact', lineSpacing: undefined });
    expect(layout(360)?.[0]).toEqual({ index: 0, spacing: 'normal', lineSpacing: undefined });
    expect(layout(480)?.[0]).toEqual({ index: 0, spacing: 'airy', lineSpacing: undefined });
  });

  it('keeps a line spacing said exactly, in lines or in points', () => {
    const spaced = (line: number, rule: string) => `<w:spacing w:line="${line}" w:lineRule="${rule}"/>`;
    const spacing = (...paragraphs: string[]) => {
      const layout = readText(doc(p(r('Avant')) + paragraphs.join('') + p(r('Après')))).fragment.layout ?? [];
      return paragraphs.map((_, index) => { const said = layout.find((item) => item.index === index + 1); return said?.lineSpacing ?? said?.spacing; });
    };
    expect(spacing(p(r('Calcule'), spaced(420, 'auto')), p(r('Calcule'), spaced(360, 'exact')), p(r('Calcule'), spaced(300, 'auto')))).toEqual([{ lines: 1.75 }, { pt: 18 }, { lines: 1.25 }]);
    // A blank line as low as Word shows it: the hair between two exercises.
    expect(spacing(p('', spaced(40, 'exact')))).toEqual([{ pt: 2 }]);
    // Never so low that it cuts its own words, in Arabic sooner; « at least » only where it is more than they take.
    expect(spacing(p(r('Calcule'), spaced(160, 'exact')), p(r('احسب'), spaced(240, 'exact')), p(r('احسب'), spaced(360, 'exact')))).toEqual([undefined, undefined, { pt: 18 }]);
    expect(spacing(p(r('Calcule'), spaced(120, 'atLeast')), p(r('Calcule'), spaced(480, 'atLeast')))).toEqual([undefined, { pt: 24 }]);
    // The last said is the one kept: a paragraph's own multiple over its style's points, and the other way round.
    const styled = (rule: string, line: number) => `<w:styles ${W}><w:docDefaults><w:pPrDefault><w:pPr>${spaced(line, rule)}</w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;
    expect(readText(doc(p(r('Calcule'), spaced(420, 'auto'))), styled('exact', 400)).fragment.layout).toEqual([{ index: 0, lineSpacing: { lines: 1.75 } }]);
    expect(readText(doc(p(r('Calcule'), spaced(400, 'exact'))), styled('auto', 420)).fragment.layout).toEqual([{ index: 0, lineSpacing: { pt: 20 } }]);
  });

  it('keeps the indents of both sides and of the first line exactly, inside the page', () => {
    const layout = (ind: string, words = r('Calcule'), more = '') => {
      const { index: _index, ...said } = readText(doc(p(words, `<w:ind ${ind}/>${more}`))).fragment.layout?.[0] ?? { index: 0 };
      return said;
    };
    expect(layout('w:left="502" w:right="568" w:firstLine="284"')).toEqual({ spacing: 'compact', indentStart: 25.1, indentEnd: 28.4, firstLine: 14.2 });
    expect(layout('w:left="425" w:hanging="65"')).toEqual({ spacing: 'compact', indentStart: 21.25, firstLine: -3.25 });
    // The start of an Arabic line is on its right, as Word's.
    expect(layout('w:left="360" w:right="568"', r('احسب', '<w:rtl/>'), '<w:bidi/>')).toEqual({ direction: 'rtl', indentStart: 18, indentEnd: 28.4 });
    // In Word's margin there is the paper's frame; a hair says nothing; and words keep room to be written in.
    expect(layout('w:left="-1134" w:right="-851" w:firstLine="2"')).toEqual({ spacing: 'compact' });
    expect(layout('w:left="284" w:hanging="720"')).toEqual({ spacing: 'compact', indentStart: 14.2, firstLine: -14.2 });
    expect(layout('w:left="5000" w:right="5000"')).toEqual({ spacing: 'compact', indent: 6 });
    // « 1)⇥Calcule »: the editor lines the words after the tab up with those under them, no stop said.
    expect(layout('w:left="425" w:hanging="425"', '<w:r><w:t>1)</w:t><w:tab/><w:t>Calcule</w:t></w:r>')).toEqual({ spacing: 'compact', indentStart: 21.25, firstLine: -21.25 });
  });

  it('keeps an instruction with what it is about', () => {
    const table = tbl(tr(tc(p(r('12 + 5'), '<w:keepNext/>')) + tc(p(r('17')))) + tr(tc(p(r('3 + 4'))) + tc(p(''))));
    const kept = (body: string, styles?: string) => {
      const [first] = docxWritingFrom(doc(body), styles).items;
      return first.kind === 'text' ? first.fragment.layout?.filter((item) => item.keepNext).map((item) => item.index) ?? [] : null;
    };
    // Said by Word, by the paragraph or its style.
    expect(kept(p(r('Un')) + p(r('Deux'), '<w:keepNext/>') + p(r('Trois')))).toEqual([1]);
    expect(kept(p(r('Un'), '<w:pStyle w:val="K"/>') + p(r('Deux'), '<w:pStyle w:val="K"/><w:keepNext w:val="0"/>') + p(r('Trois')), `<w:styles ${W}><w:style w:type="paragraph" w:styleId="K"><w:name w:val="K"/><w:pPr><w:keepNext/></w:pPr></w:style></w:styles>`)).toEqual([0]);
    // From its number down, blank lines and all, over a table; the question before it goes its own way.
    expect(kept(p(r('1) Calcule.')) + p(r('6)Je trace :')) + p(r('- La droite (d1).')) + p(r('- La droite (d2).')) + table)).toEqual([1, 2, 3]);
    expect(kept(p(r('5) أرتب')) + p(r('من الأصغر')) + table)).toEqual([0, 1]);
    expect(kept(p(r('Un texte.')) + p(r('Complète le tableau :')) + table)).toEqual([1]);
    expect(kept(p(r('Un texte.')) + p(r('Bon courage')) + table)).toEqual([]);
    // Over words: the exercise's title and a numbered instruction that asks; not every line, nor a decimal number.
    expect(kept(p(r('Exercice 2')) + p(r('1) Calcule :')) + p(r('2) Écris ton nom.')) + p(r('3.5 + 2 :')) + p(r('Nom :')) + p(r('Fin')))).toEqual([0, 1]);
    expect(kept(p(r('Exercice 2')) + p(r('1) Calcule :'), '<w:pageBreakBefore/>') + p(r('Fin')))).toEqual([1]);
    // Never the paper's last words, and nothing of it in a cell.
    expect(kept(p(r('Un')) + p(r('2) Relis :')))).toEqual([]);
    expect(JSON.stringify(docxWritingFrom(doc(p(r('Un')) + table)).items)).not.toContain('keepNext');
  });

  it('keeps a heading’s font and size, and the colour its words have over their style’s', () => {
    const styles = `<w:styles ${W}><w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/><w:rPr><w:rFonts w:ascii="Arial"/><w:b/><w:color w:val="2F5496"/><w:sz w:val="32"/></w:rPr></w:style></w:styles>`;
    const { fragment } = readText(doc(
      p(r('Exercice 1'), '<w:pStyle w:val="Titre1"/>')
      + p(r('Exercice 2', '<w:rFonts w:ascii="Calibri"/><w:color w:val="C00000"/><w:sz w:val="40"/><w:highlight w:val="yellow"/>'), '<w:pStyle w:val="Titre1"/>'),
    ), styles);
    expect(fragment.layout).toEqual([{ index: 0, title: true, spacing: 'compact', keepNext: true }, { index: 1, title: true, spacing: 'compact' }]);
    expect(fragment.runs).toEqual([{ start: 0, end: 10, font: 'arial', pt: 16 }, { start: 11, end: 21, font: 'calibri', color: 'c00000', highlight: 'yellow', pt: 20 }]);
  });

  it('tells what it leaves out, where it stands', () => {
    const { items, notes } = docxWritingFrom(doc(
      p(r('Observe la figure') + drawing('rId5'))
      + p(r('Calcule ') + '<m:oMath><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath>')
      + p('<w:r><w:br w:type="page"/></w:r>' + r('Exercice 2')),
    ));
    // The page break is kept (Step 3): « Exercice 2 » begins a page.
    // The equation is written as the paper's maths (Step 4).
    expect(items).toEqual([{ kind: 'text', fragment: { paragraphs: ['Observe la figure', 'Calcule 1/2', 'Exercice 2'], layout: [{ index: 0, spacing: 'compact' }, { index: 1, spacing: 'compact' }, { index: 2, spacing: 'compact', pageBreak: true }] } }]);
    expect(groupDocxNotes(notes)).toEqual([
      { kind: 'picture', count: 1, near: ['Observe la figure'] },
      { kind: 'mathConverted', count: 1, near: ['Calcule 1/2'] },
    ]);
  });

  it('reads a text box’s words after its paragraph, once', () => {
    const box = '<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx><w:txbxContent>'
      + p(r('Dans la boîte')) + '</w:txbxContent></wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox><w:txbxContent>'
      + p(r('Dans la boîte')) + '</w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r>';
    const { fragment, notes } = readText(doc(p(r('Avant') + box) + p(r('Après'))));
    expect(fragment.paragraphs).toEqual(['Avant', 'Dans la boîte', 'Après']);
    expect(notes.map((note) => note.kind)).toEqual(['textBox']);
  });
});

describe('the Word file itself', () => {
  const file = (entries: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(entries).map(([name, value]) => [name, strToU8(value)])));
  const refusal = (bytes: Uint8Array) => { try { readDocxWriting(bytes); return null; } catch (error) { return error instanceof DocxRefused ? error.reason : String(error); } };

  it('reads a package with its styles, lists and a page header it tells about', () => {
    const read = readDocxWriting(file({
      '[Content_Types].xml': '<Types/>',
      'word/document.xml': EXERCISE,
      'word/styles.xml': STYLES,
      'word/numbering.xml': NUMBERING,
      'word/header1.xml': `<w:hdr ${W}>${p(r('Ministère de l’Éducation'))}</w:hdr>`,
    }));
    expect(read.items.length === 1 && read.items[0].kind === 'text' && read.items[0].fragment.paragraphs).toHaveLength(10);
    expect(read.notes).toEqual([{ kind: 'header', near: 'Ministère de l’Éducation' }]);
  });

  it('refuses what it cannot read, saying why', () => {
    expect(refusal(strToU8('pas un zip'))).toBe('notDocx');
    expect(refusal(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).toBe('protected');
    expect(refusal(file({ 'other.txt': 'x' }))).toBe('notDocx');
    expect(refusal(file({ 'word/document.xml': EXERCISE, 'word/vbaProject.bin': 'macro' }))).toBe('macro');
    expect(refusal(file({ 'word/document.xml': doc(p('') + p(r('   '))) }))).toBe('empty');
    expect(refusal(file({ 'word/document.xml': doc(Array.from({ length: 1300 }, () => p(r('ligne'))).join('')) }))).toBe('tooLong');
    expect(refusal(file({ 'word/document.xml': '<!DOCTYPE x [<!ENTITY a "b">]><w:document/>' }))).toBe('notDocx');
  });
});

describe('placing the Word file’s writing on the paper', () => {
  const fragment = readText(EXERCISE, STYLES, NUMBERING).fragment;
  const words: WordItem[] = [{ kind: 'text', fragment }];
  let ids = 0;
  const newId = () => `new${ids++ || ''}`;
  const withQuestion = () => {
    const paper = clearedPaper(emptyPaper());
    const question = createQuestion('short_answer', { prompt: 'Question existante', points: 2 });
    return insertPaperQuestion(paper, null, question);
  };

  it('inserts at the caret between two paragraphs, the caret after the last word imported', () => {
    const base = withWritingBlock(clearedPaper(emptyPaper()), { kind: 'text', id: 'w1', partId: null, beforeQuestionId: null, paragraphs: ['Avant', 'Après'] })!;
    const at = { partId: null, beforeQuestionId: null, id: 'w1', start: 6, end: 6 };
    ids = 0;
    const placed = placeWordItems(base, words, 'caret', at, newId);
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    const block = placed.paper.freeBlocks![0];
    expect(block.kind === 'text' && block.paragraphs.slice(0, 2)).toEqual(['Avant', 'Lis attentivement chaque exercice.']);
    expect(block.kind === 'text' && block.paragraphs.at(-1)).toBe('Bon courage !Après');
    expect(freeValue(block).slice(0, placed.focus.start).endsWith('Bon courage !')).toBe(true);
  });

  it('adds at the end, keeping the questions and their points; replaces only when asked', () => {
    const paper = withQuestion();
    ids = 0;
    const end = placeWordItems(paper, words, 'end', null, newId);
    if (end.outcome !== 'placed') throw new Error(end.outcome);
    expect(questionCount(end.paper)).toBe(1);
    expect(end.paper.freeBlocks?.at(-1)).toMatchObject({ id: 'new', partId: paper.parts[0].id, beforeQuestionId: null });
    ids = 0;
    const replaced = placeWordItems(paper, words, 'replace', null, newId);
    if (replaced.outcome !== 'placed') throw new Error(replaced.outcome);
    expect(questionCount(replaced.paper)).toBe(0);
    // The file's lines are as tight as Word's: so is the paper it makes, and nothing else of its heading changes.
    expect(replaced.paper.header).toEqual({ ...paper.header, spacing: 'compact' });
    expect(replaced.paper.freeBlocks).toHaveLength(1);
  });

  it('leaves the spacing of a paper it only joins, and the one a teacher chose', () => {
    const paper = withQuestion();
    const end = placeWordItems(paper, words, 'end', null, newId);
    if (end.outcome !== 'placed') throw new Error(end.outcome);
    expect(end.paper.header.spacing).toBeUndefined();
    const airy = placeWordItems({ ...paper, header: { ...paper.header, spacing: 'airy' } }, words, 'replace', null, newId);
    if (airy.outcome !== 'placed') throw new Error(airy.outcome);
    expect(airy.paper.header.spacing).toBe('airy');
  });

  it('refuses a caret that is no longer on the paper', () => {
    const paper = withQuestion();
    expect(wordCaret(paper, { partId: 'gone', beforeQuestionId: null, start: 0, end: 0 })).toBeNull();
    expect(placeWordItems(paper, words, 'caret', { partId: null, beforeQuestionId: null, id: 'gone', start: 0, end: 0 }, newId)).toEqual({ outcome: 'caret' });
  });
});

describe('tables and pictures in reading order', () => {
  const lookup: PictureLookup = (id) => (id === 'rIdPng' ? 0 : id === 'rIdLogo' ? 1 : id === 'rIdLink' ? 'linkedPicture' : id === 'rIdEmf' ? 'pictureFormat' : 'picture');

  it('keeps a table as editable cells, its header and its columns’ alignment, with the words around it', () => {
    const { items, notes } = docxWritingFrom(doc(
      p(r('Complète le tableau :'))
      + tbl(
        tr(tc(p(r('Nombre', '<w:b/>'))) + tc(p(r('Divisible par 2', '<w:b/>'))))
        + tr(tc(p(r('14'), '<w:jc w:val="center"/>')) + tc(p('')))
        + tr(tc(p(r('25'), '<w:jc w:val="center"/>')) + tc(p(r('non'))))
      )
      + p(r('Bon courage !')),
    ));
    expect(items).toEqual([
      { kind: 'text', fragment: { paragraphs: ['Complète le tableau :'], layout: [{ index: 0, spacing: 'compact', keepNext: true }] } },
      { kind: 'table', rows: [['Nombre', 'Divisible par 2'], ['14', ''], ['25', 'non']], align: ['center', 'left'], header: true, rightToLeft: false,
        // Its file says no line: Word draws none.
        borders: 'none', look: { padding: { top: 0, end: 1.9, bottom: 0, start: 1.9 } },
        formats: [{ row: 0, column: 0, layout: [{ index: 0, align: 'left' }] }] },
      { kind: 'text', fragment: { paragraphs: ['Bon courage !'], layout: [{ index: 0, spacing: 'compact' }] } },
    ]);
    expect(notes).toEqual([]);
  });

  it('marks the header Word repeats, and keeps a cell’s lines', () => {
    const { items } = docxWritingFrom(doc(tbl(
      tr(tc(p(r('A'))) + tc(p(r('B'))), '<w:tblHeader/>')
      + tr(tc(p(r('un')) + p(r('deux'))) + tc(p(r('x') + '<w:r><w:br/></w:r>' + r('y')))),
    )));
    expect(items[0]).toMatchObject({ kind: 'table', header: true, rows: [['A', 'B'], ['un\ndeux', 'x\ny']] });
  });

  it('keeps merged cells, joins a nested table to the one that holds it, and a cell of more lines than one holds', () => {
    const { items, notes } = docxWritingFrom(doc(tbl(
      tr(tc(p(r('Titre')), '<w:gridSpan w:val="2"/>') + tc(p(r('C'))))
      + tr(tc(p(r('a')), '<w:vMerge w:val="restart"/>') + tc(tbl(tr(tc(p(r('in1'))) + tc(p(r('in2')))) + tr(tc(p(r('in3'))) + tc(p(''))))) + tc(p(r('1')) + p(r('2')) + p(r('3')) + p(r('4')) + p(r('5')) + p(r('6')) + p(r('7')) + p(r('8')) + p(r('9'))))
      + tr(tc(p(''), '<w:vMerge/>') + tc(p(r('b'))) + tc(p(r('c')))),
    )));
    expect(items[0]).toMatchObject({ kind: 'table', rows: [['Titre', '', '', 'C'], ['a', 'in1', 'in2', '1 2 3 4 5 6 7 8 9'], ['', 'in3', '', ''], ['', 'b', '', 'c']],
      merges: [{ row: 0, column: 0, rows: 1, columns: 3 }, { row: 1, column: 0, rows: 3, columns: 1 }, { row: 1, column: 3, rows: 2, columns: 1 }, { row: 3, column: 1, rows: 1, columns: 2 }] });
    expect(groupDocxNotes(notes).map((note) => [note.kind, note.near])).toEqual([
      ['nestedTable', ['Titre | C']], ['cellLines', ['Titre | C']],
    ]);
  });

  it('reads a one-cell frame as its words, their formatting kept', () => {
    const { items, notes } = docxWritingFrom(doc(tbl(tr(tc(p(r('Lis bien la consigne', '<w:b/>')) + p(r('puis réponds.')))))));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'text', fragment: { paragraphs: ['Lis bien la consigne', 'puis réponds.'], runs: [{ start: 0, end: 20, bold: true }] } });
    expect(notes).toEqual([{ kind: 'tableFrame', near: 'Lis bien la consigne' }]);
  });

  it('writes a table too wide for the paper as text, a row to a line', () => {
    const wide = tbl(tr(Array.from({ length: 13 }, (_, index) => tc(p(r(String(index))))).join('')) + tr(Array.from({ length: 13 }, () => tc(p(''))).join('')));
    const { items, notes } = docxWritingFrom(doc(wide));
    expect(items).toEqual([{ kind: 'text', fragment: { paragraphs: [Array.from({ length: 13 }, (_, index) => index).join('\t')] } }]);
    expect(notes.map((note) => note.kind)).toEqual(['tableAsText']);
  });

  it('places pictures after their words, at their width and shape, and tells what it cannot bring', () => {
    const { items, notes } = docxWritingFrom(doc(
      p(r('Observe la figure :') + drawing('rIdPng'))
      + p(drawing('rIdLogo', '<wp:extent cx="1800000" cy="1800000"/>'), '<w:jc w:val="center"/>')
      + p(r('encore') + drawing('rIdPng', '<wp:extent cx="3600000" cy="1800000"/>', 'wp:anchor'))
      + p(drawing('rIdLink') + drawing('rIdEmf') + r('Fin'))
      + tbl(tr(tc(p(drawing('rIdPng'))) + tc(p(r('x'))))),
    ), undefined, undefined, lookup);
    expect(items.map((item) => item.kind === 'picture' ? [item.picture, Math.round(item.width!), item.ratio, item.align] : item.kind)).toEqual([
      'table', [1, 50, 1, 'center'], 'text', [0, 100, 2, 'left'], 'text', 'table',
    ]);
    // Beside its words on their line, as Word has it: a row without lines.
    expect(items[0]).toMatchObject({ rows: [['Observe la figure :', '']], borders: 'none', layout: true, placement: { left: 0 }, pictures: [{ row: 0, column: 1, picture: 0, width: 100, ratio: 2 }] });
    // The one in the table stays in its cell.
    expect(items.at(-1)).toMatchObject({ rows: [['', 'x']], pictures: [{ row: 0, column: 0, picture: 0, width: 100, ratio: 2 }] });
    expect(groupDocxNotes(notes).map((note) => [note.kind, note.near])).toEqual([
      ['linkedPicture', ['Fin']], ['pictureFormat', ['Fin']], ['floatingPicture', ['encore']],
    ]);
  });

  it('keeps a picture among words where it stands, on its own line, and tells it', () => {
    const { items, notes } = docxWritingFrom(doc(p(r('A') + drawing('rIdPng') + r('B') + drawing('rIdLogo') + r('C'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>')
      + p(drawing('rIdLogo') + r('Légende'))), undefined, undefined, lookup);
    expect(items.map((item) => item.kind === 'picture' ? item.picture : item.kind === 'text' ? item.fragment.paragraphs : item.kind))
      .toEqual([['A'], 0, ['B'], 1, ['C'], 'table']);
    // One before its words is on their line too.
    expect(items.at(-1)).toMatchObject({ rows: [['', 'Légende']], pictures: [{ row: 0, column: 0, picture: 1 }] });
    expect(groupDocxNotes(notes).map((note) => [note.kind, note.near])).toEqual([['inlinePicture', ['A', 'B']]]);
  });

  it('reads a cropped picture cut as in Word, and a right-to-left paragraph’s picture on the right', () => {
    const cropped = '<w:r><w:drawing><wp:inline><wp:extent cx="3600000" cy="900000"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rIdPng"/><a:srcRect l="10000"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    const { items, notes } = docxWritingFrom(doc(p(cropped, '<w:bidi/>')), undefined, undefined, lookup);
    expect(items).toEqual([{ kind: 'picture', picture: 0, width: 100, ratio: 4, align: 'right', near: '', crop: { left: 10, top: 0, right: 0, bottom: 0 } }]);
    expect(notes).toEqual([]);
  });

  it('prepares each picture once, sized as Word placed it; one the browser cannot draw is left out and told', async () => {
    const read = docxWritingFrom(doc(p(drawing('rIdPng')) + p(drawing('rIdLogo')) + p(drawing('rIdPng', '<wp:extent cx="9000000" cy="1000000"/>'))), undefined, undefined, lookup);
    read.pictures = [{ mediaType: 'image/png', bytes: new Uint8Array([1]) }, { mediaType: 'image/gif', bytes: new Uint8Array([2]) }];
    let prepared = 0;
    const { items, notes } = await resolveDocxPictures(read, async (picture) => {
      prepared += 1;
      if (picture.mediaType === 'image/gif') throw new Error('unreadable');
      return { src: 'data:image/png;base64,AA==', ratio: 4 };
    });
    expect(prepared).toBe(2);
    // 100 mm of a 192 mm writing width; a picture wider than the page stops at the page.
    expect(items).toEqual([
      { kind: 'image', src: 'data:image/png;base64,AA==', width: 52, ratio: 2, align: 'left' },
      { kind: 'image', src: 'data:image/png;base64,AA==', width: 100, ratio: 9, align: 'left' },
    ]);
    expect(notes).toEqual([{ kind: 'picture', near: '' }]);
  });
});

describe('a Word package’s pictures', () => {
  const png = (width: number, height: number) => {
    const bytes = new Uint8Array(32);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x89504e47);
    view.setUint32(16, width);
    view.setUint32(20, height);
    return bytes;
  };
  const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.emf"/>
    <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.org/a.png" TargetMode="External"/>
    <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/huge.png"/>
  </Relationships>`;

  it('finds each picture by its relationship, once, and leaves out linked, unsupported and oversized ones', () => {
    const read = readDocxWriting(zipSync({
      'word/document.xml': strToU8(doc(p(r('Figure') + drawing('rId1')) + p(drawing('rId1')) + p(drawing('rId2') + drawing('rId3') + drawing('rId4') + r('fin')))),
      'word/_rels/document.xml.rels': strToU8(rels),
      'word/media/image1.png': png(400, 200),
      'word/media/image2.emf': new Uint8Array([1, 2, 3]),
      'word/media/huge.png': png(20_000, 100),
    }));
    expect(read.pictures).toHaveLength(1);
    expect(read.items.flatMap((item) => (item.kind === 'picture' ? [item.picture] : item.kind === 'table' ? (item.pictures ?? []).map(({ picture }) => picture) : []))).toEqual([0, 0]);
    expect(read.notes.map((note) => note.kind)).toEqual(['pictureFormat', 'linkedPicture', 'picture']);
  });
});

describe('placing tables and pictures', () => {
  let ids = 0;
  const newId = () => `b${ids++}`;
  const table = (rightToLeft = false): WordItem => ({ kind: 'table', rows: [['A', 'B'], ['1', '2']], align: ['left', 'center'], header: true, rightToLeft });
  const image: WordItem = { kind: 'image', src: 'data:image/png;base64,AA==', width: 50, ratio: 2, align: 'center' };
  const words = (...paragraphs: string[]): WordItem => ({ kind: 'text', fragment: { paragraphs } });

  it('cuts the words at the caret and puts the file between, in order, the caret after its last words', () => {
    const base = withWritingBlock(clearedPaper(emptyPaper()), { kind: 'text', id: 'w1', partId: null, beforeQuestionId: null, paragraphs: ['Avant', 'Après'] })!;
    const placed = placeWordItems(base, [words('Intro'), table(), image, words('Fin')], 'caret', { partId: null, beforeQuestionId: null, id: 'w1', start: 6, end: 6 }, newId);
    if (placed.outcome !== 'placed') throw new Error(placed.outcome);
    const blocks = placed.paper.freeBlocks!;
    expect(blocks.map((block) => block.kind === 'text' ? block.paragraphs : block.kind)).toEqual([['Avant', 'Intro'], 'table', 'image', ['Fin', 'Après']]);
    expect(placed.focus).toMatchObject({ id: blocks[3].id, start: 3, end: 3 });
  });

  it('turns a table’s columns to the direction the paper writes in', () => {
    const arabic = clearedPaper(emptyPaper({ language: 'ar' }));
    const placed = placeWordItems(arabic, [table(false)], 'end', null, newId);
    const french = placeWordItems(clearedPaper(emptyPaper({ language: 'fr' })), [table(true)], 'end', null, newId);
    const same = placeWordItems(arabic, [table(true)], 'end', null, newId);
    const rowsOf = (result: typeof placed) => result.outcome === 'placed' && result.paper.freeBlocks?.[0].kind === 'table' ? [result.paper.freeBlocks[0].rows[0], result.paper.freeBlocks[0].align] : null;
    expect(rowsOf(placed)).toEqual([['B', 'A'], ['center', 'left']]);
    expect(rowsOf(french)).toEqual([['B', 'A'], ['center', 'left']]);
    expect(rowsOf(same)).toEqual([['A', 'B'], ['left', 'center']]);
  });

  it('puts the caret after a last table, and refuses more pictures than the paper has room for', () => {
    const placed = placeWordItems(clearedPaper(emptyPaper()), [words('Tableau'), table()], 'end', null, newId);
    expect(placed.outcome === 'placed' && placed.focus).toEqual({ partId: null, beforeQuestionId: null, start: 0, end: 0 });
    const many = Array.from({ length: 13 }, () => image);
    expect(placeWordItems(clearedPaper(emptyPaper()), many, 'end', null, newId)).toEqual({ outcome: 'pictures', count: 13, room: 12 });
  });
});

describe('a Word file’s pages', () => {
  const pageBreak = '<w:r><w:br w:type="page"/></w:r>';
  const layoutOf = (items: ReturnType<typeof docxWritingFrom>['items']) =>
    items.map((item) => item.kind === 'text' ? [item.fragment.paragraphs, item.fragment.layout ?? []] : item.kind);

  it('keeps Word’s page breaks: the next words begin a page, blank lines before them left out', () => {
    const { items } = docxWritingFrom(doc(
      p(r('Exercice 1') + pageBreak + r('Exercice 2'))
      + p(r('Fin de la page 2') + pageBreak)
      + p('') + p('')
      + p(r('Exercice 3'))
      + p(r('Exercice 4'), '<w:pageBreakBefore/>'),
    ));
    expect(layoutOf(items)).toEqual([[
      ['Exercice 1', 'Exercice 2', 'Fin de la page 2', 'Exercice 3', 'Exercice 4'],
      [{ index: 0, spacing: 'compact' }, { index: 1, spacing: 'compact', pageBreak: true, keepNext: true }, { index: 2, spacing: 'compact' }, { index: 3, spacing: 'compact', pageBreak: true }, { index: 4, spacing: 'compact', pageBreak: true }],
    ]]);
  });

  it('holds a break before a table on an empty line, and tells one inside a cell', () => {
    const { items, notes } = docxWritingFrom(doc(
      p(r('Avant') + pageBreak)
      + tbl(tr(tc(p(r('A'))) + tc(p(r('B') + pageBreak)))),
    ));
    expect(layoutOf(items)).toEqual([[['Avant', ''], [{ index: 0, spacing: 'compact' }, { index: 1, pageBreak: true }]], 'table']);
    expect(notes.map((note) => note.kind)).toEqual(['pageBreak']);
  });

  it('names the fonts the paper replaces, tells a page in landscape, and lines like the school’s header', () => {
    const landscape = `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>`
      + p(r('المملكة المغربية', '<w:rFonts w:cs="Traditional Arabic"/><w:rtl/>'))
      + p(r('Nom et prénom : ……', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'))
      + p(r('Exercice 1', '<w:rFonts w:ascii="Wingdings"/>'))
      + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/></w:sectPr></w:body></w:document>';
    const { notes } = docxWritingFrom(landscape);
    expect(groupDocxNotes(notes)).toEqual([
      { kind: 'pageLayout', count: 1, near: [''] },
      // Traditional Arabic is one of the paper's fonts now (writingControls): kept, not replaced.
      { kind: 'fonts', count: 1, near: ['Times New Roman'] },
      { kind: 'headerLike', count: 2, near: ['المملكة المغربية', 'Nom et prénom : ……'] },
      // Words in Wingdings are its pictures, not letters: a gap a word (see wordImportReview).
      { kind: 'symbol', count: 2, near: ['… …'] },
    ]);
  });

  it('says nothing of a portrait page in one column without header words', () => {
    expect(docxWritingFrom(doc(p(r('Calcule.')))).notes).toEqual([]);
  });
});

describe('a letterhead with a logo at each side', () => {
  const lookup: PictureLookup = (id) => (id === 'crest' ? 0 : 1);
  const image = (id: string, wrap: string, inner = '') => `<w:r><w:drawing><${wrap}>${inner}<wp:extent cx="1080000" cy="720000"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></${wrap}></w:drawing></w:r>`;
  const square = '<wp:wrapSquare wrapText="bothSides"/>';
  const from = (mm: number) => `<wp:positionH relativeFrom="column"><wp:posOffset>${mm * 36000}</wp:posOffset></wp:positionH>`;
  // 40 mm for the crest, 120 mm for the words and the other logo.
  const head = (floating: string, { bidi = false, borders = 'nil' } = {}) => {
    const cell = (inner: string, width: number) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
    const lines = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="${borders}"/>`).join('');
    const table = `<w:tbl><w:tblPr>${bidi ? '<w:bidiVisual/>' : ''}<w:tblW w:w="9071" w:type="dxa"/><w:tblBorders>${lines}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="2268"/><w:gridCol w:w="6803"/></w:tblGrid>`
      + `<w:tr>${cell(p(image('crest', 'wp:inline')), 2268)}${cell(p(floating + r('Académie')) + p(r('Évaluation')), 6803)}</w:tr></w:tbl>`;
    const found = docxWritingFrom(doc(table), STYLES, NUMBERING, lookup).items.find((item) => item.kind === 'table');
    if (found?.kind !== 'table') throw new Error('no table');
    return { row: found.rows[0], widths: found.widths, pictures: found.pictures?.map(({ picture, column, align }) => [picture, column, align ?? found.align[column]]) };
  };

  it('keeps the words between the two, the logo beside them in a column of its own', () => {
    const { row, widths, pictures } = head(image('logo', 'wp:anchor', from(88) + square));
    expect(row).toEqual(['', 'Académie\nÉvaluation', '']);
    expect(pictures).toEqual([[0, 0, 'left'], [1, 2, 'right']]);
    // As wide as the logo and a little room, taken from its words' cell.
    expect(widths!.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100, 0);
    expect(widths![2]).toBeCloseTo(((30 + 4.5) / 160) * 100, 0);
  });

  it('finds its side in its cell, not on the page', () => {
    // Its middle 65 mm from the edge of a cell of 120 mm: past the cell's half, not the page's.
    expect(head(image('logo', 'wp:anchor', from(50) + square)).pictures![1]).toEqual([1, 2, 'right']);
    const left = head(image('logo', 'wp:anchor', from(0) + square));
    expect(left.row).toEqual(['', '', 'Académie\nÉvaluation']);
    expect(left.pictures![1]).toEqual([1, 1, 'left']);
  });

  it('leaves a table with lines its columns, and a logo among the words where it was', () => {
    expect(head(image('logo', 'wp:anchor', from(88) + square), { borders: 'single' }).row).toHaveLength(2);
    expect(head(image('logo', 'wp:inline')).row).toHaveLength(2);
  });
});

describe('a school year in Arabic writing', () => {
  const RTL = '<w:rtl/>';
  const read = (runs: string) => docxWritingFrom(doc(p(runs, '<w:bidi/>')), STYLES, NUMBERING).items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : []));

  it('goes in the order Word shows, in one run or several', () => {
    expect(read(r('السنة الدراسية : 2024/2023', RTL))).toEqual(['السنة الدراسية : 2023/2024']);
    expect(read(r('2024', RTL) + r('/', RTL) + r('2023', RTL))).toEqual(['2023/2024']);
  });

  it('goes so after words that say it, whatever follows', () => {
    expect(read(r('الموسم الدراسي 2024/2023 الدورة الأولى', RTL))).toEqual(['الموسم الدراسي 2023/2024 الدورة الأولى']);
    expect(read(r('السَّنة الدراسية: 2024/2023 - الدورة 1', RTL))).toEqual(['السَّنة الدراسية: 2023/2024 - الدورة 1']);
  });

  it('is never seen in a calculation: its two numbers stay where they were written', () => {
    for (const text of ['2027/2026 + 1', '1 + 2027/2026', 'احسب 2027/2026 + 1', 'احسب : 2027/2026', 'أ) 2027/2026', '2027/2026 = 2026/2025', 'السنة 2027/2026 + 1']) {
      expect(read(r(text, RTL))).toEqual([text]);
    }
    expect(read(r('2027', RTL) + r('/', RTL) + r('2026', RTL) + r(' + 1', RTL))).toEqual(['2027/2026 + 1']);
  });

  it('stays as written where Word shows it so, or already in its order, and touches no date nor fraction', () => {
    expect(read(r('2024/2023'))).toEqual(['2024/2023']);
    for (const text of ['السنة 2023/2024', 'يوم 05/10/2026', 'لون 3/4', '2024/2020']) expect(read(r(text, RTL))).toEqual([text]);
  });
});
