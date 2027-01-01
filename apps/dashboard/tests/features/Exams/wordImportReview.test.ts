import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { equationText, type MathXml } from '@/features/Exams/paper/config/docxMath';
import { DOCX_GAPS, DocxRefused, docxWritingFrom, groupDocxNotes } from '@/features/Exams/paper/config/docxWriting';
import { clearedPaper, emptyPaper, paperPoints } from '@/features/Exams/paper/config/examPaperModel';
import { insertFreeBlock } from '@/features/Exams/paper/config/freeTable';
import { withWritingBlock } from '@/features/Exams/paper/config/paperFreeText';
import { fillDocxGaps, hasWordContent, placeWordItems, type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { openingHeader } from '@/features/Exams/paper/config/wordHeader';
import { mathTokens } from '@/features/Exams/paper/config/writingMath';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WritingText } from '@/features/Exams/paper/components/WritingText';

/** Found in review: each case is one a teacher met or could meet. */

describe('an instruction cut by a table or a picture keeps its points once', () => {
  const instruction: FreeTextBlock = {
    id: 'w', kind: 'text', partId: null, beforeQuestionId: null,
    paragraphs: ['Complète le tableau suivant.', 'Fin'], layout: [{ index: 0, points: 3, pageBreak: true, list: 'number' }],
  };
  const paper = (): ExamPaper => withWritingBlock(clearedPaper(emptyPaper()), instruction)!;
  const table = { kind: 'table' as const, rows: [['A', 'B']], align: ['left' as const, 'left' as const], header: false };
  const points = (result: ExamPaper | null) => (result ? paperPoints(result) : null);
  const breaks = (result: ExamPaper | null) => result?.freeBlocks?.flatMap((block) => block.kind === 'text' ? (block.layout ?? []).filter((item) => item.pageBreak) : []).length;

  it('in the middle of its words: the words before keep them', () => {
    const at = { partId: null, beforeQuestionId: null, id: 'w', start: 9, end: 9 };
    const inserted = insertFreeBlock(paper(), at, { id: 't', ...table });
    expect(points(paper())).toBe(3);
    expect(points(inserted)).toBe(3);
    expect(breaks(inserted)).toBe(1);
    const imported = placeWordItems(paper(), [{ ...table, rightToLeft: false }], 'caret', at, () => 'n' + Math.random());
    expect(imported.outcome === 'placed' ? paperPoints(imported.paper) : null).toBe(3);
  });

  it('at its start: the words after keep them', () => {
    const at = { partId: null, beforeQuestionId: null, id: 'w', start: 0, end: 0 };
    expect(points(insertFreeBlock(paper(), at, { id: 't', ...table }))).toBe(3);
    const inside = { partId: null, beforeQuestionId: null, id: 'w', start: 29, end: 29 };
    expect(points(insertFreeBlock(paper(), inside, { id: 't', ...table }))).toBe(3);
  });
});

describe('an import with nothing left', () => {
  it('has nothing to import once the teacher leaves out what could not be drawn', () => {
    const items: WordItem[] = [{ kind: 'text', fragment: { paragraphs: [DOCX_GAPS.equation, ' '] } }];
    expect(hasWordContent(fillDocxGaps(items, null))).toBe(false);
    expect(hasWordContent(fillDocxGaps(items, { equation: '[équation]', chart: '', shapes: '', object: '', symbol: '' }))).toBe(true);
    expect(hasWordContent([])).toBe(false);
  });
});

const m = (name: string, ...children: (MathXml | string)[]): MathXml => ({ name: `m:${name}`, attrs: {}, children });
const mv = (name: string, value: string): MathXml => ({ name: `m:${name}`, attrs: { 'm:val': value }, children: [] });
const run = (text: string) => m('r', m('t', text));

