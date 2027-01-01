// Run with bun apps/dashboard/scripts/test-exam-document.mjs [words of a check's name]
// E11 of the reusable editor plan, step 3: the whole builder with the paper in najm-editor. A question is chosen, typed
// and set where it stands, in its panel and from the ribbon; what is put on the paper goes where the teacher is; each
// is one step to undo. SHOTS=<folder>: the screens. PART=1/2 and PART=2/2: half of the checks each, to run side by side.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { strToU8, zipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { BASELINE } from '../tests/features/Exams/baseline/papers.ts';
import { browser, build, fits, gap, open, paperOf, PIXEL, question, server, styles } from './exam-builder-page.mjs';

const css = `${await styles()}\n${readFileSync(createRequire(import.meta.url).resolve('najm-editor/styles.css'), 'utf8')}`;
const app = { css, source: await build(process.env.MODE ?? 'production') };

const text = (id, place, ...paragraphs) => ({ id, kind: 'text', ...place, paragraphs });
const q = (id, type, prompt, more = {}) => ({ ...question, id, type, prompt, ...more });
const papers = () => ({
  ...Object.fromEntries(['mixed', 'old', 'bilingual'].map((name) => [name, structuredClone(BASELINE[name].paper)])),
  twin: (() => { const paper = structuredClone(BASELINE.mixed.paper); paper.parts[0].questions[0].prompt = 'Autre copie'; return paper; })(),
  blank: paperOf({}),
  drawing: paperOf({ freeBlocks: [
    { id: 'rules', kind: 'text', ...gap, paragraphs: Array.from({ length: 28 }, (_, at) => `Consigne générale ${at + 1}.`) },
    { id: 'framed', kind: 'table', ...gap, rows: [['Exercice 1 : Je complète le schéma (8 points)', ''], ['', '1 : ……………………\n2 : ……………………\n3 : ……………………']], align: ['left', 'left'], header: false, pictures: [{ row: 1, column: 0, src: PIXEL, width: 60, ratio: 1.6 }] },
    { id: 'after', kind: 'table', ...gap, rows: [['Exercice 2 : Je nomme un organe (2 points)'], ['……………………']], align: ['left'], header: false },
  ] }),
  scores: paperOf({ freeBlocks: [['Exercice 1 : Je nomme un organe', 8], ['Exercice 2 : Je cite un sens', 12], ['Exercice 1 : Je nomme une plante', 4], ['Exercice 2 : Je cite un animal', 6]]
    .map(([title, points], at) => ({ id: `s${at}`, kind: 'table', ...gap, rows: [[`${title} (${points} points)`], ['……………………']], align: ['left'], header: false }))
    .toSpliced(2, 0, { id: 'box', kind: 'table', ...gap, rows: [['Note : ……… / 10', 'Nom : ……………………']], align: ['left', 'left'], header: false }) }),
  numbered: paperOf({ header: { ...paperOf({}).header, kind: 'continuous' }, freeBlocks: [text('w', gap, '1) Je nomme un organe', '2) Je cite un sens')] }),
  legacy: paperOf({ parts: [{ id: 'الجزء الأول', title: 'Partie', planned: 0, questions: [q('مرحبا', 'short_answer', 'Question ancienne')] }] }),
  rows: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('choice', 'mcq', 'Capitale du Maroc', { choices: [{ id: 'c1', text: 'Fès' }, { id: 'c2', text: 'Rabat' }] }),
      q('truth', 'true_false', 'Vrai ou faux'),
      q('order', 'reorder', 'Range les phrases', { sentences: ['Il se lève.', 'Il mange.', 'Il part.', 'Il revient.'] }),
      q('join', 'matching', 'Relie les mots', { pairs: [{ id: 'j1', left: 'chat', right: 'miaule' }, { id: 'j2', left: 'chien', right: 'aboie' }, { id: 'j3', left: 'coq', right: 'chante' }] }),
      q('turn', 'transform', 'Mets au pluriel', { pairs: [{ id: 't1', left: 'un mot', right: '' }] }),
      q('gap', 'fill_blank', 'Complète la phrase'),
      q('note', 'short_answer', 'Que vois-tu', { lines: 2 }),
      q('sum', 'operations', 'Pose et calcule', { pairs: [{ id: 'o1', left: '12 + 7', right: '19' }], lines: 3 }),
      q('prob', 'problem', 'Un achat', { pairs: [{ id: 'r1', left: 'Combien ?', right: '' }, { id: 'r2', left: '', right: '', box: true }], lines: 2 }),
    ] }],
  }),
  subs: paperOf({
    header: { ...paperOf({}).header, kind: 'continuous' },
    parts: [{ id: 'p', title: '', planned: 0, questions: [
      q('head', 'short_answer', 'Exercice 1 : Le sol', { points: 0, lines: 0 }), q('cite', 'short_answer', 'Cite deux constituants', { sub: true }), q('say', 'short_answer', 'Explique ton choix', { sub: true }),
    ] }],
  }),
  titled: paperOf({
    header: { ...paperOf({}).header, kind: 'continuous', showPoints: true, numberStyle: 'exercise' },
    parts: [{ id: 'p', title: '', planned: 0, questions: [
      q('food', 'short_answer', 'L’alimentation et la santé de tous les jours', { points: 0, lines: 0 }), q('good', 'short_answer', 'Cite les aliments bons pour la santé', { sub: true }), q('bad', 'short_answer', 'Explique la malnutrition et ses causes', { sub: true }),
      q('touch', 'short_answer', 'ألاحظ الوثيقة ثم أجيب', { points: 0, lines: 0 }), q('where', 'short_answer', 'أين تنشأ الرسالة؟', { sub: true }), q('how', 'short_answer', 'كيف تنتقل؟', { sub: true }),
    ] }],
  }),
  fractions: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('range', 'short_answer', 'Je range les fractions.\n1/2 ;  1/3  ;  7/2 fin', { lines: 1 }),
      q('area', 'problem', 'Un jardin', { pairs: [{ id: 'r1', left: 'Une surface de 25 m2, puis 3/4.', right: '' }], lines: 2 }),
      q('sums', 'operations', 'Pose et calcule', { pairs: [{ id: 'o1', left: '6 x 7', right: '42' }], lines: 2 }),
    ] }],
  }),
  answers: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('choice', 'mcq', 'Capitale', { choices: [{ id: 'c1', text: 'Fès' }, { id: 'c2', text: 'Rabat' }], correctChoiceId: 'c2' }),
      q('truth', 'true_false', 'Vrai ou faux', { answer: true }),
      q('gap', 'fill_blank', 'Le chat ____ .', { expected: 'SECRETgap' }),
      q('note', 'short_answer', 'Que vois-tu', { lines: 2, expected: 'SECRETnote' }),
      q('turn', 'transform', 'Au pluriel', { pairs: [{ id: 't1', left: 'un mot', right: 'SECRETturn' }] }),
      q('pairs', 'matching', 'Relie', { pairs: [{ id: 'j1', left: 'chat', right: 'miaule' }, { id: 'j2', left: 'chien', right: 'aboie' }, { id: 'j3', left: 'coq', right: 'chante' }] }),
      q('sum', 'operations', 'Calcule', { pairs: [{ id: 'o1', left: '245 + 37', right: '282' }], lines: 1 }),
      q('prob', 'problem', 'Un achat', { expected: 'SECRETprob', pairs: [{ id: 'r1', left: 'Combien ?', right: 'SECRETrow' }, { id: 'r2', left: '', right: '', box: true }], lines: 2 }),
      q('sort', 'classify', 'Classe', { table: { columns: ['Fruits', 'Légumes'], rows: [['pomme', 'navet'], ['', '']] } }),
      q('grid', 'table', 'Complète', { table: { columns: ['A', 'B'], rows: [['un', '{SECRETcell}']] } }),
      q('essay', 'writing', 'Raconte ta journée', { lines: 2 }),
    ] }],
  }),
  maths: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('sum', 'operations', 'Pose et calcule', { pairs: [{ id: 'o1', left: '12 + 7', right: '19' }, { id: 'o2', left: '3 + 4', right: '8' }], lines: 3 }),
      q('read', 'chart', 'Lis le diagramme', { pairs: [{ id: 'b1', left: 'Lundi', right: '4' }, { id: 'b2', left: 'Mardi', right: '8' }], lines: 1 }),
      q('plot', 'chart', 'Trace les barres', { chart: 'draw', pairs: [{ id: 'd1', left: 'Rabat', right: '6' }, { id: 'd2', left: 'Fès', right: '3' }], lines: 0 }),
    ] }],
  }),
  pictures: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('plant', 'label', 'Légende le schéma', { image: { src: PIXEL, width: 40 }, labels: [{ id: 'l1', x: 20, y: 30, text: 'La fleur' }], lines: 0 }),
      q('empty', 'label', 'Nomme les organes', { lines: 0 }),
      q('seen', 'short_answer', 'Que montre la photo', { image: { src: PIXEL, width: 30 }, lines: 1 }),
    ] }],
  }),
  arrows: paperOf({
    freeBlocks: [
      text('free', { partId: 'p', beforeQuestionId: 'three' }, 'Un texte libre entre deux questions.'),
      { id: 'grid', kind: 'table', partId: 'p', beforeQuestionId: 'four', rows: [['gauche', 'droite'], ['bas', 'coin']], align: ['left', 'left'], header: false },
    ],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('one', 'short_answer', "Le mouvement volontaire naît dans le cerveau, puis la commande passe par la moelle épinière et par le nerf avant d’arriver au muscle qui se contracte et tire sur les os."), q('two', 'short_answer', 'La commande nerveuse'), q('three', 'short_answer', 'Calcule 1/2 puis conclus'), q('four', 'short_answer', 'Le dernier exercice'),
    ] }],
  }),
  /** Every type of question, its answers named SECRET: what a pupil's copy never holds. */
  every: paperOf({
    text: { none: false, title: '', body: 'Le texte à lire.' },
    parts: [{ id: 'p', title: 'Partie une', planned: 0, questions: [
      q('short', 'short_answer', 'Consigne courte', { expected: 'SECRETshort', lines: 2 }),
      q('write', 'writing', 'Raconte ta matinée', { expected: 'SECRETwrite', lines: 2 }),
      q('gap', 'fill_blank', 'Le chat ____ sur le mur', { expected: 'SECRETgap' }),
      q('verbs', 'mark', 'Souligne les verbes\nIl {mange} une pomme'),
      q('choice', 'mcq', 'Choisis bien', { choices: [{ id: 'c1', text: 'Fès' }, { id: 'c2', text: 'Rabat' }], correctChoiceId: 'c2' }),
      q('truth', 'true_false', 'Vrai ou faux', { pairs: [{ id: 'r0', left: 'Le soleil brille', right: 'true' }, { id: 'r1', left: 'La lune chauffe', right: 'false' }] }),
      q('order', 'reorder', 'Range les phrases', { sentences: ['Il se lève.', 'Il mange.', 'Il part.'], order: [2, 0, 1] }),
      q('join', 'matching', 'Relie les mots', { pairs: [{ id: 'r0', left: 'chat', right: 'miaule' }, { id: 'r1', left: 'chien', right: 'aboie' }, { id: 'r2', left: 'coq', right: 'chante' }], order: [1, 2, 0] }),
      q('turn', 'transform', 'Mets au pluriel', { example: true, pairs: [{ id: 'r0', left: 'un mot', right: 'des mots' }, { id: 'r1', left: 'un chat', right: 'SECRETturn' }] }),
      q('grid', 'table', 'Complète le tableau', { table: { columns: ['Singulier', 'Pluriel'], rows: [['cheval', '{SECRETgrid}'], ['nez', 'nez']] } }),
      q('sort', 'classify', 'Classe les mots', { table: { columns: ['Fruits', 'Légumes'], rows: [['pomme', 'navet'], ['', 'chou']] }, order: [2, 0, 1] }),
      q('sum', 'operations', 'Pose et calcule', { pairs: [{ id: 'r0', left: '45 + 23', right: '68' }, { id: 'r1', left: '31 + 8', right: '39' }], lines: 2 }),
      q('draw', 'figure', 'Trace le symétrique', { expected: 'SECRETdraw' }),
      q('bars', 'chart', 'Lis le diagramme', { pairs: [{ id: 'r0', left: 'Lundi', right: '4' }, { id: 'r1', left: 'Mardi', right: '8' }], lines: 1, expected: 'SECRETbars' }),
      q('buy', 'problem', 'Un achat', { pairs: [{ id: 'r0', left: 'Combien paie-t-il ?', right: 'SECRETpaid' }, { id: 'r1', left: 'Que reste-t-il ?', right: 'SECRETleft' }], lines: 2, expected: 'SECRETbuy' }),
      q('plant', 'label', 'Légende le schéma', { image: { src: PIXEL, width: 40 }, labels: [{ id: 'l1', x: 20, y: 30, text: 'SECRETflower' }], lines: 1, expected: 'SECRETplant' }),
    ] }],
  }),
  /** A table taller than a page. */
  long: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('lines', 'short_answer', 'Réponds ici', { lines: 14 }),
      q('grid', 'table', 'Complète', { table: { columns: ['Mot', 'Sens'], rows: Array.from({ length: 18 }, (_, at) => [`mot ${at}`, 'Un sens assez long pour tenir sur plusieurs lignes de sa cellule. '.repeat(3)]) } }),
    ] }],
  }),
  beside: { ...paperOf({}, 20, 'ar'), parts: [{ id: 'p', title: 'الجزء', planned: 0, questions: [
    q('one', 'short_answer', 'اشرح كلمة école في جملة'), q('two', 'mcq', 'اختر', { choices: [{ id: 'c1', text: 'كلمة maison هنا' }, { id: 'c2', text: 'قلم' }], correctChoiceId: 'c1' }),
  ] }] },
  pages: paperOf({
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: Array.from({ length: 12 }, (_, at) => q(`q${at}`, 'short_answer', `Question numéro ${at + 1}`, { lines: 6 })) }],
  }),
  rtl: { ...paperOf({}, 20, 'ar'), parts: [{ id: 'p', title: 'الجزء', planned: 0, questions: [q('one', 'short_answer', 'أين تنشأ الرسالة؟'), q('two', 'short_answer', 'كيف تنتقل الرسالة ADN'), q('three', 'short_answer', 'ما دور العضلة؟')] }] },
  words: paperOf({
    freeBlocks: [{ ...text('all', { partId: 'p', beforeQuestionId: 'one' }, 'Avant', 'Cite deux fruits.', 'Après'), runs: [{ start: 0, end: 5, bold: true }, { start: 24, end: 29, italic: true }] }],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [q('one', 'short_answer', 'Première question')] }],
  }),
  sums: paperOf({
    freeBlocks: [
      text('sum', { partId: 'p', beforeQuestionId: 'one' }, 'Calcule 1/2 + 3.', 'Montre ton travail'),
      { id: 'area', kind: 'lines', partId: 'p', beforeQuestionId: 'one', count: 4, ruling: 'dotted' },
      text('after', { partId: 'p', beforeQuestionId: 'one' }, 'Puis relis.'),
      { id: 'grid', kind: 'table', partId: 'p', beforeQuestionId: 'one', rows: [['aire', '3/4 + 1'], ['', '']], align: ['left', 'left'], header: false },
    ],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [q('one', 'short_answer', 'Première question')] }],
  }),
  kinds: paperOf({
    freeBlocks: [text('intro', gap, 'Bonjour à tous'), text('mid', { partId: 'p', beforeQuestionId: 'two' }, 'Un mot entre deux')],
    parts: [{ id: 'p', title: 'Partie', planned: 0, questions: [
      q('one', 'short_answer', 'Première question'), q('two', 'short_answer', 'Deuxième question'),
      q('sort', 'classify', 'Classe les mots', { table: { columns: ['Fruits', 'Légumes'], rows: [['pomme', 'navet']] } }),
      q('draw', 'figure', 'Trace un carré'),
      q('prob', 'problem', 'Un problème', { pairs: [{ id: 'r1', left: 'Combien ?', right: '' }, { id: 'r2', left: '', right: '', box: true }] }),
    ] }],
  }),
});

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const edited = (language) => readFileSync(new URL(`../tests/features/Exams/word/${language}-word.docx`, import.meta.url));
/** A Word file of these lines, its page set by `section`. */
const wordOf = (lines, section = '') => Buffer.from(zipSync({
  '[Content_Types].xml': strToU8('<Types/>'),
  'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}${section}</w:body></w:document>`),
}));
/** A Word file with a red line drawn over the blank lines under its first words, 5 mm under them and 30 mm from their side. */
const drawnOver = () => Buffer.from(zipSync({
  '[Content_Types].xml': strToU8('<Types/>'),
  'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:drawing><wp:anchor behindDoc="0"><wp:positionH relativeFrom="column"><wp:posOffset>1080000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>360000</wp:posOffset></wp:positionV><wp:extent cx="1800000" cy="720000"/><wp:wrapNone/><a:graphic><a:graphicData><wps:wsp><wps:spPr><a:prstGeom prst="line"/><a:ln w="19050"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:ln></wps:spPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r><w:r><w:t>Prolonge la droite.</w:t></w:r></w:p>${'<w:p/>'.repeat(5)}<w:p><w:r><w:t>Nomme la figure.</w:t></w:r></w:p></w:body></w:document>`),
}));
/** What the AI is said to have read. */
const READ = { text: { title: '', body: 'Le chat dort.' }, parts: [{ title: 'Compréhension', questions: [{
  type: 'short_answer', prompt: 'Que fait le chat ?', points: 2, choices: [], expected: 'Il dort.', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false,
  mark: 'underline', match: 'line', chart: 'read', figure: null, picture: null, shape: null, underline: [], order: [], review: null,
}] }] };
/** A paper as it reads: its ids named by where they come first, so that two papers made apart compare. */
const read = (paper) => {
  const ids = new Map();
  for (const item of [...paper.parts, ...paper.parts.flatMap((part) => part.questions), ...paper.freeBlocks]) ids.set(item.id, `#${ids.size}`);
  return JSON.parse(JSON.stringify(paper, (key, value) => (['id', 'partId', 'beforeQuestionId'].includes(key) ? ids.get(value) ?? value : value)));
};

/** Questions as School's blocks, and the words of those whose words are the document's own text. */
const BLOCKS = '.ne-extension[data-type="school.question"]', ASKED = ':is(.ne-text[data-block^="ask:"], .ne-text[data-block^="encoded:00610073006b003a"])';
/** What the sheet draws before a question's words: its number, its letter or its exercise's name. */
async function numberOf(it, asked, tap) {
  await asked.scrollIntoViewIfNeeded();
  const { x, y } = await asked.evaluate((block) => {
    const [box, first] = [block, block.querySelector('[data-paragraph]')].map((each) => each.getBoundingClientRect());
    if (first.top - box.top > first.height / 3) return { x: getComputedStyle(block).direction === 'rtl' ? box.right - 12 : box.left + 12, y: first.top - 5 };
    return { x: getComputedStyle(block).direction === 'rtl' ? box.right - 6 : box.left + 6, y: first.top + 9 };
  });
  await it.page[tap ? 'touchscreen' : 'mouse'][tap ? 'tap' : 'click'](x, y);
}
async function start(query, options) {
  const params = new URLSearchParams(query);
  const id = params.get('id');
  const published = params.has('published') ? { [id]: papers()[id] } : {};
  const school = server({ papers: papers(), published, marks: query.startsWith('id=kinds') ? 5 : 20, ai: options.ai === true ? READ : options.ai ?? null, spelling: options.spelling ?? null, linked: options.linked ?? [] });
  // A section that keeps a paper of its own, saved apart from the others.
  if (options.apart) school.saveElsewhere([options.apart], (paper) => paper);
  const it = await open(app, school, `document&${query}`, { ready: '.ne-sheet .ne-extension', ...options });
  const { page, t } = it;
  const sheet = page.locator('.ne-sheet');
  await page.waitForTimeout(200);
  return Object.assign(it, {
    school, sheet,
    /** Fichier › its import, a Word file given: read on this device, its preview open; `direct`: a whole file on a blank paper has none. */
    word: async (name, buffer, { direct = false } = {}) => {
      await page.getByRole('button', { name: t.ribbon.file, exact: true }).click();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: t.word.menu, exact: true }).click()]);
      await chooser.setFiles({ name, mimeType: DOCX, buffer });
      if (!direct) await it.dialog.locator('.ne-page').first().waitFor();
    },
    /** The exercises proposed, turned into questions. */
    turn: () => it.dialog.getByRole('button', { name: t.exercises.confirm, exact: true }).click(),
    submit: async () => {
      await it.dialog.getByRole('button', { name: new RegExp(`^(${t.word.submit}|${t.word.submitSimplified})`) }).click();
      await it.dialog.locator('input[name=word-placement], section[aria-live]').first().waitFor({ state: 'detached' });
    },
    panel: page.locator('[data-builder-panel]'),
    /** A tool of the chosen question, in the ribbon's tab for it: nothing floats over the paper. */
    press: async (name) => { await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.assessment, exact: true }).click(); await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click(); },
    /** A question is chosen, its tools in the ribbon alone. */
    chosen: async () => { await sheet.locator('.q.is-active').first().waitFor(); assert.equal(await page.locator('[data-floating-bar]').count(), 0, 'nothing floats over the question'); },
    unchosen: () => sheet.locator('.q.is-active').first().waitFor({ state: 'detached' }),
    /** The chosen question's form, which only its tool opens. */
    form: async () => { await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.questionTab.look, exact: true }).click(); await page.getByRole('button', { name: t.questionTab.all, exact: true }).click(); await it.panel.waitFor(); },
    /** « Corrigé » on or off: the answers show, and are set, with it alone. */
    key: async () => {
      if (await page.locator('.ne-dock').count()) { await page.locator('.ne-strip').getByRole('button', { name: t.preview.answerKey, exact: true }).click(); return; }
      await page.locator('.ne-ribbon').getByRole('tab', { name: t.ribbon.home, exact: true }).click();
      await page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: t.preview.answerKey, exact: true }).click();
    },
    /** One of a question's texts on the sheet. */
    text: (words, at) => (at === 'prompt' ? sheet.locator(ASKED, { hasText: words }).or(sheet.locator(`${BLOCKS} [data-find="prompt"]`, { hasText: words })).first() : it.block(words).locator(`[data-find="${at}"]`)),
    paper: () => school.papers[id],
    questions: () => school.papers[id].parts.flatMap((part) => part.questions),
    /** A question's block: after its words, when they are the document's own text. */
    block: (words) => sheet.locator(BLOCKS, { hasText: words }).or(sheet.locator(ASKED, { hasText: words }).locator('xpath=following::*[@data-type="school.question"][1]')),
    words: (words) => sheet.locator('.ne-text', { hasText: words }).first(),
    /** Clicks a question's number, by its words or its ID: chosen, nothing typed in it. `tap`: with a finger. */
    choose: async (words, tap = false) => {
      const asked = sheet.locator(ASKED, { hasText: words }).first();
      if (!await asked.count()) { await it.block(words).locator('.num').first()[tap ? 'tap' : 'click'](); return; }
      await numberOf(it, asked, tap);
    },
    chooseId: async (id, tap = false) => {
      const asked = sheet.locator(`[data-block="ask:${id}"]`);
      if (await asked.count()) await numberOf(it, asked, tap); else await sheet.locator(`[data-question=${id}] .num`).first()[tap ? 'tap' : 'click']();
    },
    tab: (name) => page.locator('.ne-ribbon').getByRole('tab', { name, exact: true }).click(),
    tool: (name) => page.locator('.ne-ribbon .ne-panel').getByRole('button', { name, exact: true }).click(),
    until: async (check, said) => { try { await it.saved(check); } catch { throw new Error(`not saved: ${said ?? check}\n${JSON.stringify(school.papers[id]).slice(0, 1500)}`); } },
    t,
  });
}
const free = (it, id) => it.paper().freeBlocks.find((block) => block.id === id);
const board = (it) => it.dialog.locator('[data-equation]');
const put = async (it) => { await it.page.keyboard.press('Enter'); await board(it).waitFor({ state: 'detached' }); };
const area = (it) => it.sheet.locator('.ne-extension[data-type="school.answerArea"]');
const kindsOf = (it) => (it.paper().freeBlocks ?? []).map((block) => (block.kind === 'text' ? block.paragraphs.join('|') : block.kind));
const prompts = (it) => it.questions().map((each) => each.prompt.split('\n')[0]);

const search = async ({ page }, word) => {
  const bar = page.locator('[data-paper-find]');
  await bar.locator('input').first().fill(word);
  await page.waitForFunction((text) => [...(CSS.highlights.get('paper-find-now') ?? [])].some((range) => range.toString() === text), word);
  return bar;
};

async function printed(it, run) {
  const before = await it.page.evaluate(() => window.printed?.length ?? 0);
  await run();
  const confirm = (name) => it.dialog.getByRole('button', { name, exact: true });
  const anyway = confirm(it.t.printCheck.anyway).or(confirm(it.t.printCheck.anywayKey));
  const sent = it.page.waitForFunction((n) => window.printed?.length > n, before);
  if (await Promise.race([anyway.waitFor().then(() => true), sent.then(() => false)])) await anyway.click();
  await sent;
  return it.page.evaluate(() => window.printed.at(-1));
}

/** One of the chosen question's own tools: in the ribbon's tab for it. */
async function own(it, name) {
  await it.tab(it.t.ribbon.assessment);
  await it.tool(name.charAt(0).toUpperCase() + name.slice(1));
}

/** Each question chosen in turn: nothing on the sheet moves, it has no fill, and only a dashed line around it. */
async function still(it, ids) {
  const tops = () => it.page.evaluate(() => {
    const sheet = document.querySelector('.ne-sheet').getBoundingClientRect();
    return Object.fromEntries([...document.querySelectorAll('.ne-sheet [data-block^="q:"]')].map((block) => { const box = block.getBoundingClientRect(); return [block.dataset.block, [Math.round(box.top - sheet.top), Math.round(box.height)]]; }));
  });
  const before = await tops();
  const moved = [];
  for (const id of ids) {
    await it.chooseId(id);
    await it.page.waitForFunction((question) => document.querySelector(`[data-question=${question}].is-active`), id);
    await it.page.waitForTimeout(250);
    const after = await tops();
    for (const block of Object.keys(before)) if (before[block].some((value, index) => Math.abs(value - after[block][index]) > 1)) moved.push(`${id} chosen: ${block} ${before[block]} -> ${after[block]}`);
    const look = await it.sheet.locator(`[data-question=${id}]`).first().evaluate((question) => {
      const block = question.closest('.ne-extension');
      // One line around the words and the rest, when the words are the document's own text.
      const asked = block.previousElementSibling?.dataset.block === `ask:${question.dataset.question}` ? block.previousElementSibling : null;
      const lines = asked ? [getComputedStyle(asked, '::after').borderTopStyle, getComputedStyle(block, '::after').borderBottomStyle] : [getComputedStyle(block).outlineStyle];
      if (asked && getComputedStyle(block).outlineStyle !== 'none') lines.push('twice');
      return [getComputedStyle(question).backgroundColor, getComputedStyle(block).backgroundColor, [...new Set(lines)].join()];
    });
    assert.deepEqual(look, ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'dashed'], id);
    await it.shot(`still-${id}`);
  }
  assert.deepEqual(moved, []);
}

