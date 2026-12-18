import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FreeTextBlock } from '@sms/contracts';
import { WritingText } from '@/features/Exams/paper/components/WritingText';
import { equationText, symbolCharacter, type MathXml } from '@/features/Exams/paper/config/docxMath';
import { DOCX_GAPS, docxWritingFrom, groupDocxNotes, type PictureLookup } from '@/features/Exams/paper/config/docxWriting';
import { fillDocxGaps, hasDocxGaps, type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { mathTokens } from '@/features/Exams/paper/config/writingMath';

describe('the maths free writing prints', () => {
  const kinds = (text: string) => mathTokens(text).map((token) => [token.kind, text.slice(token.start, token.end)]);

  it('finds fractions of numbers or bracketed terms, powers and roots', () => {
    expect(kinds('Calcule 3/4 + (x+1)/(x−1) = ?')).toEqual([['fraction', '3/4'], ['fraction', '(x+1)/(x−1)']]);
    expect(kinds('x^2 + 10^(−3) + 10^-3 + a^n')).toEqual([['power', '^2'], ['power', '^(−3)'], ['power', '^-3'], ['power', '^n']]);
    expect(kinds('√16 + √(a+b) + ∛8')).toEqual([['root', '√16'], ['root', '√(a+b)'], ['root', '∛8']]);
  });

  it('leaves units, dates and a slash before a space alone', () => {
    expect(kinds('90 km/h le 2021/06/12, 1/ 345 – et m/s')).toEqual([]);
  });

  it('keeps every character in order, each where its offset says, the notation taking no room', () => {
    const block: FreeTextBlock = { id: 't', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['A = (1)/(4) + x^2 − √(9)'] };
    const html = renderToStaticMarkup(createElement(WritingText, { block }));
    const text = html.replace(/<[^>]+>/gu, '');
    expect(text).toBe('A = (1)/(4) + x^2 − √(9)');
    expect(html).toContain('<span class="frac" dir="ltr"><span><span class="m-hide" data-offset="4">(</span><span data-offset="5">1</span><span class="m-hide" data-offset="6">)</span></span><span class="m-hide" data-offset="7">/</span>');
    expect(html).toContain('<span class="m-hide" data-offset="15">^</span><sup><span data-offset="16">2</span></sup>');
    expect(html).toContain('<span data-offset="20">√</span><span class="m-root"><span class="m-hide" data-offset="21">(</span><span data-offset="22">9</span>');
  });
});

/** OMML as the parser gives it: `m:x(children)`, text as strings. */
const m = (name: string, ...children: (MathXml | string)[]): MathXml => ({ name: `m:${name}`, attrs: {}, children });
const mv = (name: string, value: string): MathXml => ({ name: `m:${name}`, attrs: { 'm:val': value }, children: [] });
const run = (text: string) => m('r', m('t', text));

describe('a Word equation as the paper’s maths', () => {
  it('writes fractions, powers, indices, roots, brackets and functions', () => {
    expect(equationText(m('oMath', m('f', m('num', run('1')), m('den', run('2')))))).toBe('1/2');
    expect(equationText(m('oMath', m('f', m('num', run('x+1')), m('den', run('3')))))).toBe('(x+1)/3');
    expect(equationText(m('oMath', m('f', m('num', run('x')), m('den', run('6')))))).toBe('(x)/6');
    expect(equationText(m('oMath', m('sSup', m('e', run('x')), m('sup', run('2')))))).toBe('x²');
    expect(equationText(m('oMath', m('sSup', m('e', run('10')), m('sup', run('−3')))))).toBe('10⁻³');
    expect(equationText(m('oMath', m('sSup', m('e', run('2')), m('sup', run('k+1')))))).toBe('2^(k+1)');
    expect(equationText(m('oMath', m('sSub', m('e', run('u')), m('sub', run('n')))))).toBe('uₙ');
    expect(equationText(m('oMath', m('rad', m('radPr', mv('degHide', '1')), m('deg'), m('e', run('16')))))).toBe('√16');
    expect(equationText(m('oMath', m('rad', m('deg', run('3')), m('e', run('a+b')))))).toBe('∛(a+b)');
    expect(equationText(m('oMath', m('d', m('e', run('a+b'))), run('×2')))).toBe('(a+b)×2');
    expect(equationText(m('oMath', m('d', m('dPr', mv('begChr', '['), mv('endChr', ']')), m('e', run('0')), m('e', run('1')))))).toBe('[0|1]');
    expect(equationText(m('oMath', m('func', m('fName', run('sin')), m('e', run('x')))))).toBe('sin x');
  });

  it('does not guess what it cannot write: a sum, a fifth root, an index with no lowered form, a binomial', () => {
    expect(equationText(m('oMath', m('nary', m('sub', run('i=1')), m('sup', run('n')), m('e', run('i')))))).toBeNull();
    expect(equationText(m('oMath', m('rad', m('deg', run('5')), m('e', run('x')))))).toBeNull();
    expect(equationText(m('oMath', m('sSub', m('e', run('x')), m('sub', run('B')))))).toBeNull();
    expect(equationText(m('oMath', m('f', m('fPr', mv('type', 'noBar')), m('num', run('n')), m('den', run('k')))))).toBeNull();
    expect(equationText(m('oMath', m('f', m('num', run('1')), m('den'))))).toBeNull();
  });

  it('reads the Symbol font’s signs and Greek letters, and nothing it does not know', () => {
    expect([0xb4, 0xb8, 0xf0a3, 0xf0b3, 0xf0b9, 0xf070, 0xd6, 0x61, 0x44, 0x35].map(symbolCharacter)).toEqual(['×', '÷', '≤', '≥', '≠', 'π', '√', 'α', 'Δ', '5']);
    expect(symbolCharacter(0xe0)).toBeNull();
  });
});

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`;
const r = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (runs: string) => `<w:p>${runs}</w:p>`;
const omml = (inner: string) => `<m:oMath>${inner}</m:oMath>`;
const mr = (text: string) => `<m:r><m:t>${text}</m:t></m:r>`;
const fraction = (num: string, den: string) => `<m:f><m:num>${mr(num)}</m:num><m:den>${mr(den)}</m:den></m:f>`;

describe('a Word file’s equations, symbols and drawings', () => {
  const textOf = (items: ReturnType<typeof docxWritingFrom>['items']) => items.flatMap((item) => item.kind === 'text' ? item.fragment.paragraphs : [item.kind]);

  it('writes an equation where it stands, a display equation centred, and says so', () => {
    const { items, notes } = docxWritingFrom(doc(
      p(r('Calcule ') + omml(fraction('3', '4') + mr('+') + fraction('1', '6')) + r(' et simplifie.'))
      + p(`<m:oMathPara>${omml(`<m:sSup><m:e>${mr('x')}</m:e><m:sup>${mr('2')}</m:sup></m:sSup>${mr('=9')}`)}</m:oMathPara>`),
    ));
    expect(textOf(items)).toEqual(['Calcule 3/4+1/6 et simplifie.', 'x²=9']);
    expect(items[0].kind === 'text' && items[0].fragment.layout).toEqual([{ index: 1, align: 'center' }]);
    expect(groupDocxNotes(notes)).toEqual([{ kind: 'mathConverted', count: 2, near: ['Calcule 3/4+1/6 et simplifie.', 'x²=9'] }]);
  });

  it('marks what it cannot draw where it stood, tells it, and leaves the teacher the choice', () => {
    const sum = omml(`<m:nary><m:sub>${mr('i=1')}</m:sub><m:sup>${mr('n')}</m:sup><m:e>${mr('i')}</m:e></m:nary>`);
    const { items, notes } = docxWritingFrom(doc(
      p(r('Somme : ') + sum)
      + p(r('Prix ') + '<w:r><w:sym w:font="Symbol" w:char="F0B4"/></w:r>' + r(' 3 ') + '<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>')
      + p(r('Graphique') + '<w:r><w:drawing><wp:inline xmlns:wp="wp"><a:graphic xmlns:a="a"><a:graphicData><c:chart xmlns:c="c"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>')
      + p(r('Figure') + '<w:r><w:drawing><wp:anchor xmlns:wp="wp"><a:graphic xmlns:a="a"><a:graphicData><wpg:wgp xmlns:wpg="g"><wps:wsp xmlns:wps="s"/></wpg:wgp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>'),
    ));
    expect(textOf(items)).toEqual([`Somme : ${DOCX_GAPS.equation}`, `Prix × 3 ${DOCX_GAPS.symbol}`, `Graphique${DOCX_GAPS.chart}`, `Figure${DOCX_GAPS.shapes}`]);
    expect(groupDocxNotes(notes).map((note) => [note.kind, note.near])).toEqual([
      ['equation', ['Somme : …']], ['chart', ['Graphique…']], ['shapes', ['Figure…']], ['symbol', ['Prix × 3 …']],
    ]);

    const words = items as WordItem[];
    expect(hasDocxGaps(words)).toBe(true);
    const labels = { equation: '[équation]', chart: '[graphique]', shapes: '[figure]', object: '[objet]', symbol: '[symbole]' };
    expect(textOf(fillDocxGaps(words, labels) as typeof items)).toEqual(['Somme : [équation]', 'Prix × 3 [symbole]', 'Graphique[graphique]', 'Figure[figure]']);
    expect(textOf(fillDocxGaps(words, null) as typeof items)).toEqual(['Somme : ', 'Prix × 3 ', 'Graphique', 'Figure']);
    expect(hasDocxGaps(fillDocxGaps(words, null))).toBe(false);
  });

  it('keeps an old equation object as its picture when the browser can draw it, and marks it when not', () => {
    const object = (id: string) => `<w:r><w:object><v:shape xmlns:v="v" style="width:60pt;height:20pt"><v:imagedata r:id="${id}" xmlns:r="r"/></v:shape><o:OLEObject xmlns:o="o" ProgID="Equation.3"/></w:object></w:r>`;
    const pictures: PictureLookup = (id) => (id === 'png' ? 0 : 'pictureFormat');
    const { items, notes } = docxWritingFrom(doc(p(r('Résous ') + object('png')) + p(r('Puis ') + object('wmf'))), undefined, undefined, pictures);
    expect(items.map((item) => item.kind === 'picture' ? ['picture', item.picture, Math.round(item.width ?? 0), Math.round((item.ratio ?? 0) * 100) / 100] : item.kind === 'text' ? item.fragment.paragraphs : item.kind))
      .toEqual([['Résous'], ['picture', 0, 21, 3], [`Puis ${DOCX_GAPS.equation}`]]);
    expect(notes.map((note) => note.kind)).toEqual(['equationPicture', 'equation']);
  });
});
