import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import type { ExamPaper, FreeBlock } from '@sms/contracts';
import { twips } from '@/features/Exams/paper/config/docxPackage';
import { parseXml, readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { exportDrawnId, groupExportNotes, paperDocx, paperExportSources, type ExportPicture } from '@/features/Exams/paper/config/paperDocx';

/** The smallest PNG there is: one white pixel. */
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/58BAwAI/AL+hc2rNAAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const picture = (width = 400, height = 200): ExportPicture => ({ bytes: PNG, type: 'png', width, height });
const DATA_URL = 'data:image/png;base64,AAAA';

/** Every text part of the file, read as one string. */
const allText = (bytes: Uint8Array) => Object.entries(unzipSync(bytes))
  .filter(([name]) => /\.(xml|rels)$/u.test(name)).map(([, data]) => strFromU8(data)).join('\n');

/** A paper with every kind of answer the key holds, each with words found nowhere else. */
function keyedPaper(): ExamPaper {
  const paper = emptyPaper({ title: 'Contrôle', header: { kind: 'continuous', subject: 'Français', showPoints: true, totalPoints: 20, finalScale: 20 } });
  const mcq = createQuestion('mcq', { prompt: 'Choisis', choices: [{ id: 'a', text: 'chat' }, { id: 'b', text: 'chien' }], correctChoiceId: 'b' });
  const tf = createQuestion('true_false', { prompt: 'Vrai ou faux', pairs: [{ id: 'p', left: 'Le ciel est bleu', right: 'true' }] });
  const short = createQuestion('short_answer', { prompt: 'Réponds', expected: 'SECRET-SHORT', lines: 2 });
  const writing = createQuestion('writing', { prompt: 'Rédige', expected: 'SECRET-CRITERIA', lines: 3 });
  const fill = createQuestion('fill_blank', { prompt: 'Le chat ____ la souris.', expected: 'SECRET-BLANK' });
  const mark = createQuestion('mark', { prompt: 'Souligne : le {SECRETMARK} dort.', mark: 'underline' });
  const transform = createQuestion('transform', { prompt: 'Transforme', pairs: [{ id: 't', left: 'je mange', right: 'SECRET-TRANSFORM' }] });
  const table = createQuestion('table', { prompt: 'Complète', table: { columns: ['Mot', 'Pluriel'], rows: [['cheval', '{SECRET-CELL}']] } });
  const reorder = createQuestion('reorder', { prompt: 'Range', sentences: ['Premier pas', 'Deuxième pas', 'Troisième pas'] });
  const problem = createQuestion('problem', { prompt: 'Problème', pairs: [{ id: 'q', left: 'Combien ?', right: 'SECRET-PROBLEM' }], expected: 'SECRET-SOLUTION' });
  const operations = createQuestion('operations', { prompt: 'Calcule', pairs: [{ id: 'o', left: '437 + 48', right: 'SECRET-485' }] });
  const matching = createQuestion('matching', { prompt: 'Relie', pairs: [{ id: 'm1', left: 'SECRETLEFT', right: 'droite' }] });
  paper.parts = [createPart('Lecture', 0, [mcq, tf, short, writing, fill, mark, transform, table, reorder, problem, operations, matching])];
  return paper;
}

describe('the pupils’ copy holds nothing of the key', () => {
  const secrets = ['SECRET-SHORT', 'SECRET-CRITERIA', 'SECRET-BLANK', 'SECRET-TRANSFORM', 'SECRET-CELL', 'SECRET-PROBLEM', 'SECRET-SOLUTION', 'SECRET-485', '☑'];

  it('writes no answer, criteria, correct choice or order in any part of the file', () => {
    const paper = keyedPaper();
    const pupil = allText(paperDocx(paper, { key: false, pictures: new Map(), title: 'Contrôle' }).bytes);
    for (const secret of secrets) expect(pupil).not.toContain(secret);
    // The word to mark is printed plain, never marked.
    expect(pupil).toContain('SECRETMARK');
    expect(pupil).not.toMatch(/<w:color w:val="15803D"\/>/u);
    // Matching: the left word is printed, its key arrow is not.
    expect(pupil).not.toContain('← SECRETLEFT');
  });

  it('writes them all in the answer key, in green', () => {
    const key = allText(paperDocx(keyedPaper(), { key: true, pictures: new Map(), title: 'Contrôle' }).bytes);
    for (const secret of secrets) expect(key).toContain(secret);
    expect(key).toContain('← SECRETLEFT');
    expect(key).toContain('<w:color w:val="15803D"/>');
  });

  it('names no author, and every part is well-formed XML Word can read', () => {
    const files = unzipSync(paperDocx(keyedPaper(), { key: false, pictures: new Map(), title: 'Contrôle <1>' }).bytes);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/footer1.xml', 'word/numbering.xml', 'word/settings.xml', 'word/styles.xml',
    ]);
    for (const [name, data] of Object.entries(files)) expect(() => parseXml(strFromU8(data)), name).not.toThrow();
    const core = strFromU8(files['docProps/core.xml']);
    expect(core).toContain('<dc:title>Contrôle &lt;1&gt;</dc:title>');
    expect(core).not.toMatch(/creator|lastModifiedBy/u);
  });
});