/** Each question chosen in turn is as tall on the sheet as where the pages are measured. */
async function sameRoom(it, ids) {
  for (const id of ids) {
    await it.chooseId(id);
    await it.page.waitForFunction((question) => document.querySelector(`[data-question=${question}].is-active`), id);
    await it.page.waitForTimeout(250);
    const [shown, measured] = await it.page.evaluate((question) => ['.ne-sheet', '.ne-measure'].map((root) => Math.round(document.querySelector(`${root} [data-block="q:${question}"]`).getBoundingClientRect().height / (root === '.ne-sheet' ? document.querySelector('.ne-sheet').getBoundingClientRect().width / document.querySelector('.ne-sheet').offsetWidth : 1))), id);
    assert.ok(Math.abs(shown - measured) <= 1, `${id}: ${shown} shown, ${measured} measured`);
  }
}

/** Words of a question dragged over with the mouse, its field not open yet. */
async function drag(it, block, at, words) {
  const text = it.text(block, at);
  await text.scrollIntoViewIfNeeded();
  const box = await text.evaluate((element, wanted) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const from = node.textContent.indexOf(wanted);
      if (from < 0) continue;
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, from + wanted.length);
      const { left, right, top, height } = range.getBoundingClientRect();
      return { left, right, y: top + height / 2 };
    }
    throw new Error('no words: ' + wanted);
  }, words);
  await it.page.mouse.move(box.left + 1, box.y);
  await it.page.mouse.down();
  await it.page.mouse.move((box.left + box.right) / 2, box.y, { steps: 4 });
  await it.page.mouse.move(box.right - 1, box.y, { steps: 4 });
  await it.page.mouse.up();
  await it.page.waitForFunction((wanted) => (document.activeElement.dataset.field || document.activeElement.dataset.block?.startsWith('ask:')) && document.getSelection().toString() === wanted, words);
}
const ribbon = (it, name) => it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name }).first();
const YELLOW = /^Surligner.*Jaune$/u, RED = /^Couleur de police.*Rouge foncé$/u;
const looksOf = (it, id) => it.questions().find((question) => question.id === id).looks ?? [];
const lookOf = (it, id, at) => looksOf(it, id).find((look) => look.at === at)?.runs ?? [];

