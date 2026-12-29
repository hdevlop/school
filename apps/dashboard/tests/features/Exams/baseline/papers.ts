import type { ExamPaper, ExamPaperHeader, ExamPaperQuestion, FreeTableBlock, FreeTextBlock } from '@sms/contracts';
import type { ExportPicture } from '@/features/Exams/paper/config/paperDocx';

/**
 * The papers the editor is compared on before and after its code moves to
 * `najm-editor` (docs/archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md, E0). All
 * invented: no pupil, teacher or real exam. Every id is written here, so that
 * an id lost, doubled or changed shows. What each paper gives today is in
 * `expected/`; see README.md beside this file.
 */

/** Forty by twenty, with something to see in it. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAIAAABwJOjsAAAAMklEQVR42mP4tNEED9JvOIAHUaKXYdTiUYtHLR61mGyLaWc0fr2jFo9aPGrxqMVk6wUAkjYdrKQLtMwAAAAASUVORK5CYII=';
export const PICTURE = `data:image/png;base64,${PNG}`;
export const pictures = new Map<string, ExportPicture>([
  [PICTURE, { bytes: Uint8Array.from(atob(PNG), (character) => character.charCodeAt(0)), type: 'png', width: 40, height: 20 }],
]);

type Gap = Pick<FreeTextBlock, 'partId' | 'beforeQuestionId'>;
/** Before every part, in a part before one of its questions, or at a part's end. */
const at = (partId: string | null = null, beforeQuestionId: string | null = null): Gap => ({ partId, beforeQuestionId });
const text = (id: string, gap: Gap, paragraphs: string[], more: Partial<Pick<FreeTextBlock, 'runs' | 'layout'>> = {}): FreeTextBlock => ({ id, kind: 'text', ...gap, paragraphs, ...more });

