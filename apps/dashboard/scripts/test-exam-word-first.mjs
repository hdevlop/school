// Run with bun apps/dashboard/scripts/test-exam-word-first.mjs [words of a check's name]
// A Word file opened as Word opens one: Fichier › Ouvrir or dropped on the paper, and it is there to write in, with no
// window, no AI and no question asked. What was done is told over the paper; the file's own header comes back from there
// or from Options; earlier work is kept and one click away. Invented files only. SHOTS=<folder>: the screens.
import assert from 'node:assert/strict';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { browser, build, editorStyles, fits, gap, header, open, paperOf, question, server, styles } from './exam-builder-page.mjs';

const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const r = (text, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (text, { bold = false, rtl = false } = {}) => `<w:p>${rtl ? '<w:pPr><w:bidi/></w:pPr>' : ''}${text ? r(text, `${bold ? '<w:b/>' : ''}${rtl ? '<w:rtl/>' : ''}`) : ''}</w:p>`;
const tbl = (rows, { rtl = false } = {}) => `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : ''}<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="4" w:color="000000"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${rows[0].map(() => '<w:gridCol w:w="4500"/>').join('')}</w:tblGrid>${rows.map((cells) => `<w:tr>${cells.map((cell) => `<w:tc>${p(cell, { rtl })}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
const docx = (...body) => Buffer.from(zipSync({ 'word/document.xml': strToU8(`<w:document ${W}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`) }));

/** A file with a small picture, `PICTURE`, in its writing. */
const PICTURE = '<w:r><w:drawing><wp:inline><wp:extent cx="900000" cy="900000"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="900000" cy="900000"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
const SQUARE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC', 'base64');
const pictured = (...body) => Buffer.from(zipSync({
  'word/document.xml': strToU8(`<w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`),
  'word/_rels/document.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>'),
  'word/media/image1.png': new Uint8Array(SQUARE),
}));

/** Writing with that picture, in the header Word repeats over its pages; then the exam. */
const running = (heading, ...body) => {
  const parts = unzipSync(pictured(heading));
  const open = strFromU8(parts['word/document.xml']);
  const space = open.slice(open.indexOf(' '), open.indexOf('>'));
  return Buffer.from(zipSync({
    'word/document.xml': strToU8(`<w:document${space}><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="rId9"/><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`),
    'word/_rels/document.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>'),
    'word/header1.xml': strToU8(`<w:hdr${space}>${heading}</w:hdr>`),
    'word/_rels/header1.xml.rels': parts['word/_rels/document.xml.rels'],
    'word/media/image1.png': parts['word/media/image1.png'],
  }));
};

const TOP = tbl([['Groupe scolaire Les Oliviers', 'Année scolaire : 2026/2027'], ['Nom et prénom : ……………', 'Classe : CE2']]);
const EXERCISES = [p('Exercice 1 : Calcule', { bold: true }), p('12 + 5 = ……'), tbl([['5 + 3', '8 - 2'], ['……', '……']]), p('Exercice 2 : Écris une phrase.', { bold: true }), p('…………………………')];
const FILE = docx(TOP, p('Contrôle de mathématiques', { bold: true }), ...EXERCISES);
const ARABIC = docx(tbl([['مجموعة مدارس الزيتون', 'السنة الدراسية : 2026/2027'], ['الاسم : ……………', 'المستوى : الثالث']], { rtl: true }), p('التمرين الأول : احسب', { rtl: true, bold: true }), p('اكتب جملة عن المدرسة.', { rtl: true }));
const KEY = docx(TOP, p('CORRIGÉ', { bold: true }), ...EXERCISES);

const blank = (language = 'fr') => paperOf({ header: { ...header(20), kind: 'continuous', numbering: undefined } }, 20, language);
const mine = () => paperOf({ freeBlocks: [{ id: 'own', kind: 'text', ...gap, paragraphs: ['Mon texte à moi.'] }], parts: [{ id: 'part', title: 'Partie', planned: 0, questions: [question] }] });
const start = (app, school, { id = 'to', lang = 'fr', more = '', ...options } = {}) => open(app, school, `document&id=${id}&lang=${lang}${more}`, { ready: '.ne-sheet', ...options });
const words = (paper) => (paper.freeBlocks ?? []).flatMap((block) => block.paragraphs ?? block.rows?.flat() ?? []).join('\n').replaceAll(' ', ' ');
const aside = (paper) => (paper.wordHeader ?? []).flatMap((block) => block.paragraphs ?? block.rows?.flat() ?? []).join('\n');
const notice = (it) => it.page.locator('[data-word-opened]');
const act = (it, key) => notice(it).getByRole('button', { name: it.t.word.opened[key], exact: true });
const sheet = (it) => it.page.locator('.ne-sheet').first();
const fileMenu = async (it, entry) => {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  await it.page.getByRole('menuitem', { name: new RegExp(`^${entry}`) }).click();
};
async function choose(it, buffer = FILE, name = 'controle.docx') {
  await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
  const [chooser] = await Promise.all([it.page.waitForEvent('filechooser'), it.page.getByRole('menuitem', { name: new RegExp(`^${it.t.word.menu}`) }).click()]);
  await chooser.setFiles({ name, mimeType: TYPE, buffer });
}
/** A file held over the paper, then let go on it. */
const drag = (it, name, type, bytes, drop = true) => it.page.evaluate(({ name, type, bytes, drop }) => {
  const data = new DataTransfer();
  data.items.add(new File([new Uint8Array(bytes)], name, { type }));
  const over = document.querySelector('.ne-sheet');
  const send = (kind) => over.dispatchEvent(new DragEvent(kind, { dataTransfer: data, bubbles: true, cancelable: true }));
  const taken = !send('dragover');
  if (drop) send('drop');
  return taken;
}, { name, type, bytes: [...bytes], drop });
const none = async (it, what) => assert.equal(await it.dialog.count(), 0, `${what}: a window is open`);

/** The notice has its line over the paper: one line where there is room for it, and nothing of the page under it. */
async function apart(it, lines = 1) {
  const [line, desk] = await it.page.evaluate(() => ['[data-word-opened]', '.ne-desk'].map((each) => { const { top, bottom, height } = document.querySelector(each).getBoundingClientRect(); return { top, bottom, height }; }));
  assert.ok(line.bottom <= desk.top + 1, `the notice ends at ${line.bottom}, the paper begins at ${desk.top}`);
  assert.ok(line.height <= 16 + lines * 24, `the notice is ${line.height} high`);
}

const checks = {
  'an instruction that speaks of a name stays on the paper': async (app) => {
    for (const [lang, line, next] of [['fr', 'Souligne le nom : le chat dort.', '2) Souligne le verbe.'], ['ar', 'استخرج الاسم : ذهب أحمد إلى المدرسة.', '2) رتب الكلمات.']]) {
      const school = server({ papers: { to: blank(lang) } });
      const it = await start(app, school, { lang });
      await choose(it, docx(p(line, { rtl: lang === 'ar' }), p(next, { rtl: lang === 'ar' })));
      await notice(it).waitFor();
      await it.saved(() => words(school.papers.to).startsWith(line));
      assert.equal(aside(school.papers.to), '');
      assert.ok((await sheet(it).innerText()).includes(line));
      await it.shot(`word-first-instruction-${lang}`);
      await it.close();
    }
  },
  'the school’s name over the fields goes with them': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it, docx(p('École Al Amal'), p('Nom : ………………    Classe : CE6'), p('Exercice 1 : Calcule 3 × 4.')));
    await act(it, 'restore').waitFor();
    await it.saved(() => words(school.papers.to) === 'Exercice 1 : Calcule 3 × 4.' && aside(school.papers.to).includes('École Al Amal'));
    await act(it, 'restore').click();
    await it.saved(() => words(school.papers.to).startsWith('École Al Amal') && school.papers.to.header.showLetterhead === false);
    await it.close();
  },
  'nothing of the work before comes back with a reading text': async (app) => {
    const before = mine();
    before.text = { none: false, title: 'Le loup', body: 'Ce passage appartient au travail précédent.' };
    const school = server({ papers: { to: before } });
    const it = await start(app, school);
    await choose(it);
    await act(it, 'back').waitFor();
    await it.saved(() => words(school.papers.to).includes('Exercice 1'));
    assert.deepEqual(school.papers.to.text, { none: true, title: '', body: '' });
    await it.page.reload();
    await sheet(it).waitFor();
    await it.page.locator('.ne-ribbon').getByRole('tab', { name: it.t.ribbon.insert, exact: true }).click();
    await it.page.locator('.ne-ribbon .ne-panel').getByRole('button', { name: it.t.toolbar.addText, exact: true }).click();
    await it.saved(() => school.papers.to.text.none === false);
    assert.ok(!JSON.stringify(school.papers.to).includes('travail précédent') && !(await sheet(it).innerText()).includes('travail précédent'));
    await it.close();
  },
  'a file opens at once, and is written in': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it);
    await notice(it).waitFor();
    await none(it, 'after opening');
    await it.saved(() => words(school.papers.to).includes('Exercice 1'));
    const saved = () => school.papers.to;
    assert.deepEqual(saved().parts, []);
    assert.ok(aside(saved()).includes('Groupe scolaire Les Oliviers') && !words(saved()).includes('Groupe scolaire'));
    const said = await notice(it).innerText();
    assert.ok(said.includes(it.t.word.opened.done) && said.includes(it.t.word.opened.school), said);
    assert.equal(await act(it, 'back').count(), 0);
    // The school's own header is on the sheet, the file's is not.
    const shown = await sheet(it).innerText();
    assert.ok(shown.includes('École Test') && !shown.includes('Les Oliviers'), shown.slice(0, 200));
    await fits(it, 'the notice');
    await apart(it);
    await it.shot('word-first-opened');
    // Written in at once: the caret waits before its first words.
    await it.page.keyboard.type('Bonjour. ');
    await it.saved(() => /Bonjour\. (Contrôle|Exercice)/.test(words(saved())));
    await it.close();
  },
  'the original header comes back, also after a reload, and leaves again': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it);
    await act(it, 'restore').click();
    await it.saved(() => words(school.papers.to).includes('Les Oliviers'));
    assert.equal(school.papers.to.header.showLetterhead, false);
    assert.equal(await notice(it).count(), 0);
    await it.shot('word-first-restored');
    await it.page.keyboard.press('Control+z');
    await it.saved(() => !words(school.papers.to).includes('Les Oliviers') && aside(school.papers.to).includes('Les Oliviers'));
    await it.page.reload();
    await sheet(it).waitFor();
    assert.equal(await notice(it).count(), 0);
    await fileMenu(it, it.t.file.options);
    await it.dialog.locator('[data-word-header-lines]').waitFor();
    await fits(it, 'the options');
    await it.shot('word-first-options');
    await it.dialog.getByRole('button', { name: it.t.word.opened.restore, exact: true }).click();
    await it.saved(() => words(school.papers.to).includes('Les Oliviers') && !school.papers.to.wordHeader);
    await fileMenu(it, it.t.file.options);
    await it.dialog.getByRole('button', { name: it.t.file.useSchoolHeader, exact: true }).click();
    await it.saved(() => !words(school.papers.to).includes('Les Oliviers') && aside(school.papers.to).includes('Les Oliviers') && school.papers.to.header.showLetterhead !== false);
    await it.close();
  },
  'work already there is kept, and one click away': async (app) => {
    const school = server({ papers: { to: mine() } });
    const it = await start(app, school);
    await choose(it);
    await act(it, 'back').waitFor();
    await none(it, 'over work');
    await it.saved(() => words(school.papers.to).includes('Exercice 1'));
    assert.ok(!words(school.papers.to).includes('Mon texte') && !school.papers.to.parts.length);
    assert.equal(school.versions.to[0].reason, 'import');
    assert.ok(words(school.versions.to[0].paper).includes('Mon texte à moi.'));
    await apart(it);
    await it.shot('word-first-replaced');
    await act(it, 'back').click();
    await it.saved(() => words(school.papers.to).includes('Mon texte à moi.') && school.papers.to.parts.length === 1);
    assert.equal(await notice(it).count(), 0);
    // And the file is an undo away in its turn; then both undone, nothing is left to tell.
    await it.page.keyboard.press('Control+z');
    await it.saved(() => words(school.papers.to).includes('Exercice 1'));
    await it.page.keyboard.press('Control+z');
    await it.saved(() => words(school.papers.to).includes('Mon texte à moi.'));
    assert.equal(await notice(it).count(), 0);
    await it.close();
  },
  'undone, its notice goes with it': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it);
    await notice(it).waitFor();
    await it.page.keyboard.press('Control+z');
    await notice(it).waitFor({ state: 'detached' });
    await it.saved(() => !words(school.papers.to) && !school.papers.to.wordHeader);
    // Written in since, the paper has nothing of the file, and nothing says it has.
    await sheet(it).click({ position: { x: 300, y: 500 } });
    await it.page.keyboard.type('Ma phrase.');
    await it.saved(() => words(school.papers.to).includes('Ma phrase.'));
    assert.equal(await notice(it).count(), 0);
    await it.shot('word-first-undone');
    await it.close();
  },
  'done again after an undo, a correction warns again': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it, KEY, 'controle corrigé.docx');
    await notice(it).waitFor();
    await it.page.keyboard.press('Control+z');
    await notice(it).waitFor({ state: 'detached' });
    await it.page.keyboard.press('Control+y');
    await notice(it).getByRole('alert').waitFor();
    await it.close();
  },
  'the notice leaves by itself, never while it is read': async (app) => {
    const it = await start(app, server({ papers: { to: blank() } }));
    await it.page.clock.install();
    await choose(it);
    await notice(it).waitFor();
    await act(it, 'restore').focus();
    await it.page.clock.runFor(60_000);
    assert.equal(await notice(it).count(), 1);
    await sheet(it).click({ position: { x: 300, y: 500 } });
    await it.page.clock.runFor(13_000);
    await notice(it).waitFor({ state: 'detached' });
    await it.close();
  },
  'a correction opens, and says it is one until it is closed': async (app) => {
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await it.page.clock.install();
    await choose(it, KEY, 'controle corrigé.docx');
    await notice(it).getByRole('alert').filter({ hasText: it.t.word.opened.correction }).waitFor();
    await none(it, 'a correction');
    await it.page.clock.runFor(120_000);
    assert.equal(await notice(it).count(), 1);
    await it.saved(() => /corrig/i.test(words(school.papers.to)));
    await apart(it);
    await it.shot('word-first-correction');
    await notice(it).getByRole('button', { name: it.t.export.close, exact: true }).click();
    assert.equal(await notice(it).count(), 0);
    await it.close();
  },
  'one header on the paper, whatever the file’s own is': async (app) => {
    for (const file of [docx(tbl([['Classe : CE2']]), ...EXERCISES), docx(p('Contrôle de mathématiques', { bold: true }), p('Nom : ……………… Classe : ……'), ...EXERCISES)]) {
      const school = server({ papers: { to: blank() } });
      const it = await start(app, school);
      await choose(it, file);
      await act(it, 'restore').waitFor();
      await it.saved(() => words(school.papers.to).startsWith('Exercice 1') && aside(school.papers.to).includes('Classe'));
      await it.shot('word-first-one-header');
      await act(it, 'restore').click();
      await it.saved(() => words(school.papers.to).includes('Classe : ') && school.papers.to.header.showLetterhead === false);
      await it.close();
    }
    // What its table asks the pupils stays on their copy, asked once.
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it, docx(tbl([['Nom : ……………', 'Classe : CE2'], ['Réponds sur la feuille.', 'Note : …… / 20']]), ...EXERCISES));
    await act(it, 'restore').waitFor();
    await it.saved(() => words(school.papers.to).startsWith('Réponds sur la feuille.\nExercice 1'));
    await act(it, 'restore').click();
    await it.saved(() => words(school.papers.to).includes('Nom : ') && words(school.papers.to).split('Réponds sur la feuille.').length === 2);
    await it.close();
  },
  'no question leaves with the header, in its table or right under it': async (app) => {
    const fields = ['Nom : …………', 'Classe : CE6'];
    for (const [name, file, pupils, gone] of [
      ['sums', docx(tbl([fields, ['1) 20 + 5 = ……', '2) 7 × 4 = ……']]), p('3) Écris les deux résultats en lettres.')), ['1) 20 + 5 = ……', '2) 7 × 4 = ……', '3) Écris les deux résultats en lettres.'], 'Classe : CE6'],
      ['ages', docx(tbl([['Nom', 'Âge'], ['Ali', '11'], ['Sara', '12']]), p('Qui est le plus âgé ? Justifie ta réponse.')), ['Nom', 'Âge', 'Ali', '11', 'Sara', '12', 'Qui est le plus âgé ? Justifie ta réponse.'], null],
      ['calcule', docx(tbl([fields, ['1) Calcule :', '245 + 17 = …………']]), p('2) Décompose le résultat.')), ['1) Calcule :', '245 + 17 = …………', '2) Décompose le résultat.'], 'Classe : CE6'],
      ['top', docx(p('École Al Amal'), p('Nom : ……… Classe : CE6'), p('Mathématiques'), p('3 + 4 = ……'), p('2) Calcule 7 × 8.')), ['3 + 4 = ……', '2) Calcule 7 × 8.'], 'École Al Amal'],
    ]) {
      const school = server({ papers: { to: blank() } });
      const it = await start(app, school);
      await choose(it, file);
      await it.saved(() => words(school.papers.to) === pupils.join('\n') && school.papers.to.header.showLetterhead !== false);
      const shown = (await sheet(it).innerText()).replace(/\s+/gu, ' ');
      for (const line of pupils) assert.ok(shown.includes(line), `${name}: « ${line} » is not on the sheet`);
      await it.shot(`word-first-kept-${name}`);
      if (gone) {
        assert.ok(aside(school.papers.to).includes(gone));
        await act(it, 'restore').click();
        await it.saved(() => words(school.papers.to).includes(gone) && words(school.papers.to).endsWith(pupils.join('\n')) && school.papers.to.header.showLetterhead === false);
      } else assert.equal(aside(school.papers.to), '');
      await it.close();
    }
  },
  'nothing of the exam’s goes from one header to the other: a figure, years, pupils, words to sort': async (app) => {
    const fields = ['Nom : …………', 'Classe : CE6'];
    const figure = tbl([fields, ['Observe la figure.', 'Note : …… / 20']]).replace('Observe la figure.</w:t></w:r>', (words) => `${words}${PICTURE}`);
    for (const [name, lang, file, pupils, gone] of [
      ['figure', 'fr', pictured(figure, p('Combien de triangles vois-tu ?')), ['Observe la figure.', 'Combien de triangles vois-tu ?'], 'Note : …… / 20'],
      ['years', 'fr', docx(p('École Al Amal'), p('Nom : ……… Classe : CE6'), p('Histoire'), p('1944 : ………………'), p('1956 : ………………'), p('Quel événement correspond à chaque année ?')), ['1944 : ………………', '1956 : ………………', 'Quel événement correspond à chaque année ?'], 'Histoire'],
      ['years-ar', 'ar', docx(...['الاسم : …… القسم : ……', 'التاريخ', '1944 : ……………', '1956 : ……………', 'ما الحدث المرتبط بكل سنة ؟'].map((line) => p(line, { rtl: true }))), ['1944 : ……………', '1956 : ……………', 'ما الحدث المرتبط بكل سنة ؟'], 'التاريخ'],
      ['pupils', 'fr', docx(tbl([['Nom : Ali', 'Classe : CE6'], ['Nom : Sara', 'Classe : CE5']]), p('Qui est en CE5 ?')), ['Nom : Ali', 'Classe : CE6', 'Nom : Sara', 'Classe : CE5', 'Qui est en CE5 ?'], null],
      ['lesson', 'fr', docx(p('École Al Amal'), p('Nom : …… Classe : CE6'), p('Classe : chat, lion, table'), p('Écris les animaux dans la première colonne.')), ['Classe : chat, lion, table', 'Écris les animaux dans la première colonne.'], 'École Al Amal'],
    ]) {
      const school = server({ papers: { to: blank(lang) } });
      const it = await start(app, school, { lang });
      const kept = () => words(school.papers.to) === pupils.join('\n') && school.papers.to.header.showLetterhead !== false;
      const figures = () => school.papers.to.freeBlocks.flatMap((block) => block.pictures ?? []).length;
      await choose(it, file);
      await it.saved(kept);
      await it.shot(`word-first-exam-${name}`);
      assert.equal(figures(), name === 'figure' ? 1 : 0);
      if (gone) {
        assert.ok(aside(school.papers.to).includes(gone), `${name}: the header is not kept aside`);
        // Under the school's header there is nothing more to take away; over its own, the same goes again.
        await fileMenu(it, it.t.file.options);
        assert.equal(await it.dialog.getByRole('button', { name: it.t.file.useSchoolHeader, exact: true }).count(), 0, name);
        await it.dialog.getByRole('button', { name: it.t.word.opened.restore, exact: true }).click();
        // The mark is back beside what it stood beside.
        const back = name === 'figure' ? [pupils[0], gone, ...pupils.slice(1)] : pupils;
        await it.saved(() => words(school.papers.to).includes(gone) && words(school.papers.to).endsWith(back.join('\n')));
        await fileMenu(it, it.t.file.options);
        await it.dialog.getByRole('button', { name: it.t.file.useSchoolHeader, exact: true }).click();
        await it.saved(() => kept() && aside(school.papers.to).includes(gone));
        assert.equal(figures(), name === 'figure' ? 1 : 0);
      } else assert.equal(aside(school.papers.to), '');
      await it.close();
    }
  },
  'a figure in Word’s page header, a past date, a title and a coloured instruction stay': async (app) => {
    const fields = ['Nom : …………', 'Classe : CE6'];
    const figure = tbl([fields, ['Observe la figure.', 'Note : …… / 20']]).replace('Observe la figure.</w:t></w:r>', (words) => `${words}${PICTURE}`);
    const coloured = tbl([fields, ['Observe la figure.', 'Note : …… / 20']]).replace('<w:r><w:t xml:space="preserve">Observe', '<w:r><w:rPr><w:b/><w:u w:val="single"/><w:color w:val="932840"/></w:rPr><w:t xml:space="preserve">Observe');
    const top = [p('École Al Amal'), p('Nom : ……… Classe : CE6')];
    for (const [name, file, pupils, figures] of [
      ['running', running(figure, p('Combien de triangles vois-tu ?')), ['Observe la figure.', 'Combien de triangles vois-tu ?'], 1],
      ['date', docx(...top, p('Date : 11/01/1944'), p('Que s’est-il passé au Maroc ce jour-là ?')), ['Date : 11/01/1944', 'Que s’est-il passé au Maroc ce jour-là ?'], 0],
      ['science', docx(...top, p('Test de combustion'), p('Matériel : une bougie et un verre.')), ['Test de combustion', 'Matériel : une bougie et un verre.'], 0],
      ['emphasis', docx(coloured, p('Combien de triangles vois-tu ?')), ['Observe la figure.', 'Combien de triangles vois-tu ?'], 0],
    ]) {
      const school = server({ papers: { to: blank() } });
      const it = await start(app, school);
      await choose(it, file);
      await it.saved(() => words(school.papers.to) === pupils.join('\n') && school.papers.to.header.showLetterhead !== false);
      const { freeBlocks } = school.papers.to;
      assert.equal(freeBlocks.reduce((sum, block) => sum + (block.kind === 'image' ? 1 : block.pictures?.length ?? 0), 0), figures, name);
      if (name === 'emphasis') {
        const look = await sheet(it).getByText('Observe la figure.', { exact: true }).evaluate((words) => { const { color, fontWeight } = getComputedStyle(words); return [color, Number(fontWeight) >= 600]; });
        assert.deepEqual(look, ['rgb(147, 40, 64)', true]);
      }
      await it.shot(`word-first-whole-${name}`);
      await act(it, 'restore').click();
      await it.saved(() => school.papers.to.header.showLetterhead === false && pupils.every((line) => words(school.papers.to).split(line).length === 2));
      await it.close();
    }
  },
  'each exercise keeps its mark, and the one of the whole exam goes however it is written': async (app) => {
    const fields = ['Nom : …………', 'Classe : CE6'];
    const two = docx(tbl([fields, ['Exercice 1. Calcule 7 + 5.', 'Note : …… / 10'], ['Exercice 2. Calcule 13 + 5.', 'Note : …… / 10']]), p('Justifie tes réponses.'));
    const four = docx(tbl([fields, ['1) Complète.', 'Note : …… / 4']]), p('Le Maroc se situe en …… .'), p('2) Écris une phrase.'), p('Note : …… / 16'));
    const exercises = (...values) => docx(tbl([fields, ...values.map((value, index) => [`Exercice ${index + 1}. Calcule ${index + 2} + 6.`, `Note : …… / ${value}`])]), p('Justifie tes réponses.'));
    for (const [name, file, kept, scales = [20, 10]] of [['two', two, [10, 10]], ['four', four, [4, 16]], ['halves', exercises(10, 5, 5), [10, 5, 5], [10]], ['siblings', exercises(20, 10, 10), [20, 10, 10], [10]], ['over', exercises(8, 8), [8, 8], [10]]]) {
      const sum = String(kept.reduce((all, value) => all + value, 0));
      for (const marks of scales) {
        const school = server({ marks, papers: { to: paperOf({ header: { ...header(marks), kind: 'continuous', numbering: undefined } }, marks, 'fr') } });
        const it = await start(app, school);
        await choose(it, file);
        await notice(it).waitFor();
        await apart(it);
        await it.saved(() => [...words(school.papers.to).matchAll(/\/ (\d+)/gu)].map(([, mark]) => Number(mark)).join() === kept.join());
        const other = notice(it).getByText(it.t.word.opened.scale.replace('{{file}}', sum).replace('{{exam}}', '10'));
        if (marks === 10) {
          await other.waitFor();
          await it.page.getByRole('button', { name: new RegExp(`^${it.t.question.toCheck.replace('{{count}}', '[0-9]+')}`, 'u') }).first().hover();
          await it.page.getByText(it.t.publish.issues.scaleAdded.replace('{{written}}', sum).replace('{{expected}}', '10')).first().waitFor();
        } else assert.equal(await other.count(), 0, name);
        await it.shot(`word-first-marks-${name}-${marks}`);
        await it.close();
      }
    }
    const row = '<w:p><w:r><w:t>Note</w:t><w:br/><w:t>…… / 20</w:t></w:r></w:p>';
    for (const [name, lang, file, question] of [
      ['split', 'fr', docx(tbl([fields, ['1) Calcule 3 × 4.', 'Note']]).replace(p('Note'), row), p('2) Écris.')), '1) Calcule 3 × 4.'],
      ['only', 'fr', docx(tbl([fields, ['Calcule le produit de 3 et 5.', 'Note : …… / 20']])), 'Calcule le produit de 3 et 5.'],
      ['arabic', 'ar', docx(tbl([['الاسم : ……', 'القسم : ……'], ['١) احسب ٧ + ٥', 'النقطة : …… / ٢٠']], { rtl: true }), p('اكتب النتيجة بالحروف.', { rtl: true })), '١) احسب ٧ + ٥'],
    ]) {
      const school = server({ marks: 10, papers: { to: paperOf({ header: { ...header(10), kind: 'continuous', numbering: undefined } }, 10, lang) } });
      const it = await start(app, school, { lang });
      await choose(it, file);
      await notice(it).waitFor();
        await apart(it);
      await it.saved(() => words(school.papers.to).includes(question) && !/20|٢٠|Nom :|الاسم/u.test(words(school.papers.to)) && /20|٢٠/u.test(aside(school.papers.to)));
      await it.shot(`word-first-marks-${name}`);
      // Word's header back: the mark is beside its question again.
      await act(it, 'restore').click();
      await it.saved(() => (school.papers.to.freeBlocks ?? []).some((block) => block.rows?.some((cells) => cells.includes(question) && cells.some((cell) => /20|٢٠/u.test(cell)))));
      await it.shot(`word-first-marks-${name}-back`);
      await it.close();
    }
  },
  'room for an answer stays beside its question, and the exam’s mark goes back to its own table': async (app) => {
    const rowsOf = (paper) => (paper.freeBlocks ?? []).flatMap((block) => (block.rows ?? []).map((cells) => cells.map((cell) => cell.trim()).join('|')));
    const toCheck = (it) => it.page.getByRole('button', { name: new RegExp(`^${it.t.question.toCheck.replace('{{count}}', '[0-9]+')}`, 'u') });
    const fields = ['Nom : …………', 'Classe : CE6'];
    const grid = ['1) Écris la capitale du Maroc.|', '2) Écris la capitale de la France.|'];
    for (const [name, file, kept, back] of [
      ['fraction', docx(tbl([fields, ['1) Écris un demi en vingtièmes.', '…… / 20']]), p('2) Justifie ta réponse.')), ['1) Écris un demi en vingtièmes.|…… / 20'], [fields.join('|'), '1) Écris un demi en vingtièmes.|…… / 20']],
      ['separate', docx(tbl([fields, ['', 'Note : …… / 20']]), p(''), tbl(grid.map((row) => row.split('|'))), p('Écris une réponse par case.')), grid, [fields.join('|'), '|Note : …… / 20', ...grid]],
    ]) {
      const school = server({ marks: 10, papers: { to: paperOf({ header: { ...header(10), kind: 'continuous', numbering: undefined } }, 10, 'fr') } });
      const it = await start(app, school);
      await choose(it, file);
      await notice(it).waitFor();
      await apart(it);
      await it.saved(() => rowsOf(school.papers.to).join() === kept.join());
      if (name === 'fraction') assert.equal(await toCheck(it).count(), 0, 'an answer space is told as a mark');
      await it.shot(`word-first-answer-${name}`);
      // Saved and opened again, Word's header goes back as it was.
      await it.page.reload();
      await it.page.locator('.ne-sheet').first().waitFor();
      await fileMenu(it, it.t.file.options);
      await it.dialog.getByRole('button', { name: it.t.word.opened.restore, exact: true }).click();
      await it.saved(() => rowsOf(school.papers.to).join() === back.join());
      await it.shot(`word-first-answer-${name}-back`);
      await it.close();
    }
  },
  'a file marked out of 20 for an exam out of 10 says so, and as long as the paper does': async (app) => {
    const school = server({ marks: 10, papers: { to: paperOf({ header: { ...header(10), kind: 'continuous', numbering: undefined } }, 10, 'fr') } });
    const it = await start(app, school);
    await choose(it, docx(tbl([['Nom : …………', 'Classe : CE6'], ['1) Calcule 3 × 4.', 'Note : …… / 20']]), p('2) Calcule 7 × 8.')));
    await notice(it).getByText(it.t.word.opened.scale.replace('{{file}}', '20').replace('{{exam}}', '10')).waitFor();
    await apart(it);
    await it.shot('word-first-scale');
    // The school's header alone gives the mark: nothing to put right on the paper.
    await it.saved(() => words(school.papers.to) === '1) Calcule 3 × 4.\n2) Calcule 7 × 8.' && aside(school.papers.to).includes('Note : …… / 20'));
    assert.equal(school.papers.to.header.totalPoints, 10);
    await act(it, 'restore').click();
    await it.saved(() => words(school.papers.to).includes('Note : …… / 20'));
    await it.page.getByRole('button', { name: new RegExp(`^${it.t.question.toCheck.replace('{{count}}', '[0-9]+')}`, 'u') }).first().hover();
    await it.page.getByText(/Note : …… \/ 20.* : la copie annonce une note sur 20, l’examen est sur 10/u).first().waitFor();
    await it.shot('word-first-scale-check');
    await it.close();
  },
  'an instruction changed by the teacher is the only one once the original header is back': async (app) => {
    const ask = 'Réponds sur la feuille.', mine = 'Écris dans le cahier.', question = 'Exercice 1. Quelle est la capitale du Maroc ?';
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school);
    await choose(it, docx(tbl([['Nom : …………', 'Classe : CE6'], [ask, 'Note : …… / 20']]), p(question)));
    await it.saved(() => words(school.papers.to) === `${ask}\n${question}`);
    await sheet(it).getByText(ask, { exact: true }).click();
    await it.page.keyboard.press('Home');
    await it.page.keyboard.press('Shift+End');
    await it.page.keyboard.type(mine);
    await it.saved(() => words(school.papers.to) === `${mine}\n${question}`);
    await it.page.reload();
    await sheet(it).waitFor();
    await fileMenu(it, it.t.file.options);
    await it.dialog.getByRole('button', { name: it.t.word.opened.restore, exact: true }).click();
    await it.saved(() => words(school.papers.to).includes('Nom : ') && words(school.papers.to).endsWith(`${mine}\n${question}`));
    const shown = await sheet(it).innerText();
    assert.ok(!shown.includes(ask) && shown.split(mine).length === 2 && shown.includes('Note : ……'), shown);
    await it.shot('word-first-instruction-changed');
    await it.close();
  },
  'dropped on the paper, and a file that is none': async (app) => {
    const school = server({ papers: { to: blank() }, ai: { parts: [] } });
    const it = await start(app, school);
    assert.ok(await drag(it, 'controle.docx', TYPE, FILE, false));
    await it.page.getByText(it.t.word.drop, { exact: true }).waitFor();
    await it.shot('word-first-drop');
    await drag(it, 'controle.docx', TYPE, FILE);
    await notice(it).waitFor();
    assert.equal(await it.page.getByText(it.t.word.drop, { exact: true }).count(), 0);
    await it.saved(() => words(school.papers.to).includes('Exercice 1'));
    const before = JSON.stringify(school.papers.to);
    // A PDF is read by the AI alone, and only when asked.
    await drag(it, 'sujet.pdf', 'application/pdf', Buffer.from('%PDF'));
    await it.page.getByText(it.t.word.pdf, { exact: true }).waitFor();
    await none(it, 'a PDF dropped');
    await drag(it, 'casse.docx', TYPE, Buffer.from('rien'));
    await it.page.getByText(it.t.word.refused.notDocx, { exact: true }).waitFor();
    assert.equal(JSON.stringify(school.papers.to), before);
    await it.close();
  },
  'the File menu is short, and the AI is under Évaluation': async (app) => {
    const school = server({ papers: { to: mine() }, ai: { parts: [] } });
    const it = await start(app, school);
    await it.page.getByRole('button', { name: it.t.ribbon.file, exact: true }).click();
    const entries = await it.page.getByRole('menuitem').evaluateAll((items) => items.map((item) => item.textContent));
    const wanted = [it.t.file.new, it.t.word.menu, it.t.file.saveAs, it.t.export.word, it.t.export.pdf, it.t.file.print, it.t.file.options];
    assert.equal(entries.length, wanted.length, entries.join(' | '));
    wanted.forEach((label, at) => assert.ok(entries[at].startsWith(label), `${entries[at]} for ${label}`));
    await it.shot('word-first-menu');
    await it.page.keyboard.press('Escape');
    assert.equal(await it.page.getByRole('button', { name: it.t.aiConvert.action, exact: true }).filter({ visible: true }).count(), 0);
    await it.page.getByRole('tab', { name: it.t.ribbon.assessment, exact: true }).click();
    await it.page.getByText(it.t.assessmentTab.assistant, { exact: true }).first().waitFor();
    await it.page.getByText('Écris la date.', { exact: false }).first().waitFor();
    await it.shot('word-first-assessment');
    await it.close();
  },
  'saved under another name: another exam, this one unchanged': async (app) => {
    const school = server({ papers: { to: mine() } });
    const it = await start(app, school);
    await fileMenu(it, it.t.file.saveAs);
    const name = it.dialog.getByLabel(it.t.file.name, { exact: true });
    await name.fill('Contrôle B');
    await it.shot('word-first-save-as');
    const before = JSON.stringify(school.papers.to);
    await it.dialog.getByRole('button', { name: it.t.file.saveAsConfirm, exact: true }).click();
    await it.saved(() => school.papers.new1);
    assert.equal(school.created.length, 1);
    assert.equal(school.created[0].title, 'Contrôle B');
    assert.deepEqual(school.papers.new1.parts, school.papers.to.parts);
    assert.equal(JSON.stringify(school.papers.to), before);
    await it.page.waitForFunction(() => window.pushed?.at(-1) === '/exams/new1/paper');
    await it.close();
  },
  'who makes no exam saves a template, and starts from one': async (app) => {
    const it = await start(app, server({ papers: { to: mine() } }), { more: '&teacher' });
    await fileMenu(it, it.t.file.saveAs);
    await it.dialog.getByText(it.t.templates.saveLead, { exact: false }).first().waitFor();
    await it.shot('word-first-save-template');
    await it.page.keyboard.press('Escape');
    await it.dialog.waitFor({ state: 'detached' });
    await fileMenu(it, it.t.file.new);
    await it.dialog.getByText(it.t.templates.title, { exact: true }).first().waitFor();
    await it.close();
  },
  'while newer pieces are paused, the file keeps its own header': async (app) => {
    const school = server({ papers: { to: blank() }, newEditing: false });
    const it = await start(app, school);
    await choose(it);
    await notice(it).getByText(it.t.word.opened.original, { exact: false }).waitFor();
    await it.saved(() => words(school.papers.to).includes('Les Oliviers'));
    assert.equal(school.papers.to.wordHeader, undefined);
    await it.close();
  },
  'on a phone, and in Arabic': async (app) => {
    for (const [lang, file, found] of [['fr', FILE, 'Exercice 1'], ['ar', ARABIC, 'التمرين الأول']]) {
      const school = server({ papers: { to: blank(lang) } });
      const it = await start(app, school, { lang, width: 390, height: 800, touch: true });
      await choose(it, file);
      await notice(it).waitFor();
      await it.saved(() => words(school.papers.to).includes(found) && aside(school.papers.to));
      await fits(it, `the notice, ${lang}`);
      await apart(it, 3);
      await it.shot(`word-first-phone-${lang}`);
      await act(it, 'options').count();
      await notice(it).getByRole('button', { name: it.t.file.options, exact: true }).click();
      await it.dialog.locator('[data-word-header-lines]').waitFor();
      await fits(it, `the options, ${lang}`);
      await it.shot(`word-first-phone-options-${lang}`);
      await it.close();
    }
    // On an exam whose papers are usually in French: the school's header is the file's language's.
    const school = server({ papers: { to: blank() } });
    const it = await start(app, school, { lang: 'ar' });
    await choose(it, ARABIC);
    await notice(it).waitFor();
    await it.saved(() => school.papers.to.language === 'ar');
    assert.ok((await sheet(it).innerText()).includes('الرياضيات'));
    await it.shot('word-first-arabic');
    await act(it, 'restore').click();
    await it.saved(() => words(school.papers.to).includes('الزيتون'));
    await it.close();
  },
};

const asked = process.argv[2];
const modes = process.env.MODE ? [process.env.MODE] : ['development', 'production'];
const chosen = Object.entries(checks).filter(([name]) => !asked || name.includes(asked));
try {
  const css = `${await styles()}\n${editorStyles()}`;
  for (const mode of modes) {
    const app = { css, source: await build(mode) };
    let failed = 0;
    // A few at a time: more at once makes a slow computer time out.
    for (let at = 0; at < chosen.length; at += 4) {
      const some = chosen.slice(at, at + 4);
      const results = await Promise.allSettled(some.map(([, check]) => check(app)));
      results.forEach((result, index) => { if (result.status === 'rejected') { failed++; console.error(`✗ ${some[index][0]}\n`, result.reason); } });
    }
    if (failed) throw new Error(`${mode}: ${failed} failed`);
    console.log(`${mode}: passed`);
  }
} finally {
  await browser.close();
}
