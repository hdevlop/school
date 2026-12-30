import { strToU8, zipSync } from 'fflate';
import { PICTURE, pictures } from './papers';

/**
 * An invented Word paper, built as the school's own are: every exercise in a
 * frame of its own under its title and its marks, five in French then two in
 * Arabic on a second page, over 20 and over 10. Its words are nobody's: the
 * shapes alone are those of real papers, which stay outside git.
 */

const BOLD = '<w:b/><w:color w:val="1F3864"/>';
const r = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (runs: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
const ar = (text: string, rPr = '', pPr = '') => p(r(text, `<w:rtl/>${rPr}`), `<w:bidi/>${pPr}`);
const tc = (body: string, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${body}</w:tc>`;
const tr = (cells: string) => `<w:tr>${cells}</w:tr>`;
const tbl = (rows: string, grid: number[], { borders = 'single', bidi = false } = {}) =>
  `<w:tbl><w:tblPr>${bidi ? '<w:bidiVisual/>' : ''}<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="${borders}" w:sz="8" w:color="7FA3BF"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${grid.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
const fill = (color: string) => `<w:shd w:val="clear" w:color="auto" w:fill="${color}"/>`;
const drawing = (width: number, height: number) =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${width * 36000}" cy="${height * 36000}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rIdPng"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const frame = (title: string, ...inside: string[]) => tbl(tr(tc(p(r(title, BOLD)), fill('DCE6F2'))) + tr(tc(inside.join(''))), [9600]);
const DOTS = '……………………';

export const FRAMED = {
  sentences: ['La plante puise l’eau par ses ', 'La lumière est captée au niveau des '],
  choices: ['La graine germe dans la terre humide.', 'La fleur donne le fruit.', 'La racine pousse vers le ciel.', 'La feuille est faite de pierre.'],
  statements: ['Une plante a besoin d’eau.', 'Une plante marche la nuit.'],
  ticks: ['Pomme', 'Caillou', 'Poire', 'Clou'],
  after: 'Sans soleil, la feuille perd sa ',
  drawing: 'Écris le nom de chaque partie de la plante indiquée par un numéro :',
  observe: 'ألاحظ الوثيقة 1 وأقرأ النص ثم أجيب عن الأسئلة:',
  passage: ['تنمو النبتة في التربة الرطبة وتمتص الماء بجذورها، ثم يصعد الماء عبر الساق إلى الأوراق حيث يلتقي بضوء الشمس.', 'وتصنع الأوراق غذاء النبتة كلها، ثم ينتقل هذا الغذاء إلى الثمار والبذور. وعندما تسقط البذور في تربة مناسبة تنمو نبتة جديدة تشبه النبتة الأولى في شكلها ولونها وثمارها.'],
  asked: ['أين تمتص النبتة الماء؟', 'أين تصنع النبتة غذاءها؟', 'كيف تنمو نبتة جديدة من نبتة قديمة؟'],
  sort: 'صنف الكلمات التالية حسب الجدول',
  columns: ['تنبت في الماء', 'تنبت في الرمل'],
  titles: ['Exercice 1 : Je complète', 'Exercice 2 : Je coche les bonnes réponses', 'Exercice 3 : Vrai ou faux ?', 'Exercice 4 : La plante et ses fruits', 'Exercice 5 : Je complète le dessin', 'التمرين 1 : أختبر معلوماتي', 'التمرين 2 : صنف الكلمات التالية حسب الجدول'],
} as const;

const body = (passage: readonly string[]) => {
  const [one, two, three, four, five, six, seven] = FRAMED.titles;
  return [
    frame(`${one} (3 points)`, ...FRAMED.sentences.map((words) => p(r(words + DOTS)))),
    p(''),
    frame(`${two} (3 points)`, ...FRAMED.choices.map((words) => p(r(`☐ ${words}`)))),
    p(''),
    frame(`${three} (3 points)`, ...FRAMED.statements.map((words) => p(r(`${words} : ${DOTS}`)))),
    p(''),
    frame(`${four} (3 points)`, p(r('Je coche les fruits :', BOLD)), p(r(FRAMED.ticks.map((words) => `☐ ${words}`).join('     '))), p(r(FRAMED.after + DOTS))),
    p(''),
    frame(`${five} (8 points)`, p(r(FRAMED.drawing, BOLD)), tbl(tr(tc(p(drawing(60, 80), '<w:jc w:val="center"/>')) + tc([1, 2, 3, 4, 5].map((number) => p(r(String(number), BOLD) + r(` : ${DOTS}`))).join(''))), [4000, 5400], { borders: 'none' }), p('')),
    p('', '<w:pageBreakBefore/>'),
    tbl(tr(tc(ar(`الاسم و النسب: ${DOTS}${DOTS}`)) + tc(ar('النقطة: ……… / 10'))), [6400, 3200], { borders: 'none', bidi: true }),
    p(''),
    tbl(tr(tc(ar(`${six}  (4 ن)`, BOLD, '<w:jc w:val="center"/>'), fill('E6F2FF')))
      + tr(tc(tbl(tr(tc(ar(FRAMED.observe, BOLD) + passage.map((words) => ar(words)).join('')) + tc(p(drawing(36, 60), '<w:jc w:val="center"/>'))), [6000, 3400], { borders: 'none', bidi: true })
        + FRAMED.asked.map((words, index) => ar(`${'أبج'[index]} - ${words} (${index === 2 ? 2 : 1} ن)`, '<w:b/>') + ar(DOTS.repeat(4)).repeat(index === 2 ? 2 : 1)).join(''), fill('E6F2FF'))), [9600], { bidi: true }),
    p(''),
    tbl(tr(tc(ar(`${seven}  (6 ن)`, BOLD))) + tr(tc(ar('- الأرز        - الصبار        - القصب')
      + tbl(tr(FRAMED.columns.map((words) => tc(ar(words, BOLD), fill('DCE6F2'))).join('')) + tr(tc(p('')) + tc(p(''))).repeat(3), [4700, 4700], { bidi: true }) + p(''))), [9600], { bidi: true }),
  ].join('');
};

/** Its file. `picture`: the bytes of its pictures, one a browser reads unless told otherwise; `passage`: the paragraphs beside the second. */
export function framedPaper({ picture = pictures.get(PICTURE)!.bytes, passage = FRAMED.passage }: { picture?: Uint8Array; passage?: readonly string[] } = {}): Uint8Array {
  const names = ['w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', 'r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', 'wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
    'a="http://schemas.openxmlformats.org/drawingml/2006/main"', 'pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'].map((name) => `xmlns:${name}`).join(' ');
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${names}><w:body>${body(passage)}<w:sectPr/></w:body></w:document>`),
    'word/_rels/document.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdPng" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>'),
    'word/media/image1.png': picture,
  });
}