const question = (id: string, type: ExamPaperQuestion['type'], prompt: string, points: number, more: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion => ({
  id, type, prompt, points, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 2, sentences: [], pairs: [],
  table: { columns: [], rows: [] }, example: false, figure: { grid: true, columns: 32, rows: 10, axis: null, shapes: '' }, ...more,
});
const header = (more: Partial<ExamPaperHeader> = {}): ExamPaperHeader => ({
  kind: 'local', subject: 'Mathématiques', component: '', level: 'CE2', session: '', duration: '1h', direction: '', school: 'École Test',
  totalPoints: 20, finalScale: 20, showPoints: true, ...more,
});
const paper = (change: Partial<ExamPaper>): ExamPaper => ({ version: 1, title: '', language: 'fr', header: header(), text: { none: true, title: '', body: '' }, parts: [], ...change });

/** The expressions of E1, one to a paragraph, in the sentences a paper has them in. */
export const EXPRESSIONS = [
  '3/4', '(x+1)/2', 'س^2 + 5', '12 - 5', '١/٢', '2025 - 2026',
  'Calcule 3/4 + (x+1)/(x−1) = ?', '√((x^2+1)/(2)) + ∛8', 'u_n + u_(n+1) = CO_2', '10^(−3) + 10^-3 + a^n',
  'احسب 3/4 − 1/2 = ؟', 'احسب س^2 + 5 ثم س_1 + 2/3', 'احسب ٣/٤، ثم ١/٢.', 'من 2025 - 2026 ثم ٣ + ٤', 'التمرين 1: 3/4 kg + 1/2 kg',
  '1) 3/4 + 1/2 = ____', 'le 2021/06/12, 3,4/5 et 1/ 345', 'fichier_2, nom_de, ____ et ____(a)', '90 km/h et m/s', 'sin 30° = 1/2', '75 000 + 2 1/3 = ……',
  '(a', '3/', '^2', '',
] as const;

/** As one saved before free writing: no `freeBlocks`, none of the optional fields. */
const old = paper({
  title: 'Contrôle ancien',
  text: { none: false, title: 'Le marché', body: 'Samia va au marché avec sa mère.\nElle achète des oranges.' },
  parts: [
    { id: 'o-part', title: 'Compréhension', planned: 12, questions: [
      question('o-mcq', 'mcq', 'Où va Samia ?', 4, { choices: [{ id: 'o-a', text: 'à l’école' }, { id: 'o-b', text: 'au marché' }], correctChoiceId: 'o-b' }),
      question('o-true', 'true_false', 'Elle achète des pommes.', 4, { answer: false }),
      question('o-short', 'short_answer', 'Avec qui va-t-elle ?', 4, { expected: 'secret-ancien' }),
    ] },
    { id: 'o-write', title: 'Écriture', planned: 8, questions: [question('o-text', 'writing', 'Décris un marché.', 8, { lines: 6, expected: 'secret-critères' })] },
  ],
});

/** Writing of every kind in every gap, among the questions of two parts. */
const mixed = paper({
  header: header({ textSize: 'large', page: { header: 'Contrôle continu', footer: 'Bon travail', numbers: 'total' } }),
  freeBlocks: [
    text('m-top', at(), ['Exercice 1 : Les nombres', 'Lis puis calcule avec soin.', 'Première étape', 'Deuxième étape'], {
      runs: [{ start: 0, end: 10, bold: true, underline: true }, { start: 29, end: 33, color: 'c00000', italic: true }, { start: 34, end: 41, bold: true }],
      layout: [{ index: 0, title: true, align: 'center' }, { index: 1, points: 2, after: 6 }, { index: 2, list: 'number' }, { index: 3, list: 'number', indent: 1 }],
    }),
    { id: 'm-grid', kind: 'table', ...at(), rows: [['5 + 3', '8 − 2'], ['', '']], align: ['center', 'center'], header: true, shading: [{ row: 0, column: 0, color: 'd9eaf7' }] },
    text('m-before', at('m-one', 'm-q1'), ['Observe l’image puis réponds.']),
    { id: 'm-picture', kind: 'image', ...at('m-one', 'm-q1'), src: PICTURE, width: 30, ratio: 2, align: 'left', wrap: true },
    text('m-beside', at('m-one', 'm-q1'), ['Ce texte est à côté de l’image, avec une ligne\ncoupée sans nouveau paragraphe.']),
    text('m-between', at('m-one', 'm-q2'), ['Entre deux questions.'], { layout: [{ index: 0, points: 1.5 }] }),
    { id: 'm-lines', kind: 'lines', ...at('m-one', 'm-q2'), count: 3, ruling: 'seyes', keep: true },
    text('m-end', at('m-one'), ['À la fin de la première partie.']),
    text('m-page', at('m-two', 'm-q3'), ['La page suivante commence ici.'], { layout: [{ index: 0, pageBreak: true, align: 'justify', spacing: 'airy' }] }),
    { id: 'm-box', kind: 'lines', ...at('m-two'), count: 4, ruling: 'box' },
  ],
  parts: [
    { id: 'm-one', title: 'Première partie', planned: 8, questions: [
      question('m-q1', 'fill_blank', 'Le chat ____ la souris.', 4, { expected: 'secret-mange' }),
      question('m-q2', 'matching', 'Relie.', 4, { pairs: [{ id: 'm-p1', left: 'deux', right: '2' }, { id: 'm-p2', left: 'trois', right: '3' }] }),
    ] },
    { id: 'm-two', title: '', planned: 0, questions: [question('m-q3', 'operations', 'Pose et effectue.', 4.5, { pairs: [{ id: 'm-o1', left: '12 + 5', right: '17' }, { id: 'm-o2', left: '30 − 7', right: '23' }] })] },
  ],
});

/** Arabic, with French among it, and the mathematics of E1. */
const bilingual = paper({
  language: 'ar',
  header: header({ subject: 'الرياضيات' }),
  freeBlocks: [
    text('b-title', at(), ['التمرين الأول : الكسور', 'Exercice en français : calcule 3/4 + 1/2.', 'كلمة ABC بين كلمتين.'], {
      runs: [{ start: 0, end: 13, bold: true }], layout: [{ index: 0, title: true }, { index: 1, direction: 'ltr', align: 'left', points: 2 }, { index: 2, points: 1 }],
    }),
    text('b-maths', at(), EXPRESSIONS.filter(Boolean).map(String)),
    { id: 'b-grid', kind: 'table', ...at(), rows: [['Mot', 'الكلمة'], ['le livre', 'الكتاب'], ['3/4 + x^2', '١/٢']], align: ['left', 'right'], header: true,
      formats: [{ row: 1, column: 1, runs: [{ start: 0, end: 6, bold: true }], layout: [{ index: 0, direction: 'rtl' }] }] },
  ],
  parts: [{ id: 'b-part', title: 'القسم الأول', planned: 5, questions: [
    question('b-q1', 'mcq', 'ما مجموع 1/2 و 1/4 ؟', 2, { choices: [{ id: 'b-a', text: '2/6' }, { id: 'b-b', text: '3/4' }], correctChoiceId: 'b-b' }),
    question('b-q2', 'short_answer', 'اكتب العدد بالحروف.', 3, { expected: 'جواب-سري' }),
  ] }],
});

/** A table longer than a page: joined cells, a repeated header, pictures in cells. */
const rows = [['Numéro', 'Mot', '', 'Réponse'], ...Array.from({ length: 48 }, (_, index) => [`${index + 1}`, `mot numéro ${index + 1}`, `مرادف ${index + 1}`, ''])];
/** Rows 10 and 11 share their first cell; the covered one holds nothing. */
rows[11][0] = '';
const longTable: FreeTableBlock = {
  id: 't-grid', kind: 'table', ...at(), rows, align: ['center', 'left', 'right', 'left'], header: true, widths: [12, 30, 28, 30],
  heights: rows.map((_, row) => (row % 12 === 5 ? 14 : null)), borders: 'all',
  merges: [{ row: 0, column: 1, rows: 1, columns: 2 }, { row: 10, column: 0, rows: 2, columns: 1 }],
  shading: [{ row: 0, column: 0, color: 'd9eaf7' }, { row: 10, column: 0, color: 'fff2cc' }],
  formats: [{ row: 1, column: 1, runs: [{ start: 0, end: 3, bold: true }] }, { row: 30, column: 1, runs: [{ start: 4, end: 10, italic: true }] }],
  pictures: [{ row: 4, column: 3, src: PICTURE, width: 16, ratio: 2, align: 'center' }, { row: 33, column: 3, src: PICTURE, width: 20, ratio: 2, below: true }],
};
const table = paper({
  header: header({ page: { orientation: 'portrait', margins: { top: 15, right: 12, bottom: 15, left: 20 }, numbers: 'total' } }),
  freeBlocks: [text('t-before', at(), ['Complète le tableau.'], { layout: [{ index: 0, points: 10 }] }), longTable, text('t-after', at(), ['Après le tableau.'])],
});

/** A head question and its letters, half points, and a second group in the next part. */
const letters = paper({
  header: header({ numbering: 'part' }),
  parts: [
    { id: 's-one', title: 'Lecture', planned: 10, questions: [
      question('s-head', 'short_answer', 'Observe la figure.', 1.5, { lines: 1, expected: 'secret-tête' }),
      question('s-a', 'true_false', 'C’est un carré.', 2, { sub: true, answer: true }),
      question('s-b', 'mcq', 'Combien de côtés ?', 2.5, { sub: true, choices: [{ id: 's-c3', text: 'trois' }, { id: 's-c4', text: 'quatre' }], correctChoiceId: 's-c4' }),
      question('s-alone', 'reorder', 'Remets en ordre.', 4, { sentences: ['Il se lève.', 'Il mange.', 'Il part.'], order: [2, 0, 1] }),
    ] },
    { id: 's-two', title: 'Calcul', planned: 10, questions: [
      question('s-problem', 'problem', 'Un vendeur a 24 pommes.', 6, { lines: 4, expected: 'secret-démarche', pairs: [{ id: 's-p1', left: 'Combien par caisse ?', right: 'secret-six' }] }),
      question('s-last', 'classify', 'Classe les mots.', 4, { sub: true, table: { columns: ['Noms', 'Verbes'], rows: [['table', 'manger'], ['chaise', 'courir']] } }),
    ] },
  ],
});

export type BaselineCase = {
  paper: ExamPaper;
  /** Opened by someone who may only read, its published copy beside the draft. */
  readOnly?: true;
  /** Said in the answer key alone: never on the pupils' copy, nor anywhere in its file. */
  secrets: readonly string[];
};

export const BASELINE: Record<string, BaselineCase> = {
  old: { paper: old, secrets: ['secret-ancien', 'secret-critères'] },
  mixed: { paper: mixed, secrets: ['secret-mange'] },
  published: { paper: { ...mixed, title: 'Copie publiée' }, readOnly: true, secrets: ['secret-mange'] },
  bilingual: { paper: bilingual, secrets: ['جواب-سري'] },
  table: { paper: table, secrets: [] },
  letters: { paper: letters, secrets: ['secret-tête', 'secret-démarche', 'secret-six'] },
};