const range = (it) => it.questions()[0].prompt.split('\n')[1];
/** Where the keyboard is: the text, the characters before the caret in it, and how far across the page the caret is. */
const at = (it) => it.page.evaluate(() => {
  const element = document.activeElement, selection = getSelection();
  if (!selection.focusNode || !element.contains(selection.focusNode)) return { on: null };
  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEnd(selection.focusNode, selection.focusOffset);
  const caret = selection.getRangeAt(0).getClientRects()[0] ?? element.getBoundingClientRect();
  const asked = element.dataset.block?.match(/^ask:(.*)$/u)?.[1];
  return { on: element.dataset.field ?? (asked ? `q:${asked}:prompt` : null) ?? (element.classList.contains('ne-gap') ? 'gap' : element.closest('[data-cell]') ? `cell:${element.closest('[data-cell]').dataset.cell}` : element.dataset.block ?? element.className),
    offset: before.toString().length, x: Math.round(caret.left), y: Math.round(caret.top), panel: document.querySelectorAll('[data-builder-panel]').length, seen: caret.top > 0 && caret.bottom < innerHeight };
});
const press = async (it, ...keys) => { for (const key of keys) await it.page.keyboard.press(key); await it.page.waitForTimeout(150); return at(it); };
/** The caret put after some words of a question's instruction, with the mouse. */
const clickAfter = async (it, id, words) => {
  const prompt = it.sheet.locator(`[data-block="ask:${id}"], [data-question=${id}] [data-find=prompt]:not(:empty)`).first();
  await prompt.scrollIntoViewIfNeeded();
  const place = await prompt.evaluate((element, wanted) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const from = node.textContent.indexOf(wanted);
      if (from < 0) continue;
      const range = document.createRange();
      range.setStart(node, from + wanted.length - 1);
      range.setEnd(node, from + wanted.length);
      const box = range.getBoundingClientRect();
      return { x: getComputedStyle(element).direction === 'rtl' ? box.left + 0.5 : box.right - 0.5, y: box.top + box.height / 2 };
    }
    throw new Error('no words: ' + wanted);
  }, words);
  await it.page.mouse.click(place.x, place.y);
  await it.page.waitForFunction((question) => document.activeElement.dataset.field === `q:${question}:prompt` || document.activeElement.dataset.block === `ask:${question}`, id);
};
/** A click after some words of any text on the sheet, wherever they print, and its field open there: no panel, no second click. */
const clickWord = async (it, field, words) => {
  const [, id] = field.split(':');
  const place = await it.page.evaluate(async ([scope, wanted]) => {
    for (const root of document.querySelectorAll(scope)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const from = node.textContent.indexOf(wanted);
        if (from < 0 || !node.parentElement.closest('[data-field], [data-block^="ask:"]') || getComputedStyle(node.parentElement).visibility === 'hidden') continue;
        node.parentElement.scrollIntoView({ block: 'center' });
        // What floats over the paper follows it a frame later.
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
        const range = document.createRange();
        range.setStart(node, from + wanted.length - 1);
        range.setEnd(node, from + wanted.length);
        const box = range.getBoundingClientRect();
        // Well inside the last letter: at its very edge, a whole pixel is already past it.
        if (box.width) return { x: box.right - Math.min(2, box.width / 3), y: box.top + box.height / 2 };
      }
    }
    return null;
  }, [field.startsWith('q:') ? `${field.endsWith(':prompt') ? `.ne-sheet [data-block="ask:${id}"], ` : ''}.ne-sheet [data-question="${id}"]` : `.ne-sheet [data-field="${field}"]`, words]);
  assert.ok(place, `« ${words} » is printed in ${field}`);
  await it.page.mouse.click(place.x, place.y);
  await it.page.waitForFunction((name) => (document.activeElement.dataset.field === name && document.activeElement.classList.contains('is-editing')) || `q:${document.activeElement.dataset.block?.slice(4)}:prompt` === name, field).catch(async () => { throw new Error(`${field}: the first click left the keyboard on ${JSON.stringify(await at(it))}`); });
  // A narrow letter's click may fall on its other side.
  if (!await it.page.evaluate((said) => {
    const before = document.createRange();
    before.selectNodeContents(document.activeElement);
    before.setEnd(getSelection().focusNode, getSelection().focusOffset);
    return before.toString().endsWith(said);
  }, words)) await it.page.keyboard.press('ArrowRight');
  assert.equal((await at(it)).panel, 0, field);
};
/** The texts Up or Down goes through until `last`, each once. */
const walk = async (it, key, last) => {
  const path = [];
  for (let step = 0, stuck = 0; step < 120 && stuck < 6; step++) {
    const { on } = await at(it);
    if (on === path.at(-1)) stuck++; else { path.push(on); stuck = 0; }
    if (on === last) return path;
    await it.page.keyboard.press(key);
    await it.page.waitForTimeout(70);
  }
  throw new Error(`${last} not reached: ${path.join(' ')}`);
};
/** One question's texts, each typed in from its first click, taken back and done again; then as saved, opened again and printed. */
const typeEvery = (texts) => async (it) => {
  const { page } = it;
  const saved = (id) => JSON.stringify(it.questions().find((each) => each.id === id));
  const undo = it.page.locator('.ne-toolbar, .ne-ribbon').getByRole('button', { name: /^Annuler/u }).first();
  const redo = it.page.locator('.ne-toolbar, .ne-ribbon').getByRole('button', { name: /^Rétablir/u }).first();
  let key = false;
  for (const [field, words, answer] of texts) {
    if (Boolean(answer) !== key) { await it.key(); key = !key; }
    const id = field.split(':')[1];
    const before = saved(id);
    await clickWord(it, field, words);
    await page.keyboard.type('zz');
    await it.until(() => saved(id).includes(`${words}zz`), field);
    const after = saved(id);
    assert.equal(after.replace(`${words}zz`, words), before, `${field} alone changes`);
    await undo.click();
    await it.until(() => saved(id) === before, `${field} taken back`);
    await redo.click();
    await it.until(() => saved(id) === after, `${field} done again`);
  }
  if (key) await it.key();
  // Opened again, it says what was typed.
  const kept = JSON.stringify(it.paper());
  await page.reload();
  await it.sheet.locator('.ne-extension').first().waitFor();
  await page.waitForTimeout(300);
  assert.equal(JSON.stringify(it.paper()), kept, 'opening it changes nothing');
  const said = async () => (await it.sheet.innerText()).replace(/\s+/gu, ' ');
  const pupil = await said();
  await it.key();
  const corrected = await said();
  for (const [field, words, answer] of texts) {
    assert.ok(corrected.includes(`${words}zz`), `${field} on the key`);
    assert.equal(pupil.includes(`${words}zz`), !answer, `${field} on the pupils’ copy`);
  }
  assert.ok(!pupil.includes('SECRET'), 'no answer on the pupils’ copy');
};
const promptOf = (it, id) => it.questions().find((question) => question.id === id).prompt;
const CHECKS = [
  ['F1 crosses two prompts without opening settings', 'id=arrows', async (it) => {
    await clickAfter(it, 'one', 'Le mouvement');
    await it.page.keyboard.type(' bien');
    const first = await at(it);
    assert.deepEqual([first.on, first.offset], ['q:one:prompt', 17]);
    // Down to the last line it is drawn on, then out of it.
    let now = first, steps = 0;
    while (now.on === 'q:one:prompt' && steps++ < 6) now = await press(it, 'ArrowDown');
    assert.ok(steps >= 2, 'the first question is written on several lines');
    assert.equal(now.on, 'q:two:prompt');
    assert.ok(Math.abs(now.x - first.x) < 8, `the caret goes straight down: ${first.x} then ${now.x}`);
    assert.equal(now.panel, 0);
    await it.page.keyboard.type('X');
    const second = now.offset;
    now = await press(it, 'ArrowUp');
    assert.equal(now.on, 'q:one:prompt');
    assert.equal(now.panel, 0);
    assert.ok(now.offset > 80, 'its last line, coming up');
    const words = 'La commande nerveuse';
    await it.until(() => promptOf(it, 'one').startsWith('Le mouvement bien volontaire') && promptOf(it, 'two') === `${words.slice(0, second)}X${words.slice(second)}`);
    assert.equal(await it.page.locator('.ne-ribbon [role=tab][aria-selected=true]').textContent(), it.t.ribbon.home);
  }],
  ['F1 keys typed at once after the arrow are kept', 'id=arrows', async (it) => {
    await clickAfter(it, 'two', 'La commande');
    await it.page.evaluate(() => { document.activeElement.dataset.was = ''; });
    await it.page.keyboard.press('ArrowRight');
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('ArrowRight');
    await it.page.keyboard.type('Bref. ');
    await it.until(() => free(it, 'free').paragraphs[0] === 'Bref. Un texte libre entre deux questions.');
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('ArrowLeft');
    await it.page.keyboard.type(' finie');
    await it.until(() => promptOf(it, 'two') === 'La commande nerveuse finie');
  }],
  ['F1 goes between questions, writing, a table and the end of the paper, and back', 'id=arrows', async (it) => {
    await clickAfter(it, 'two', 'La');
    const x = (await at(it)).x;
    const down = [];
    for (let step = 0; step < 9; step++) down.push((await press(it, 'ArrowDown')).on);
    assert.deepEqual(down.filter((on, index) => on !== down[index - 1]).slice(0, 3), ['free:free', 'q:three:prompt', 'cell:0:0'], down.join(' '));
    assert.ok(down.includes('q:four:prompt') && down.at(-1) === 'gap', down.join(' '));
    const up = [];
    let last;
    for (let step = 0; step < 9; step++) { last = await press(it, 'ArrowUp'); up.push(last.on); if (last.on === 'q:two:prompt') break; }
    for (const text of ['q:four:prompt', 'q:three:prompt', 'free:free', 'q:two:prompt']) assert.ok(up.includes(text), `${text} in ${up.join(' ')}`);
    assert.ok(Math.abs(last.x - x) < 8, `${x} then ${last.x}`);
  }],
  ['F1 left and right leave a text by its edges alone', 'id=arrows', async (it) => {
    await clickAfter(it, 'two', 'La commande');
    assert.equal((await press(it, 'ArrowRight')).offset, 12);
    assert.deepEqual([(await press(it, 'End', 'ArrowRight')).on, (await at(it)).offset], ['free:free', 0]);
    assert.deepEqual([(await press(it, 'ArrowLeft')).on, (await at(it)).offset], ['q:two:prompt', 20]);
    const before = await press(it, 'Home', 'ArrowLeft');
    assert.deepEqual([before.on, before.offset], ['q:one:prompt', 169]);
    // Words selected, an arrow lets go of them and stays; with Shift it goes on selecting.
    await it.page.keyboard.press('Shift+ArrowLeft');
    assert.equal((await press(it, 'ArrowRight')).on, 'q:one:prompt');
  }],
  ['F1 moving alone changes and saves nothing, and leaves nothing to undo', 'id=arrows', async (it) => {
    const writes = [];
    it.page.on('request', (request) => { if (request.method() === 'PUT') writes.push(request.url()); });
    const before = JSON.stringify(it.paper());
    await clickAfter(it, 'one', 'Le');
    for (let step = 0; step < 8; step++) await press(it, 'ArrowDown');
    for (let step = 0; step < 8; step++) await press(it, 'ArrowUp');
    await it.page.waitForTimeout(1200);
    assert.deepEqual(writes, []);
    assert.equal(JSON.stringify(it.paper()), before);
    assert.ok(await it.page.locator('.ne-toolbar, .ne-ribbon').getByRole('button', { name: /^Annuler/u }).first().isDisabled());
  }],
  ['F1 crosses a page break, the caret in sight', 'id=pages', async (it) => {
    await clickAfter(it, 'q0', 'Question');
    let now;
    for (let step = 1; step < 12; step++) {
      now = await press(it, 'ArrowDown');
      assert.equal(now.on, `q:q${step}:prompt`);
      assert.ok(now.seen, `question ${step + 1} is in sight: ${now.y}`);
    }
    await it.page.keyboard.type('Z');
    const { x } = await at(it);
    for (let step = 10; step >= 0; step--) { now = await press(it, 'ArrowUp'); assert.equal(now.on, `q:q${step}:prompt`); assert.ok(now.seen); }
    assert.ok(Math.abs(now.x - x) < 8, `straight up: ${x} then ${now.x}`);
    await it.until(() => promptOf(it, 'q11') === 'QuestionZ numéro 12');
  }],
  ['F1 follows the reading direction in Arabic, a Latin word at the end of the line too', 'id=rtl&lang=ar', async (it) => {
    await clickAfter(it, 'one', 'أين');
    assert.deepEqual([(await press(it, 'End', 'ArrowLeft')).on, (await at(it)).offset], ['q:two:prompt', 0]);
    assert.equal((await press(it, 'ArrowRight')).on, 'q:one:prompt');
    // Left goes on through the second question, its Latin word included, into the third.
    let now = await press(it, 'ArrowLeft');
    let steps = 0;
    while (now.on === 'q:two:prompt' && steps++ < 40) now = await press(it, 'ArrowLeft');
    assert.equal(now.on, 'q:three:prompt');
    assert.ok(steps >= 17, `every letter is passed: ${steps}`);
    assert.equal((await press(it, 'ArrowUp')).on, 'q:two:prompt');
  }],
  ['F1 words typed in a question are saved while the caret is in it, undone as they were typed', 'id=arrows', async (it) => {
    await clickAfter(it, 'two', 'La commande');
    await it.page.keyboard.type(' très');
    await it.until(() => promptOf(it, 'two') === 'La commande très nerveuse');
    assert.deepEqual([(await at(it)).on, (await at(it)).offset], ['q:two:prompt', 16]);
    await it.page.waitForTimeout(1100);
    await it.page.keyboard.type(' vite');
    await it.until(() => promptOf(it, 'two') === 'La commande très vite nerveuse');
    // Left, what was typed after a pause is a step, as anywhere in the document.
    await press(it, 'ArrowUp');
    await press(it, 'Control+z');
    await it.until(() => promptOf(it, 'two') === 'La commande très nerveuse');
    await press(it, 'Control+z');
    await it.until(() => promptOf(it, 'two') === 'La commande nerveuse');
    const now = await at(it);
    assert.deepEqual([now.on, now.offset], ['q:two:prompt', 11], 'the caret is where it was before them');
    await it.page.keyboard.type('!');
    await it.until(() => promptOf(it, 'two') === 'La commande! nerveuse');
  }],
  // A field of School's: the words of a question to complete. Those of most questions are the document's own text, where Escape takes nothing back: Ctrl+Z does.
  ['F1 Escape puts back the words the field opened on, saved or not', 'id=every', async (it) => {
    await clickAfter(it, 'gap', 'Le chat');
    await it.page.keyboard.type(' vite');
    await it.until(() => promptOf(it, 'gap').startsWith('Le chat vite '));
    await it.page.keyboard.type(' et');
    await it.page.keyboard.press('Escape');
    await it.until(() => promptOf(it, 'gap') === 'Le chat ____ sur le mur');
  }],
  ['F1 the caret stays through an undo made elsewhere, and typing goes on', 'id=arrows', async (it) => {
    await clickAfter(it, 'one', 'Le mouvement');
    await it.page.keyboard.type(' A');
    await clickAfter(it, 'two', 'La commande');
    await press(it, 'Control+z');
    assert.equal((await at(it)).on, 'q:one:prompt');
    await it.page.keyboard.type(' B');
    await it.until(() => promptOf(it, 'one').startsWith('Le mouvement B volontaire') && promptOf(it, 'two') === 'La commande nerveuse');
    // Typed, then taken back letter by letter in the field itself: the next one takes back what was before it.
    await clickAfter(it, 'two', 'La');
    await it.page.keyboard.type('X');
    await it.until(() => promptOf(it, 'two') === 'LaX commande nerveuse');
    await press(it, 'Control+z');
    await it.until(() => promptOf(it, 'two') === 'La commande nerveuse');
    await press(it, 'Control+z');
    await it.until(() => promptOf(it, 'one') === "Le mouvement volontaire naît dans le cerveau, puis la commande passe par la moelle épinière et par le nerf avant d’arriver au muscle qui se contracte et tire sur les os.");
  }],
  ['F1 a word being composed is neither saved nor left by an arrow until it is done', 'id=arrows', async (it) => {
    await clickAfter(it, 'two', 'La commande');
    const cdp = await it.context.newCDPSession(it.page);
    await cdp.send('Input.imeSetComposition', { text: ' ete', selectionStart: 4, selectionEnd: 4 });
    await it.page.waitForTimeout(1300);
    assert.equal(promptOf(it, 'two'), 'La commande nerveuse');
    assert.equal((await at(it)).on, 'q:two:prompt');
    await cdp.send('Input.insertText', { text: ' été' });
    await it.until(() => promptOf(it, 'two') === 'La commande été nerveuse');
    assert.equal((await press(it, 'ArrowUp')).on, 'q:one:prompt');
  }],
  ['F1 an assessment’s questions are crossed and saved as an exam’s', 'id=arrows&assessment', async (it) => {
    await clickAfter(it, 'one', 'Le mouvement');
    let now = await at(it);
    for (let step = 0; step < 6 && now.on === 'q:one:prompt'; step++) now = await press(it, 'ArrowDown');
    assert.equal(now.on, 'q:two:prompt');
    await it.page.keyboard.type('X');
    await it.until(() => promptOf(it, 'two').includes('X'));
    assert.equal((await at(it)).on, 'q:two:prompt');
  }],
  ['F1 a reading passage is saved while it is typed', 'id=old', async (it) => {
    const body = it.paper().text.body;
    await it.sheet.locator('[data-reading-text] .ed').first().click();
    await it.page.keyboard.type('Zut');
    await it.until(() => it.paper().text.body.length === body.length + 3);
    assert.ok(await it.page.evaluate(() => document.activeElement.classList.contains('is-editing')));
  }],

  ['F2 short answers, writing, blanks and marked words are corrected from the first click, taken back, kept and printed', 'id=every', typeEvery([
    ['q:short:prompt', 'courte'], ['q:write:prompt', 'Raconte'], ['q:gap:prompt', 'chat'], ['q:verbs:prompt', 'verbes'], ['q:short:expected', 'SECRETshort', true], ['q:write:expected', 'SECRETwrite', true],
  ])],
  ['F2 choices, statements and sentences are corrected from the first click, taken back, kept and printed', 'id=every', typeEvery([
    ['q:choice:prompt', 'bien'], ['q:choice:choice:c2', 'Rabat'], ['q:truth:prompt', 'faux'], ['q:truth:pair:r1:left', 'lune'], ['q:order:prompt', 'phrases'], ['q:order:sentence:1', 'mange'],
  ])],
  ['F2 pairs, transformations, tables and words to sort are corrected from the first click, taken back, kept and printed', 'id=every', typeEvery([
    ['q:join:prompt', 'mots'], ['q:join:pair:r1:left', 'chien'], ['q:join:pair:r1:right', 'aboie'], ['q:turn:prompt', 'pluriel'], ['q:turn:pair:r1:left', 'un chat'], ['q:turn:pair:r0:right', 'des mots'],
    ['q:grid:prompt', 'tableau'], ['q:grid:column:1', 'Pluriel'], ['q:grid:cell:0:0', 'cheval'], ['q:sort:prompt', 'Classe'], ['q:sort:column:0', 'Fruits'], ['q:sort:bank:0:1', 'navet'], ['q:turn:pair:r1:right', 'SECRETturn', true],
  ])],
  ['F2 operations, figures, charts, problems and labels are corrected from the first click, taken back, kept and printed', 'id=every', typeEvery([
    ['q:draw:prompt', 'Trace'], ['q:bars:prompt', 'diagramme'], ['q:bars:pair:r1:left', 'Mardi'], ['q:buy:prompt', 'achat'], ['q:buy:pair:r1:left', 'reste'], ['q:plant:prompt', 'schéma'], ['q:sum:prompt', 'calcule'],
    ['q:draw:expected', 'SECRETdraw', true], ['q:bars:expected', 'SECRETbars', true], ['q:buy:pair:r0:right', 'SECRETpaid', true], ['q:buy:expected', 'SECRETbuy', true],
    ['q:plant:label:l1', 'SECRETflower', true], ['q:plant:expected', 'SECRETplant', true],
  ])],
  ['F2 an operation opens on its first click, and its result follows it', 'id=every', async (it) => {
    await clickWord(it, 'q:sum:pair:r0:left', '45 + 23');
    await it.page.keyboard.type('0');
    const sum = () => it.questions().find((each) => each.id === 'sum').pairs[0];
    await it.until(() => sum().left === '45 + 230' && sum().right === '275');
    await press(it, 'ArrowUp');
    await press(it, 'Control+z');
    await it.until(() => sum().left === '45 + 23' && sum().right === '68');
    assert.equal((await at(it)).on, 'q:sum:pair:r0:left');
  }],
  ['F2 the arrows go through every text a pupil reads, down and back up', 'id=every', async (it) => {
    await clickWord(it, 'text', 'Le');
    const down = await walk(it, 'ArrowDown', 'gap');
    assert.deepEqual(down, ['text', 'part:p', 'q:short:prompt', 'q:write:prompt', 'q:gap:prompt', 'q:verbs:prompt', 'q:choice:prompt', 'q:choice:choice:c1',
      'q:truth:prompt', 'q:truth:pair:r0:left', 'q:truth:pair:r1:left', 'q:order:prompt', 'q:order:sentence:2', 'q:order:sentence:0', 'q:order:sentence:1',
      'q:join:prompt', 'q:join:pair:r0:left', 'q:join:pair:r1:left', 'q:join:pair:r2:left', 'q:turn:prompt', 'q:turn:pair:r0:left', 'q:turn:pair:r1:left',
      'q:grid:prompt', 'q:grid:column:0', 'q:grid:cell:0:0', 'q:grid:cell:1:0', 'q:sort:prompt', 'q:sort:bank:1:1', 'q:sort:column:0', 'q:sum:prompt', 'q:sum:pair:r0:left',
      'q:draw:prompt', 'q:bars:prompt', 'q:bars:pair:r0:left', 'q:buy:prompt', 'q:buy:pair:r0:left', 'q:buy:pair:r1:left', 'q:plant:prompt', 'gap']);
    assert.equal((await at(it)).panel, 0);
    await clickWord(it, 'q:plant:prompt', 'Lé');
    assert.deepEqual(await walk(it, 'ArrowUp', 'text'), down.slice(0, -1).reverse());
    // Nothing is written above the reading text: the caret stays in it.
    assert.equal((await press(it, 'ArrowUp', 'ArrowUp')).on, 'text');
  }],
  ['F2 with the answer key, the arrows go through the answers too, in the order they stand once chosen', 'id=every', async (it) => {
    await it.key();
    await clickWord(it, 'q:short:prompt', 'Consigne');
    const down = await walk(it, 'ArrowDown', 'gap');
    for (const run of [['q:short:prompt', 'q:short:expected', 'q:write:prompt', 'q:write:expected'], ['q:order:prompt', 'q:order:sentence:0', 'q:order:sentence:1', 'q:order:sentence:2'],
      ['q:sort:column:0', 'q:sort:cell:0:0'], ['q:bars:pair:r0:right', 'q:bars:pair:r0:left', 'q:bars:expected'], ['q:buy:pair:r0:left', 'q:buy:pair:r0:right', 'q:buy:pair:r1:left', 'q:buy:pair:r1:right', 'q:buy:expected'],
      ['q:plant:prompt', 'q:plant:label:l1', 'q:plant:expected', 'gap']]) assert.ok(down.join(' ').includes(run.join(' ')), `${run.join(' ')}\n in ${down.join(' ')}`);
    // From under a question whose rows change place as it is chosen: its last one as it then stands.
    await clickWord(it, 'q:join:prompt', 'Relie');
    assert.equal((await press(it, 'ArrowUp')).on, 'q:order:sentence:2');
  }],
  ['F2 up and down keep to the column, left and right go through a line', 'id=every', async (it) => {
    await clickWord(it, 'q:grid:column:1', 'Pluriel');
    assert.equal((await press(it, 'ArrowDown')).on, 'q:grid:cell:0:1');
    assert.equal((await press(it, 'ArrowDown')).on, 'q:grid:cell:1:1');
    assert.equal((await press(it, 'ArrowUp', 'ArrowUp')).on, 'q:grid:column:1');
    assert.equal((await press(it, 'End', 'ArrowRight')).on, 'q:grid:cell:0:0');
    await clickWord(it, 'q:choice:choice:c1', 'Fès');
    const next = await press(it, 'ArrowRight');
    assert.deepEqual([next.on, next.offset], ['q:choice:choice:c2', 0]);
    await it.page.keyboard.type('A');
    await it.until(() => it.questions().find((each) => each.id === 'choice').choices[1].text === 'ARabat');
    assert.equal((await press(it, 'ArrowDown')).on, 'q:truth:prompt');
  }],
  ['F2 a chart to draw has its names and values corrected in its table', 'id=maths', async (it) => {
    const plot = () => it.questions().find((each) => each.id === 'plot').pairs;
    await clickWord(it, 'q:plot:pair:d1:left', 'Rabat');
    await it.page.keyboard.type('s');
    await clickWord(it, 'q:read:prompt', 'Lis');
    await clickWord(it, 'q:plot:pair:d2:right', '3');
    await it.page.keyboard.type('0');
    await it.until(() => plot()[0].left === 'Rabats' && plot()[1].right === '30');
  }],
  ['F2 a table that goes on to the next page is crossed row by row', 'id=long', async (it) => {
    assert.ok((await it.sheet.locator('[data-question=grid]').boundingBox()).height > 1200, 'it is taller than a page');
    await clickWord(it, 'q:grid:column:0', 'Mot');
    const down = await walk(it, 'ArrowDown', 'gap');
    assert.deepEqual(down, ['q:grid:column:0', ...Array.from({ length: 18 }, (_, row) => `q:grid:cell:${row}:0`), 'gap']);
    await clickWord(it, 'q:grid:cell:17:0', 'mot 17');
    assert.deepEqual(await walk(it, 'ArrowUp', 'q:grid:column:0'), down.slice(0, -1).reverse());
  }],
  ['F2 a click puts the caret where it fell, though the question scrolls into sight as it is chosen', 'id=every', async (it) => {
    for (const under of [30, 60, 120]) {
      await clickWord(it, 'q:short:prompt', 'Consigne');
      // Its first line alone stands at the foot of the window: chosen, the question comes up.
      const place = await it.page.evaluate(async (room) => {
        const desk = document.querySelector('.ne-desk');
        const found = () => document.querySelector('.ne-sheet [data-block="ask:bars"] [data-paragraph]');
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
        desk.scrollTop += found().getBoundingClientRect().top - desk.getBoundingClientRect().bottom + room;
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
        const prompt = found();
        const words = document.createTreeWalker(prompt, NodeFilter.SHOW_TEXT).nextNode();
        const range = document.createRange();
        range.setStart(words, 2);
        range.setEnd(words, 3);
        const { right, top, height } = range.getBoundingClientRect();
        return { x: right - 1.5, y: top + height / 2 };
      }, under);
      await it.page.mouse.click(place.x, place.y);
      await it.page.waitForFunction(() => document.activeElement.dataset.block === 'ask:bars');
      assert.equal((await at(it)).offset, 3, `${under} px above the foot`);
      // The question chosen has come into sight before the sheet is scrolled again.
      await it.page.waitForTimeout(150);
    }
  }],
  ['F2 a choice left empty is reached and written with the arrows, and never printed empty', 'id=every', async (it) => {
    const choices = () => it.questions().find((each) => each.id === 'choice');
    await clickWord(it, 'q:choice:choice:c1', 'Fès');
    await it.page.keyboard.press('Enter');
    await it.page.waitForFunction(() => /:choice:(?!c1|c2)/u.test(document.activeElement.dataset.field ?? ''));
    const { on } = await at(it);
    assert.equal((await press(it, 'ArrowRight')).on, 'q:choice:choice:c2');
    await it.until(() => choices().choices.length === 3 && choices().choices[1].text === '');
    assert.equal((await press(it, 'ArrowLeft')).on, on);
    await it.page.keyboard.type('Oujda');
    await it.until(() => choices().choices.map(({ text }) => text).join() === 'Fès,Oujda,Rabat' && choices().correctChoiceId === 'c2');
    // Emptied, then taken away, by the keyboard: the right one is still the one it was.
    for (let step = 0; step < 6; step++) await it.page.keyboard.press('Backspace');
    await it.until(() => choices().choices.map(({ text }) => text).join() === 'Fès,Rabat' && choices().correctChoiceId === 'c2');
  }],
  ['F2 a sentence is corrected where it is printed, and keeps its place in the right order', 'id=every', async (it) => {
    const order = () => it.questions().find((each) => each.id === 'order');
    const shown = () => it.sheet.locator('[data-question=order] li').allInnerTexts();
    assert.ok((await shown())[0].includes('Il part.'));
    await clickWord(it, 'q:order:sentence:2', 'Il part');
    await it.page.keyboard.type(' vite');
    await it.until(() => order().sentences.join() === 'Il se lève.,Il mange.,Il part vite.' && order().order.join() === '2,0,1');
    assert.ok((await shown())[0].includes('Il part vite.'));
  }],
  ['F2 a word to sort is corrected in its bank, the answers still hidden', 'id=every', async (it) => {
    const sort = () => it.questions().find((each) => each.id === 'sort').table.rows;
    const answers = () => it.sheet.locator('[data-question=sort] .key-cell').count();
    await clickWord(it, 'q:sort:bank:0:1', 'navet');
    await it.page.keyboard.type('s');
    await it.until(() => sort()[0][1] === 'navets');
    await press(it, 'ArrowUp');
    await press(it, 'Control+z');
    await it.until(() => sort()[0][1] === 'navet');
    assert.equal((await at(it)).on, 'q:sort:bank:0:1');
    assert.equal(await answers(), 0);
    assert.deepEqual(sort(), [['pomme', 'navet'], ['', 'chou']]);
  }],
  ['F2 the name under a picture’s point is replaced, the picture and its place as they were', 'id=every', async (it) => {
    const plant = () => it.questions().find((each) => each.id === 'plant');
    const { image, labels: [{ x, y }] } = plant();
    await it.key();
    await clickWord(it, 'q:plant:label:l1', 'SECRET');
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.type('La tige');
    await it.until(() => plant().labels[0].text === 'La tige');
    assert.deepEqual([plant().image, plant().labels[0].x, plant().labels[0].y], [image, x, y]);
    await it.key();
    assert.ok(!(await it.sheet.innerText()).includes('La tige'));
  }],
  ['F2 a French word beside Arabic is changed alone, in a question and in a choice', 'id=beside&lang=ar', async (it) => {
    const type = async (field, letters, back) => {
      await clickWord(it, field, letters);
      // A click falls beside a letter on one side or the other: the caret is put by the keys, as many letters in as wanted.
      await it.page.evaluate((words) => {
        const walker = document.createTreeWalker(document.activeElement, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (!node.textContent.includes(words)) node = walker.nextNode();
        getSelection().collapse(node, node.textContent.indexOf(words) + words.length);
      }, letters);
      for (let step = 0; step < back; step++) await it.page.keyboard.press('Backspace');
    };
    await type('q:one:prompt', 'école', 5);
    await it.page.keyboard.type('collège');
    await it.until(() => promptOf(it, 'one') === 'اشرح كلمة collège في جملة');
    await type('q:two:choice:c1', 'maison', 3);
    await it.page.keyboard.type('re');
    await it.until(() => it.questions()[1].choices[0].text === 'كلمة maire هنا' && it.questions()[1].correctChoiceId === 'c1');
  }],
  ['F2 a part’s title and the reading text are taken back with the caret in them', 'id=every', async (it) => {
    const title = () => it.paper().parts[0].title;
    await clickWord(it, 'part:p', 'Partie');
    await it.page.keyboard.type(' A');
    await press(it, 'ArrowDown');
    await it.until(() => title() === 'Partie A une');
    await press(it, 'Control+z');
    await it.until(() => title() === 'Partie une');
    assert.deepEqual([(await at(it)).on, (await at(it)).offset], ['part:p', 7]);
    // In the title itself too, typed there and not left yet.
    const typed = () => it.sheet.locator('[data-field="part:p"]').innerText();
    await it.page.keyboard.type('Z');
    await press(it, 'Control+z');
    assert.equal(await typed(), 'Partie une');
    await press(it, 'Control+y');
    assert.equal(await typed(), 'Partie Zune');
    await press(it, 'Control+z');
    await press(it, 'ArrowUp', 'End');
    await it.page.keyboard.type('!');
    await it.until(() => it.paper().text.body === 'Le texte à lire.!');
    await press(it, 'ArrowDown');
    await press(it, 'Control+z');
    await it.until(() => it.paper().text.body === 'Le texte à lire.');
    assert.equal((await at(it)).on, 'text');
    assert.equal(title(), 'Partie une');
  }],

  ['full-screen writing keeps the caret, reveals tools on demand and leaves with Escape', 'id=words', async (it) => {
    const { page, t } = it;
    const ribbon = page.locator('.ne-strip');
    const tools = page.getByRole('button', { name: t.ribbon.focusTools, exact: true });
    // The surrounding dashboard normally reserves space on both sides.
    await page.locator('#app').evaluate((node) => { node.style.padding = '18px 72px'; });
    await it.words('Avant').getByText('Cite deux').click();
    await page.keyboard.press('End');
    await it.tab('Affichage');
    await it.tool('Mode Focus');
    await tools.waitFor();
    assert.deepEqual(await page.locator('[data-focus-view]').boundingBox(), { x: 0, y: 0, ...page.viewportSize() });
    assert.equal(await ribbon.isVisible(), false);
    assert.equal(await page.locator('.ne-vruler, .ne-ruler').first().isVisible(), false);
    await it.shot('focus-sheet');
    await page.keyboard.type(' ABC');
    await tools.click();
    await ribbon.waitFor();
    await it.tab(t.ribbon.home);
    await tools.click();
    await ribbon.waitFor({ state: 'hidden' });
    await page.keyboard.type('D');
    await it.until(() => free(it, 'all').paragraphs[1] === 'Cite deux fruits. ABCD');
    await page.keyboard.press('Alt+F10');
    await ribbon.locator('[role=tab]:focus').waitFor();
    await page.keyboard.press('Escape');
    await tools.waitFor({ state: 'detached' });
    assert.ok(await ribbon.isVisible());
    assert.ok((await ribbon.boundingBox()).x >= 72);
    assert.equal(free(it, 'all').paragraphs[1], 'Cite deux fruits. ABCD');
  }],
  ['full-screen writing lets the teacher retry a failed save with the ribbon hidden', 'id=words', async (it) => {
    const { page, school, t } = it;
    await it.words('Avant').getByText('Cite deux').click();
    await page.keyboard.press('End');
    await it.tab('Affichage');
    await it.tool('Mode Focus');
    await page.locator('[data-focus-view=sheet]').waitFor();
    school.refuseSaves(true);
    await page.keyboard.type(' XYZ');
    const retry = page.getByRole('button', { name: t.save.failed, exact: true });
    await retry.waitFor({ timeout: 15_000 });
    assert.equal(await page.locator('.ne-strip').isVisible(), false);
    school.refuseSaves(false);
    await retry.click();
    await it.until(() => free(it, 'all').paragraphs[1] === 'Cite deux fruits. XYZ');
    await retry.waitFor({ state: 'hidden' });
    await it.words('Avant').getByText('Cite deux').click();
    await page.keyboard.press('Control+z');
    await it.until(() => free(it, 'all').paragraphs[1] === 'Cite deux fruits.');
    await page.keyboard.press('Escape');
    await page.locator('.ne-strip').waitFor();
  }],
  ['full-screen writing on a phone keeps a reachable exit and the tools at the foot', 'id=words&lang=ar&assessment', async (it) => {
    const { page, t } = it;
    await it.words('Avant').getByText('Cite deux').tap();
    await page.locator('.ne-tab-list').selectOption('view');
    await page.locator('.ne-more').tap();
    await page.locator('.ne-drawer').getByRole('button', { name: 'وضع التركيز', exact: true }).tap();
    const tools = page.getByRole('button', { name: t.ribbon.focusTools, exact: true });
    const exit = page.locator('.ne-leave-focus');
    await tools.waitFor();
    const [one, two] = await Promise.all([tools.boundingBox(), exit.boundingBox()]);
    assert.ok(one.x + one.width <= two.x || two.x + two.width <= one.x);
    assert.ok(Math.max(one.x + one.width, two.x + two.width) <= page.viewportSize().width);
    assert.equal(await page.locator('.ne-dock').isVisible(), false);
    await it.shot('focus-phone');
    await tools.tap();
    await page.locator('.ne-dock').waitFor();
    await page.locator('.ne-tab-list').selectOption('home');
    await tools.tap();
    await exit.tap();
    await tools.waitFor({ state: 'detached' });
    assert.ok(await page.locator('.ne-dock').isVisible());
  }, { width: 360, height: 740, touch: true }],
  ['fractions stay as they print while a question is typed in, their numbers changed in their place', 'id=fractions', async (it) => {
    const field = it.text('Je range', 'prompt');
    const drawn = () => field.evaluate((element) => [...element.querySelectorAll('.ne-frac')].map((item) => [...item.children].filter((child) => !child.matches('.ne-hide')).map((child) => child.textContent).join('|')));
    const high = () => field.evaluate((element) => Math.round(element.getBoundingClientRect().height));
    const before = [await drawn(), await high()];
    assert.deepEqual(before[0], ['1|2', '1|3', '7|2']);
    await it.shot('fractions-printed');
    // A click between two letters after the fractions: the cursor goes there, and nothing else moves.
    await drag(it, 'Je range', 'prompt', 'fin');
    assert.deepEqual([await drawn(), await high()], before);
    await it.shot('fractions-typed');
    await ribbon(it, RED).click();
    await it.until(() => { const [run] = lookOf(it, 'range', 'prompt'); return run && it.questions()[0].prompt.slice(run.start, run.end) === 'fin'; }, 'the words dragged over');
    // The number under the first fraction, changed as any letter.
    await field.locator('.ne-frac').first().locator('span').last().click();
    assert.equal((await at(it)).on, 'q:range:prompt');
    await it.words('fin').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' ; 5/4 et 3 x 4');
    assert.deepEqual(await drawn(), ['1|2', '1|3', '7|2', '5|4']);
    await it.page.keyboard.press('Control+z');
    assert.deepEqual(await drawn(), before[0]);
    await it.page.keyboard.press('Control+y');
    assert.deepEqual(await drawn(), ['1|2', '1|3', '7|2', '5|4']);
    await it.choose('Un jardin');
    await it.until(() => range(it) === '1/2 ;  1/3  ;  7/2 fin ; 5/4 et 3 x 4', 'as typed');
  }],
  ['a fraction is made as it is typed, and unmade by a letter taken away', 'id=fractions', async (it) => {
    const field = it.text('Un jardin', 'pair:r1:left');
    assert.equal(await field.locator('sup').count(), 1);
    await field.click();
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:area:pair:r1:left');
    assert.deepEqual([await field.locator('sup').count(), await field.locator('.frac').count()], [1, 1]);
    // No box around the words typed, nor colour behind them: the question's dashed line alone.
    const look = await field.evaluate((element) => { const own = getComputedStyle(element), block = getComputedStyle(element.closest('[data-selected]') ?? element); return [own.backgroundColor, own.boxShadow, block.backgroundColor, getComputedStyle(element.closest('[data-selected]') ?? element, '::after').borderBottomStyle, getComputedStyle(element.closest('.q')).boxShadow]; });
    assert.deepEqual(look, ['rgba(0, 0, 0, 0)', 'none', 'rgba(0, 0, 0, 0)', 'dashed', 'none']);
    await it.shot('typed-plain');
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' 11/12');
    assert.equal(await field.locator('.frac').count(), 2);
    for (let at = 0; at < 3; at++) await it.page.keyboard.press('Backspace');
    assert.equal(await field.locator('.frac').count(), 1);
    await it.page.keyboard.type('/5 m');
    assert.equal(await field.locator('.frac').count(), 2);
    await it.choose('Je range');
    await it.until(() => it.questions()[1].pairs[0].left === 'Une surface de 25 m2, puis 3/4. 11/5 m');
    // An operation keeps its ×.
    await it.choose('Pose et calcule');
    await it.text('Pose et calcule', 'pair:o1:left').click();
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:sums:pair:o1:left');
    assert.equal(await it.page.evaluate(() => document.activeElement.textContent), '6 × 7');
    await it.page.keyboard.press('End');
    await it.page.keyboard.type('0');
    await it.choose('Je range');
    await it.until(() => it.questions()[2].pairs[0].left === '6 x 70');
  }],
  ['words of a question take the ribbon’s colour, highlight, font and size, each one step', 'id=rows', async (it) => {
    // In a field of School's, what it cannot hold is off.
    await drag(it, 'Relie les mots', 'pair:j1:left', 'chat');
    for (const name of ['Liste à puces', 'Centrer']) assert.ok(!(await ribbon(it, name).isEnabled()), name);
    await drag(it, 'Capitale du Maroc', 'prompt', 'Maroc');
    for (const name of [YELLOW, RED, 'Barré', 'Gras', 'Effacer la mise en forme']) assert.ok(await ribbon(it, name).isEnabled(), String(name));
    await ribbon(it, YELLOW).click();
    await it.until(() => lookOf(it, 'choice', 'prompt')[0]?.highlight === 'yellow');
    await ribbon(it, RED).click();
    await it.until(() => lookOf(it, 'choice', 'prompt')[0]?.color === 'c00000');
    assert.deepEqual(lookOf(it, 'choice', 'prompt'), [{ start: 12, end: 17, color: 'c00000', highlight: 'yellow' }]);
    assert.equal(await it.page.evaluate(() => document.getSelection().toString()), 'Maroc', 'the words stay selected');
    const size = it.page.locator('.ne-ribbon').getByRole('combobox', { name: 'Taille de police', exact: true });
    await size.click();
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.type('18');
    await it.page.keyboard.press('Enter');
    await it.until(() => lookOf(it, 'choice', 'prompt')[0]?.pt === 18);
    await it.page.waitForFunction(() => document.activeElement.dataset.block === 'ask:choice');
    await it.shot('look-prompt');
    // An answer’s words, the same way.
    await drag(it, 'Capitale du Maroc', 'choice:c2', 'Rabat');
    await ribbon(it, RED).click();
    await it.until(() => lookOf(it, 'choice', 'choice:c2')[0]?.color === 'c00000');
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' (ville)');
    await it.choose('Range les phrases');
    await it.until(() => it.questions()[0].choices[1].text === 'Rabat (ville)');
    assert.equal(await it.text('Capitale du Maroc', 'choice:c2').evaluate((element) => getComputedStyle(element.querySelector('span')).color), 'rgb(192, 0, 0)');
    assert.equal(await it.panel.count(), 0);
    for (let step = 0; step < 5; step++) await it.page.keyboard.press('Control+z');
    await it.until(() => !looksOf(it, 'choice').length && it.questions()[0].choices[1].text === 'Rabat');
  }],
  ['the colour chosen with nothing selected is the next words’, and typing keeps the looks around', 'id=rows', async (it) => {
    await it.text('Que vois-tu', 'prompt').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' ');
    await ribbon(it, RED).click();
    await it.page.keyboard.type('ici');
    await ribbon(it, 'Gras').click();
    await it.page.keyboard.type(' bien');
    await it.choose('Range les phrases');
    await it.until(() => it.questions().find((question) => question.id === 'note').prompt === 'Que vois-tu ici bien');
    const note = it.questions().find((question) => question.id === 'note');
    assert.deepEqual(note.looks, [{ at: 'prompt', runs: [{ start: 12, end: 20, color: 'c00000' }] }]);
    assert.equal(note.prompt.slice(note.bold[0].start, note.bold[0].end).trim(), 'bien');
    // Typed before them, the words keep theirs.
    await it.text('Que vois-tu', 'prompt').click();
    await it.page.keyboard.press('Home');
    await it.page.keyboard.type('Dis : ');
    await it.choose('Range les phrases');
    await it.until(() => lookOf(it, 'note', 'prompt')[0]?.start === 18);
  }],
  ['every text of a question is formatted: a sentence, a pair, an operation', 'id=rows', async (it) => {
    for (const [block, id, at, words] of [
      ['Range les phrases', 'order', 'sentence:1', 'mange'], ['Relie les mots', 'join', 'pair:j1:left', 'chat'],
      ['Mets au pluriel', 'turn', 'pair:t1:left', 'mot'], ['Pose et calcule', 'sum', 'pair:o1:left', '12'], ['Un achat', 'prob', 'pair:r1:left', 'Combien'],
    ]) {
      await it.choose(block);
      await it.page.waitForFunction((question) => document.querySelector(`.ne-sheet [data-question=${question}].is-active`), id);
      await drag(it, block, at, words);
      await ribbon(it, YELLOW).click();
      await it.until(() => lookOf(it, id, at)[0]?.highlight === 'yellow', `${id} ${at}`);
    }
    await it.choose('Que vois-tu');
    await it.shot('look-kinds');
    await sameRoom(it, ['order', 'join', 'turn', 'sum', 'prob']);
    const copy = await printed(it, () => it.page.keyboard.press('Control+p'));
    assert.match(copy, /background-color[^"]*">(?:<[^>]+>)*mange/u);
    assert.doesNotMatch(copy, /contenteditable/u);
  }],
  ['on a phone, words of a question are coloured from the tools at the foot', 'id=rows', async (it) => {
    await it.text('Que vois-tu', 'prompt').tap();
    await it.page.waitForFunction(() => document.activeElement.dataset.block === 'ask:note');
    await it.page.keyboard.press('Control+a');
    await it.shot('look-phone');
    await it.page.locator('.ne-dock').getByRole('button', { name: 'Gras', exact: true }).first().tap();
    await it.until(() => it.questions().find((question) => question.id === 'note').bold?.length);
    assert.equal(it.questions().filter((question) => question.bold?.length).length, 1, 'Ctrl+A took the words of the question alone');
    await fits(it, 'phone looks');
  }, { width: 390, height: 844, touch: true }],
  ['words of a question are formatted in Arabic', 'id=bilingual&lang=ar', async (it) => {
    const text = it.sheet.locator(ASKED).first();
    await text.locator('[data-paragraph]').first().click();
    await it.page.keyboard.press('Control+a');
    await it.page.locator('.ne-ribbon .ne-panel .ne-split, .ne-ribbon .ne-panel').first().waitFor();
    await it.page.keyboard.press('Control+]');
    await it.until(() => it.questions().some((question) => question.looks?.some((look) => look.at === 'prompt' && look.runs[0].start === 0)));
    await it.shot('look-arabic');
    await fits(it, 'arabic looks');
  }],
  ['E11 a blank desktop paper accepts the first keystroke and Select All keeps formatting usable', 'id=blank', async (it) => {
    await it.page.keyboard.type('Titre');
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Control+b');
    await it.until(() => it.paper().freeBlocks?.[0]?.runs?.some((run) => run.bold));
    assert.deepEqual(kindsOf(it), ['Titre']);
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Delete');
    await it.until(() => !it.paper().freeBlocks.length);
  }],
  ['E11 Select All clears the body in one step and preserves the exact mixed paper on undo', 'id=mixed', async (it) => {
    const original = structuredClone(it.paper());
    await it.words('Entre deux').click();
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Delete');
    await it.until(() => !it.paper().parts.length && !it.paper().freeBlocks.length);
    assert.equal(await it.sheet.locator('.ne-extension[data-type="school.header"]').count(), 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions().length === 3);
    assert.deepEqual(it.paper(), original);
    await it.page.keyboard.press('Control+y');
    await it.until(() => !it.paper().parts.length);
  }],
  ['E11 Backspace leaves the reading passage and a place to type', 'id=old', async (it) => {
    const original = structuredClone(it.paper().text);
    await it.choose('Samia');
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Backspace');
    await it.page.keyboard.type('Suite');
    await it.until(() => kindsOf(it).includes('Suite'));
    assert.equal(it.questions().length, 0);
    assert.deepEqual(it.paper().text, original);
  }],
  ['E11 Find covers questions, writing and table cells, then selects the match on Escape', 'id=sums', async (it) => {
    await it.words('Montre').click();
    await it.page.keyboard.press('Control+f');
    await search(it, 'Première');
    await search(it, 'Montre');
    await search(it, 'aire');
    await it.page.keyboard.press('Escape');
    await it.page.waitForFunction(() => document.activeElement.matches('.ne-cell') && getSelection().toString() === 'aire');
    await it.page.keyboard.press('Control+h');
    const bar = await search(it, 'Première');
    await bar.locator('input').last().fill('Autre');
    await bar.getByRole('button', { name: it.t.find.replace, exact: true }).click();
    await it.until(() => prompts(it)[0] === 'Autre question');
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it)[0] === 'Première question');
  }],
  ['E11 ribbon search finds a question with a non-Latin id', 'id=legacy', async (it) => {
    await it.page.locator('.ne-panel button[aria-keyshortcuts="Ctrl+F"]').click();
    await search(it, 'ancienne');
  }, { width: 1820 }],
  ['E11 folded Replace All changes writing, cells and questions in one undo step', 'id=sums', async (it) => {
    const original = structuredClone(it.paper());
    await it.page.locator('.ne-panel .ne-group[data-folded]').last().locator('button').first().click();
    await it.page.locator('.ne-popup button[aria-keyshortcuts="Ctrl+H"]').click();
    const bar = await search(it, 're');
    assert.equal(await it.page.locator('.ne-group[data-folded] .ne-popup').count(), 0);
    await bar.locator('input').last().fill('RE');
    await bar.getByRole('button', { name: it.t.find.replaceAll, exact: true }).click();
    await it.until(() => prompts(it)[0] === 'PREmièRE question');
    assert.equal(free(it, 'grid').rows[0][0], 'aiRE');
    assert.equal(free(it, 'sum').paragraphs[1], 'MontRE ton travail');
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it)[0] === 'Première question');
    assert.deepEqual(it.paper(), original);
  }, { width: 1024 }],
  ['E11 phone search uses the same question results and closes More', 'id=old', async (it) => {
    await it.page.locator('.ne-more').tap();
    await it.page.locator('.ne-drawer button[aria-keyshortcuts="Ctrl+F"]').tap();
    await search(it, 'Samia');
    assert.equal(await it.page.locator('.ne-drawer').count(), 0);
    await it.page.keyboard.press('F3');
    await it.page.waitForFunction(() => [...CSS.highlights.get('paper-find-now')].some((range) => range.startContainer.parentElement.closest('[data-question], [data-block^="ask:"]')));
    await fits(it, 'phone find');
    await it.shot('phone-find');
  }, { width: 390, height: 844, touch: true }],
  ['a legacy question with an Arabic ID opens and saves under its original ID', 'id=legacy', async (it) => {
    await it.choose('Question ancienne');
    await it.form();
    await it.panel.locator('textarea').first().fill('Question modifiée');
    await it.until(() => prompts(it)[0] === 'Question modifiée');
    assert.equal(it.paper().parts[0].id, 'الجزء الأول');
    assert.equal(it.questions()[0].id, 'مرحبا');
  }],
  ['a tablet keeps the paper title and its details button visible', 'id=old', async (it) => {
    const title = it.page.locator('.ne-title button');
    await title.waitFor();
    assert.ok((await title.boundingBox()).width >= 90);
    await title.click();
    await it.dialog.getByText(it.t.tabs.infos, { exact: true }).waitFor();
  }, { width: 768, height: 900, touch: true }],
  ['a click types in the question where it stands, nothing over it and no panel', 'id=kinds', async (it) => {
    await it.text('Première question', 'prompt').click();
    await it.chosen();
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' bis');
    await it.words('Bonjour').click();
    await it.until(() => prompts(it)[0] === 'Première question bis');
    // The words clicked: the question is let go.
    await it.unchosen();
    assert.equal(await it.panel.count(), 0);
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it)[0] === 'Première question');
  }],
  ['its form, opened by its tool alone, changes the paper as it is typed in and keeps the keyboard', 'id=kinds', async (it) => {
    await it.choose('Première');
    await it.chosen();
    assert.equal(await it.panel.count(), 0);
    await it.form();
    const field = it.panel.locator('textarea').first();
    await field.fill('Une autre question');
    await it.block('Une autre question').waitFor();
    await field.press('End');
    await it.page.keyboard.type(' ?', { delay: 60 });
    await it.until(() => prompts(it)[0] === 'Une autre question ?');
    assert.equal(await field.evaluate((element) => element === document.activeElement), true);
    // Another question chosen on the sheet: its form does not follow.
    await it.choose('Deuxième');
    await it.panel.waitFor({ state: 'detached' });
    await it.chosen();
  }],
  ['choices are typed, added, ticked and taken away on the paper, each one step', 'id=rows', async (it) => {
    const choices = () => it.questions()[0].choices.map((choice) => choice.text);
    const right = () => it.questions()[0].choices.find((choice) => choice.id === it.questions()[0].correctChoiceId)?.text;
    await it.text('Capitale', 'choice:c2').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Tanger');
    await it.page.keyboard.press('Enter');
    await it.page.waitForFunction(() => document.activeElement.matches('[data-find^="choice:"]') && !document.activeElement.textContent);
    // An empty one goes with Backspace.
    await it.page.keyboard.press('Backspace');
    await it.until(() => choices().join() === 'Fès,Rabat,Tanger');
    const boxes = it.block('Capitale').getByRole('checkbox');
    // Without the answer key, a box is not one to tick.
    assert.equal(await boxes.count(), 0);
    await it.key();
    await boxes.nth(1).click();
    await it.until(() => right() === 'Rabat');
    await it.shot('choices');
    // Let go, the pupils' paper: no answer on it.
    await it.choose('Que vois-tu');
    assert.equal(await it.block('Capitale').locator('.w-add, .w-x').count(), 0);
    await it.key();
    await it.page.waitForFunction(() => !document.querySelector('[data-question=choice] .box.ok'));
    await it.key();
    // Ticked at once from there too.
    await boxes.nth(0).click();
    await it.until(() => right() === 'Fès');
    await it.block('Capitale').getByRole('button', { name: it.t.question.removeChoice }).first().click();
    await it.until(() => choices().join() === 'Rabat,Tanger' && !right());
    await it.page.keyboard.press('Control+z');
    await it.until(() => right() === 'Fès');
    assert.equal(await it.panel.count(), 0);
  }],
  ['a new question is written from its words to its choices with the keyboard alone', 'id=blank', async (it) => {
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByRole('button', { name: it.t.types.mcq }).first().click();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-block^="ask:"]') && getSelection().toString().length > 3);
    await it.page.keyboard.type('Capitale ?');
    await it.page.keyboard.press('Tab');
    await it.page.keyboard.type('Fès');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Rabat');
    await it.page.keyboard.press('Tab');
    await it.page.waitForFunction(() => document.activeElement.matches('[data-find^="choice:"]') && !document.activeElement.textContent);
    await it.page.keyboard.type('Oujda');
    await it.page.keyboard.press('Shift+Tab');
    await it.until(() => it.questions()[0]?.choices.map((choice) => choice.text).join() === 'Fès,Rabat,Oujda');
    assert.equal(prompts(it)[0], 'Capitale ?');
    await it.shot('typed');
  }],
  ['statements, sentences, pairs and rows are set where they stand, in their right order', 'id=rows', async (it) => {
    const at = (id) => it.questions().find((each) => each.id === id);
    await it.key();
    // True or false: the two boxes, then several statements.
    await it.choose('Vrai ou faux');
    await it.block('Vrai ou faux').getByRole('checkbox').first().click();
    await it.until(() => at('truth').answer === true);
    await own(it, it.t.question.addStatements);
    await it.page.waitForFunction(() => document.activeElement.matches('[data-find^="pair:"]'));
    await it.page.keyboard.type('La lune brille');
    await it.page.keyboard.press('Enter');
    await it.until(() => at('truth').pairs.length === 3 && at('truth').pairs[0].left === 'La lune brille');
    await it.block('Vrai ou faux').getByRole('checkbox').nth(1).click();
    await it.until(() => at('truth').pairs[0].right === 'false');
    // The sentence clicked is the one that opens, the list then in its right order.
    await it.block('Range').getByText('Il part.').click();
    await it.page.waitForFunction(() => document.activeElement.textContent === 'Il part.');
    assert.deepEqual(await it.block('Range').locator('.num-box').allInnerTexts(), ['1', '2', '3', '4']);
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Il court.');
    await it.words('Partie').or(it.sheet.locator('[data-block="part:p"]')).first().click();
    await it.until(() => at('order').sentences[3] === 'Il court.' && at('order').sentences.length === 5);
    await it.block('Relie').getByText('aboie').click();
    await it.page.waitForFunction(() => document.activeElement.textContent === 'aboie');
    await it.shot('pairs');
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' fort');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('âne');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('brait');
    await it.choose('pluriel');
    await it.until(() => at('join').pairs.map((pair) => `${pair.left}=${pair.right}`).join() === 'chat=miaule,chien=aboie fort,âne=brait,coq=chante');
    await it.text('pluriel', 'pair:t1:right').click();
    await it.page.keyboard.type('des mots');
    await it.choose('Que vois-tu');
    await it.until(() => at('turn').pairs[0].right === 'des mots');
    await it.key();
    await it.page.waitForFunction(() => !document.querySelector('[data-question=turn]').innerText.includes('des mots'));
    assert.ok(!(await it.block('pluriel').innerText()).includes('des mots'), 'the pupils’ paper keeps its dots');
  }],
  ['the right answer is typed under the question, and never prints on the pupils’ copy', 'id=rows', async (it) => {
    await it.key();
    await it.choose('Que vois-tu');
    await it.text('Que vois-tu', 'expected').click();
    await it.page.keyboard.type('Une réponse secrète');
    await it.shot('expected');
    await it.choose('Un achat');
    await it.until(() => it.questions()[6].expected === 'Une réponse secrète');
    await it.text('Un achat', 'pair:r1:right').click();
    await it.page.keyboard.type('douze secrets');
    await it.choose('Que vois-tu');
    await it.until(() => it.questions()[8].pairs[0].right === 'douze secrets');
    // Printed while it is chosen, its answer on screen: not on the copy.
    assert.ok((await it.sheet.innerText()).includes('Une réponse secrète'));
    const pupil = await printed(it, () => it.page.keyboard.press('Control+p'));
    assert.ok(!pupil.includes('secr'), 'no answer');
    assert.ok(!/class="[^"]*w-(add|key|x)/u.test(pupil), 'no tool');
  }],
  ['the ribbon sets points, lines, a blank and the type', 'id=rows', async (it) => {
    await it.choose('Que vois-tu');
    const before = it.questions()[6].points;
    await it.press(it.t.onPaper.morePoints);
    await it.press(it.t.answer.more);
    await it.until(() => it.questions()[6].points === before + 0.5 && it.questions()[6].lines === 3);
    await it.press(it.t.questionTab.look);
    await it.page.getByRole('radio', { name: it.t.question.rulings.seyes, exact: true }).or(it.page.getByRole('button', { name: it.t.question.rulings.seyes, exact: true })).last().click();
    await it.until(() => it.questions()[6].ruling === 'seyes');
    await it.shot('settings');
    // Its button pressed again closes it.
    await it.tool(it.t.questionTab.look);
    await it.page.getByRole('button', { name: it.t.questionTab.all, exact: true }).waitFor({ state: 'detached' });
    // A word chosen becomes the answer of a blank.
    await it.text('Complète', 'prompt').click();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-field="q:gap:prompt"]'));
    await it.page.keyboard.press('End');
    for (let at = 0; at < 6; at++) await it.page.keyboard.press('Shift+ArrowLeft');
    await it.press(it.t.question.blank);
await it.until(() => /Complète la _+/u.test(it.questions()[5].prompt) && JSON.stringify(it.questions()[5]).includes('phrase'), 'a blank');
    await it.shot('blank');
    await it.press(it.t.actions.deleteQuestion);
    await it.until(() => it.questions().length === 8);
    assert.equal(await it.panel.count(), 0);
  }],
  ['a chosen question’s tools on the Évaluation tab: each thing once, in named groups, its points and lines read and typed there', 'id=rows', async (it) => {
    const panel = it.page.locator('.ne-ribbon .ne-panel');
    // A group put away for want of room is a button with its name.
    const names = async () => (await panel.locator('.ne-group-name, .ne-group[data-folded] > button > span').allInnerTexts()).map((name) => name.trim());
    const tab = it.t.questionTab;
    const number = (name) => panel.getByRole('spinbutton', { name, exact: true });
    await it.choose('Pose et calcule');
    await number(it.t.answer.label).waitFor();
    assert.deepEqual((await names()).slice(1), [tab.settings, tab.content, tab.answers, tab.illustration, tab.arrange, tab.question, it.t.assessmentTab.paper]);
    const said = await panel.getByRole('button').evaluateAll((all) => all.map((item) => item.getAttribute('aria-label')));
    assert.equal(new Set(said).size, said.length, 'no tool twice');
    const place = await number(it.t.question.points).boundingBox();
    // An arrow goes to the next half, not past it.
    const stepped = async (typed, key, to) => {
      await number(it.t.question.points).fill(typed);
      await it.until(() => it.questions()[7].points === Number(typed.replace(',', '.')));
      await number(it.t.question.points).press(key);
      await it.until(() => it.questions()[7].points === to, `${typed} ${key}`);
    };
    for (const [typed, key, to] of [['0,25', 'ArrowUp', 0.5], ['0,75', 'ArrowDown', 0.5], ['1', 'ArrowUp', 1.5]]) await stepped(typed, key, to);
    await number(it.t.question.points).blur();
    // Typed, with a comma; what the paper cannot hold goes to the nearest quarter. One step to undo.
    const before = it.questions()[7].points;
    await number(it.t.question.points).click();
    await it.page.keyboard.type('12,5');
    await it.until(() => it.questions()[7].points === 12.5);
    await number(it.t.question.points).fill('2,3');
    await it.until(() => it.questions()[7].points === 2.25);
    // Then another question at once: it stays with the one it was typed for.
    await it.choose('Que vois-tu');
    await it.page.waitForTimeout(200);
    assert.deepEqual([it.questions()[7].points, it.questions()[6].points], [2.25, 1]);
    // A question with other tools has its points in the same place.
    assert.equal((await number(it.t.question.points).boundingBox()).x, place.x);
    assert.ok(!(await names()).includes(tab.content), 'nothing to add to it');
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions()[7].points === before, 'its points back in one step');
    // Its lines, whole and within their bounds.
    await number(it.t.answer.label).fill('4');
    await it.until(() => it.questions()[6].lines === 4);
    await it.shot('question-tab');
    // One with no lines has none to set.
    await it.choose('Capitale du Maroc');
    await number(it.t.answer.label).waitFor({ state: 'detached' });
    await number(it.t.question.points).waitFor();
  }],
  ['the points stay after the instruction while it is typed, on its first line', 'id=rows', async (it) => {
    const field = it.sheet.locator('[data-block="ask:note"] [data-paragraph]').first();
    const printed = '(1p)';
    await it.text('Que vois-tu', 'prompt').click();
    await field.waitFor();
    const after = () => field.evaluate((element) => {
      const style = getComputedStyle(element, '::after');
      return { said: style.content, place: style.position, line: element.innerText.trim() };
    });
    assert.equal((await after()).said, JSON.stringify(printed));
    assert.equal(await it.sheet.locator('[data-block="ask:note"] [data-note]').count(), 1);
    assert.equal((await after()).place, 'static');
    await it.shot('points-typed');
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Une autre ligne');
    assert.deepEqual(await after(), { said: JSON.stringify(printed), place: 'static', line: 'Que vois-tu' }, 'on the first line');
    assert.equal(await it.sheet.locator('[data-block="ask:note"] [data-note]').count(), 1);
    await it.shot('points-typed-lines');
    await it.choose('Un achat');
    await it.until(() => it.questions()[6].prompt === 'Que vois-tu\nUne autre ligne');
  }],
  ['the points on a full first line stay inside the page without covering the words', 'id=rows', async (it) => {
    await it.text('Que vois-tu', 'prompt').click();
    const field = it.sheet.locator('[data-block="ask:note"] [data-paragraph]').first();
    const prompt = await field.evaluate((element) => {
      const canvas = document.createElement('canvas').getContext('2d');
      const style = getComputedStyle(element);
      canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const word = 'ici ';
      canvas.font = canvas.font.replace(/^\d+/u, '700');
      return word.repeat(Math.floor((element.clientWidth - 2) / canvas.measureText(word).width)).trim();
    });
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.insertText(prompt);
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Suite');
    // Written after the words in the same flow, they go under a full line, as in print, and never past the page.
    const geometry = await field.evaluate((element) => ({
      place: getComputedStyle(element, '::after').position, line: parseFloat(getComputedStyle(element).lineHeight), height: element.offsetHeight, over: element.scrollWidth - element.clientWidth,
    }));
    assert.ok(geometry.place === 'static' && geometry.over <= 0 && geometry.height > geometry.line * 1.6 && geometry.height < geometry.line * 2.4, JSON.stringify(geometry));
    await it.shot('points-typed-edge');
    await it.choose('Un achat');
    await it.until(() => it.questions()[6].prompt === prompt + '\nSuite');
  }],
  ['a title over sub-questions, erased, leaves nothing: no dots, no line, on screen and in print; it is written again beside the name', 'id=titled', async (it) => {
    const { page } = it;
    const heads = () => it.sheet.locator(ASKED).evaluateAll((all) => all.map((words) => JSON.parse(getComputedStyle(words, '::before').content)));
    const names = ['Exercice 1 :', 'a)', 'b)', 'التمرين 2 :', 'أ)', 'ب)'];
    assert.deepEqual(await heads(), names);
    const top = (words) => it.sheet.locator(ASKED, { hasText: words }).first().evaluate((element) => element.getBoundingClientRect().top);
    const before = await top('Cite les aliments');
    await it.shot('title-there');
    await it.text('L’alimentation', 'prompt').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await it.text('Cite les aliments', 'prompt').click();
    await it.until(() => it.questions()[0].prompt === '');
    const head = it.sheet.locator('[data-block="ask:food"]');
    const line = (part) => head.locator('[data-paragraph]').evaluate((element, name) => getComputedStyle(element, name).content, `::${part}`);
    assert.equal(await line('before'), 'none', 'no dots');
    const after = await top('Cite les aliments');
    assert.ok(after < before - 10, `its line is gone: ${before} then ${after}`);
    assert.deepEqual(await heads(), names);
    const [row, letters] = await head.evaluate((element) => [element.querySelector('[data-paragraph]').getBoundingClientRect(), parseFloat(getComputedStyle(element).fontSize)].map((each) => each.toJSON?.() ?? each));
    const box = await head.boundingBox();
    assert.ok(row.top - box.y < 8 && row.height < letters * 2 && row.left - box.x > 50, `the points stand beside the name: ${JSON.stringify([row, box])}`);
    await it.shot('title-erased');
    // Chosen, it says where a title goes, and nothing moves.
    await it.chooseId('food');
    await it.chosen();
    assert.equal(await line('before'), JSON.stringify(it.t.onPaper.titleHere));
    assert.ok(Math.abs(await top('Cite les aliments') - after) < 0.6, 'nothing moves');
    await it.shot('title-hint');
    const copy = (await printed(it, () => page.keyboard.press('Control+p'))).replace(/<style[^]*?<\/style>/gu, '');
    assert.ok(copy.includes('Cite les aliments') && !copy.includes(it.t.onPaper.titleHere), 'the hint is not printed');
    assert.ok(!copy.includes('……………………'), 'nor are dots');
    await page.mouse.click(row.left + 10, (await head.boundingBox()).y + 14);
    await page.keyboard.type('La santé');
    await it.text('Explique la malnutrition', 'prompt').click();
    await it.until(() => it.questions()[0].prompt === 'La santé');
    assert.equal(await line('before'), 'none');
  }],
  ['the sub-questions of an exercise are labelled as the teacher chooses, from any of them, kept and printed', 'id=titled', async (it) => {
    const { page } = it;
    const labels = () => it.sheet.locator('.num.letter').evaluateAll((all) => all.map((each) => each.textContent));
    const stands = async (wanted) => {
      for (let tries = 0; tries < 50 && (await labels()).join() !== wanted.join(); tries++) await page.waitForTimeout(100);
      assert.deepEqual(await labels(), wanted);
    };
    await stands(['a)', 'b)', 'أ)', 'ب)']);
    const choose = async (words, name) => {
      await it.text(words, 'prompt').click();
      await it.chosen();
      await it.tab(it.t.ribbon.assessment);
      await it.tool(it.t.questionTab.look);
      const setting = page.getByRole('radiogroup', { name: it.t.question.subLabels });
      await setting.waitFor();
      await it.shot(`labels-${name.slice(0, 1) === '1' ? 'digits' : 'latin'}`);
      await setting.getByRole('radio', { name }).click();
      await page.keyboard.press('Escape');
    };
    await choose('كيف تنتقل', 'a, b, c');
    await stands(['a)', 'b)', 'a)', 'b)']);
    await it.until(() => it.questions()[3].subLabels === 'latin');
    assert.equal(it.questions()[5].subLabels, undefined);
    // « a) » whole, at the right of its Arabic words.
    const [label, words, direction] = await it.sheet.locator('.q-head', { hasText: 'أين تنشأ' }).evaluate((head) => [head.querySelector('.num'), head.querySelector('.prompt')].map((each) => each.getBoundingClientRect().left).concat(getComputedStyle(head.querySelector('.num')).direction));
    assert.ok(label > words, 'at the right of its words');
    assert.equal(direction, 'ltr');
    await choose('L’alimentation', '1, 2, 3');
    await stands(['1)', '2)', 'a)', 'b)']);
    await it.shot('labels-chosen');
    const copy = await printed(it, () => page.keyboard.press('Control+p'));
    assert.deepEqual([...copy.matchAll(/class="num letter"[^>]*>([^<]*)</gu)].map(([, each]) => each), ['1)', '2)', 'a)', 'b)']);
  }],
  ['a sub-question is not underlined by itself: the words chosen are, from the ribbon, and no more once chosen again', 'id=subs', async (it) => {
    const line = (words) => it.sheet.locator(`${ASKED} [data-paragraph]`, { hasText: words }).first().evaluate((element) => getComputedStyle(element, '::first-line').textDecorationLine);
    assert.equal(await line('Le sol'), 'underline');
    assert.equal(await line('Cite deux'), 'none');
    await it.shot('sub-plain');
    await it.text('Cite deux constituants', 'prompt').click();
    await it.page.keyboard.press('Control+a');
    await it.tab(it.t.ribbon.home);
    const button = it.page.locator('.ne-ribbon').getByRole('button', { name: /^Souligné/u }).first();
    await button.click();
    await it.until(() => it.questions()[1].underline?.length === 1);
    assert.deepEqual(it.questions()[1].underline, [{ start: 0, end: 'Cite deux constituants'.length }]);
    assert.equal(it.questions()[2].underline?.length ?? 0, 0);
    await it.shot('sub-underlined');
    await it.page.keyboard.press('Control+u');
    await it.until(() => !it.questions()[1].underline?.length);
  }],
  ['operations are typed in their boxes, worked out as they are, and never printed solved', 'id=maths', async (it) => {
    const sum = () => it.questions()[0];
    await it.key();
    await it.choose('Pose et calcule');
    assert.equal(await it.panel.count(), 0);
    // A result that is not its calculation's is mended where it stands.
    await it.block('Pose et calcule').getByRole('button', { name: it.t.math.correct, exact: true }).click();
    await it.until(() => sum().pairs[1].right === '7');
    await it.text('Pose et calcule', 'pair:o1:left').click();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-field="q:sum:pair:o1:left"]'));
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.type('245 + 37');
    await it.page.keyboard.press('Enter');
    // One typed after another, with the keyboard alone.
    await it.page.waitForFunction(() => /^q:sum:pair:(?!o)/u.test(document.activeElement.dataset.field ?? ''));
    await it.page.keyboard.type('6 x 7');
    await it.page.keyboard.press('Tab');
    await it.until(() => sum().pairs.length === 3 && sum().pairs[0].right === '282' && sum().pairs[1].left === '6 x 7' && sum().pairs[1].right === '42');
    await it.shot('operations');
    await it.press(it.t.answer.more);
    await it.until(() => sum().lines === 4);
    await it.block('Pose et calcule').getByRole('button', { name: it.t.onPaper.removeOperation, exact: true }).last().click();
    await it.until(() => sum().pairs.length === 2);
    await it.page.keyboard.press('Control+z');
    await it.until(() => sum().pairs.length === 3);
    assert.equal(await it.panel.count(), 0);
    const pupil = await printed(it, () => it.page.keyboard.press('Control+p'));
    assert.ok(pupil.includes('245 + 37') && !pupil.includes('282'), 'the pupils’ copy keeps the results out');
    assert.ok(!/class="[^"]*w-(add|key|x|op|chart|pull)/u.test(pupil), 'no tool');
  }],
  ['a bar is pulled, its name and value typed on it, to read or to draw', 'id=maths', async (it) => {
    const chart = (at) => it.questions()[at];
    const pull = async (id, by) => {
      const grip = it.sheet.locator(`[data-bar="${id}"]`);
      await grip.scrollIntoViewIfNeeded();
      const box = await grip.boundingBox();
      await it.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await it.page.mouse.down();
      await it.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + by / 2, { steps: 5 });
      await it.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + by, { steps: 5 });
      await it.page.mouse.up();
    };
    await it.choose('Lis le diagramme');
    await it.shot('chart-read');
    await pull('b1', -40);
    await it.until(() => Number(chart(1).pairs[0].right) > 4);
    // One pull, one step.
    await it.page.keyboard.press('Control+z');
    await it.until(() => chart(1).pairs[0].right === '4');
    // Clicked, its value is typed; Enter goes on to a new bar.
    await it.sheet.locator('[data-bar="b2"]').click();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-field="q:read:pair:b2:right"]'));
    await it.page.keyboard.type('12');
    await it.page.keyboard.press('Enter');
    await it.page.waitForFunction(() => /^q:read:pair:(?!b).*:left$/u.test(document.activeElement.dataset.field ?? ''));
    await it.page.keyboard.type('Mercredi');
    await it.page.keyboard.press('Enter');
    await it.page.waitForFunction(() => /^q:read:pair:(?!b).*:right$/u.test(document.activeElement.dataset.field ?? ''));
    await it.page.keyboard.type('7,5');
    await it.page.keyboard.press('Tab');
    await it.until(() => chart(1).pairs.map((pair) => `${pair.left} ${pair.right}`).join() === 'Lundi 4,Mardi 12,Mercredi 7,5');
    await it.shot('chart-typed');
    await it.block('Lis le diagramme').getByRole('button', { name: it.t.onPaper.removeBar, exact: true }).last().click();
    await it.until(() => chart(1).pairs.length === 2);
    // The bars the pupil draws are the key's.
    await it.choose('Trace les barres');
    assert.equal(await it.sheet.locator('[data-bar="d2"]').count(), 0);
    await it.key();
    await pull('d2', -30);
    await it.until(() => Number(chart(2).pairs[1].right) > 3);
    await it.sheet.locator('[data-bar="d1"]').focus();
    await it.page.keyboard.press('ArrowUp');
    await it.until(() => chart(2).pairs[0].right === '7');
    await it.shot('chart-draw');
    await it.press(it.t.questionTab.look);
    await it.page.getByRole('radio', { name: it.t.question.chartRead, exact: true }).or(it.page.getByRole('button', { name: it.t.question.chartRead, exact: true })).last().click();
    await it.until(() => chart(2).chart === 'read');
    assert.equal(await it.panel.count(), 0);
  }],
  ['on a phone, a bar is pulled and an operation typed with a finger', 'id=maths', async (it) => {
    await it.choose('Pose et calcule', true);
    await it.chosen();
    await it.text('Pose et calcule', 'pair:o2:left').tap();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-field="q:sum:pair:o2:left"]'));
    await it.page.keyboard.press('End');
    await it.page.keyboard.type('0');
    await it.choose('Lis le diagramme', true);
    await it.until(() => it.questions()[0].pairs[1].left === '3 + 40');
    const grip = it.sheet.locator('[data-bar="b1"]');
    await grip.waitFor();
    await it.page.waitForTimeout(300);
    await grip.scrollIntoViewIfNeeded();
    const box = await grip.boundingBox();
    assert.ok(box.width >= 14, `a finger's width: ${box.width}`);
    const touch = await it.context.newCDPSession(it.page);
    const send = (type, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2, y }] });
    const y = box.y + box.height / 2;
    await send('touchStart', y);
    for (let by = 4; by <= 24; by += 4) await send('touchMove', y - by);
    await send('touchEnd');
    await it.until(() => Number(it.questions()[1].pairs[0].right) > 4);
    await fits(it, 'phone maths');
    await it.shot('phone-chart');
  }, { width: 390, height: 844, touch: true }],
  ['operations and bars are set in Arabic too', 'id=maths&lang=ar', async (it) => {
    await it.choose('Pose et calcule');
    await it.shot('arabic-operations');
    await it.choose('Lis le diagramme');
    await it.shot('arabic-chart');
    await fits(it, 'arabic maths');
  }],
  ['points are put, pulled and named on the picture itself, and their names stay off the copy', 'id=pictures', async (it) => {
    const points = () => it.questions()[0].labels;
    // The first click chooses the question; it never puts a point.
    await it.block('Légende').locator('.pic-frame').click();
    await it.chosen();
    assert.equal(points().length, 1);
    assert.equal(await it.panel.count(), 0);
    let frame = await it.block('Légende').locator('.pic-frame').boundingBox();
    const at = (x, y) => [frame.x + frame.width * x, frame.y + frame.height * y];
    await it.page.mouse.click(...at(0.6, 0.5));
    await it.page.waitForFunction(() => /^q:plant:label:(?!l1)/u.test(document.activeElement.dataset.field ?? ''));
    await it.page.keyboard.type('La tige');
    await it.shot('points-typing');
    await it.page.mouse.click(...at(0.8, 0.8));
    await it.until(() => points().length === 3 && points()[1].text === 'La tige' && Math.abs(points()[1].x - 60) < 1.5 && Math.abs(points()[1].y - 50) < 1.5);
    await it.page.waitForFunction(() => /^q:plant:label:(?!l1)/u.test(document.activeElement.dataset.field ?? ''));
    // Empty, Backspace takes the point away.
    await it.page.keyboard.press('Backspace');
    await it.until(() => points().length === 2);
    // The third name's line was under the window: the sheet went up to show it.
    frame = await it.block('Légende').locator('.pic-frame').boundingBox();
    const grip = await it.sheet.locator('[data-point="l1"]').boundingBox();
    await it.page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await it.page.mouse.down();
    await it.page.mouse.move(...at(0.3, 0.5), { steps: 6 });
    await it.page.mouse.move(...at(0.4, 0.7), { steps: 6 });
    await it.page.mouse.up();
    await it.until(() => Math.abs(points()[0].x - 40) < 1.5 && Math.abs(points()[0].y - 70) < 1.5);
    assert.equal(points().length, 2, 'a pull puts no point');
    await it.page.keyboard.press('Control+z');
    await it.until(() => points()[0].x === 20 && points()[0].y === 30);
    await it.sheet.locator('[data-point="l1"]').click();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-field="q:plant:label:l1"]'));
    await it.page.keyboard.type('Le pétale');
    await it.page.keyboard.press('Enter');
    await it.until(() => points()[0].text === 'Le pétale');
    await it.shot('points');
    // Its corner sets its width, one pull one step.
    const corner = await it.block('Légende').locator('.w-size').boundingBox();
    await it.page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await it.page.mouse.down();
    await it.page.mouse.move(corner.x + 60, corner.y + 60, { steps: 6 });
    await it.page.mouse.up();
    await it.until(() => it.questions()[0].image.width > 50);
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions()[0].image.width === 40);
    const pupil = await printed(it, () => it.page.keyboard.press('Control+p'));
    assert.ok(pupil.includes('pic-pt') && !pupil.includes('La tige') && !pupil.includes('pétale'), 'the copy has the points, not their names');
    assert.ok(!/class="[^"]*w-(add|key|x|pt|place|size|empty|sized)/u.test(pupil), 'no tool');
    assert.equal(await it.panel.count(), 0);
  }],
  ['a picture is chosen, dropped, moved and taken away in its place, no panel beside it', 'id=pictures', async (it) => {
    const file = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL.split(',')[1], 'base64') };
    await it.choose('Nomme les organes');
    await it.shot('picture-empty');
    const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.block('Nomme les organes').locator('.w-empty-pic').click()]);
    await chooser.setFiles(file);
    await it.until(() => it.questions()[1].image?.width === 70);
    await own(it, it.t.question.pictureRemove);
    await it.until(() => !it.questions()[1].image);
    const dropped = await it.page.evaluateHandle((src) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(src), (letter) => letter.charCodeAt(0))], 'photo.png', { type: 'image/png' }));
      return data;
    }, PIXEL.split(',')[1]);
    await it.block('Nomme les organes').locator('.w-empty-pic').dispatchEvent('drop', { dataTransfer: dropped });
    await it.until(() => Boolean(it.questions()[1].image));
    // Any question's picture is set in its place too: a click on it opens nothing.
    await it.block('Que montre').locator('.q-pic').click();
    await it.chosen();
    assert.equal(await it.panel.count(), 0);
    await own(it, it.t.onPaper.pictureAfter);
    await it.until(() => it.questions()[2].mediaPlace === 'after');
    await it.shot('picture-after');
    await own(it, it.t.question.pictureRemove);
    await it.until(() => !it.questions()[2].image);
    await it.page.keyboard.press('Control+z');
    await it.until(() => Boolean(it.questions()[2].image));
    assert.equal(await it.panel.count(), 0);
  }],
  ['on a phone, a point is put and pulled with a finger', 'id=pictures', async (it) => {
    await it.choose('Légende', true);
    await it.chosen();
    await it.page.waitForTimeout(300);
    const place = it.block('Légende').locator('.w-place');
    const box = await place.boundingBox();
    await it.page.touchscreen.tap(box.x + box.width * 0.7, box.y + box.height * 0.6);
    await it.page.waitForFunction(() => /^q:plant:label:(?!l1)/u.test(document.activeElement.dataset.field ?? ''));
    await it.page.keyboard.type('La racine');
    await it.page.keyboard.press('Enter');
    await it.until(() => it.questions()[0].labels[1]?.text === 'La racine');
    await it.page.waitForTimeout(300);
    const grip = it.sheet.locator('[data-point="l1"]');
    await grip.scrollIntoViewIfNeeded();
    const from = await grip.boundingBox();
    const touch = await it.context.newCDPSession(it.page);
    const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
    const send = (type, by) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + by, y: y + by }] });
    await send('touchStart', 0);
    for (let by = 5; by <= 30; by += 5) await send('touchMove', by);
    await send('touchEnd');
    await it.until(() => it.questions()[0].labels[0].x > 25 && it.questions()[0].labels[0].y > 35);
    await fits(it, 'phone picture');
    await it.shot('phone-points');
  }, { width: 390, height: 844, touch: true }],
  ['a question chosen moves nothing on the paper and has only a dashed line', 'id=rows', (it) => still(it, ['choice', 'truth', 'order', 'join', 'turn', 'gap', 'note', 'sum', 'prob'])],
  ['with the answer key too, a question chosen moves nothing on the paper', 'id=rows', async (it) => { await it.key(); await still(it, ['choice', 'truth', 'order', 'join', 'gap', 'note', 'sum', 'prob']); }],
  ['a question chosen shows no answer until the answer key is on', 'id=answers', async (it) => {
    const ids = it.questions().map(({ id }) => id).filter((id) => id !== 'essay');
    const shown = (id) => it.sheet.locator(`[data-question=${id}]`).evaluate((question) => ({
      secret: /SECRET|\b282\b/u.test(question.innerText), marks: question.querySelectorAll('.ok, .key, .key-inline, .key-cell, .w-answer, .filled, .marked, .match-link').length,
    }));
    const pick = async (id) => {
      await it.chooseId(id);
      await it.page.waitForFunction((question) => document.querySelector(`[data-question=${question}].is-active`), id);
      await it.page.waitForTimeout(150);
    };
    for (const id of ids) {
      await pick(id);
      assert.deepEqual(await shown(id), { secret: false, marks: 0 }, id);
      // Nor while its instruction is typed.
      await it.sheet.locator(`[data-block="ask:${id}"], [data-question=${id}] [data-find=prompt]`).first().click();
      await it.page.waitForFunction((question) => [document.activeElement.dataset.field, document.activeElement.dataset.block].some((name) => name === `q:${question}:prompt` || name === `ask:${question}`), id);
      assert.deepEqual(await shown(id), { secret: false, marks: 0 }, `${id} typed`);
    }
    await it.shot('answers-off');
    // Shown while an instruction is typed: its blanks take their answers, what is typed is kept.
    await it.sheet.locator('[data-question=gap] [data-find=prompt]').click();
    await it.page.locator('[data-field="q:gap:prompt"]').waitFor();
    await it.key();
    await it.page.waitForFunction(() => document.querySelector('[data-question=gap]').innerText.includes('SECRETgap'));
    for (const id of ids) { await pick(id); const seen = await shown(id); assert.ok(seen.secret || seen.marks, `${id} with the key`); }
    await it.shot('answers-on');
    await it.key();
    // « Réponse » shows the key, and opens the answer.
    await pick('note');
    await own(it, it.t.onPaper.expected);
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:note:expected');
    // And a word to sort is typed in its cell.
    await it.key();
    await pick('sort');
    await it.sheet.locator('[data-question=sort] [data-table-cell="1:1"]').click();
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:sort:cell:1:1');
    await it.page.keyboard.type('chou');
    await it.words('Partie').or(it.sheet.locator('[data-block="part:p"]')).first().click();
    await it.until(() => it.questions().find((each) => each.id === 'sort').table.rows[1][1] === 'chou');
  }],
  ['words matched side by side go together while they are typed, the key hidden', 'id=answers', async (it) => {
    await it.chooseId('pairs');
    await own(it, it.t.question.addRow);
    await it.page.keyboard.type('âne');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('brait');
    await it.chooseId('note');
    await it.until(() => it.questions().find((each) => each.id === 'pairs').pairs.map((pair) => `${pair.left}=${pair.right}`).at(-1) === 'âne=brait');
  }],
  ['nothing is at the foot of the sheet, and Affichage zooms it', 'id=rows', async (it) => {
    assert.equal(await it.page.locator('.ne-status').count(), 0);
    // The answer key shown moves nothing either.
    const top = () => it.sheet.evaluate((sheet) => Math.round(sheet.getBoundingClientRect().top));
    const was = await top();
    await it.key();
    await it.page.waitForTimeout(200);
    assert.equal(await top(), was);
    // What is left to check, with the points, is in its list at the top.
    await it.page.locator('.ne-strip').getByRole('button', { name: /vérifier/u }).hover();
    await it.page.getByText('Total : 9 / 20 points', { exact: true }).waitFor();
    assert.match(await it.page.locator('.ne-strip [role=status]').last().innerText(), /\d\/9/u);
    await it.shot('to-check');
    await it.page.mouse.move(700, 600);
    const width = () => it.sheet.evaluate((sheet) => sheet.getBoundingClientRect().width);
    const before = await width();
    await it.page.locator('.ne-ribbon').getByRole('tab', { name: 'Affichage', exact: true }).click();
    await it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: 'Zoom arrière', exact: true }).click();
    await it.page.waitForFunction((was) => document.querySelector('.ne-sheet').getBoundingClientRect().width < was - 20, before);
    await it.shot('zoom');
  }],
  ['how a text is marked is typed in a note the ribbon opens, a problem’s solution in its place', 'id=answers', async (it) => {
    await it.choose('Raconte');
    const note = it.block('Raconte').locator('.w-key');
    assert.ok(!(await note.isVisible()), 'nothing over what follows');
    await own(it, it.t.onPaper.criteria);
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:essay:expected');
    await it.page.keyboard.type('3 idées');
    assert.ok(await note.isVisible());
    await it.shot('note');
    await it.choose('Un achat');
    await it.until(() => it.questions().find((each) => each.id === 'essay').expected === '3 idées');
    await own(it, it.t.onPaper.expected);
    await it.page.waitForFunction(() => document.activeElement.dataset.field === 'q:prob:expected');
    await it.page.keyboard.type('3 fois 4');
    await it.choose('Que vois-tu');
    await it.until(() => it.questions().find((each) => each.id === 'prob').expected === '3 fois 4');
    const pupil = await printed(it, () => it.page.keyboard.press('Control+p'));
    assert.ok(!pupil.includes('3 fois 4') && !pupil.includes('3 idées'), 'not on the pupils’ copy');
  }],
  ['every tab of the ribbon is as tall, so that the paper stays as the tab changes', 'id=maths', async (it) => {
    await it.choose('Pose et calcule');
    const tall = [];
    for (const name of ['Accueil', 'Insertion', 'Mise en page', 'Révision', 'Affichage', 'Évaluation']) {
      await it.tab(name);
      tall.push(await it.page.locator('.ne-ribbon').evaluate((ribbon) => Math.round(ribbon.getBoundingClientRect().height)));
    }
    assert.equal(new Set(tall).size, 1, tall.join());
  }],
  ['mathematics chosen move nothing on the paper', 'id=maths', (it) => still(it, ['sum', 'read', 'plot'])],
  ['a picture chosen moves nothing on the paper', 'id=pictures', (it) => still(it, ['plant', 'empty', 'seen'])],
  ['a picture and its points take the same room where the pages are measured', 'id=pictures', (it) => sameRoom(it, ['plant', 'empty', 'seen'])],
  ['mathematics set on the paper take the same room where the pages are measured', 'id=maths', (it) => sameRoom(it, ['sum', 'read', 'plot'])],
  ['what a chosen question shows takes the same room where the pages are measured', 'id=rows', (it) => sameRoom(it, ['choice', 'truth', 'order', 'join', 'turn', 'gap', 'note', 'sum', 'prob'])],
  ['on a phone, a question is set on the paper, nothing over it', 'id=rows', async (it) => {
    await it.choose('Capitale', true);
    await it.chosen();
    await fits(it, 'phone question');
    await it.shot('phone-bar');
    await it.key();
    await it.block('Capitale').getByRole('checkbox').nth(1).tap();
    await it.until(() => it.questions()[0].correctChoiceId === 'c2');
    await it.text('Capitale', 'choice:c1').tap();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-find="choice:c1"]'));
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' ville');
    await it.shot('phone-typing');
    await it.choose('Vrai ou faux', true);
    await it.until(() => it.questions()[0].choices[0].text === 'Fès ville');
    await fits(it, 'phone bar');
  }, { width: 390, height: 844, touch: true }],
  ['a new question goes where the teacher writes, its instruction ready to replace', 'id=kinds', async (it) => {
    const ready = () => it.page.waitForFunction(() => document.activeElement.matches('[data-block^="ask:"], [data-find=prompt]') && getSelection().toString().length > 3);
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    for (let at = 0; at < 6; at++) await it.page.keyboard.press('ArrowRight');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.shot('types');
    await it.dialog.getByRole('button', { name: it.t.types.short_answer }).first().click();
    await ready();
    assert.equal(await it.panel.count(), 0);
    await it.page.keyboard.type('Nouvelle');
    // Typed on the paper, it is kept once it is left, or as the page is.
    await it.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await it.until(() => prompts(it)[1] === 'Nouvelle', 'between the two');
    const written = it.paper().freeBlocks.filter((block) => block.partId === 'p');
    assert.deepEqual(written.map(({ beforeQuestionId, paragraphs }) => [beforeQuestionId === 'two' ? 'two' : 'new', paragraphs]), [['new', ['Un mot']], ['two', [' entre deux']]]);
    await it.shot('inserted');
  }],
  ['with a question chosen, a new one goes after it, and a sub-question under it', 'id=kinds', async (it) => {
    await it.choose('Deuxième');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByRole('button', { name: it.t.types.true_false }).first().click();
    await it.until(() => it.questions()[2]?.type === 'true_false');
    await it.choose('Deuxième');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.ribbon.addSub);
    await it.dialog.getByRole('button', { name: it.t.types.short_answer }).first().click();
    await it.until(() => it.questions()[2]?.sub === true && it.questions()[3].type === 'true_false');
  }],
  ['the ribbon moves, copies and deletes the question chosen, each one step', 'id=kinds', async (it) => {
    const first = prompts(it);
    await it.choose('Première');
    await it.tool(it.t.onPaper.moveDown);
    await it.until(() => prompts(it)[1] === 'Première question');
    // Still the one chosen: moved again, back up.
    await it.tool(it.t.onPaper.moveUp);
    await it.until(() => prompts(it)[0] === 'Première question');
    await it.tool(it.t.actions.duplicate);
    await it.until(() => prompts(it).filter((prompt) => prompt === 'Première question').length === 2);
    await it.tab(it.t.ribbon.assessment);
    await it.tool(it.t.actions.deleteQuestion);
    await it.until(() => prompts(it).length === first.length);
    await it.words('Bonjour').click();
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it).length === first.length + 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it).length === first.length);
    await it.page.keyboard.press('Control+y');
    await it.until(() => prompts(it).length === first.length + 1);
  }],
  ['a figure, a table and a problem are set on the paper itself', 'id=kinds', async (it) => {
    // The table chosen first, as on the builder's own paper; then its words.
    await it.choose('Classe');
    await it.block('Classe').locator('table .ed').first().click();
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.type('Baies');
    await it.page.keyboard.press('Enter');
    await it.until(() => it.questions()[2].table.columns[0] === 'Baies');
    await it.shot('table');
    await it.choose('Trace');
    const canvas = it.block('Trace').getByRole('application');
    await canvas.waitFor();
    await it.shot('figure');
    const before = JSON.stringify(it.questions()[3].figure);
    const board = await canvas.boundingBox();
    await it.page.mouse.click(board.x + 80, board.y + 50);
    await it.page.mouse.click(board.x + 160, board.y + 90);
    await it.until(() => JSON.stringify(it.questions()[3].figure) !== before, 'drawn on the paper');
    await it.page.waitForTimeout(700);
    const drawn = JSON.stringify(it.questions()[3].figure);
    // The drawing keeps its keys: Delete takes back its last point, never the question.
    assert.equal(await canvas.evaluate((element) => element === document.activeElement), true);
    await it.page.keyboard.press('Delete');
    await it.until(() => JSON.stringify(it.questions()[3]?.figure) !== drawn);
    assert.equal(it.questions().length, 5);
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.preview.answerKey);
    await it.block('Un problème').locator('.ed').last().click();
    await it.page.keyboard.type('12 billes');
    await it.words('Bonjour').click();
    await it.until(() => JSON.stringify(it.questions()[4]).includes('12 billes'));
  }],
  ['a new part and a reading text are typed on the paper at once', 'id=blank', async (it) => {
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.part.addPart);
    await it.page.waitForTimeout(250);
    await it.page.keyboard.type('Lecture');
    await it.page.keyboard.press('Enter');
    await it.until(() => it.paper().parts[0]?.title === 'Lecture');
    await it.tool(it.t.toolbar.addText);
    await it.page.waitForTimeout(250);
    await it.page.keyboard.type('Il était une fois');
    await it.sheet.locator('[data-block="header"]').first().click();
    await it.until(() => it.paper().text.body === 'Il était une fois');
    await it.shot('part');
  }],
  ['answer lines go under the words being written, and writing goes on', 'id=kinds', async (it) => {
    await it.words('Bonjour').click();
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.answer.label);
    await it.until(() => it.paper().freeBlocks.filter((block) => block.partId === null).map((block) => block.kind).join() === 'text,lines');
    // A click on them chooses them; Delete takes them away, and one undo brings them back.
    const kinds = () => it.paper().freeBlocks.filter((block) => block.partId === null).map((block) => block.kind).join();
    const area = it.sheet.locator('.ne-extension[data-type="school.answerArea"]');
    await area.click();
    await it.page.waitForFunction(() => document.querySelector('.ne-extension[data-type="school.answerArea"]')?.hasAttribute('data-selected'));
    await it.shot('answer');
    await it.page.keyboard.press('Delete');
    await it.until(() => kinds() === 'text');
    await it.page.keyboard.press('Control+z');
    await it.until(() => kinds() === 'text,lines');
  }],
  ['the outline goes to a question, and to a page', 'id=mixed', async (it) => {
    await it.tool(it.t.panel.plan);
    await it.panel.waitFor();
    await it.shot('plan');
    assert.doesNotMatch(await it.panel.innerText(), /\{\{/u);
    await it.panel.getByRole('button', { name: it.t.outline.goTo.replace('{{page}}', '2') }).click();
    await it.page.waitForFunction(() => document.querySelector('.ne-desk').scrollTop > 300);
    await it.panel.getByRole('button', { name: /Le chat/u }).first().click();
    await it.page.waitForFunction(() => document.querySelector('.ne-ribbon [role=tab][aria-selected=true]')?.textContent.trim() === 'Évaluation');
    await it.block('Le chat').waitFor();
  }],
  ['a question is saved to the bank, and one of the bank put where the teacher writes', 'id=kinds', async (it) => {
    await it.choose('Première');
    await it.tool(it.t.bank.save);
    await it.dialog.getByRole('button', { name: it.t.bank.confirmSave, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    assert.equal(it.school.bank.length, 1);
    await it.words('Un mot').click();
    await it.page.keyboard.press('End');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).click();
    await it.dialog.getByRole('button', { name: /Première question/u }).first().click();
    await it.dialog.getByRole('button', { name: it.t.bank.insert, exact: true }).click();
    await it.until(() => prompts(it)[1] === 'Première question' && it.questions()[1].id !== 'one');
  }],
  ['a Word file changed in Word gives the paper it gives on the builder’s own sheet, drawn whole, in one step', 'id=blank', async (it) => {
    await sameWord(it, 'fr', 'blank');
    // The teacher is taken to the end of what came in, where writing goes on.
    await it.page.waitForFunction(() => { const [box, view] = [document.activeElement, document.querySelector('.ne-desk')].map((item) => item.getBoundingClientRect()); return document.querySelector('.ne-desk').scrollTop > 200 && box.top >= view.top && box.bottom <= view.bottom; });
    // Each page has the paper's border, 5 mm from its edges.
    const edges = await it.page.evaluate(() => [...document.querySelectorAll('.ne-edge')].map((page) => { const [own, frame] = [page, page.querySelector('.exam-page-frame')].map((item) => item.getBoundingClientRect()); return [frame.left - own.left, own.right - frame.right, frame.top - own.top, own.bottom - frame.bottom].map((px) => Math.round((px * 25.4) / 96)); }));
    assert.deepEqual(edges, [[5, 5, 5, 5], [5, 5, 5, 5]]);
    await it.shot('word');
    await it.page.keyboard.type('Suite. ');
    await it.until(() => JSON.stringify(it.paper().freeBlocks).includes('Suite. '), 'writing goes on');
    await it.page.keyboard.press('Control+z');
    await it.until(() => !JSON.stringify(it.paper().freeBlocks).includes('Suite. '));
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.paper().freeBlocks.length === 0);
  }],
  ['a Word file in Arabic, on a phone', 'id=blank&lang=ar', async (it) => {
    await sameWord(it, 'ar', 'blank');
    await fits(it, 'word');
    await it.shot('word-phone');
  }, { width: 360, height: 740, touch: true }],
  ['a Word file goes in the middle of the words where the teacher is, both sides kept', 'id=kinds', async (it) => {
    const before = structuredClone(it.paper().freeBlocks);
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    for (let at = 0; at < 6; at++) await it.page.keyboard.press('ArrowRight');
    await it.word('deux.docx', wordOf(['Première ligne', 'Seconde ligne']));
    assert.equal(await it.dialog.locator('input[value=caret]').isChecked(), true);
    await it.submit();
    const lines = () => it.paper().freeBlocks.filter((block) => block.partId === 'p').flatMap((block) => { assert.equal(block.beforeQuestionId, 'two'); return block.paragraphs; });
    await it.until(() => lines().length > 1);
    // As words pasted there: the first line goes on with those before, the last with those after.
    assert.deepEqual(lines(), ['Un motPremière ligne', 'Seconde ligne entre deux']);
    await it.sheet.locator('.ne-text', { hasText: 'Seconde ligne' }).waitFor();
    assert.equal(prompts(it).length, 5);
    await it.page.keyboard.press('Control+z');
    await it.until(() => lines().length === 1);
    assert.deepEqual(it.paper().freeBlocks, before);
  }],
  ['with a question chosen, a Word file goes after it; cancelled, it changes nothing', 'id=kinds', async (it) => {
    const before = JSON.stringify(it.paper());
    await it.choose('Deuxième');
    await it.word('un.docx', wordOf(['Une consigne']));
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await it.page.waitForTimeout(700);
    assert.equal(JSON.stringify(it.paper()), before);
    await it.choose('Deuxième');
    await it.word('un.docx', wordOf(['Une consigne']));
    await it.submit();
    await it.until(() => it.paper().freeBlocks.some((block) => block.beforeQuestionId === 'sort' && block.paragraphs?.join() === 'Une consigne'));
  }],
  ['Word’s page is taken when asked, and the sheet turns', 'id=blank', async (it) => {
    await it.word('page.docx', wordOf(['Une ligne'], '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>'));
    await it.dialog.getByRole('checkbox', { name: new RegExp(it.t.word.pageTake) }).check();
    await it.submit();
    await it.until(() => it.paper().header.page?.orientation === 'landscape');
    const box = await it.sheet.boundingBox();
    assert.ok(box.width > 1000, `a landscape sheet, ${box.width} wide`);
  }],
  ['a line drawn over the words in Word stands over them here, and is put on its own and back', 'id=blank', async (it) => {
    const { page, sheet } = it;
    await it.word('droite.docx', drawnOver(), { direct: true });
    const picture = () => it.paper().freeBlocks.find((block) => block.kind === 'image');
    await it.until(() => Boolean(picture()));
    assert.equal(picture().over, 'front');
    const words = () => it.paper().freeBlocks.find((block) => block.kind === 'text').paragraphs;
    assert.deepEqual(words(), ['Prolonge la droite.', '', '', '', '', '', 'Nomme la figure.']);
    // As far under the top of its words, and from their side, as Word drew it.
    const frame = sheet.locator('.ne-image .ne-frame');
    const seen = async () => { const [line, text] = [await frame.boundingBox(), await sheet.locator('.ne-text', { hasText: 'Prolonge' }).boundingBox()]; const mm = (await sheet.boundingBox()).width / 210; return { left: (line.x - text.x) / mm, top: (line.y - text.y) / mm, width: line.width / mm, line, text }; };
    const at = await seen();
    for (const [name, one, other] of [['left', at.left, 29.7], ['top', at.top, 9.7], ['width', at.width, 50.5]]) assert.ok(Math.abs(one - other) < 1.5, `${name}: ${one}, not ${other}`);
    await it.shot('over-words');
    // Beside the line, the words under it are written.
    await page.mouse.click(at.line.x + 6, at.line.y + at.line.height - 6);
    await page.keyboard.type('ici');
    await it.until(() => words().some((line) => line.includes('ici')));
    // On the line, it is taken: on its own it has its room, over the text again it has none.
    await page.mouse.click(at.line.x + at.line.width / 2, at.line.y + at.line.height / 2);
    const tool = page.locator('.ne-ribbon').getByRole('button', { name: 'Par-dessus le texte', exact: true });
    await tool.click();
    await it.until(() => !picture().over);
    assert.ok((await seen()).top < 0, 'above its words');
    await tool.click();
    await it.until(() => picture().over === 'front');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await it.until(() => Math.abs((picture().inset?.top ?? 0) - at.top) < 1.5);
  }],
  ['a Word file goes straight onto a blank paper, and its exercises become questions', 'id=blank', async (it) => {
    await it.word('essai.docx', wordOf(['1) Cite deux fruits. (2 pts)', '2) Écris ton nom.']), { direct: true });
    await it.until(() => it.paper().freeBlocks.length === 1);
    assert.equal(await it.dialog.count(), 0);
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.exercises.action);
    await it.dialog.locator('li[data-written]').first().waitFor();
    await it.shot('recognised');
    await it.turn();
    await it.until(() => it.paper().parts.length === 1);
    assert.deepEqual(it.questions().map((each) => [each.prompt, each.points]), [['Cite deux fruits.', 2], ['Écris ton nom.', 1]]);
    // Written with no room to answer in, it is given none: its words alone show.
    await it.sheet.getByText('Cite deux fruits').first().waitFor();
    // Undone once, the writing; twice, the paper before it.
    await it.page.keyboard.press('Control+z');
    await it.until(() => !it.paper().parts.length && it.paper().freeBlocks.length === 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => !it.paper().freeBlocks.length);
  }],
  ['exercises typed on the sheet are read from the ribbon; with none, it says so', 'id=blank', async (it) => {
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.exercises.action);
    await it.page.getByText(it.t.exercises.none).waitFor();
    await it.sheet.click({ position: { x: 300, y: 500 } });
    await it.page.keyboard.type('1) Cite deux fruits. (2 pts)');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('2) Nomme un arbre.');
    await it.tool(it.t.exercises.action);
    await it.dialog.locator('li[data-written]').first().waitFor();
    await it.turn();
    await it.until(() => prompts(it).join() === 'Cite deux fruits.,Nomme un arbre.');
  }],
  ['the writing is read by the AI from the ribbon and becomes questions where it stood, in one step', 'id=blank', async (it) => {
    await it.sheet.click({ position: { x: 300, y: 500 } });
    await it.page.keyboard.type('Que fait le chat ?');
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Bon courage !');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.aiConvert.action);
    await it.dialog.locator('li[data-converted]').first().waitFor();
    await it.dialog.getByRole('button', { name: it.t.aiConvert.confirm, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    await it.until(() => prompts(it).join() === 'Que fait le chat ?');
    // The closing wish stays written, and one undo gives all of it back.
    assert.ok(JSON.stringify(it.paper().freeBlocks).includes('Bon courage !'));
    await it.page.keyboard.press('Control+z');
    await it.until(() => !it.questions().length && JSON.stringify(it.paper().freeBlocks).includes('Que fait le chat ?'));
  }, { ai: true }],
  ['a conversion is previewed on the pages it prints: a click on a question shows it, and the copy printed has the same pages', 'id=drawing', async (it) => {
    const { page, dialog } = it;
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.aiConvert.action);
    const rows = dialog.locator('li[data-converted]');
    const preview = dialog.locator('[data-convert-preview]');
    await preview.locator('.ne-page .q').nth(1).waitFor();
    // On which sheet each question and the drawing's table stand.
    const sheets = (root) => root.evaluate((element) => [...element.querySelectorAll('.ne-page')].map((sheet) => [...sheet.querySelectorAll('[data-block]')]
      .flatMap((block) => (block.matches('[data-type="school.question"]') ? [block.querySelector('.q').textContent.match(/schéma|organe/u)[0]] : block.querySelector('table img') ? ['drawing'] : []))));
    await page.waitForTimeout(400);
    const seen = await sheets(preview);
    assert.deepEqual(seen.flat(), ['schéma', 'drawing', 'organe']);
    assert.ok(seen.some((sheet) => sheet.includes('schéma') && sheet.includes('drawing')), 'the drawing is on its question’s page');
    assert.ok(seen.length > 1, 'the paper takes more than a page');
    assert.ok(await preview.evaluate((element) => element.scrollWidth <= element.clientWidth), 'a page fits its box');
    assert.equal(await dialog.locator('[data-convert-pages]').getAttribute('data-convert-pages'), String(seen.length));
    // The last question, out of sight, is brought into it and marked, on its page as it was.
    await rows.nth(1).getByRole('button').click();
    await page.waitForTimeout(900);
    const last = preview.locator('.ne-page [data-type="school.question"]', { hasText: 'organe' });
    const [box, view] = [await last.boundingBox(), await preview.boundingBox()];
    assert.ok(box.y >= view.y && box.y + box.height <= view.y + view.height + 1, 'the question is in sight');
    assert.equal(await last.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
    assert.deepEqual(await sheets(preview), seen);
    await it.shot('convert-preview');
    // Left as written, it is no question of the pages any more.
    await rows.nth(1).getByRole('checkbox').uncheck();
    await last.waitFor({ state: 'detached' });
    await rows.nth(1).getByRole('checkbox').check();
    await last.waitFor();
    await dialog.getByRole('button', { name: it.t.aiConvert.confirm, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await it.until(() => it.questions().length === 2);
    const copy = await printed(it, () => page.keyboard.press('Control+p'));
    const paper = await it.context.newPage();
    await paper.setContent(copy);
    assert.deepEqual(await sheets(paper.locator('body')), seen);
    await paper.close();
  }, { ai: { text: null, parts: [{ title: '', questions: [
    { ...READ.parts[0].questions[0], type: 'label', prompt: 'Je complète le schéma', points: 8, expected: '' },
    { ...READ.parts[0].questions[0], prompt: 'Je nomme un organe', points: 2, expected: '', lines: 1 },
  ] }] } }],
  ['a converted paper names its exercises, each on a line over its question; moved, they are numbered again; the plan gives the numbers back', 'id=numbered', async (it) => {
    const { page, dialog } = it;
    const heads = () => it.sheet.locator('.q-head').evaluateAll((all) => all.map((head) => [...head.children].map((each) => each.textContent.replace(/\s*\(.*/u, '').trim()).join(' / ')));
    const stands = async (wanted) => {
      for (let tries = 0; tries < 50 && (await heads()).join() !== wanted.join(); tries++) await page.waitForTimeout(100);
      assert.deepEqual(await heads(), wanted);
    };
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.aiConvert.action);
    await dialog.locator('[data-convert-preview] .num.name').first().waitFor();
    await dialog.getByRole('button', { name: it.t.aiConvert.confirm, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await stands(['Exercice 1 : / Je nomme un organe', 'Exercice 2 : / Je cite un sens']);
    const [name, words] = await it.sheet.locator('.q-head').first().evaluate((head) => [...head.children].map((each) => each.getBoundingClientRect().toJSON()));
    assert.ok(words.top >= name.bottom - 1, 'the question is under its exercise’s name');
    assert.ok(Math.abs(words.left - name.left) < 2, 'and begins where it does');
    assert.deepEqual(await it.sheet.locator('.q-head').first().evaluate((head) => [getComputedStyle(head.querySelector('.num.name')).textDecorationLine, getComputedStyle(head.querySelector('.prompt'), '::first-line').textDecorationLine]),
      ['underline', 'none'], 'the name is underlined, not the question');
    await it.shot('exercises-named');
    await it.sheet.locator('.q', { hasText: 'organe' }).first().click();
    await it.chosen();
    await it.tab(it.t.ribbon.assessment);
    await it.tool(it.t.onPaper.moveDown);
    await stands(['Exercice 1 : / Je cite un sens', 'Exercice 2 : / Je nomme un organe']);
    const copy = await printed(it, () => page.keyboard.press('Control+p'));
    assert.match(copy, /Exercice 1 :/u);
    // The plan's choice, one step to undo.
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.panel.plan);
    const setting = page.getByRole('radiogroup', { name: it.t.part.numberStyle });
    assert.equal(await setting.getByRole('radio', { name: it.t.part.numberStyleExercise }).getAttribute('aria-checked'), 'true');
    await it.shot('exercises-plan');
    await setting.getByRole('radio', { name: it.t.part.numberStyleCircle }).click();
    await stands(['1 / Je cite un sens', '2 / Je nomme un organe']);
  }, { ai: { text: null, parts: [{ title: '', questions: ['Je nomme un organe', 'Je cite un sens'].map((prompt) => ({ ...READ.parts[0].questions[0], prompt, points: 5, expected: '', lines: 1 })) }] } }],
  ['an exercise moved or copied takes the drawing under it along, one step to undo', 'id=drawing', async (it) => {
    const { page, dialog } = it;
    // What stands on the sheet, in its order: each question by its words, the drawing by its picture.
    const onSheet = () => it.sheet.evaluate((element) => [...element.querySelectorAll('[data-block]')]
      .flatMap((block) => (block.matches('[data-type="school.question"]') ? [block.textContent.match(/schéma|organe/u)?.[0] ?? 'autre'] : block.querySelector('table img') ? ['drawing'] : [])).join(' '));
    const stands = async (order, why) => {
      for (let tries = 0; tries < 50 && await onSheet() !== order; tries++) await page.waitForTimeout(100);
      assert.equal(await onSheet(), order, why);
    };
    const [first, moved] = ['schéma drawing organe', 'organe schéma drawing'];
    const choose = async () => {
      await it.sheet.locator('.q', { hasText: 'schéma' }).first().click();
      await it.chosen();
      await it.tab(it.t.ribbon.assessment);
    };
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.aiConvert.action);
    await dialog.locator('li[data-converted]').first().waitFor();
    await dialog.getByRole('button', { name: it.t.aiConvert.confirm, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await stands(first, 'converted');
    await choose();
    await it.tool(it.t.onPaper.moveDown);
    await stands(moved, 'down, from the ribbon');
    await it.shot('drawing-moved');
    await page.keyboard.press('Control+z');
    await stands(first, 'one step to undo');
    await choose();
    await it.tool(it.t.onPaper.moveDown);
    await stands(moved);
    await it.tool(it.t.onPaper.moveUp);
    await stands(first, 'and up again');
    for (const keys of ['Alt', 'Alt+Shift']) {
      await choose();
      await page.keyboard.press('Escape');
      await page.keyboard.press(`${keys}+ArrowDown`);
      await stands(moved, `down with ${keys}`);
      await page.keyboard.press(`${keys}+ArrowUp`);
      await stands(first, `up with ${keys}`);
    }
    // Dragged by its grip, under the last question; then that one over it.
    const pull = async (name, y) => {
      await it.sheet.locator('.q', { hasText: name }).first().click();
      await it.chosen();
      const grip = page.locator('.ne-handle-move');
      await grip.scrollIntoViewIfNeeded();
      const from = await grip.boundingBox();
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      const to = await y();
      await page.mouse.move(from.x + 60, (from.y + to) / 2, { steps: 5 });
      await page.mouse.move(from.x + 60, await y(), { steps: 5 });
      await page.mouse.up();
    };
    const edge = (name, side) => async () => {
      const box = await it.sheet.locator('[data-type="school.question"]', { hasText: name }).first().boundingBox();
      return side === 'top' ? box.y + 2 : box.y + box.height - 2;
    };
    await pull('schéma', edge('organe', 'bottom'));
    await stands(moved, 'dragged under the last one');
    await page.keyboard.press('Control+z');
    await stands(first, 'the drag taken back in one step');
    // Dropped between a question and its drawing, it goes after both.
    await pull('organe', edge('schéma', 'bottom'));
    await stands(first, 'never between them');
    await choose();
    await it.tool(it.t.actions.duplicate);
    await stands('schéma drawing schéma drawing organe', 'copied');
    await it.shot('drawing-copied');
    await page.keyboard.press('Control+z');
    await stands(first, 'the copy and its drawing taken back in one step');
    // A question added after it, by its keys and from the ribbon: under the drawing, never over it.
    const added = 'schéma drawing autre organe';
    await choose();
    await page.keyboard.press('Control+Enter');
    await stands(added, 'added by its keys');
    await it.shot('drawing-added');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await stands(first, 'the question added taken back in one step');
    await choose();
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await dialog.getByRole('button', { name: it.t.types.mcq }).first().click();
    await stands(added, 'added from the ribbon');
  }, { ai: { text: null, parts: [{ title: '', questions: [
    { ...READ.parts[0].questions[0], type: 'label', prompt: 'Je complète le schéma', points: 8, expected: '' },
    { ...READ.parts[0].questions[0], prompt: 'Je nomme un organe', points: 2, expected: '', lines: 1 },
  ] }] } }],
  ['groups with scores of their own: the teacher says whether they stay apart or make one, and may change it in the plan', 'id=scores', async (it) => {
    const { page, dialog } = it;
    const marks = () => it.questions().map((question) => question.points);
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.aiConvert.action);
    const asked = dialog.locator('fieldset[data-scoring]');
    await asked.waitFor();
    assert.equal(await asked.getAttribute('data-scoring'), 'part');
    assert.match(await asked.innerText(), /20 \+ 10/u);
    await it.shot('convert-scoring');
    // One score: the points come down together, in the list and on the pages.
    await asked.locator('input[value="paper"]').check();
    assert.equal(await asked.getAttribute('data-scoring'), 'paper');
    assert.doesNotMatch(await dialog.locator('li[data-converted]').nth(1).innerText(), /12/u);
    await asked.locator('input[value="part"]').check();
    assert.match(await dialog.locator('li[data-converted]').nth(1).innerText(), /12/u);
    await dialog.getByRole('button', { name: it.t.aiConvert.confirm, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await it.until(() => it.paper().header.scoring === 'part');
    assert.deepEqual(marks(), [8, 12, 4, 6]);
    assert.equal(it.paper().header.totalPoints, 20);
    const fit = page.getByRole('button', { name: it.t.meta.fit.replace('{{total}}', '20') });
    const toCheck = page.getByRole('button', { name: new RegExp(`^${it.t.question.toCheck_one?.replace('{{count}}', '1') ?? it.t.question.toCheck.replace('{{count}}', '1')}`, 'u') });
    assert.equal(await toCheck.count(), 0, 'the first part is the exam’s total: nothing to warn of');
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.panel.plan);
    const setting = page.getByRole('radiogroup', { name: it.t.part.scoring.replace('{{total}}', '20') });
    assert.equal(await setting.getByRole('radio', { name: it.t.part.scoringPart }).getAttribute('aria-checked'), 'true');
    await it.shot('plan-scoring');
    // Both are shown before they are done.
    await setting.getByRole('radio', { name: it.t.part.scoringPaper }).click();
    await dialog.getByRole('button', { name: it.t.rescale.keep, exact: true }).click();
    await it.until(() => it.paper().header.scoring === undefined);
    await dialog.waitFor({ state: 'detached' });
    await toCheck.first().hover();
    await fit.first().click();
    await dialog.locator('[data-rescale-total]').waitFor();
    assert.deepEqual(marks(), [8, 12, 4, 6]);
    await dialog.getByRole('button', { name: it.t.meta.fit.replace('{{total}}', '20'), exact: true }).click();
    await it.until(() => marks().reduce((sum, value) => sum + value, 0) === 20);
    // The box over the second part is out of what that part is worth now, on the sheet too.
    const [, second] = it.paper().parts.map((part) => part.questions.reduce((sum, { points }) => sum + points, 0));
    assert.notEqual(second, 10);
    const box = `Note : ……… / ${String(second).replace('.', ',')}`;
    assert.equal(free(it, 'box').rows[0][0], box);
    await it.sheet.locator('.ne-table', { hasText: box }).waitFor();
  }, { ai: { text: null, parts: [{ title: '', questions: [['Je nomme un organe', 8], ['Je cite un sens', 12], ['Je nomme une plante', 4], ['Je cite un animal', 6]]
    .map(([prompt, points]) => ({ ...READ.parts[0].questions[0], prompt, points, expected: '', lines: 1 })) }] } }],
  ['a group left as written is still a part of its own, and its exercises stay numbered in order as they move', 'id=scores', async (it) => {
    const { dialog } = it;
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.aiConvert.action);
    const items = dialog.locator('li[data-converted]');
    await items.first().waitFor();
    for (const at of [2, 3]) await items.nth(at).locator('input').uncheck();
    const asked = dialog.locator('fieldset[data-scoring]');
    assert.match(await asked.innerText(), /20 \+ 10/u);
    await it.shot('convert-half');
    await dialog.getByRole('button', { name: it.t.aiConvert.confirm, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await it.until(() => it.paper().header.scoring === 'part');
    assert.deepEqual(it.paper().parts.map((part) => part.questions.length), [2, 0]);
    // Its heading says what its own exercises are worth.
    assert.deepEqual(await it.sheet.locator('.part h4').evaluateAll((all) => all.map((each) => /\((\d+)/u.exec(each.textContent)?.[1])), ['20', '10']);
    const names = () => prompts(it).map((prompt) => prompt.split(' :')[0]);
    const said = () => prompts(it).map((prompt) => prompt.split(': ')[1]);
    const [organ, sense] = ['Je nomme un organe', 'Je cite un sens'];
    await it.sheet.locator('.q', { hasText: organ }).first().click();
    await it.chosen();
    await it.tab(it.t.ribbon.assessment);
    await it.tool(it.t.actions.duplicate);
    await it.until(() => names().join() === 'Exercice 1,Exercice 2,Exercice 3');
    assert.deepEqual(said(), [organ, organ, sense]);
    await it.block('Exercice 3 : Je cite un sens').waitFor();
    await it.shot('renumbered');
    await it.tab(it.t.ribbon.assessment);
    await it.tool(it.t.onPaper.moveDown);
    await it.until(() => said().join() === [organ, sense, organ].join());
    assert.deepEqual(names(), ['Exercice 1', 'Exercice 2', 'Exercice 3']);
    // One step each: the numbers go back with the move.
    await it.page.keyboard.press('Control+z');
    await it.until(() => said().join() === [organ, organ, sense].join());
    assert.deepEqual(names(), ['Exercice 1', 'Exercice 2', 'Exercice 3']);
    // The other group, left as written, keeps its own.
    assert.deepEqual(it.paper().freeBlocks.filter(({ id }) => ['s2', 's3'].includes(id)).map(({ rows }) => rows[0][0].split(' :')[0]), ['Exercice 1', 'Exercice 2']);
  }, { ai: { text: null, parts: [{ title: '', questions: [['Je nomme un organe', 8], ['Je cite un sens', 12], ['Je nomme une plante', 4], ['Je cite un animal', 6]]
    .map(([prompt, points]) => ({ ...READ.parts[0].questions[0], prompt, points, expected: '', lines: 1 })) }] } }],
  ['words selected become a question where they stand, both sides kept with their look, in one step', 'id=words', async (it) => {
    const before = structuredClone(it.paper());
    await it.words('Avant').click();
    await it.page.keyboard.press('Control+Home');
    await it.page.keyboard.press('ArrowDown');
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    await it.tab(it.t.ribbon.home);
    await it.shot('convert-tools');
    await it.tool(it.t.ribbon.convert);
    await it.dialog.getByText('Cite deux fruits', { exact: false }).first().waitFor();
    // Cancelled: nothing changes, and the keyboard is back in the words.
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await it.page.waitForFunction(() => document.activeElement?.closest('.ne-desk') && window.getSelection()?.toString() === 'Cite deux fruits.');
    await it.tool(it.t.ribbon.convert);
    await it.shot('convert');
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).click();
    await it.until(() => it.questions().length === 2);
    assert.deepEqual(prompts(it), ['Cite deux fruits.', 'Première question']);
    const texts = it.paper().freeBlocks.filter((block) => block.kind === 'text');
    assert.deepEqual(texts.map((block) => [block.paragraphs, block.beforeQuestionId === 'one', block.runs?.map(({ start: _start, end: _end, ...style }) => style)]), [[['Avant'], false, [{ bold: true }]], [['Après'], true, [{ italic: true }]]]);
    // The question made is the one chosen.
    await it.chosen();
    await it.page.waitForFunction(() => document.querySelector('.ne-extension[data-selected]')?.textContent.includes('Cite deux fruits'));
    await it.words('Avant').click({ position: { x: 10, y: 8 } });
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions().length === 1);
    assert.deepEqual(it.paper(), before);
  }],
  ['with nothing to turn into a question, it says so', 'id=blank', async (it) => {
    await it.sheet.click({ position: { x: 300, y: 500 } });
    await it.page.keyboard.type('a');
    await it.page.keyboard.press('Backspace');
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.ribbon.convert);
    await it.page.getByText(it.t.convert.noSelection).waitFor();
  }],
  ['what is selected is kept for another paper, and put back under other words', 'id=kinds', async (it) => {
    // From the middle of the words to the question after them.
    await it.words('Un mot').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Shift+ArrowDown');
    await it.page.keyboard.press('Shift+ArrowDown');
    await it.page.waitForFunction(() => document.querySelector('.ne-extension[data-selected]')?.textContent.includes('Deuxième'));
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.reuse.short);
    await it.dialog.getByRole('button', { name: it.t.reuse.scope.selection, exact: true, pressed: true }).waitFor();
    await it.shot('keep');
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    // The words alone, saved.
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    const before = JSON.stringify(it.paper());
    await it.tool(it.t.reuse.short);
    await it.dialog.getByRole('button', { name: it.t.bank.confirmSave, exact: true }).click();
    await it.dialog.waitFor({ state: 'detached' });
    assert.deepEqual(it.school.bank.map((row) => row.selection.blocks.map((block) => block.paragraphs)), [[['Un mot entre deux']]]);
    assert.equal(JSON.stringify(it.paper()), before);
    // Still selected: typing takes its place.
    assert.equal(await it.page.evaluate(() => window.getSelection().toString()), 'Un mot entre deux');
    // Put back where the caret is: after its paragraph, never inside it.
    await it.words('Bonjour').click();
    await it.page.keyboard.press('Home');
    for (let at = 0; at < 8; at++) await it.page.keyboard.press('ArrowRight');
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByText(it.t.bank.tabBank, { exact: true }).click();
    await it.dialog.getByRole('button', { name: /Un mot entre deux/u }).first().click();
    await it.dialog.getByRole('button', { name: it.t.bank.insert, exact: true }).click();
    await it.page.getByText(it.t.reuse.inserted).waitFor();
    const opening = () => it.paper().freeBlocks.filter((block) => block.partId === null).flatMap((block) => block.paragraphs).join('|');
    await it.until(() => opening().includes('Un mot entre deux'));
    assert.equal(opening(), 'Bonjour à tous|Un mot entre deux');
    await it.page.keyboard.press('Control+z');
    await it.until(() => opening() === 'Bonjour à tous');
  }],
  ['a table is kept from any of its cells, a question from the question chosen', 'id=mixed', async (it) => {
    await it.sheet.locator('.ne-table td, .ne-table th').first().click();
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.reuse.short);
    await it.dialog.getByRole('button', { name: it.t.reuse.scope.selection, exact: true, pressed: true }).waitFor();
    assert.equal(await it.dialog.locator('li [role=checkbox][data-state=checked]').count(), 1);
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await it.choose('Le chat');
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.reuse.short);
    await it.dialog.locator('li', { hasText: 'Le chat' }).locator('[role=checkbox][data-state=checked]').waitFor();
    assert.equal(await it.dialog.locator('li [role=checkbox][data-state=checked]').count(), 1);
  }],
  ['where all the words were deleted, what is inserted goes there', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    await it.page.keyboard.press('Delete');
    await it.until(() => it.paper().freeBlocks.length === 1);
    await it.tab(it.t.ribbon.insert);
    await it.tool(it.t.toolbar.question);
    await it.dialog.getByRole('button', { name: it.t.types.short_answer }).first().click();
    await it.until(() => it.questions().length === 6);
    assert.deepEqual(it.questions().map((each) => each.id).indexOf('two'), 2);
  }],
  ['on a phone, words are turned into a question from the tools at the foot', 'id=words', async (it) => {
    await it.words('Avant').getByText('Cite deux').tap();
    await it.page.locator('.ne-dock .ne-insert').tap();
    await it.shot('phone-insert');
    await it.page.locator('.ne-dock').getByRole('button', { name: it.t.ribbon.convert, exact: true }).tap();
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).waitFor();
    await fits(it, 'convert');
    await it.shot('convert-phone');
    await it.dialog.getByRole('button', { name: it.t.convert.confirm, exact: true }).click();
    await it.until(() => prompts(it)[0] === 'Cite deux fruits.');
  }, { width: 412, height: 915, touch: true }],
  ['an equation is written where the teacher is, from the keys and the ribbon, one step', 'id=sums', async (it) => {
    await it.words('Montre').getByText('Montre').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.press('Alt+=');
    await board(it).waitFor();
    await it.page.keyboard.type('7/8');
    await put(it);
    await it.until(() => /^Montre ton travail 7\/8$/u.test(free(it, 'sum').paragraphs[1]));
    // The caret goes on right after it.
    await it.page.keyboard.type(' fin');
    await it.until(() => free(it, 'sum').paragraphs[1] === 'Montre ton travail 7/8 fin');
    for (let at = 0; at < 2; at++) await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'sum').paragraphs[1] === 'Montre ton travail');
    // From the ribbon, then given up: nothing changed, and writing goes on where it was.
    await it.words('Puis').click();
    await it.page.keyboard.press('Home');
    await it.tab(it.t.ribbon.insert);
    await it.shot('equation-tools');
    await it.tool(it.t.math.equation);
    await board(it).waitFor();
    await it.page.keyboard.type('5');
    await it.dialog.getByRole('button', { name: it.t.grid.cancel, exact: true }).click();
    await board(it).waitFor({ state: 'detached' });
    await it.page.keyboard.type('Et ');
    await it.until(() => free(it, 'after').paragraphs[0] === 'Et Puis relis.');
  }],
  ['an equation clicked twice is changed, in the writing and in a table’s cell', 'id=sums', async (it) => {
    const change = async (within, digit) => {
      await within.locator('.ne-frac').first().dblclick();
      await board(it).waitFor();
      const field = board(it).getByRole('textbox', { name: it.t.math.slots.den, exact: true });
      await field.click();
      await field.press('End');
      await it.page.keyboard.type(digit);
      await it.shot(`equation-${digit}`);
      await put(it);
    };
    await change(it.words('Calcule'), '5');
    await it.until(() => free(it, 'sum').paragraphs[0] === 'Calcule 1/25 + 3.');
    await change(it.sheet.locator('.ne-table'), '6');
    await it.until(() => free(it, 'grid').rows[0][1] === '3/46 + 1');
    assert.equal(kindsOf(it).length, 4);
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'grid').rows[0][1] === '3/4 + 1');
    // A new one in an empty cell.
    await it.sheet.locator('.ne-table td, .ne-table th').nth(3).click();
    await it.page.keyboard.press('Alt+=');
    await board(it).waitFor();
    await it.page.keyboard.type('x^2');
    await put(it);
    await it.until(() => free(it, 'grid').rows[1][1] === 'x^2');
  }],
  ['answer lines chosen are set from the ribbon and the keys, each one step', 'id=sums', async (it) => {
    await area(it).click();
    await it.shot('lines-tools');
    const selected = () => it.page.locator('.ne-ribbon').getByRole('tab', { name: it.t.editorBlocks.answerArea, exact: true });
    await selected().waitFor();
    await selected().click();
    // As the Question tab: named groups, each thing once.
    const panel = it.page.locator('.ne-ribbon .ne-panel');
    const names = await panel.locator('.ne-group-name').allInnerTexts();
    assert.deepEqual(names.slice(-4), [it.t.questionTab.settings, it.t.questionTab.ruling, it.t.questionTab.arrange, it.t.editorBlocks.answerArea]);
    const said = await panel.getByRole('button').evaluateAll((all) => all.map((item) => item.getAttribute('aria-label')));
    assert.equal(new Set(said).size, said.length, 'no tool twice');
    // How many, typed: its digits are one step to undo.
    const count = panel.getByRole('spinbutton', { name: it.t.answer.count, exact: true });
    await count.click();
    await it.page.keyboard.type('12');
    await it.until(() => free(it, 'area').count === 12);
    await area(it).click();
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'area').count === 4, 'its lines back in one step');
    await area(it).click();
    await selected().click();
    await it.tool(it.t.answer.more);
    await it.until(() => free(it, 'area').count === 5);
    await it.tool(it.t.answer.box);
    await it.until(() => free(it, 'area').ruling === 'box');
    await it.tool(it.t.question.rulings.seyes);
    await it.tool(it.t.answer.keep);
    await it.until(() => free(it, 'area').ruling === 'seyes' && free(it, 'area').keep === true);
    await it.shot('lines-set');
    await area(it).click();
    await it.page.keyboard.press('-');
    await it.page.keyboard.press('-');
    await it.page.keyboard.press('+');
    await it.until(() => free(it, 'area').count === 4);
    for (let at = 0; at < 3; at++) await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'area').count === 5);
    await area(it).click();
    // Up with its instruction, still chosen; then down again.
    await it.page.keyboard.press('Alt+ArrowUp');
    await it.until(() => kindsOf(it).slice(0, 3).join('/') === 'Montre ton travail/lines/Calcule 1/2 + 3.|Puis relis.');
    await it.page.keyboard.press('Alt+ArrowDown');
    await it.until(() => kindsOf(it).slice(0, 3).join('/') === 'Calcule 1/2 + 3.|Montre ton travail/lines/Puis relis.');
    // Enter writes after it.
    await it.page.keyboard.press('Enter');
    await it.page.keyboard.type('Enfin, ');
    await it.until(() => kindsOf(it)[2] === 'Enfin, Puis relis.');
    await area(it).click();
    await selected().click();
    await it.tool(it.t.answer.remove);
    await it.until(() => !kindsOf(it).includes('lines'));
    await it.page.keyboard.press('Control+z');
    await it.until(() => kindsOf(it).includes('lines'));
  }],
  ['the lower edge of answer lines is pulled for more of them, one drag one step', 'id=sums', async (it) => {
    await area(it).click();
    const grip = area(it).locator('.lines-grip');
    const [box, all] = [await grip.boundingBox(), await area(it).locator('[data-lines]').boundingBox()];
    const x = box.x + box.width / 2; const y = box.y + box.height / 2;
    await it.page.mouse.move(x, y);
    await it.page.mouse.down();
    await it.page.mouse.move(x, y + all.height / 2, { steps: 6 });
    await it.page.mouse.move(x, y + all.height * 0.75, { steps: 6 });
    await it.page.mouse.up();
    await it.until(() => free(it, 'area').count === 7);
    // Still chosen: its keys go on.
    await it.page.keyboard.press('+');
    await it.until(() => free(it, 'area').count === 8);
    await it.page.keyboard.press('Control+z');
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'area').count === 4);
  }],
  ['on a phone, an equation and the answer lines are set from the tools at the foot', 'id=sums', async (it) => {
    await area(it).tap();
    await it.page.waitForTimeout(300);
    await it.shot('phone-lines');
    await it.page.locator('.ne-dock').getByRole('button', { name: it.t.answer.more, exact: true }).first().tap();
    await it.until(() => free(it, 'area').count === 5);
    await it.words('Puis').tap();
    await it.page.locator('.ne-dock .ne-insert').tap();
    await it.page.locator('.ne-dock').getByRole('button', { name: it.t.math.equation, exact: true }).tap();
    await board(it).waitFor();
    await fits(it, 'equation');
    await it.shot('phone-equation');
    await it.page.keyboard.type('2/3');
    await it.dialog.getByRole('button', { name: it.t.math.put, exact: true }).tap();
    await it.until(() => free(it, 'after').paragraphs[0].includes('2/3'));
  }, { width: 412, height: 915, touch: true }],
  ['a question cut is pasted elsewhere, whole, and never lost', 'id=mixed', async (it) => {
    const END = 'À la fin de la première partie';
    const paste = async () => { await it.words(END).click(); await it.page.keyboard.press('End'); await it.page.keyboard.press('Control+v'); };
    const order = () => prompts(it).join('/');
    const [cat, match, sums] = prompts(it);
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+x');
    await it.until(() => order() === [match, sums].join('/'));
    await paste();
    await it.until(() => order() === [match, cat, sums].join('/'));
    assert.equal(it.questions()[1].expected, 'secret-mange');
    assert.notEqual(it.questions()[1].id, 'm-q1');
    // Pasted again: another one. Then each step back, to the paper as it was.
    await it.page.keyboard.press('Control+v');
    await it.until(() => order() === [match, cat, cat, sums].join('/'));
    assert.equal(new Set(it.questions().map((question) => question.id)).size, 4);
    for (let at = 0; at < 3; at++) await it.page.keyboard.press('Control+z');
    await it.until(() => order() === [cat, match, sums].join('/') && it.questions()[0].id === 'm-q1');
    // Copied, then deleted.
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+c');
    await it.page.keyboard.press('Delete');
    await it.until(() => order() === [match, sums].join('/'));
    await paste();
    await it.until(() => order() === [match, cat, sums].join('/'));
  }, { clipboard: true }],
  ['a question copied is pasted as it was then, and an edited copy as it is', 'id=mixed', async (it) => {
    const paste = async () => { await it.words('À la fin de la première partie').click(); await it.page.keyboard.press('End'); await it.page.keyboard.press('Control+v'); };
    const field = { fill: async (words) => { await it.form(); await it.panel.locator('textarea').first().fill(words); } };
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+c');
    await field.fill('Le loup ____ la lune.');
    await it.until(() => prompts(it)[0].startsWith('Le loup'));
    await paste();
    await it.until(() => prompts(it)[2] === 'Le chat ____ la souris.');
    // The copy changed in turn, then copied: its own words.
    await it.choose('Le chat');
    await field.fill('Le renard ____ la poule.');
    await it.until(() => prompts(it)[2].startsWith('Le renard'));
    await it.choose('Le renard');
    await it.page.keyboard.press('Control+c');
    await paste();
    await it.until(() => prompts(it).filter((words) => words === 'Le renard ____ la poule.').length === 2);
  }, { clipboard: true }],
  ['the ribbon’s cut and paste do the same', 'id=mixed', async (it) => {
    await it.choose('Le chat');
    await it.tab(it.t.ribbon.home);
    const tool = (name) => it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name }).first().click();
    await tool(/^Couper/u);
    await it.until(() => prompts(it).length === 2);
    const clip = await it.page.evaluate(() => JSON.stringify(window.clip));
    assert.ok(clip.includes('Le chat ____ la souris.'), 'its words are there for other programs');
    assert.ok(!clip.includes('secret-mange'), 'its answer is not');
    await it.words('À la fin de la première partie').click();
    await it.page.keyboard.press('End');
    await tool(/^Coller/u);
    await it.until(() => prompts(it)[1] === 'Le chat ____ la souris.' && it.questions()[1].expected === 'secret-mange');
    // Wide enough for the clipboard's group to be open.
  }, { width: 1720, clipboard: true, init: () => {
    // This page is not served over https, where a browser lets a button read the clipboard: what was copied, as it gives it.
    window.addEventListener('copy', ({ clipboardData }) => { window.clip = Object.fromEntries([...clipboardData.types].map((type) => [type, clipboardData.getData(type)])); });
    Object.defineProperty(navigator, 'clipboard', { value: { read: async () => [{ types: Object.keys(window.clip), getType: async (type) => new Blob([window.clip[type]], { type }) }] } });
  } }],
  ['a part cut with its questions is pasted whole, and what is selected gives its place', 'id=mixed', async (it) => {
    const titles = () => it.paper().parts.map((part) => part.title).join('/');
    await it.sheet.locator('.ne-extension[data-type="school.part"]').first().click({ position: { x: 4, y: 4 } });
    await it.words('À la fin de la première partie').click({ modifiers: ['Shift'], position: { x: 2, y: 4 } });
    // Not all of it: its title stays.
    await it.page.keyboard.press('Control+x');
    await it.until(() => titles() === 'Première partie/' && it.questions().length === 1);
    await it.page.keyboard.press('Control+z');
    await it.until(() => it.questions().length === 3);
    await it.sheet.locator('.ne-extension[data-type="school.part"]').first().click({ position: { x: 4, y: 4 } });
    const last = it.words('À la fin de la première partie');
    await last.click({ modifiers: ['Shift'], position: { x: (await last.boundingBox()).width - 4, y: 4 } });
    await it.page.keyboard.press('Control+x');
    await it.until(() => it.paper().parts.length === 1 && it.questions().length === 1);
    await it.choose('Pose et effectue');
    await it.page.keyboard.press('ArrowRight');
    await it.page.keyboard.press('Control+v');
    await it.until(() => it.paper().parts.length === 2 && titles() === '/Première partie');
    assert.deepEqual(prompts(it), ['Pose et effectue.', 'Le chat ____ la souris.', 'Relie.']);
    assert.equal(it.questions()[1].expected, 'secret-mange');
    // Everything, then back.
    await it.words('Exercice 1').click();
    for (let at = 0; at < 2; at++) await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Control+x');
    await it.until(() => it.questions().length === 0 && it.paper().parts.length === 0);
    await it.page.keyboard.press('Control+v');
    await it.until(() => it.questions().length === 3 && titles() === '/Première partie');
    // Over a question selected: it goes, said with a way back.
    await it.choose('Relie');
    await it.page.keyboard.press('Control+c');
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+v');
    await it.until(() => prompts(it).filter((words) => words === 'Relie.').length === 2 && !prompts(it).some((words) => words.startsWith('Le chat')));
    await it.page.locator('[data-sonner-toast]').first().waitFor();
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it).some((words) => words.startsWith('Le chat')));
  }, { clipboard: true }],
  ['a question is pasted in another paper, in another tab', 'id=mixed', async (it) => {
    await it.choose('Le chat');
    await it.page.keyboard.press('Control+c');
    const other = await open(app, it.school, 'document&id=twin', { ready: '.ne-sheet .ne-extension', device: it.context });
    const twin = () => it.school.papers.twin.parts[0].questions;
    await other.page.bringToFront();
    await other.page.locator('.ne-sheet .ne-text', { hasText: 'À la fin de la première partie' }).first().click();
    await other.page.keyboard.press('End');
    await other.page.keyboard.press('Control+v');
    // Its ids are the same as the first paper's: the question copied, not the one there.
    await other.saved(() => twin().length === 3 && twin()[2].prompt === 'Le chat ____ la souris.' && twin()[2].expected === 'secret-mange');
    assert.equal(twin()[0].prompt, 'Autre copie');
    await other.page.close();
  }, { clipboard: true }],
  ['an instruction is given points from Accueil, changed and taken away, each one step', 'id=words', async (it) => {
    const points = () => free(it, 'all').layout?.find((item) => item.index === 1)?.points;
    const mark = async (value) => {
      await it.tool(it.t.marks.add);
      const field = it.dialog.getByRole('textbox', { name: it.t.marks.value });
      await field.fill(value);
      await field.press('Enter');
      await it.dialog.waitFor({ state: 'detached' });
    };
    await it.words('Cite deux').getByText('Cite deux').click();
    await mark('2,5');
    await it.until(() => points() === 2.5);
    await it.sheet.locator('[data-note="(2,5p)"]').waitFor();
    // The keyboard is back in the words.
    await it.page.waitForFunction(() => document.activeElement?.closest('.ne-desk'));
    await mark('3');
    await it.until(() => points() === 3);
    await it.page.keyboard.press('Control+z');
    await it.until(() => points() === 2.5);
    await it.tool(it.t.marks.add);
    await it.dialog.getByRole('button', { name: it.t.marks.remove }).click();
    await it.until(() => points() === undefined);
    assert.deepEqual(free(it, 'all').paragraphs, ['Avant', 'Cite deux fruits.', 'Après']);
  }],
  ['points typed in an instruction become its points where they are written, in one step', 'id=words', async (it) => {
    await it.words('Cite deux').getByText('Cite deux').click();
    await it.page.keyboard.press('End');
    await it.page.keyboard.type(' (4 pts)');
    await it.until(() => free(it, 'all').paragraphs[1].endsWith('(4 pts)'));
    await it.tool(it.t.marks.add);
    const field = it.dialog.getByRole('textbox', { name: it.t.marks.value });
    assert.equal(await field.inputValue(), '4');
    await field.press('Enter');
    await it.until(() => free(it, 'all').layout?.find((item) => item.index === 1)?.points === 4);
    assert.deepEqual(free(it, 'all').layout.filter((item) => item.points), [{ index: 1, points: 4, pointsWritten: true }]);
    assert.equal(free(it, 'all').paragraphs[1], 'Cite deux fruits. (4 pts)');
    await it.page.keyboard.press('Control+z');
    await it.until(() => free(it, 'all').paragraphs[1].endsWith('(4 pts)') && !free(it, 'all').layout?.some((item) => item.points));
  }],
  ['the styles Sous-titre and Consigne are the paper’s, one step each', 'id=words', async (it) => {
    const layout = () => free(it, 'all').layout?.find((item) => item.index === 2);
    const run = (look) => free(it, 'all').runs?.some((item) => item[look] && item.start === 24 && item.end === 29);
    await it.words('Après').getByText('Après').click();
    await it.tool(it.t.ribbon.presets.subtitle);
    await it.until(() => layout()?.before === 12 && layout()?.after === 6 && run('bold'));
    await it.tool(it.t.ribbon.presets.instruction);
    await it.until(() => layout()?.before === undefined && layout()?.after === 6 && run('italic') && !run('bold'));
    await it.page.keyboard.press('Control+z');
    await it.until(() => layout()?.before === 12 && run('bold'));
  }, { width: 1720 }],
  ['Accueil puts a question, and the strip prints the pupils’ copy', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.tab(it.t.ribbon.home);
    await it.tool(it.t.toolbar.question);
    await it.dialog.waitFor();
    await it.page.keyboard.press('Escape');
    await it.page.evaluate(() => { window.printed = []; });
    await it.page.locator('.ne-strip').getByRole('button', { name: it.t.preview.print, exact: true }).click();
    await it.page.getByRole('menuitem', { name: it.t.menu.print, exact: true }).click();
    const sent = it.page.waitForFunction(() => window.printed.length > 0);
    await Promise.race([sent, it.dialog.getByRole('button', { name: /imprimer/iu }).last().click().catch(() => {})]);
    await sent;
  }],
  ['the spelling check opens from Révision, and a correction is on the sheet, one step', 'id=kinds', async (it) => {
    await it.words('Un mot').click();
    await it.tab(it.t.ribbon.review);
    await it.tool(it.t.spelling.open);
    await it.dialog.getByRole('button', { name: 'Dernière', exact: true }).click();
    await it.until(() => prompts(it)[1] === 'Dernière question');
    await it.dialog.getByRole('button', { name: it.t.spelling.close, exact: true }).first().click();
    await it.block('Dernière question').waitFor();
    await it.words('Un mot').click();
    await it.page.keyboard.press('Control+z');
    await it.until(() => prompts(it)[1] === 'Deuxième question');
  }, { spelling: (texts) => texts.flatMap(({ text }, index) => (text.startsWith('Deuxième') ? [{ index, offset: 0, length: 8, issue: 'spelling', message: 'Un autre mot', replacements: ['Dernière'] }] : [])) }],
  ['the checks open the question on the paper at what is missing', 'id=kinds', async (it) => {
    await it.text('Première', 'prompt').click();
    await it.page.keyboard.press('Control+a');
    await it.page.keyboard.press('Delete');
    await it.words('Bonjour').click();
    await it.until(() => prompts(it)[0] === '');
    await it.page.locator('.ne-strip').getByRole('button', { name: /vérifier/u }).click();
    await it.page.waitForFunction(() => document.activeElement.matches('[data-block="ask:one"]'));
    await it.page.keyboard.type('Réécrite');
    await it.words('Bonjour').click();
    await it.until(() => prompts(it)[0] === 'Réécrite');
    assert.equal(await it.panel.count(), 0);
  }],
  ['the frame around the pages is chosen on the page’s tab: thick, none or the usual, printed as chosen, undone in one step', 'id=old', async (it) => {
    const frames = (html) => [...new Set([...html.matchAll(/class="exam-page-frame" data-frame="(\w+)"/g)].map(([, name]) => name))];
    const now = () => it.paper().header.page?.frame;
    const print = () => printed(it, () => it.page.keyboard.press('Control+p'));
    const tool = (name) => it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: it.t.page.frameChoices[name], exact: true });
    await it.tab(it.t.ribbon.layout);
    assert.equal(await tool('usual').getAttribute('aria-pressed'), 'true');
    await tool('thick').click();
    await it.until(() => now() === 'thick', 'the thick frame is saved');
    assert.equal(await tool('thick').getAttribute('aria-pressed'), 'true');
    const drawn = await it.page.locator('.exam-page-frame').first().evaluate((node) => { const { borderTopStyle, borderTopLeftRadius } = getComputedStyle(node); return [node.dataset.frame, borderTopStyle, borderTopLeftRadius]; });
    assert.deepEqual(drawn, ['thick', 'solid', '0px']);
    await it.shot('frame-thick');
    assert.deepEqual(frames(await print()), ['thick']);
    await tool('none').click();
    await it.until(() => now() === 'none');
    assert.equal(await it.page.locator('.exam-page-frame').count(), 0);
    assert.deepEqual(frames(await print()), []);
    await it.page.keyboard.press('Control+z');
    await it.until(() => now() === 'thick', 'undone in one step');
    await tool('usual').click();
    await it.until(() => now() === undefined, 'the usual frame is not kept');
    assert.deepEqual(frames(await print()), ['usual']);
  }],
  ['on a phone, the frame around the pages is chosen from the tools at the foot', 'id=old', async (it) => {
    await it.page.locator('.ne-dock select').first().selectOption({ label: it.t.ribbon.layout });
    const thick = it.page.locator('.ne-dock, .ne-drawer').getByRole('button', { name: it.t.page.frameChoices.thick, exact: true });
    if (!await thick.first().isVisible()) await it.page.locator('.ne-more').tap();
    await it.shot('frame-phone');
    await thick.first().tap();
    await it.until(() => it.paper().header.page?.frame === 'thick');
    await fits(it, 'phone frame');
  }, { width: 390, height: 844, touch: true }],
  ['Ctrl+P prints the pupils’ copy alone, the key only from its own entry', 'id=old', async (it) => {
    await it.sheet.locator('[data-block="header"]').first().click();
    const pupil = await printed(it, () => it.page.keyboard.press('Control+p'));
    const key = await printed(it, async () => {
      await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
      await it.page.getByRole('menuitem', { name: it.t.menu.printKey, exact: true }).click();
    });
    for (const copy of [pupil, key]) assert.ok(copy.includes('exam-page-frame'), 'the border is printed');
    for (const secret of BASELINE.old.secrets) { assert.ok(!pupil.includes(secret), secret); assert.ok(key.includes(secret), secret); }
  }],
  ['on a phone, a tap chooses; the form opens from the tools, over the paper', 'id=kinds', async (it) => {
    await it.choose('Première', true);
    await it.page.waitForTimeout(300);
    assert.equal(await it.dialog.count(), 0);
    await it.shot('phone-chosen');
    await it.page.locator('.ne-dock .ne-more').click();
    await it.shot('phone-more');
    await it.page.locator('.najm-editor').getByRole('button', { name: it.t.questionTab.look, exact: true }).last().click();
    await it.page.getByRole('button', { name: it.t.questionTab.all, exact: true }).click();
    await it.dialog.waitFor();
    await it.dialog.locator('textarea').first().fill('Au téléphone');
    await it.until(() => prompts(it)[0] === 'Au téléphone');
    await it.shot('phone-form');
    await fits(it, 'phone');
  }, { width: 412, height: 915, touch: true }],
  ['in Arabic', 'id=bilingual&lang=ar', async (it) => {
    await numberOf(it, it.sheet.locator(ASKED).first());
    await it.chosen();
    await it.shot('arabic-bar');
    await it.form();
    const box = await it.panel.boundingBox();
    assert.ok(box.x < 5, 'the panel is on the left');
    await fits(it, 'arabic');
    await it.shot('arabic');
  }],
  ...['exams', 'assessments'].flatMap((owner) => {
    const suffix = owner === 'assessments' ? '&assessment' : '';
    return [
      [`E11 ${owner} published copy opens, a new edit saves to the same owner, old editor can reopen it`, `id=sums&published${suffix}`, async (it) => {
        await it.page.getByText(it.t.status.paper.published, { exact: false }).first().waitFor();
        const saved = it.page.waitForRequest((request) => request.method() === 'PUT');
        await it.words('Puis relis').click();
        await it.page.keyboard.press('End');
        await it.page.keyboard.type(' Bravo');
        assert.equal(new URL((await saved).url()).pathname, `/api/${owner}/sums/paper`);
        await it.until(() => kindsOf(it).includes('Puis relis. Bravo'));
        await it.page.goto(it.page.url() + '&editor=old');
        await it.field('Bravo').waitFor();
        assert.equal(await it.page.locator('.ne-sheet').count(), 0);
      }],
      [`E11 ${owner} read-only published copy can search and print without writing`, `id=old&published&read${suffix}`, async (it) => {
        const writes = [];
        it.page.on('request', (request) => { if (request.method() !== 'GET') writes.push(request.url()); });
        await it.sheet.locator('.num').first().click();
        assert.equal(await it.panel.count(), 0);
        assert.equal(await it.page.locator('.ne-ribbon').count(), 0);
        assert.equal(await it.sheet.locator('[contenteditable="true"], .ed').count(), 0);
        await it.page.getByRole('button', { name: it.t.find.title, exact: true }).click();
        const bar = await search(it, 'pommes');
        await it.page.keyboard.press('Control+h');
        assert.equal(await bar.locator('input').count(), 1);
        await bar.getByRole('radio').last().click();
        await search(it, 'secret-ancien');
        const pupil = await printed(it, () => it.page.keyboard.press('Control+p'));
        assert.ok(pupil.includes('Samia'));
        for (const secret of BASELINE.old.secrets) assert.ok(!pupil.includes(secret));
        await it.page.keyboard.press('Escape');
        const key = await printed(it, () => it.page.getByRole('button', { name: it.t.menu.printKey, exact: true }).click());
        for (const secret of BASELINE.old.secrets) assert.ok(key.includes(secret));
        assert.deepEqual(writes, []);
      }],
    ];
  }),
  ['E11 a reader can find a single word inside a table cell', 'id=sums&read', async (it) => {
    await it.page.keyboard.press('Control+f');
    await search(it, 'aire');
  }],
  ['E11 phone print produces A4 pupil and key PDFs with separate answers', 'id=old&published&read&assessment', async (it) => {
    for (const key of [false, true]) {
      const name = key ? it.t.menu.printKey : it.t.menu.print;
      const html = await printed(it, () => it.page.getByRole('button', { name, exact: true }).tap());
      const sheet = await it.context.newPage();
      await sheet.route('**/*', (route) => route.abort());
      await sheet.setContent(html);
      await sheet.emulateMedia({ media: 'print' });
      const bytes = await sheet.pdf({ preferCSSPageSize: true, printBackground: true });
      await sheet.close();
      if (process.env.SHOTS) await Bun.write(`${process.env.SHOTS}/phone-${key ? 'key' : 'pupil'}.pdf`, bytes);
      const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
      const pdf = await task.promise;
      let words = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const { width, height } = page.getViewport({ scale: 1 });
        assert.deepEqual([width, height].map((pt) => Math.round(pt * 25.4 / 72)), [210, 297]);
        words += (await page.getTextContent()).items.map((item) => item.str).join('');
      }
      await task.destroy();
      assert.ok(words.includes('Samia') && words.includes('Décris'));
      for (const answer of BASELINE.old.secrets) assert.equal(words.includes(answer), key);
    }
  }, { width: 412, height: 915, touch: true }],
  ...['id=words', 'id=words&assessment'].map((query) => [`F10a one page's saves follow one another, a lost answer and publishing included (${query})`, query, async (it) => {
    const { page, school, t } = it;
    await typeOn(it, ' un');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un');
    // Saved, its answer lost: what is typed next goes over the page's own save.
    school.loseAnswer();
    await page.keyboard.type(' deux');
    await it.until(() => school.lost() === 1);
    await page.waitForTimeout(300);
    await page.keyboard.type(' trois');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un deux trois');
    const publish = async () => {
      await page.locator('.ne-strip').getByRole('button', { name: t.actions.publish, exact: true }).click();
      await it.dialog.getByRole('button', { name: new RegExp(`^(${t.publish.anyway}|${t.publish.confirm.split(' {{')[0]}.*)$`) }).click();
    };
    school.loseAnswer();
    await publish();
    await it.until(() => school.lost() === 2);
    await page.getByText(/Failed to fetch|publication a échoué/).waitFor();
    assert.equal(secondLine(school.published.words), 'Cite deux fruits. un deux trois');
    await page.keyboard.press('Escape');
    await publish();
    await it.dialog.waitFor({ state: 'detached' });
    await typeOn(it, ' quatre');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un deux trois quatre');
    // Published in another tab, its words unchanged: nothing to ask.
    school.saveElsewhere(['words'], (paper) => paper);
    await page.keyboard.type(' cinq');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un deux trois quatre cinq');
    assert.equal(await choice(it).count() + await notSaved(it).count(), 0);
  }]),
  ['F10a two tabs: the second is told, sees the newer copy, keeps its own and takes the newer one', 'id=words', async (it) => {
    const { school, t } = it;
    const two = await openAgain(it, 'id=words', { tab: true });
    await typeOn(it, ' UN');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. UN');
    await typeOn(two, ' DEUX');
    await choice(two).waitFor();
    // Keys still going come to no button.
    await two.page.keyboard.press('Space');
    await two.page.keyboard.press('Enter');
    assert.equal(secondLine(it.paper()), 'Cite deux fruits. UN');
    await two.page.keyboard.press('Escape');
    await choice(two).waitFor({ state: 'detached' });
    await typeOn(two, ' encore');
    await pastAutosave(two);
    assert.equal(secondLine(it.paper()), 'Cite deux fruits. UN');
    await two.page.keyboard.press('Control+s');
    await choice(two).waitFor();
    await pick(two, t.conflict.see);
    await choice(two).locator('[data-newer-copy] .ne-page').getByText('Cite deux fruits. UN').waitFor();
    await two.shot('f10a-two-tabs');
    await pick(two, t.conflict.keep);
    await two.saved(() => school.bank.length === 1);
    assert.equal(secondLine({ freeBlocks: school.bank[0].template.freeBlocks.map((block) => ({ ...block, id: block.paragraphs?.[1] ? 'all' : block.id })) }), 'Cite deux fruits. DEUX encore');
    assert.equal(school.bank[0].shared, false);
    await pick(two, t.conflict.take);
    await two.sheet.getByText('Cite deux fruits. UN').waitFor();
    await two.saved(() => secondLine(it.paper()) === 'Cite deux fruits. UN');
    // The draft is one step back, and saved again when asked for.
    await two.page.getByRole('button', { name: t.undo, exact: true }).last().click();
    await two.saved(() => secondLine(it.paper()) === 'Cite deux fruits. DEUX encore');
    assert.deepEqual(two.errors, []);
  }],
  ['F10a two accounts: replaced knowingly, the first is told in its turn and its text stays', 'id=words&assessment', async (it) => {
    const { t } = it;
    const two = await openAgain(it, 'id=words&assessment&account=y');
    await typeOn(it, ' UN');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. UN');
    await typeOn(two, ' DEUX');
    await choice(two).waitFor();
    await pick(two, t.conflict.replace);
    await two.saved(() => secondLine(it.paper()) === 'Cite deux fruits. DEUX');
    await typeOn(two, ' suite');
    await two.saved(() => secondLine(it.paper()) === 'Cite deux fruits. DEUX suite');
    await typeOn(it, ' fin');
    await choice(it).waitFor();
    await it.sheet.getByText('Cite deux fruits. UN fin').waitFor();
    assert.equal(secondLine(it.paper()), 'Cite deux fruits. DEUX suite');
    await two.close();
  }],
  ['F10a two sections of one Planning exam: another section’s paper is shown by its name, and none is written before the choice', 'id=words', async (it) => {
    const { school, t } = it;
    const theirs = school.papers.twin.parts[0].questions[0].prompt;
    await typeOn(it, ' UN');
    await choice(it).waitFor();
    await choice(it).getByText(t.conflict.sections.replace('{{sections}}', 'B'), { exact: true }).waitFor();
    await pick(it, t.conflict.see);
    await choice(it).locator('[data-newer-copy] .ne-page').getByText(theirs).first().waitFor();
    assert.equal(secondLine(school.papers.words), 'Cite deux fruits.');
    assert.equal(school.papers.twin.parts[0].questions[0].prompt, theirs);
    await pick(it, t.conflict.replace);
    await it.until(() => secondLine(school.papers.words) === 'Cite deux fruits. UN' && school.papers.twin.freeBlocks.some((block) => block.id === 'all'));
    await it.page.keyboard.press('Escape');
    await typeOn(it, ' puis');
    await it.until(() => secondLine(school.papers.twin) === 'Cite deux fruits. UN puis');
  }, { linked: [['words', 'twin']], apart: 'twin' }],
  ['F10a publishing a paper saved elsewhere publishes nothing and shows the newer copy', 'id=words', async (it) => {
    const { page, school, t } = it;
    school.saveElsewhere(['words'], vegetables);
    await page.locator('.ne-strip').getByRole('button', { name: t.actions.publish, exact: true }).click();
    await it.dialog.getByRole('button', { name: new RegExp(`^(${t.publish.anyway}|${t.publish.confirm.split(' {{')[0]}.*)$`) }).click();
    await choice(it).waitFor();
    assert.equal(school.published.words, undefined);
    await pick(it, t.conflict.take);
    await it.sheet.getByText('Cite deux légumes.').waitFor();
  }],
  ['F10a a draft left on a conflict is offered at the next opening, and the builder opens on the paper as it is now', 'id=words', async (it) => {
    const { page, school, t } = it;
    await typeOn(it, ' un');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un');
    const reopen = async () => {
      await page.evaluate(() => window.showBuilder(false));
      await it.sheet.waitFor({ state: 'detached' });
      await page.evaluate(() => window.showBuilder(true));
    };
    // Reopened in the same tab: its own last save, never the reading kept from before it.
    await reopen();
    await it.sheet.getByText('Cite deux fruits. un').waitFor();
    school.saveElsewhere(['words'], vegetables);
    await typeOn(it, ' MIEN');
    await choice(it).waitFor();
    await page.keyboard.press('Escape');
    await reopen();
    await it.sheet.getByText('Cite deux légumes.').waitFor();
    await page.getByText(t.conflict.aside, { exact: true }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: t.conflict.asideTake, exact: true }).click();
    await it.sheet.getByText('Cite deux fruits. un MIEN').waitFor();
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un MIEN');
    await page.reload();
    await it.sheet.getByText('Cite deux fruits. un MIEN').waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.getByText(t.conflict.aside, { exact: true }).count(), 0);
  }],
  ['F10a a paper deleted elsewhere does not come back by itself, and a refresh that fails leaves the page', 'id=words', async (it) => {
    const { page, school, t } = it;
    const gone = page.getByRole('dialog', { name: t.conflict.goneTitle, exact: true });
    school.refuseReads(true);
    await page.evaluate(() => { window.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    await page.waitForTimeout(500);
    await typeOn(it, ' un');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. un');
    school.refuseReads(false);
    school.takeAway('words');
    await page.keyboard.insertText(' deux');
    await gone.waitFor();
    assert.equal(school.papers.words, null);
    await gone.getByRole('button', { name: t.conflict.restore, exact: true }).click();
    await it.saved(() => school.papers.words && secondLine(school.papers.words) === 'Cite deux fruits. un deux');
  }],
  ['F10a the choice fits a phone, in Arabic', 'id=words&lang=ar', async (it) => {
    const { school, t } = it;
    school.saveElsewhere(['words'], vegetables);
    await it.words('Avant').getByText('Cite deux').tap();
    await it.page.keyboard.type('x');
    await choice(it).waitFor();
    await pick(it, t.conflict.see);
    await choice(it).locator('[data-newer-copy] .ne-page').getByText('Cite deux légumes.').waitFor();
    await fits(it, 'conflict');
    // The page itself, not only its box: right to left, it once stood outside it.
    const inside = await it.page.evaluate(() => { const [box, sheet] = ['[data-newer-copy]', '[data-newer-copy] .ne-page'].map((each) => document.querySelector(each).getBoundingClientRect()); return sheet.left >= box.left && sheet.right <= box.right + 1; });
    assert.ok(inside, 'the newer copy is in its box');
    await it.shot('f10a-phone');
    await it.page.keyboard.press('Escape');
    await notSaved(it).waitFor();
    await it.shot('f10a-phone-status');
  }, { width: 390, height: 844, touch: true }],
  ...['id=words', 'id=words&assessment'].map((query) => [`F12a the copy from before an import is restored, and the one it replaced after it (${query})`, query, async (it) => {
    const { page, school, t } = it;
    const kept = () => (school.versions.words ?? []).map(({ reason, paper }) => [reason, secondLine(paper), paper.freeBlocks.length]);
    await it.word('fr.docx', edited('fr'));
    // Typed just before the file goes in, not saved yet: it is in the copy kept all the same.
    await it.submit();
    const alone = papers().words.freeBlocks.length;
    await it.until(() => it.paper().freeBlocks.length > alone);
    assert.deepEqual(kept(), [['import', 'Cite deux fruits.', alone]]);
    await typeOn(it, ' après');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. après');
    assert.equal(kept().length, 1, 'typing keeps nothing by itself');
    const imported = it.paper().freeBlocks.length;
    await history(it);
    const dialog = versionsDialog(it);
    await dialog.locator('.ne-page').getByText('Cite deux fruits.', { exact: true }).waitFor();
    assert.equal(await dialog.locator('li').count(), 1);
    await dialog.getByText(t.versions.reason.import, { exact: true }).waitFor();
    await dialog.getByText('Enseignant Test', { exact: true }).waitFor();
    assert.equal(it.paper().freeBlocks.length, imported, 'looking changes nothing');
    await fits(it, 'versions');
    await it.shot(`f12a-history${query.includes('assessment') ? '-assessment' : ''}`);
    await dialog.getByRole('button', { name: t.versions.restore, exact: true }).click();
    await it.until(() => it.paper().freeBlocks.length === alone && secondLine(it.paper()) === 'Cite deux fruits.');
    await it.sheet.getByText('Cite deux fruits.', { exact: true }).waitFor();
    assert.deepEqual(kept(), [['restore', 'Cite deux fruits. après', imported], ['import', 'Cite deux fruits.', alone]]);
    // And back to the draft it replaced.
    await history(it);
    await dialog.locator('li').filter({ hasText: t.versions.reason.restore }).getByRole('button').click();
    await dialog.locator('.ne-page').getByText('Cite deux fruits. après').first().waitFor();
    await dialog.getByRole('button', { name: t.versions.restore, exact: true }).click();
    await it.until(() => it.paper().freeBlocks.length === imported && secondLine(it.paper()) === 'Cite deux fruits. après');
    // A restoring is one step to undo.
    await page.getByRole('button', { name: t.undo, exact: true }).last().click();
    await it.until(() => it.paper().freeBlocks.length === alone);
    // What is restored prints as it is.
    const copy = await printed(it, () => page.keyboard.press('Control+p'));
    assert.ok(copy.includes('Cite deux fruits.') && !copy.includes('après</span>'), 'the restored copy prints');
  }]),
  ['F12a words typed just before a template are in the copy kept', 'id=words', async (it) => {
    const { page, school, t } = it;
    await typeOn(it, ' avant');
    await page.getByRole('button', { name: t.ribbon.file, exact: true }).click();
    await page.getByRole('menuitem', { name: t.templates.open, exact: true }).click();
    await it.dialog.waitFor();
    // Typed again behind it, as fast as a hand is: the autosave has not left yet.
    school.refuseSaves(true);
    await page.keyboard.press('Escape');
    await typeOn(it, ' et encore');
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: t.ribbon.file, exact: true }).click();
    await page.getByRole('menuitem', { name: t.templates.open, exact: true }).click();
    await it.dialog.getByRole('button', { name: new RegExp(t.templates.blank) }).first().click();
    school.refuseSaves(false);
    await page.keyboard.press('Control+s');
    await it.until(() => (school.versions.words ?? []).some(({ reason }) => reason === 'template'));
    assert.equal(secondLine(school.versions.words.find(({ reason }) => reason === 'template').paper), 'Cite deux fruits. avant et encore');
  }],
  ['F12a Ctrl+S keeps a version; nothing kept says so; a history that cannot be read is not an empty one', 'id=words', async (it) => {
    const { page, school, t } = it;
    const dialog = versionsDialog(it);
    await history(it);
    await dialog.getByText(t.versions.empty, { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await typeOn(it, ' gardé');
    await page.keyboard.press('Control+s');
    await it.until(() => school.versions.words?.[0].reason === 'save');
    assert.equal(secondLine(school.versions.words[0].paper), 'Cite deux fruits. gardé');
    school.refuseReads(true);
    await history(it);
    await dialog.getByText(t.versions.failed, { exact: true }).waitFor();
    assert.equal(await dialog.getByText(t.versions.empty, { exact: true }).count(), 0);
    school.refuseReads(false);
    await dialog.getByRole('button', { name: t.versions.retry, exact: true }).click();
    await dialog.locator('.ne-page').getByText('Cite deux fruits. gardé').waitFor();
  }],
  ...['id=words', 'id=words&assessment'].flatMap((query) => [[`F12a Ctrl+S never keeps another writer’s copy: it is shown, and this page’s own is kept (${query})`, query, async (it) => {
    const { page, school } = it;
    const saved = () => (school.versions.words ?? []).filter(({ reason }) => reason === 'save').map(({ paper }) => secondLine(paper));
    // Saved again as it was, its answer lost: it is this page's own, and is kept.
    await typeOn(it, ' un');
    school.beforeKeeping(() => school.saveElsewhere(['words'], (paper) => paper));
    await page.keyboard.press('Control+s');
    await it.until(() => saved().length === 1);
    assert.deepEqual(saved(), ['Cite deux fruits. un']);
    assert.equal(await choice(it).count(), 0);
    await typeOn(it, ' deux');
    school.beforeKeeping(() => school.saveElsewhere(['words'], vegetables));
    await page.keyboard.press('Control+s');
    await choice(it).waitFor();
    assert.deepEqual(saved(), ['Cite deux fruits. un'], 'the other writer’s copy is not kept as this one’s');
    assert.equal(await page.getByText(it.t.toast.versionFailed, { exact: true }).count(), 0);
    await pick(it, it.t.conflict.take);
    await it.sheet.getByText('Cite deux légumes.').waitFor();
  }], [`F12a a version the server did not keep is said, the words saved all the same, and asked for again (${query})`, query, async (it) => {
    const { page, school, t } = it;
    const warning = page.getByText(t.toast.versionFailed, { exact: true });
    await typeOn(it, ' gardé');
    school.failNext('down');
    await page.keyboard.press('Control+s');
    await warning.waitFor();
    assert.equal(secondLine(it.paper()), 'Cite deux fruits. gardé');
    assert.equal(school.versions.words, undefined);
    await it.shot(`f12a-not-kept${query.includes('assessment') ? '-assessment' : ''}`);
    // Refused once more: still one warning.
    school.failNext('down');
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(400);
    assert.equal(await warning.count(), 1);
    await page.locator('[data-sonner-toast]').filter({ has: warning }).getByRole('button', { name: t.versions.retry, exact: true }).click();
    await it.until(() => school.versions.words?.[0].reason === 'save');
    assert.equal(secondLine(school.versions.words[0].paper), 'Cite deux fruits. gardé');
    await warning.waitFor({ state: 'detached' });
  }]]),
  ['F12a restoring over a newer copy asks first, and one the server refuses is not lost', 'id=words', async (it) => {
    const { page, school, t } = it;
    const dialog = versionsDialog(it);
    const restore = async () => {
      await history(it);
      await dialog.locator('.ne-page').getByText('Cite deux fruits. gardé').waitFor();
      await dialog.getByRole('button', { name: t.versions.restore, exact: true }).click();
    };
    await typeOn(it, ' gardé');
    await page.keyboard.press('Control+s');
    await it.until(() => school.versions.words?.length === 1);
    await typeOn(it, ' puis');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. gardé puis');
    school.refuseSaves(true);
    await restore();
    await page.getByText(t.save.failed, { exact: true }).first().waitFor();
    assert.equal(secondLine(it.paper()), 'Cite deux fruits. gardé puis');
    school.refuseSaves(false);
    await page.keyboard.press('Control+s');
    await it.until(() => secondLine(it.paper()) === 'Cite deux fruits. gardé');
    assert.equal(secondLine(school.versions.words.find(({ reason }) => reason === 'restore').paper), 'Cite deux fruits. gardé puis');
    await it.until(() => school.versions.words.length === 3);
    school.saveElsewhere(['words'], vegetables);
    await restore();
    await choice(it).waitFor();
    assert.equal(secondLine(it.paper()), 'Cite deux légumes.');
  }],
  ['F12a the sections a version is restored for are named', 'id=words', async (it) => {
    const { page, school, t } = it;
    await typeOn(it, ' gardé');
    await page.keyboard.press('Control+s');
    await it.until(() => school.versions.words?.length === 1);
    await history(it);
    await versionsDialog(it).getByText(t.versions.restoreSections.replace('{{sections}}', 'A, B'), { exact: true }).waitFor();
  }, { linked: [['words', 'sums']] }],
  ['F12a the history on a phone, in Arabic: the list, then the version, and back', 'id=words&lang=ar', async (it) => {
    const { page, school, t } = it;
    await it.words('Avant').getByText('Cite deux').tap();
    await page.keyboard.type('x');
    await it.until(() => secondLine(it.paper()).includes('x'));
    school.keepNow('words');
    await history(it);
    const dialog = versionsDialog(it);
    await dialog.locator('li').first().waitFor();
    assert.equal(await dialog.locator('.ne-page').count(), 0);
    await fits(it, 'versions list');
    await it.shot('f12a-phone-list');
    await dialog.locator('li').first().getByRole('button').tap();
    await dialog.locator('.ne-page').first().waitFor();
    await fits(it, 'version');
    await it.shot('f12a-phone-version');
    await dialog.getByRole('button', { name: t.versions.back, exact: true }).tap();
    await dialog.locator('li').first().waitFor();
  }, { width: 390, height: 844, touch: true }],
  ...['id=words', 'id=words&assessment'].map((query) => [`F12b what changed since a version, beside it, and between two of them (${query})`, query, async (it) => {
    const { page, school, t } = it;
    const now = (change) => school.saveElsewhere(['words'], (paper) => { change(paper, paper.freeBlocks.find((block) => block.id === 'all')); return paper; });
    school.keepNow('words');
    now((_, all) => { all.paragraphs[1] = 'Cite cinq fruits.'; });
    school.keepNow('words');
    now((paper, all) => { all.layout = [...(all.layout ?? []).filter(({ index }) => index !== 1), { ...all.layout?.find(({ index }) => index === 1), index: 1, points: 7 }].sort((a, b) => a.index - b.index); paper.freeBlocks.push({ id: 'new-pic', kind: 'image', partId: null, beforeQuestionId: null, src: PIXEL, width: 20, ratio: 1, align: 'center' }); });
    await page.reload();
    await it.sheet.getByText('Cite cinq fruits.').first().waitFor();
    const before = JSON.stringify(it.paper());
    await history(it);
    const dialog = versionsDialog(it);
    const panel = dialog.locator('[data-paper-changes]');
    const told = async () => (await panel.locator('[data-change]').evaluateAll((all) => all.map((each) => each.dataset.change))).sort();
    const until = async (want) => { for (let k = 0; k < 80 && JSON.stringify(await told()) !== JSON.stringify([...want].sort()); k++) await page.waitForTimeout(100); assert.deepEqual(await told(), [...want].sort()); };
    // The last version, against the paper as it is now.
    await until(['total', 'points', 'pictureAdded']);
    assert.equal(await panel.locator('[data-change=pictureAdded] img').getAttribute('src'), PIXEL);
    // The first: the words too, struck through and marked.
    await dialog.locator('li').last().getByRole('button').click();
    await until(['textChanged', 'total', 'points', 'pictureAdded']);
    assert.deepEqual([(await panel.locator('[data-change=textChanged] del').allInnerTexts()).join('|'), (await panel.locator('[data-change=textChanged] ins').allInnerTexts()).join('|')], ['deux', 'cinq']);
    await fits(it, 'changes');
    await it.shot(`f12b-changes${query.includes('assessment') ? '-assessment' : ''}`);
    // Against the other version: its words alone, and the same the other way round.
    const choose = async (words) => { await panel.getByRole('combobox').click(); await page.getByRole('option').filter({ hasText: words }).first().click(); };
    await choose(t.versions.reason.save);
    await until(['textChanged']);
    await dialog.locator('li').first().getByRole('button').click();
    await until(['total', 'points', 'pictureAdded']);
    await choose(t.versions.reason.save);
    await until(['textChanged']);
    assert.equal(await panel.locator('del').first().innerText(), 'deux', 'read from the older copy to the newer');
    assert.equal(JSON.stringify(it.paper()), before, 'comparing changes nothing');
  }]),
  ['F12b what is typed and not saved yet is compared; the same copy says so', 'id=words', async (it) => {
    const { page, school, t } = it;
    school.keepNow('words');
    await history(it);
    const panel = versionsDialog(it).locator('[data-paper-changes]');
    await panel.getByText(t.changes.none, { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    school.refuseSaves(true);
    await typeOn(it, ' vite');
    await history(it);
    await panel.locator('[data-change=textChanged] ins').getByText('vite').waitFor();
    school.refuseSaves(false);
  }],
  ['F12b a version that cannot be read is said, and asked for again', 'id=words', async (it) => {
    const { school, t, page } = it;
    school.keepNow('words');
    school.keepNow('words');
    await history(it);
    const panel = versionsDialog(it).locator('[data-paper-changes]');
    await panel.getByText(t.changes.none, { exact: true }).waitFor();
    school.refuseReads(true);
    await panel.getByRole('combobox').click();
    await page.getByRole('option').nth(1).click();
    await panel.getByText(t.changes.failed, { exact: true }).waitFor({ timeout: 30_000 });
    school.refuseReads(false);
    await panel.getByRole('button', { name: t.versions.retry, exact: true }).click();
    await panel.getByText(t.changes.none, { exact: true }).waitFor();
  }],
  ['F12b an exam renamed and out of other marks since, and between two versions', 'id=words', async (it) => {
    const { page, school, t } = it;
    school.changeExam('words', { title: 'Premier essai', totalMarks: 10 });
    school.keepNow('words');
    school.changeExam('words', { title: 'Second essai', totalMarks: 20 });
    school.keepNow('words');
    await page.reload();
    await it.sheet.getByText('Cite deux fruits.').first().waitFor();
    await history(it);
    const dialog = versionsDialog(it);
    const panel = dialog.locator('[data-paper-changes]');
    await panel.getByText(t.changes.none, { exact: true }).waitFor();
    const renamed = async () => {
      await panel.locator('[data-change=header]').waitFor();
      assert.deepEqual((await panel.locator('[data-change]').evaluateAll((all) => all.map((each) => each.dataset.change))).sort(), ['header', 'scoring']);
      assert.deepEqual([await panel.locator('[data-change=scoring] del').innerText(), await panel.locator('[data-change=scoring] ins').innerText()], ['10', '20']);
      assert.match(await panel.locator('[data-change=header] del').innerText(), /Premier essai/u);
      assert.match(await panel.locator('[data-change=header] ins').innerText(), /Second essai/u);
    };
    await dialog.locator('li').last().getByRole('button').click();
    await renamed();
    await panel.getByRole('combobox').click();
    await page.getByRole('option').nth(1).click();
    await renamed();
  }],
  ['F12b another picture is the right answer, shown', 'id=words', async (it) => {
    const { page, school } = it;
    const other = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="8"/></svg>').toString('base64')}`;
    const asked = (correctChoiceId) => school.saveElsewhere(['words'], (paper) => {
      paper.parts[0].questions = [...paper.parts[0].questions.filter(({ id }) => id !== 'pics'), q('pics', 'mcq', 'Coche la bonne image', { choices: [{ id: 'c1', text: '', picture: PIXEL }, { id: 'c2', text: '', picture: other }], correctChoiceId })];
      return paper;
    });
    asked('c1');
    school.keepNow('words');
    asked('c2');
    await page.reload();
    await it.sheet.getByText('Coche la bonne image').first().waitFor();
    await history(it);
    const answer = versionsDialog(it).locator('[data-paper-changes] [data-change=answer]');
    await answer.waitFor();
    assert.deepEqual([await answer.locator('del img').getAttribute('src'), await answer.locator('ins img').getAttribute('src')], [PIXEL, other]);
    await it.shot('f12b-picture-answer');
  }],
  ['F12b a version that cannot be read on a phone is said in Modifications, and asked for again', 'id=words', async (it) => {
    const { school, t } = it;
    school.keepNow('words');
    await history(it);
    const dialog = versionsDialog(it);
    await dialog.locator('li').first().waitFor();
    school.refuseReads(true);
    await dialog.locator('li').first().getByRole('button').tap();
    await dialog.getByText(t.changes.title, { exact: true }).tap();
    const panel = dialog.locator('[data-paper-changes]');
    await panel.getByText(t.versions.previewFailed, { exact: true }).waitFor({ timeout: 30_000 });
    school.refuseReads(false);
    await panel.getByRole('button', { name: t.versions.retry, exact: true }).tap();
    await panel.getByText(t.changes.none, { exact: true }).waitFor();
  }, { width: 390, height: 844, touch: true }],
  ['F12b the changes on a phone, in Arabic, in the preview’s place', 'id=words&lang=ar', async (it) => {
    const { page, school, t } = it;
    school.keepNow('words');
    await it.words('Avant').getByText('Cite deux').tap();
    await page.keyboard.type('x');
    await it.until(() => secondLine(it.paper()).includes('x'));
    await history(it);
    const dialog = versionsDialog(it);
    await dialog.locator('li').first().getByRole('button').tap();
    await dialog.locator('.ne-page').first().waitFor();
    assert.equal(await dialog.locator('[data-paper-changes]').count(), 0);
    await dialog.getByText(`${t.changes.title} (1)`, { exact: true }).tap();
    await dialog.locator('[data-change=textChanged]').waitFor();
    assert.equal(await dialog.locator('.ne-page').count(), 0);
    await fits(it, 'changes on a phone');
    await it.shot('f12b-phone');
    await dialog.getByText(t.changes.look, { exact: true }).tap();
    await dialog.locator('.ne-page').first().waitFor();
  }, { width: 390, height: 844, touch: true }],
  ['F12a who only reads a paper has no history of it', 'id=words&read', async (it) => {
    await it.page.locator('.ne-sheet').waitFor();
    const file = it.page.getByRole('button', { name: it.t.ribbon.file, exact: true });
    if (await file.count()) await file.click();
    assert.equal(await it.page.getByRole('menuitem', { name: it.t.versions.title, exact: true }).count(), 0);
  }],
];

/** Fichier › Historique des versions. */
async function history(it) {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  await it.page.getByRole('menuitem', { name: it.t.versions.title, exact: true }).click();
  await versionsDialog(it).waitFor();
}
const versionsDialog = (it) => it.page.getByRole('dialog', { name: it.t.versions.title, exact: true });

/** The same papers opened a second time: another tab of the same browser (`tab`), or another account's computer. */
async function openAgain(it, query, { tab = false } = {}) {
  const other = await open(app, it.school, `document&${query}`, { ready: '.ne-sheet .ne-extension', ...(tab && { device: it.context }) });
  return Object.assign(other, { sheet: other.page.locator('.ne-sheet') });
}
/** Words written at the end of the free writing's second paragraph, whatever it says: all at once, as the choice may open between two slow keys and take the rest. */
async function typeOn(it, words) {
  await it.page.bringToFront();
  await it.page.locator('.ne-sheet').getByText('Cite deux').first().click();
  await it.page.keyboard.press('End');
  await it.page.keyboard.insertText(words);
}
/** Another page's change to the words both have. */
const vegetables = (paper) => { Object.assign(paper.freeBlocks[0], { paragraphs: ['Avant', 'Cite deux légumes.', 'Après'], runs: [] }); return paper; };
const secondLine = (paper) => paper.freeBlocks.find((block) => block.id === 'all').paragraphs[1];
const choice = (it) => it.page.getByRole('dialog', { name: it.t.conflict.title, exact: true });
const pick = (it, name) => choice(it).getByRole('button', { name, exact: true }).click();
const notSaved = (it) => it.page.getByRole('button', { name: it.t.save.conflict, exact: true });
/** Longer than any wait of the autosave's. */
const pastAutosave = (it) => it.page.waitForTimeout(3600);

/** A file imported at the end of a paper on both sheets: the same paper, and all its words on najm-editor's. */
async function sameWord(it, language, id) {
  const { width, height } = it.page.viewportSize();
  const school = server({ papers: papers() });
  const own = await open(app, school, `id=${id}&lang=${language}`, { width, height, touch: width < 600 });
  await own.page.getByRole('button', { name: own.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([own.page.waitForEvent('filechooser'), own.page.getByRole('menuitem').first().click()]);
  await chooser.setFiles({ name: 'a.docx', mimeType: DOCX, buffer: edited(language) });
  await own.dialog.getByRole('button', { name: new RegExp(`^(${own.t.word.submit}|${own.t.word.submitSimplified})`) }).click();
  await own.saved(() => school.papers[id].freeBlocks.length >= 7);
  await own.close();
  await it.word(`${language}.docx`, edited(language));
  await it.submit();
  await it.until(() => it.paper().freeBlocks.length >= 7);
  assert.deepEqual(read(it.paper()), read(school.papers[id]));
  const kinds = it.paper().freeBlocks.map((block) => block.kind);
  const drawn = await it.sheet.evaluate((sheet) => ({ tables: sheet.querySelectorAll('.ne-table').length, pictures: sheet.querySelectorAll('.ne-frame img, .ne-image img').length, words: sheet.textContent }));
  assert.equal(drawn.tables, kinds.filter((kind) => kind === 'table').length);
  for (const block of it.paper().freeBlocks) for (const cell of (block.rows ?? []).flat()) for (const word of cell.match(/\p{L}{3,}/gu) ?? []) assert.ok(drawn.words.includes(word), word);
}

const wanted = process.argv.slice(2).join(' ').toLowerCase();
const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number);
// The checks that use the clipboard stay together, in the first part.
const asked = (name) => wanted.split('|').some((words) => name.toLowerCase().includes(words));
const queue = CHECKS.filter(([name, , , options], index) => asked(name) && (options?.clipboard ? part === 1 : index % parts === part - 1));
if (!CHECKS.some(([name]) => asked(name))) { console.log(`FAIL  no check is named « ${wanted} »`); await browser.close(); process.exit(1); }
let failed = 0;
const init = () => { if (window !== window.top) window.print = () => { (window.top.printed ??= []).push('<!doctype html>' + document.documentElement.outerHTML); window.dispatchEvent(new Event('afterprint')); }; };
// One browser has one clipboard: the checks that use it go one after the other.
let turn = Promise.resolve();
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let check = queue.shift(); check; check = queue.shift()) {
    const [name, query, body, options] = check;
    let it;
    let free = () => {};
    if (options?.clipboard) { const before = turn; turn = new Promise((resolve) => { free = resolve; }); await before; }
    try {
      it = await start(query, { init, ...options });
      await body(it);
      await it.close();
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n${error.stack ?? error}\n${it?.errors.join('\n') ?? ''}`);
      if (it) await it.shot(`FAIL-${name.replace(/\W+/gu, '-')}`).catch(() => {});
    }
    free();
  }
}));
await browser.close();
console.log(failed ? `${failed} failed` : 'passed');
process.exit(failed ? 1 : 0);