describe('a picture between two paragraphs of a question', () => {
  it('stands between them in the file, whatever the question', () => {
    const order = (type: 'short_answer' | 'fill_blank', more = {}) => {
      const paper = { ...emptyPaper({ title: 'Contrôle' }), parts: [createPart('Partie', 4, [createQuestion(type, { prompt: 'Observe\nPuis lis\nEnfin réponds', image: { src: DATA_URL, width: 40 }, ...more })])] };
      const xml = strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map([[DATA_URL, picture()]]), title: 'Contrôle' }).bytes)['word/document.xml']);
      return [...xml.matchAll(/Observe|Puis lis|Enfin réponds|<w:drawing>/gu)].map(([found]) => found);
    };
    expect(order('short_answer')).toEqual(['Observe', 'Puis lis', 'Enfin réponds', '<w:drawing>']);
    expect(order('short_answer', { pictureLine: 0 })).toEqual(['Observe', '<w:drawing>', 'Puis lis', 'Enfin réponds']);
    expect(order('fill_blank', { pictureLine: 1 })).toEqual(['Observe', 'Puis lis', '<w:drawing>', 'Enfin réponds']);
    // Its items several to a line: one grid over it, one under.
    expect(order('fill_blank', { pictureLine: 1, perLine: 2 })).toEqual(['Observe', 'Puis lis', '<w:drawing>', 'Enfin réponds']);
  });
});

it('uses single spacing for framed Word exercises including the diagram line', () => {
  const table: FreeBlock = {
    id: 'framed', kind: 'table', partId: null, beforeQuestionId: null, header: false,
    rows: [['Exercice 5 : Le schéma'], ['1 : ………………']], align: ['left'],
    pictures: [{ row: 1, column: 0, src: DATA_URL, width: 40, ratio: 1 }],
  };
  const picture: ExportPicture = { bytes: PNG, type: 'png', width: 1, height: 1 };
  const { bytes } = paperDocx({ ...emptyPaper(), freeBlocks: [table] }, { key: false, title: 'SVT', pictures: new Map([[DATA_URL, picture]]) });
  const frame = strFromU8(unzipSync(bytes)['word/document.xml']).split('<w:tbl>').at(-1)!;
  expect(frame).toContain('w:drawing');
  expect(frame.match(/w:line="240"/gu)).toHaveLength(3);
});