describe('maths that keeps its meaning', () => {
  it('raises a whole decimal exponent', () => {
    const text = equationText(m('oMath', m('sSup', m('e', run('2')), m('sup', run('1.5')))));
    expect(text).toBe('2^1.5');
    expect(mathTokens(text!).map((token) => token.kind === 'power' && text!.slice(token.exponent.start, token.exponent.end))).toEqual(['1.5']);
    expect(mathTokens('10^−3').length).toBe(1);
  });

  it('brackets the terms of a fraction Word writes skewed or on one line', () => {
    for (const type of ['skw', 'lin']) {
      expect(equationText(m('oMath', m('f', m('fPr', mv('type', type)), m('num', run('x+1')), m('den', run('3')))))).toBe('(x+1)/3');
    }
  });

  it('does not take a root whose degree it cannot read for a square root', () => {
    const sum = m('nary', m('sub', run('i')), m('sup', run('n')), m('e', run('i')));
    expect(equationText(m('oMath', m('rad', m('deg', sum), m('e', run('x')))))).toBeNull();
    expect(equationText(m('oMath', m('rad', m('deg'), m('e', run('x')))))).toBe('√x');
  });
});

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const r = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`;

describe('a damaged file is refused, not read halfway', () => {
  const reason = (xml: string) => { try { docxWritingFrom(xml); return 'read'; } catch (error) { return error instanceof DocxRefused ? error.reason : String(error); } };

  it('refuses a part cut short, a tag closed out of order, or a broken tag', () => {
    const whole = doc(`<w:p>${r('Exercice 1')}</w:p><w:p>${r('Dernière consigne')}</w:p>`);
    expect(reason(whole)).toBe('read');
    expect(reason(whole.slice(0, whole.indexOf('Dernière')))).toBe('damaged');
    expect(reason(doc(`<w:p>${r('A')}</w:r></w:p>`))).toBe('damaged');
    expect(reason(doc(`<w:p>${r('A')}</w:p><w:p <w:r>${r('B')}</w:p>`))).toBe('damaged');
    expect(reason(`${whole}trailing words`)).toBe('damaged');
    // Two documents run together: the second is not silently dropped.
    expect(reason(whole + whole.replace(/^<\?xml[^>]*\?>/u, ''))).toBe('damaged');
    expect(reason('')).toBe('damaged');
  });
});

describe('a symbol drawn by a font of pictures', () => {
  it('is a gap, told, never the letter Word stores for it', () => {
    const { items, notes } = docxWritingFrom(doc(
      `<w:p>${r('Coche ')}${r('þ', '<w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings"/>')}${r(' la bonne réponse .')}</w:p>`
      + `<w:p>${r('3  4', '<w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/>')}</w:p>`,
    ));
    expect(items.flatMap((item) => item.kind === 'text' ? item.fragment.paragraphs : [])).toEqual([
      `Coche ${DOCX_GAPS.symbol} la bonne réponse ${DOCX_GAPS.symbol}.`, '3 × 4',
    ]);
    expect(groupDocxNotes(notes).find((note) => note.kind === 'symbol')?.count).toBe(2);
  });
});

describe('drawn boxes met in real exams', () => {
  const para = (runs: string) => `<w:p>${runs}</w:p>`;
  const texts = (xml: string) => docxWritingFrom(doc(xml)).items.flatMap((item) => item.kind === 'text' ? item.fragment.paragraphs : []);

  it('keeps the words of a drawing canvas where it stands', () => {
    const canvas = '<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><lc:lockedCanvas>'
      + '<a:sp><a:txSp><a:txBody><a:p><a:r><a:t>الخط :</a:t></a:r></a:p></a:txBody></a:txSp></a:sp>'
      + '</lc:lockedCanvas></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    const { items, notes } = docxWritingFrom(doc(para(canvas)));
    expect(items.flatMap((item) => item.kind === 'text' ? item.fragment.paragraphs : [])).toEqual(['الخط :']);
    expect(notes.map((note) => note.kind)).toEqual(['textBox']);
  });

  it('tells about an empty box instead of leaving blank lines', () => {
    const box = (words: string) => '<w:r><w:drawing><wps:txbx><w:txbxContent>'
      + (words ? para(r(words)) : '<w:p/>') + '</w:txbxContent></wps:txbx></w:drawing></w:r>';
    expect(texts(para(r('Range :') + box('استنجي') + box('') + box('')) + para(r('Fin'))))
      .toEqual([`Range :${DOCX_GAPS.shapes}${DOCX_GAPS.shapes}`, 'استنجي', 'Fin']);
  });
});

describe('the school header a Word exam opens with', () => {
  const table = (rows: string[][]): WordItem => ({ kind: 'table', rows, align: rows[0].map(() => 'right' as const), header: false, rightToLeft: true });
  const text = (...paragraphs: string[]): WordItem => ({ kind: 'text', fragment: { paragraphs } });
  const logo: WordItem = { kind: 'image', src: 'data:image/png;base64,AA==', width: 30, ratio: 1, align: 'center' };

  it('leaves out a short header table, the exam kept whole', () => {
    const exam = [table([['', 'المراقبة المستمرة 2', 'المستوى الثالث\nالإسم الكامل:....\nالنسب :....']]), text('1- أصنف الأفعال :'), table([['أ', 'ب'], ['', '']])];
    const cut = openingHeader(exam, 20)!;
    expect(cut.items).toEqual(exam.slice(1));
    expect(cut.header).toEqual(['المراقبة المستمرة 2', 'المستوى الثالث', 'الإسم الكامل:....', 'النسب :....']);
  });

  it('leaves out header lines, a logo and the blank lines after, keeping the formatting of what follows', () => {
    const exam: WordItem[] = [logo, { kind: 'text', fragment: {
      paragraphs: ['Royaume du Maroc', 'Nom et prénom : ……', '', 'Exercice 1', 'Calcule.'],
      runs: [{ start: 37, end: 47, bold: true }], layout: [{ index: 3, align: 'center' }],
    } }];
    const cut = openingHeader(exam, 20)!;
    expect(cut.header).toEqual(['Royaume du Maroc', 'Nom et prénom : ……']);
    expect(cut.items).toEqual([{ kind: 'text', fragment: { paragraphs: ['Exercice 1', 'Calcule.'], runs: [{ start: 0, end: 10, bold: true }], layout: [{ index: 0, align: 'center' }] } }]);
  });

  it('keeps a file that opens with its first exercise; its name over the fields is the header’s', () => {
    expect(openingHeader([text('Contrôle de mathématiques', 'Nom : ……'), text('Exercice 1')], 20)!.items).toEqual([text('Exercice 1')]);
    expect(openingHeader([text('1- أتمم الآيات')], 20)).toBeNull();
    // A long table is the exam's, even with a name to write in it.
    expect(openingHeader([table([['Nom :'], ['1'], ['2'], ['3'], ['4']])], 20)).toBeNull();
  });

  it('knows the pupil’s line without its colon, and no sentence that speaks of a name', () => {
    for (const line of ['Nom et prénom', 'Nom et prénom    |  Classe NOTE    / 10', 'Nom et prénom    │  Classe NOTE     / 10', 'Nom et prénom ……………… Classe ………', 'Nom et prénom Classe', 'الاسم والنسب', 'الاسم الكامل ……… القسم ………', 'الاسم الكامل  │  القسم']) {
      expect(openingHeader([text(line), text('Exercice 1')], 20)?.header).toEqual([line]);
    }
    for (const line of ['Nom et prénom de l’auteur du texte', 'Écris ton nom et prénom', 'Complète : nom et prénom', 'الاسم الكامل للكاتب', 'أكتب الاسم والنسب', 'Nom et prénom classés par ordre']) expect(openingHeader([text(line), text('Exercice 1')], 20)).toBeNull();
  });
});

describe('mathematics side by side keeps its meaning', () => {
  const fraction = (num: string, den: string) => m('f', m('num', run(num)), m('den', run(den)));

  it('a whole number and a fraction stay a mixed number, a power does not take the next digit', () => {
    const mixed = equationText(m('oMath', run('2'), fraction('1', '3')))!;
    expect(mixed).toBe('2 1/3');
    expect(mathTokens(mixed).map((token) => token.kind === 'fraction' && mixed.slice(token.num.start, token.num.end))).toEqual(['1']);
    expect(equationText(m('oMath', m('sSup', m('e', run('x')), m('sup', run('1.5'))), run('2')))).toBe('x^1.5 2');
    expect(equationText(m('oMath', fraction('x+1', '3'), run('2')))).toBe('(x+1)/3 2');
    // Words that only make a fraction together are joined as typed.
    expect(equationText(m('oMath', run('3'), run('/'), run('4')))).toBe('3/4');
  });

  it('an equation beside the words of its paragraph', () => {
    const omml = '<m:oMath><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>3</m:t></m:r></m:den></m:f></m:oMath>';
    const { items } = docxWritingFrom(doc(`<w:p>${r('Calcule 2')}${omml}${r('4 fois')}</w:p>`));
    expect(items).toEqual([{ kind: 'text', fragment: { paragraphs: ['Calcule 2 1/3 4 fois'], layout: [{ index: 0, spacing: 'compact' }] } }]);
  });
});

describe('formatting inside mathematics', () => {
  const html = (paragraph: string, runs: FreeTextBlock['runs']) => renderToStaticMarkup(createElement(WritingText, {
    block: { id: 'b', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: [paragraph], runs },
  }));
  const inside = (markup: string, open: RegExp) => {
    const at = markup.search(open);
    const from = markup.indexOf('>', at) + 1;
    let depth = 1;
    let cursor = from;
    while (depth && cursor < markup.length) {
      const next = markup.slice(cursor).search(/<\/?(span|sup)\b/u) + cursor;
      depth += markup[next + 1] === '/' ? -1 : 1;
      cursor = markup.indexOf('>', next) + 1;
    }
    return markup.slice(from, cursor).replace(/<[^>]+>/gu, '');
  };

  it('a bold last digit stays in the exponent, a bold digit under the root', () => {
    const power = html('x^12', [{ start: 3, end: 4, bold: true }]);
    expect(inside(power, /<sup/u)).toBe('12');
    expect(power).toContain('font-weight:700');
    expect(inside(html('√(16)', [{ start: 3, end: 4, bold: true }]), /class="m-root"/u)).toBe('(16)');
  });

  it('a fraction keeps both its terms when one is underlined', () => {
    expect(inside(html('3/45 m', [{ start: 2, end: 3, underline: true }]), /class="frac"/u)).toBe('3/45');
  });
});

describe('words Word raises or lowers', () => {
  const sup = '<w:vertAlign w:val="superscript"/>';
  const read = (runs: string) => docxWritingFrom(doc(`<w:p>${runs}</w:p>`)).items.flatMap((item) => item.kind === 'text' ? item.fragment.paragraphs : []);

  it('keeps a power a power, a word a word', () => {
    expect(read(r('Aire : 12 m') + r('2', sup))).toEqual(['Aire : 12 m²']);
    expect(read(r('2') + r('1.5', sup) + r(' et 10') + r('-3', sup))).toEqual(['2^1.5 et 10⁻³']);
    expect(read(r('x') + r('n+1', sup))).toEqual(['xⁿ⁺¹']);
    expect(read(r('a') + r('2x+1', sup))).toEqual(['a^(2x+1)']);
    expect(read(r('x') + r('k-1', sup))).toEqual(['x^(k-1)']);
    expect(read(r('Le 1') + r('er', sup) + r(' et le XIX') + r('e', sup))).toEqual(['Le 1er et le XIXe']);
    expect(read(r('H') + r('2', '<w:vertAlign w:val="subscript"/>') + r('O'))).toEqual(['H₂O']);
  });
});