describe('free writing comes back from Word as it went', () => {
  const blocks: FreeBlock[] = [
    { id: 'w', kind: 'text', partId: null, beforeQuestionId: null,
      paragraphs: ['Exercice 1', 'Calcule (3)/(4) + x^2 et √(16).', 'Premier', 'Deuxième', 'Nouvelle page'],
      runs: [{ start: 11, end: 18, bold: true }],
      layout: [{ index: 0, title: true }, { index: 2, list: 'number' }, { index: 3, list: 'number' }, { index: 4, pageBreak: true, align: 'center' }] },
    { id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['Nombre', 'Double'], ['4', '8']], align: ['center', 'left'], header: true },
    { id: 'i', kind: 'image', partId: null, beforeQuestionId: null, src: DATA_URL, width: 50, ratio: 2, align: 'center' },
    { id: 'l', kind: 'lines', partId: null, beforeQuestionId: null, count: 3, ruling: 'dotted' },
  ];
  const paper: ExamPaper = { ...emptyPaper({ header: { kind: 'continuous' } }), parts: [], freeBlocks: blocks };

  it('leaves a shape where it stands on the page, from the left in Arabic too', () => {
    const shape: FreeBlock = { id: 'i', kind: 'image', partId: null, beforeQuestionId: null, src: DATA_URL, width: 25, ratio: 2, align: 'center', inset: { left: 25, top: 25.4 } };
    const { bytes } = paperDocx({ ...paper, freeBlocks: [shape] }, { key: false, pictures: new Map([[DATA_URL, picture()]]), title: 'Papier' });
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
    const paragraph = xml.slice(xml.lastIndexOf('<w:p>', xml.lastIndexOf('<w:drawing>')), xml.lastIndexOf('<w:drawing>'));
    expect(paragraph).toContain('w:before="1440"');
    expect(paragraph).toContain(`w:left="${twips(48)}"`);
    expect(paragraph).not.toContain('<w:bidi/>');
  });

  it('keeps words, title, list, page break, table and picture in their order', () => {
    const { bytes, notes } = paperDocx(paper, { key: false, pictures: new Map([[DATA_URL, picture()]]), title: 'Papier' });
    expect(notes).toEqual([]);
    const read = readDocxWriting(bytes);
    const texts = read.items.flatMap((item) => (item.kind === 'text' ? [item.fragment] : []));
    const writing = texts.find((fragment) => fragment.paragraphs.includes('Exercice 1'))!;
    expect(writing.paragraphs.slice(writing.paragraphs.indexOf('Exercice 1'), writing.paragraphs.indexOf('Exercice 1') + 5))
      .toEqual(['Exercice 1', 'Calcule 3/4 + x^2 et √16.', 'Premier', 'Deuxième', 'Nouvelle page']);
    const at = writing.paragraphs.indexOf('Exercice 1');
    const layout = (index: number) => writing.layout?.find((item) => item.index === at + index);
    expect(layout(0)).toMatchObject({ title: true });
    expect(layout(2)).toMatchObject({ list: 'number' });
    expect(layout(4)).toMatchObject({ pageBreak: true, align: 'center' });
    expect(writing.runs?.some((run) => run.bold && writing.paragraphs.join('\n').slice(run.start, run.end) === 'Calcule')).toBe(true);
    const kinds = read.items.map((item) => item.kind);
    expect(kinds.indexOf('picture')).toBeGreaterThan(kinds.lastIndexOf('table'));
    expect(read.items.find((item) => item.kind === 'table' && item.rows[0][0] === 'Nombre')).toMatchObject({ rows: [['Nombre', 'Double'], ['4', '8']], header: true });
    expect(read.items.find((item) => item.kind === 'picture')).toMatchObject({ width: 96, ratio: 2 });
  });

  it('writes an item’s number as large as its first words, in their font, and bold with them', () => {
    const list: FreeBlock = { id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Seize', 'Usuel'], runs: [{ start: 0, end: 5, pt: 16, font: 'calibri', bold: true }],
      layout: [{ index: 0, list: 'number' }, { index: 1, list: 'bullet' }] };
    const { bytes } = paperDocx({ ...paper, freeBlocks: [list] }, { key: false, pictures: new Map(), title: 'Papier' });
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
    const items = Array.from(xml.matchAll(/<w:p><w:pPr>((?:(?!<\/w:pPr>).)*<w:numPr>(?:(?!<\/w:pPr>).)*)<\/w:pPr>(<w:r>.*?<\/w:r>)/gu), ([, props, first]) => ({ props, first }));
    expect(items).toHaveLength(2);
    const size = (part: string) => /<w:sz w:val="\d+"\/>/u.exec(part)?.[0];
    expect(size(items[0].props)).toBe('<w:sz w:val="32"/>');
    expect(items[0].props).toContain('w:ascii="Calibri"');
    expect(items[0].props).toContain('<w:b/><w:bCs/>');
    // As its words beside it, whatever the paper's own size is.
    for (const { props, first } of items) expect(size(props)).toBe(size(first));
  });

  it('breaks the page right after a table, with no line between that a full page would send alone to the next', () => {
    const table: FreeBlock = { id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['un', 'deux']], align: ['left', 'left'], header: false };
    const next = (pageBreak: boolean): FreeBlock => ({ id: 'n', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['', 'Suite'], ...(pageBreak ? { layout: [{ index: 0, pageBreak: true }] } : {}) });
    const write = (pageBreak: boolean) => {
      const { bytes } = paperDocx({ ...paper, freeBlocks: [table, next(pageBreak)] }, { key: false, pictures: new Map(), title: 'Papier' });
      const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
      return { bytes, after: xml.slice(xml.lastIndexOf('</w:tbl>') + 8) };
    };
    const broken = write(true);
    expect(broken.after).toStartWith('<w:p><w:pPr><w:pageBreakBefore/>');
    expect(write(false).after).not.toStartWith('<w:p><w:pPr><w:pageBreakBefore/>');
    // Read again: the table, then its page.
    const { items } = readDocxWriting(broken.bytes);
    const at = items.findIndex((item) => item.kind === 'table' && item.rows[0][0] === 'un');
    const after = items[at + 1];
    expect(after.kind === 'text' && after.fragment.layout?.some((item) => item.pageBreak)).toBe(true);
  });

  it('begins a table’s page without a line of its own over it, one before words kept as it is', () => {
    const line: FreeBlock = { id: 'n', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Fin', ''], layout: [{ index: 1, pageBreak: true }] };
    const table: FreeBlock = { id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['un', 'deux']], align: ['left', 'left'], header: false };
    const words: FreeBlock = { id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Suite'] };
    const write = (after: FreeBlock) => {
      const { bytes } = paperDocx({ ...paper, freeBlocks: [line, after] }, { key: false, pictures: new Map(), title: 'Papier' });
      return { bytes, line: /<w:p><w:pPr><w:pageBreakBefore\/>.*?<\/w:p>/u.exec(strFromU8(unzipSync(bytes)['word/document.xml']))![0] };
    };
    expect(write(table).line).toContain('w:line="85" w:lineRule="exact"');
    expect(write(words).line).not.toContain('w:lineRule="exact"');
    // Read again, it is the empty line with its break, at its usual height.
    const { items } = readDocxWriting(write(table).bytes);
    const at = items.findIndex((item) => item.kind === 'table' && item.rows[0][0] === 'un');
    const before = items[at - 1];
    expect(before.kind === 'text' && [before.fragment.paragraphs.at(-1), before.fragment.layout?.at(-1)]).toEqual(['', { index: before.kind === 'text' ? before.fragment.paragraphs.length - 1 : -1, pageBreak: true }]);
  });

  it('tells a picture it could not prepare, a Seyès ruling and a drawing made a picture', () => {
    const figure = createQuestion('figure', { prompt: 'Trace le symétrique' });
    const lined = createQuestion('short_answer', { prompt: 'Écris', lines: 2, ruling: 'seyes' });
    const drawn: ExamPaper = { ...paper, parts: [createPart('', 0, [figure, lined])] };
    expect(paperExportSources(drawn, false).map((source) => source.id)).toEqual([DATA_URL, exportDrawnId('figure', figure, false)]);
    // The key draws a figure's answer shapes: its own picture.
    expect(exportDrawnId('figure', figure, true)).not.toBe(exportDrawnId('figure', figure, false));
    const { notes } = paperDocx(drawn, { key: false, pictures: new Map([[exportDrawnId('figure', figure, false), picture(1600, 600)]]), title: 'Papier' });
    expect(groupExportNotes(notes).map((note) => [note.kind, note.count])).toEqual([['drawn', 1], ['seyes', 1], ['missingPicture', 1]]);
  });
});

describe('a school year in Word’s file', () => {
  const xmlOf = (...paragraphs: string[]) => {
    const block: FreeBlock = { id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs };
    const paper: ExamPaper = { ...emptyPaper({ language: 'ar', header: { kind: 'continuous' } }), parts: [], freeBlocks: [block] };
    const bytes = paperDocx(paper, { key: false, pictures: new Map(), title: 'فرض' }).bytes;
    return { bytes, xml: strFromU8(unzipSync(bytes)['word/document.xml']) };
  };

  it('is words, never a fraction, and left to right, or Word would turn its two years round', () => {
    const { bytes, xml } = xmlOf('Année scolaire :2026/2027', 'السنة الدراسية : 2023/2024');
    expect(xml).not.toContain('<m:f>');
    expect(xml).toContain('Année scolaire :2026/2027');
    const run = /<w:r>(?:(?!<\/w:r>).)*2023\/2024<\/w:t><\/w:r>/u.exec(xml)?.[0];
    expect(run).toContain('>2023/2024<');
    expect(run).not.toContain('<w:rtl/>');
    // Read again, as it was.
    const again = readDocxWriting(bytes).items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : []));
    expect(again).toContain('السنة الدراسية : 2023/2024');
  });

  it('leaves a fraction one', () => { expect(xmlOf('احسب 3/4').xml).toContain('<m:f>'); });
});

describe('an Arabic paper', () => {
  it('writes its paragraphs and tables right to left, its Arabic words as such', () => {
    const paper = emptyPaper({ language: 'ar', header: { kind: 'continuous', subject: 'اللغة العربية' } });
    paper.parts = [createPart('', 0, [createQuestion('short_answer', { prompt: 'أجب عن السؤال', lines: 1 })])];
    const document = strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map(), title: 'فرض' }).bytes)['word/document.xml']);
    expect(document).toContain('<w:bidiVisual/>');
    expect(document).toMatch(/<w:bidi\/>[\s\S]*أجب عن السؤال/u);
    expect(document).toMatch(/<w:rtl\/><\/w:rPr><w:t xml:space="preserve">أجب عن السؤال/u);
    // The section itself is not turned.
    expect(document).toMatch(/<w:sectPr>(?:<w:footerReference [^>]*>)?<w:pgSz w:w="11906" w:h="16838"\/>/u);
  });
});

describe('an Arabic paper imported from Word, back in Word', () => {
  const at = { partId: null, beforeQuestionId: null };
  const arabic = (...freeBlocks: FreeBlock[]): ExamPaper => ({ ...emptyPaper(), language: 'ar', parts: [], freeBlocks });
  const written = (paper: ExamPaper, found: Map<string, ExportPicture> = new Map()) => {
    const { bytes } = paperDocx(paper, { key: false, pictures: found, title: 'Copie' });
    return { bytes, xml: strFromU8(unzipSync(bytes)['word/document.xml']) };
  };
  const runsOf = (xml: string) => [...xml.matchAll(/<w:r>(?:<w:rPr>(.*?)<\/w:rPr>)?<w:t xml:space="preserve">([^<]*)<\/w:t><\/w:r>/gu)].map(([, props = '', text]) => ({ text, rtl: props.includes('<w:rtl/>') }));

  it('gives a picture the height it has on the paper, in a cell or alone, not its file’s', () => {
    // The file is as high as wide; the teacher flattened it.
    const found = new Map([[DATA_URL, picture(400, 400)]]);
    const { xml } = written(arabic(
      { id: 't', kind: 'table', ...at, rows: [['', 'اسم']], align: ['center', 'center'], header: false, pictures: [{ row: 0, column: 0, src: DATA_URL, width: 40, ratio: 2.5 }] },
      { id: 'i', kind: 'image', ...at, src: DATA_URL, width: 50, ratio: 2, align: 'center' } as FreeBlock,
    ), found);
    const sizes = [...xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/gu)].map(([, cx, cy]) => Number(cx) / Number(cy));
    expect(sizes).toHaveLength(2);
    expect(sizes[0]).toBeCloseTo(2.5, 2);
    expect(sizes[1]).toBeCloseTo(2, 2);
  });

  it('frames its boxes with round corners and its bubbles as bubbles, and reads them back as they were', () => {
    const box = (id: string, boxes: 'round' | 'bubble', rows: string[][], height: number): FreeBlock =>
      ({ id, kind: 'table', ...at, rows, align: rows[0].map(() => 'center' as const), header: false, heights: [height], placement: { left: 0, width: 100, padding: 0, boxes } });
    const blocks = [box('a', 'round', [['استنجي', 'أغسل يدي\nجيدا', 'اخذ ماء']], 16), box('b', 'bubble', [['', '', '']], 6)];
    const { bytes, xml } = written(arabic(...blocks));
    expect(xml.match(/prst="roundRect"/gu)).toHaveLength(3);
    expect(xml.match(/prst="wedgeEllipseCallout"/gu)).toHaveLength(3);
    expect(xml).not.toContain('<w:tcBorders>');
    // An empty bubble has no words to measure: Word refuses a file with anything but a number there.
    expect(xml).not.toMatch(/NaN|Infinity/u);
    expect(xml.match(/<wp:posOffset>-?\d+<\/wp:posOffset>/gu)).toHaveLength(6);
    expect(() => parseXml(xml)).not.toThrow();
    const { items, notes } = readDocxWriting(bytes);
    // After the paper's own header, two tables.
    const tables = items.filter((item) => item.kind === 'table').slice(-2);
    expect(tables.map(({ rows, heights, placement }) => ({ rows, heights, placement }))).toEqual(blocks.map((block) => (block.kind === 'table' ? { rows: block.rows, heights: block.heights, placement: block.placement } : null)) as never);
    expect(tables.map(({ formats }) => formats)).toEqual([undefined, undefined]);
    expect(notes.map((note) => note.kind)).not.toContain('shapes');
  });

  it('keeps an item’s number before its sign, whatever its font, and leaves calculations and years alone', () => {
    const { xml } = written(arabic(
      { id: 'a', kind: 'text', ...at, paragraphs: ['2- أصل بخط'], runs: [{ start: 0, end: 1, font: 'arial' }, { start: 1, end: 2, font: 'calibri' }] },
      { id: 'b', kind: 'text', ...at, paragraphs: ['3) أرتب'] },
      { id: 'c', kind: 'text', ...at, paragraphs: ['5 - 2 = ....'], layout: [{ index: 0, direction: 'rtl' }] },
      { id: 'd', kind: 'text', ...at, paragraphs: ['2023/2024'], layout: [{ index: 0, direction: 'rtl' }] },
      { id: 'e', kind: 'text', ...at, paragraphs: ['2- Relie'] },
    ));
    const runs = runsOf(xml);
    const turned = runs.filter((run) => run.rtl).map((run) => run.text).join('|');
    expect(turned).toContain('2|-| أصل بخط');
    expect(turned).toContain('3) أرتب');
    expect(runs.filter((run) => /[5٫]|2023|Relie/u.test(run.text)).every((run) => !run.rtl)).toBe(true);
  });

  it('keeps signs in another colour or size on their side of the Arabic words', () => {
    const score = 'التمرين 3 (1 ن)   [0,25 × 4]';
    const answers = '① فيزيائي     ② كيميائي';
    const bold = (line: string, words: string) => ({ start: line.indexOf(words), end: line.indexOf(words) + words.length, bold: true as const });
    const mixed = 'اقرأ: Lis (page 3) ثم اكتب';
    const { xml } = written(arabic(
      { id: 'a', kind: 'text', ...at, paragraphs: [score], runs: [{ start: score.indexOf('   ['), end: score.length, color: '1f5fa8', pt: 9.5 }] },
      { id: 'b', kind: 'text', ...at, paragraphs: [answers], runs: [bold(answers, 'فيزيائي'), bold(answers, 'كيميائي')] },
      { id: 'c', kind: 'text', ...at, paragraphs: [mixed], runs: [{ start: mixed.indexOf('Lis'), end: mixed.indexOf('ثم'), color: '1f5fa8' }] },
      { id: 'd', kind: 'text', ...at, paragraphs: ['الاسم: ………'], runs: [{ start: 7, end: 10, color: '1f5fa8' }] },
    ));
    const runs = runsOf(xml);
    const turned = runs.filter((run) => run.rtl).map((run) => run.text);
    // The calculation is read from left to right, as on the paper; its brackets are not.
    expect(turned).toEqual(expect.arrayContaining(['   [', ']', '① ', '     ② ']));
    const straight = runs.filter((run) => !run.rtl).map((run) => run.text).join('|');
    for (const words of ['0,25 × 4', 'Lis (page 3', '………']) expect(straight).toContain(words);
    // Nothing is lost where a run is cut.
    for (const line of [score, answers, mixed]) expect(runs.map((run) => run.text).join('')).toContain(line);
  });
});

describe('a statement’s « Vrai » « Faux » stand just after the longest statement', () => {
  const columns = (...lefts: string[]) => {
    const paper = emptyPaper({ title: 'Contrôle' });
    paper.parts = [createPart('I', 0, [createQuestion('true_false', { prompt: 'Vrai ou faux ?', pairs: lefts.map((left, index) => ({ id: `s${index}`, left, right: '' })) })])];
    const xml = strFromU8(unzipSync(paperDocx(paper, { key: false, pictures: new Map(), title: 'Contrôle' }).bytes)['word/document.xml']);
    const table = xml.split('<w:tbl>').find((part) => part.includes(lefts[0]))!;
    return [...table.matchAll(/<w:gridCol w:w="(\d+)"\/>/gu)].map((found) => Number(found[1]));
  };
  const short = 'Le ciel est bleu.';
  const longer = 'Le sport et le repos sont bons pour le cerveau.';
  const long = `${longer} `.repeat(5).trim();

  it('as wide as the longest one, whatever the others are', () => {
    const [words, boxes] = columns(short, longer);
    expect(boxes).toBe(twips(52));
    expect(words).toBe(columns(longer)[0]);
    expect(words).toBeGreaterThan(columns(short)[0]);
    expect(words).toBeLessThan(twips(110));
  });

  it('at the line’s end when a statement takes the whole line', () => {
    const [words, boxes] = columns(short, long);
    expect(words + boxes).toBe(twips(192));
  });
});

describe('marks and several right answers in the file', () => {
  const words = (paper: ExamPaper, key: boolean) => strFromU8(unzipSync(paperDocx(paper, { key, pictures: new Map(), title: '' }).bytes)['word/document.xml']).replace(/<\/w:p>/gu, '\n').replace(/<[^>]+>/gu, '');
  const paperWith = (questions: ReturnType<typeof createQuestion>[], freeBlocks: FreeBlock[] = []): ExamPaper =>
    ({ ...emptyPaper({ title: 'Contrôle', header: { kind: 'continuous', showPoints: true } }), parts: [createPart('', 0, questions)], freeBlocks });

  it('ticks every right answer on the key, and none for the pupils', () => {
    const several = createQuestion('mcq', { prompt: 'Coche', points: 1, choices: ['a', 'b', 'c'].map((id) => ({ id, text: `choix ${id}` })), correctChoiceIds: ['a', 'c'] });
    const ticked = (key: boolean) => (words(paperWith([several]), key).match(/☑ choix \w/gu) ?? []);
    expect(ticked(true)).toEqual(['☑ choix a', '☑ choix c']);
    expect(ticked(false)).toEqual([]);
  });

  it('prints a zero meant, an exercise’s target, no missing mark, and once those its words give', () => {
    const text = words(paperWith([
      createQuestion('short_answer', { prompt: 'Zéro', points: 0, ungraded: true }), createQuestion('short_answer', { prompt: 'Oubli', points: 0 }),
      createQuestion('short_answer', { prompt: 'Exercice', points: 0, planned: 5 }), createQuestion('short_answer', { prompt: 'Lettre', points: 2, sub: true }),
    ], [{ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Calcule. (3 pts)'], layout: [{ index: 0, points: 3, pointsWritten: true }] }]), false);
    const line = (word: string) => text.split('\n').find((each) => each.includes(word))!;
    expect(line('Zéro')).toMatch(/\(0\s?p\)/u);
    expect(line('Oubli')).not.toMatch(/\(/u);
    expect(line('Exercice')).toMatch(/\(5\s?p\)/u);
    expect(line('Calcule').match(/3/gu)).toHaveLength(1);
  });
});
