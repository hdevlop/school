import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, EXAM_QUESTION_TYPE_VALUES } from '@sms/contracts';
import { EXAM_PAPER_IMPORT_INSTRUCTIONS, EXAM_PAPER_IMPORT_SCHEMA, examPaperImportBody, readImportedPaper } from '../../src/modules/exams/examPaperImport';
import { examPaperImportDto } from '../../src/modules/exams/ExamPaperImportDto';
import { importKey, READING_KEPT_MS, refusedForDataPolicy } from '../../src/modules/exams/ExamPaperImportService';
import { RecentReadings, readingKey } from '../../src/modules/exams/examPaperReadings';

const pdf = { mediaType: 'application/pdf' as const, data: 'JVBERi0xLjQK' };
const photo = { mediaType: 'image/jpeg' as const, data: '/9j/4AAQSkZJRg==' };

describe('the request sent to the model', () => {
  it('sends a PDF as a file and photos as pictures, in order, after a note of the paper language', () => {
    const one = examPaperImportBody('anthropic/claude-haiku-5.5', { language: 'ar', files: [pdf] });
    const [system, user] = one.messages as Array<{ role: string; content: any }>;
    expect(system.role).toBe('system');
    expect(user.content[0].text).toContain('Arabic');
    expect(user.content[1]).toEqual({ type: 'file', file: { filename: 'paper-1.pdf', file_data: `data:application/pdf;base64,${pdf.data}` } });

    const pages = examPaperImportBody('m/x', { language: 'fr', files: [photo, photo] });
    const content = (pages.messages[1] as { content: any[] }).content;
    expect(content[0].text).toContain('2 files are the pages of one paper, in order');
    expect(content.slice(1).map((part) => part.type)).toEqual(['image_url', 'image_url']);
    expect(content[1].image_url.url).toBe(`data:image/jpeg;base64,${photo.data}`);
  });

  it('sends a Word file’s text as text', () => {
    const body = examPaperImportBody('m/x', { language: 'fr', text: '1) Vrai ou faux : Le texte parle de l’eau. (1p)' });
    expect((body.messages[1] as { content: any[] }).content.at(-1)).toEqual({ type: 'text', text: '1) Vrai ou faux : Le texte parle de l’eau. (1p)' });
  });

  it('asks for the strict schema, from zero-retention providers only', () => {
    const body = examPaperImportBody('anthropic/claude-haiku-5.5', { language: 'fr', text: 'x' });
    expect(body.model).toBe('anthropic/claude-haiku-5.5');
    expect(body.response_format).toMatchObject({ type: 'json_schema', json_schema: { strict: true, schema: EXAM_PAPER_IMPORT_SCHEMA } });
    // What the import dialog promises (examPaper.paste.privacy): no endpoint that keeps data.
    expect(body.provider).toEqual({ order: ['google-vertex'], data_collection: 'deny', zdr: true, require_parameters: true });
    // One form, every field required, its type naming every question type.
    const question = EXAM_PAPER_IMPORT_SCHEMA.properties.parts.items.properties.questions.items;
    expect(question.properties.type.enum).toEqual([...EXAM_QUESTION_TYPE_VALUES]);
    expect([...question.required].sort()).toEqual(Object.keys(question.properties).sort());
  });

  it('marks the instructions, the same for every paper, to be cached', () => {
    const [system] = examPaperImportBody('anthropic/claude-haiku-5.5', { language: 'ar', files: [pdf] }).messages as Array<{ content: any }>;
    expect(system.content).toEqual([{ type: 'text', text: EXAM_PAPER_IMPORT_INSTRUCTIONS, cache_control: { type: 'ephemeral' } }]);
  });

  it('never sends the teacher’s wish for a fresh reading to the model', () => {
    const body = examPaperImportBody('m/x', { language: 'ar', files: [pdf], fresh: true });
    expect(JSON.stringify(body)).not.toContain('fresh');
  });
});

describe('papers read lately', () => {
  it('fingerprints the whole request: the same paper alike, another file, language or model apart', () => {
    const key = (model: string, request: Parameters<typeof examPaperImportBody>[1]) => readingKey(examPaperImportBody(model, request));
    const one = key('m/x', { language: 'ar', files: [pdf] });
    expect(key('m/x', { language: 'ar', files: [pdf] })).toBe(one);
    expect(key('m/x', { language: 'ar', files: [pdf], fresh: true })).toBe(one);
    expect(key('m/x', { language: 'fr', files: [pdf] })).not.toBe(one);
    expect(key('m/y', { language: 'ar', files: [pdf] })).not.toBe(one);
    expect(key('m/x', { language: 'ar', files: [{ ...pdf, data: 'JVBERi0xLjUK' }] })).not.toBe(one);
  });

  it('answers a reading until it is too old, and lets the oldest unread go first', () => {
    let now = 0;
    const kept = new RecentReadings<string>(2, 100, () => now);
    kept.set('a', 'A');
    kept.set('b', 'B');
    expect(kept.get('a')).toBe('A');
    kept.set('c', 'C');
    expect(kept.get('b')).toBeUndefined();
    expect(kept.get('a')).toBe('A');
    now = 101;
    expect(kept.get('c')).toBeUndefined();
    kept.set('c', 'C2');
    expect(kept.get('c')).toBe('C2');
  });

  it('removes a reading nobody asks for again once it expires, read or not', () => {
    let now = 0;
    const kept = new RecentReadings<string>(10, 100, () => now);
    kept.set('unread', 'U');
    kept.set('read', 'R');
    now = 60;
    expect(kept.get('read')).toBe('R'); // answering it again does not renew it
    now = 101;
    kept.sweep();
    expect(kept.size).toBe(0);
    // set() sweeps too, so a busy server needs no timer to stay within the age.
    kept.set('a', 'A');
    now = 202;
    kept.set('b', 'B');
    expect(kept.size).toBe(1);
  });

  it('sweeps on its timer, without a read or a new reading', async () => {
    let now = 0;
    const kept = new RecentReadings<string>(10, 100, () => now, 5);
    kept.set('paper', 'P');
    now = 101;
    await Bun.sleep(30);
    expect(kept.size).toBe(0);
  });

  it('keeps readings within the three days the dialog states', () => {
    expect(READING_KEPT_MS).toBe(3 * 24 * 60 * 60 * 1000);
  });
});

describe('a provider refusal', () => {
  it('tells a data-policy refusal apart from any other failure', () => {
    const policy = { error: { code: 404, message: 'No endpoints found matching your data policy (Zero data retention). Configure: https://openrouter.ai/settings/privacy' } };
    expect(refusedForDataPolicy(404, policy)).toBe(true);
    expect(refusedForDataPolicy(404, { error: { message: 'No endpoints found for m/x.' } })).toBe(false);
    expect(refusedForDataPolicy(502, policy)).toBe(false);
    expect(refusedForDataPolicy(404, null)).toBe(false);
  });
});

describe('the model’s answer', () => {
  const question = (change: Record<string, unknown> = {}) => ({ type: 'short_answer', instruction: 'Pourquoi ?', points: 2, check: '', lines: [], answerLines: 2, ...change });
  const one = (change: Record<string, unknown>) => readImportedPaper({ parts: [{ title: '', questions: [question(change)] }] }).parts[0].questions[0];

  it('marks a calculation whose operation signs the scan lost, never one that kept them', () => {
    const lost = one({ type: 'fill_blank', instruction: 'Je convertis', lines: ['8,24km 3, 17dam=.....m', '235,2 l +798,3 dl=.....hl'] });
    expect(lost.review).toBe('signs');
    expect(one({ type: 'fill_blank', instruction: 'Je convertis', lines: ['8,24 km + 3,17 dam = ..... m'] }).review).toBeNull();
    // A space between thousands is no lost sign.
    expect(one({ type: 'fill_blank', instruction: 'Je calcule', lines: ['12 600 + 4 540 = .....'] }).review).toBeNull();
    // The model's own reason comes first.
    expect(one({ type: 'fill_blank', instruction: 'Je convertis', check: 'unclear', lines: ['15q 258,3hg 4,2t =.....kg'] }).review).toBe('unclear');
  });

  it('keeps the reading text and the parts with questions, in order', () => {
    const read = readImportedPaper({
      readingText: { title: 'Le jardin', body: '  Un texte.\nSuite.  ' },
      parts: [
        { title: 'I. Lecture', questions: [question(), question({ type: 'mcq', choices: [{ text: 'a', correct: false }, { text: '', correct: true }] })] },
        { title: 'Vide', questions: [] },
        { title: 'II. Grammaire', questions: [question({ type: 'mark', lines: ['Karim {marche} vite.'], mark: 'circle' })] },
      ],
    });
    expect(read.text).toEqual({ title: 'Le jardin', body: 'Un texte.\nSuite.' });
    expect(read.parts.map((part) => part.title)).toEqual(['I. Lecture', 'II. Grammaire']);
    expect(read.parts[0].questions[0]).toMatchObject({ prompt: 'Pourquoi ?', points: 2, lines: 2, review: null });
    expect(read.parts[0].questions[1].choices).toEqual([{ text: 'a', correct: false }]);
    expect(read.parts[1].questions[0]).toMatchObject({ type: 'mark', mark: 'circle', prompt: 'Pourquoi ?\nKarim {marche} vite.' });
  });

  it('puts the instruction alone on the first line, and each printed line under it', () => {
    const writing = one({ type: 'fill_blank', instruction: 'أكتب موضوعا\nعن عيد الأضحى', lines: ['المقدمة : .....', '', 'العرض : .....', 'الخاتمة : .....'] });
    expect(writing.prompt).toBe('أكتب موضوعا عن عيد الأضحى\nالمقدمة : .....\nالعرض : .....\nالخاتمة : .....');
    expect(one({ type: 'true_false', rows: [{ text: 'Le texte parle de l’eau.', answer: '' }, { text: 'x', answer: 'true' }, { text: '', answer: 'false' }] }).pairs)
      .toEqual([{ left: 'Le texte parle de l’eau.', right: '' }, { left: 'x', right: 'true' }]);
    expect(one({ type: 'operations', rows: [{ text: '345 + 27', answer: '351' }, { text: '', answer: '' }] }).pairs).toEqual([{ left: '345 + 27', right: '' }]);
    expect(one({ type: 'problem', lines: ['Karim a 12 billes.'], rows: [{ text: 'Combien ?', answer: '' }] })).toMatchObject({ prompt: 'Pourquoi ?\nKarim a 12 billes.', pairs: [{ left: 'Combien ?', right: '' }] });
  });

  it('keeps a reorder question’s right order and the order the paper printed it in', () => {
    const read = one({ type: 'reorder', sentences: ['ثم نام', 'استيقظ', 'أكل'], correctOrder: [2, 3, 1] });
    expect(read.sentences).toEqual(['استيقظ', 'أكل', 'ثم نام']);
    // Printed first was « ثم نام », the third in the right order.
    expect(read.order.map((at) => read.sentences[at])).toEqual(['ثم نام', 'استيقظ', 'أكل']);
    expect(read.review).toBe('answer');
    // An order that is not one place per sentence: the sentences as printed, to check.
    expect(one({ type: 'reorder', sentences: ['b', 'a'], correctOrder: [1, 1] })).toMatchObject({ sentences: ['b', 'a'], order: [0, 1], review: 'unclear' });
  });

  it('links a matching question’s columns and keeps the second column as printed', () => {
    const read = one({ type: 'matching', left: ['تمارس', 'الحيلة'], right: ['الخديعة', 'تزاول'], links: [2, 1] });
    expect(read.pairs).toEqual([{ left: 'تمارس', right: 'تزاول' }, { left: 'الحيلة', right: 'الخديعة' }]);
    // Row k prints the right side of pair order[k]: الخديعة then تزاول, as printed.
    expect(read.order.map((at) => read.pairs[at].right)).toEqual(['الخديعة', 'تزاول']);
    // Links that do not pair the columns: each row as printed, to check.
    expect(one({ type: 'matching', left: ['a', 'b'], right: ['c'], links: [1, 1] })).toMatchObject({ pairs: [{ left: 'a', right: 'c' }, { left: 'b', right: '' }], review: 'unclear' });
  });

  it('places a classify question’s words in its columns and keeps its word list as printed', () => {
    const read = one({ type: 'classify', words: ['اكتب', 'انتظر', 'كتب'], columns: ['فعل ماض', 'فعل أمر'], cells: [['انتظر', 'اكتب'], ['كتب', '']] });
    expect(read.table).toEqual({ columns: ['فعل ماض', 'فعل أمر'], rows: [['انتظر', 'اكتب'], ['كتب', '']] });
    // The editor lists the words column by column: انتظر, كتب, اكتب; the paper printed اكتب first.
    expect(read.order).toEqual([2, 0, 1]);
    expect(read.review).toBe('answer');
    // The word list typed under the instruction would print twice: the editor prints it above the columns.
    expect(one({ type: 'classify', instruction: 'أصنف :', lines: ['حرث – انتصر – خرج', 'ملاحظة'], columns: ['مجردة', 'مزيدة'], cells: [['حرث', 'انتصر'], ['خرج', '']] }).prompt)
      .toBe('أصنف :\nملاحظة');
    // A word list that is not the placed words: the paper mixes them itself.
    expect(one({ type: 'classify', words: ['x'], columns: ['A', 'B'], cells: [['a', 'b']] }).order).toEqual([]);
  });

  it('keeps on the paper sentences or rows given to a type that prints none', () => {
    expect(one({ instruction: 'أحول :', lines: ['يجري الماء .'], sentences: ['يجري الماء .', 'التقيت بالراعي .'], rows: [{ text: 'ذهب الولد', answer: '' }] }).prompt)
      .toBe('أحول :\nيجري الماء .\nالتقيت بالراعي .\nذهب الولد');
    expect(one({ type: 'transform', sentences: ['a'], rows: [{ text: 'b', answer: '' }] })).toMatchObject({ prompt: 'Pourquoi ?\na', pairs: [{ left: 'b', right: '' }] });
  });

  it('keeps the model’s reason to check, and marks nothing read as printed', () => {
    expect(one({ type: 'label', check: 'picture' }).review).toBe('picture');
    // A mistake of the paper itself, copied as printed: flagged, never corrected.
    expect(one({ type: 'fill_blank', check: 'mistake', lines: ['Les diviseurs commun : .....'] })).toMatchObject({ review: 'mistake', prompt: 'Pourquoi ?\nLes diviseurs commun : .....' });
    // Only a reason from the list: free text, as the model might still write, is dropped.
    expect(one({ type: 'fill_blank', check: 'صورة نبتة لم تنسخ', lines: ['a .....'] }).review).toBeNull();
    expect(one({ type: 'fill_blank', lines: ['a .....'] }).review).toBeNull();
  });

  it('keeps what a question would lose: the paper’s braces, a rewrite row’s given words, a line repeating a row', () => {
    // Braces outside a mark question would read as answers: the paper's own print as « ».
    expect(one({ type: 'fill_blank', instruction: 'نقول :', lines: ['{ ..... }'] }).prompt).toBe('نقول :\n« ..... »');
    expect(one({ type: 'transform', rows: [{ text: 'نحن .....', answer: '' }, { text: '_ هم ____', answer: '' }] }).pairs.map((pair) => pair.left)).toEqual(['نحن', 'هم']);
    expect(one({ type: 'transform', instruction: 'أحول :', lines: ['_ يجري الماء .', 'مثال'], rows: [{ text: 'يجري الماء .', answer: '' }] }).prompt).toBe('أحول :\nمثال');
  });

  it('reads short questions each answered on its own dots as a fill-in, so the space does not print twice', () => {
    const dotted = one({ instruction: 'Que représente le chiffre 8 ?', lines: ['138 : ………….', '684 : .......'] });
    expect(dotted).toMatchObject({ type: 'fill_blank', lines: 0, prompt: 'Que représente le chiffre 8 ?\n138 : ………….\n684 : .......' });
    // A question with its answer lines below it stays a short answer.
    expect(one({ lines: ['138 : ………….', 'Explique ta réponse.'] })).toMatchObject({ type: 'short_answer', lines: 2 });
    expect(one({})).toMatchObject({ type: 'short_answer', lines: 2 });
    // A line of dots alone is the answer line, counted rather than printed.
    expect(one({ instruction: 'بماذا يتصف فصل الشتاء ؟', lines: ['.........................'], answerLines: 2 })).toMatchObject({ type: 'short_answer', lines: 1, prompt: 'بماذا يتصف فصل الشتاء ؟' });
  });

  it('prints a matching question to colour as a table, and one to join with a line as dots', () => {
    const pairs = { left: ['تمارس', 'ينذر'], right: ['تزاول', 'يحذر'], links: [1, 2] };
    expect(one({ type: 'matching', instruction: 'ألون الكلمة و معناها بنفس اللون :', ...pairs }).match).toBe('color');
    expect(one({ type: 'matching', instruction: 'Colorie le mot et son sens de la même couleur.', ...pairs }).match).toBe('color');
    expect(one({ type: 'matching', instruction: 'أصل بخط بين الكلمة ومعناها', ...pairs }).match).toBe('line');
    expect(one({ instruction: 'ألون الصورة' }).match).toBe('line');
  });

  it('underlines each item’s label like the first when the items have no instruction above them', () => {
    const read = one({ type: 'fill_blank', instruction: 'ما هو جمع : حديقة : .....', lines: ['ما هو مفرد : أوتار : .....'] });
    expect(read.prompt).toBe('ما هو جمع : حديقة : .....\nما هو مفرد : أوتار : .....');
    expect(read.underline.map((run) => read.prompt.slice(run.start, run.end))).toEqual(['ما هو مفرد :']);
    // Under a real instruction, the lines stay plain.
    expect(one({ type: 'fill_blank', instruction: 'أكمل :', lines: ['ما هو مفرد : أوتار : .....'] }).underline).toEqual([]);
  });

  it('reads options under « write » as lines to copy from, not boxes to tick', () => {
    const choices = [{ text: 'حديقة جدي', correct: false }, { text: 'حزن الطبيعة', correct: false }];
    expect(one({ type: 'mcq', instruction: 'اكتب العنوان المناسب لهذا النص :', choices })).toMatchObject({
      type: 'short_answer', lines: 1, choices: [], prompt: 'اكتب العنوان المناسب لهذا النص :\nحديقة جدي\nحزن الطبيعة',
    });
    expect(one({ type: 'mcq', instruction: 'Écris le bon titre.', choices }).type).toBe('short_answer');
    expect(one({ type: 'mcq', instruction: 'أختار العنوان المناسب', choices }).type).toBe('mcq');
  });

  it('reads a figure’s given shapes on squared paper or in a plain box, big enough to hold them', () => {
    expect(one({ type: 'figure', squared: false, shapes: ['E 2,9 F 10,9', '', 'A 20,9 O 28,9'] }).figure)
      .toEqual({ grid: false, columns: 32, rows: 11, axis: null, shapes: 'E 2,9 F 10,9\nA 20,9 O 28,9' });
    // A shape past the editor's frame widens it, never past the paper's limits.
    expect(one({ type: 'figure', squared: true, shapes: ['A 34,15 B 60,30'] }).figure)
      .toMatchObject({ grid: true, columns: EXAM_PAPER_LIMITS.figureColumns, rows: 32 });
    expect(one({ type: 'figure' }).figure).toMatchObject({ grid: true, columns: 32, rows: 10, shapes: '' });
    expect(one({ type: 'fill_blank', shapes: ['A 2,2'], lines: ['a .....'] }).figure).toBeNull();
  });

  it('reads a chart’s bars with their values, to read or to draw, and drops a line listing the bars again', () => {
    const drawn = one({
      type: 'chart', draws: true, instruction: 'أمثل بالأعمدة :', lines: ['يناير | فبراير', 'ملاحظة'],
      rows: [{ text: 'يناير', answer: '30' }, { text: 'فبراير', answer: '20' }, { text: '', answer: '5' }],
    });
    expect(drawn).toMatchObject({ chart: 'draw', prompt: 'أمثل بالأعمدة :\nملاحظة', pairs: [{ left: 'يناير', right: '30' }, { left: 'فبراير', right: '20' }] });
    expect(one({ type: 'chart', rows: [{ text: '2019', answer: '' }] }).chart).toBe('read');
    // Only a chart is drawn.
    expect(one({ draws: true }).chart).toBe('read');
  });

  it('keeps where a question’s own picture is printed, and no box too small or on no page', () => {
    const box = { page: 2, left: 4, top: 67, right: 32, bottom: 85 };
    expect(one({ type: 'problem', picture: box, rows: [{ text: 'a', answer: '' }] }).picture).toEqual(box);
    expect(one({ picture: { ...box, right: 140 } }).picture).toEqual({ ...box, right: 100 });
    expect(one({ picture: { ...box, page: 0 } }).picture).toBeNull();
    expect(one({ picture: { ...box, page: 1.5 } }).picture).toBeNull();
    expect(one({ picture: { ...box, right: 5 } }).picture).toBeNull();
    expect(one({ picture: null }).picture).toBeNull();
  });

  it('drops a bullet before an operation or a problem’s question, never a minus sign', () => {
    expect(one({ type: 'problem', rows: [{ text: '* مبلغ التخفيض', answer: '' }, { text: '- le prix', answer: '' }] }).pairs.map((pair) => pair.left)).toEqual(['مبلغ التخفيض', 'le prix']);
    expect(one({ type: 'operations', rows: [{ text: '-3 + 5', answer: '' }] }).pairs[0].left).toBe('-3 + 5');
    // The editor letters a problem's questions itself: the paper's own letters go.
    expect(one({ type: 'problem', rows: [{ text: 'أ-أحسب المساحة الجانبية', answer: '' }, { text: 'b) Calcule le prix.', answer: '' }] }).pairs.map((pair) => pair.left))
      .toEqual(['أحسب المساحة الجانبية', 'Calcule le prix.']);
    expect(one({ type: 'problem', rows: [{ text: 'Achète 3 cahiers', answer: '' }] }).pairs[0].left).toBe('Achète 3 cahiers');
  });

  it('gives labels waiting for their answer the dots the model left out', () => {
    expect(one({ instruction: 'J’écris tous les diviseurs de 30 et 15', lines: ['30 :', '15 :', 'Les diviseurs communs :'], answerLines: 3 }))
      .toMatchObject({ type: 'fill_blank', lines: 0, prompt: 'J’écris tous les diviseurs de 30 et 15\n30 : .....\n15 : .....\nLes diviseurs communs : .....' });
    // One label alone is a question answered below it.
    expect(one({ lines: ['Réponse :'], answerLines: 2 })).toMatchObject({ type: 'short_answer', lines: 2 });
  });

  it('leaves a picture cut from the page for the editor to mark', () => {
    const question = EXAM_PAPER_IMPORT_SCHEMA.properties.parts.items.properties.questions.items;
    expect(question.properties.check.enum).not.toContain('cropped');
    expect(question.properties.check.enum).toContain('mistake');
    expect(question.properties.check.enum).not.toContain('signs');
    expect(one({ check: 'cropped' }).review).toBeNull();
  });

  it('reads anything unexpected safely: an unknown type as a short answer, points in quarter points, lines within the paper’s', () => {
    expect(one({ type: 'essay', points: 1.3, answerLines: 99, instruction: 12 })).toMatchObject({ type: 'short_answer', points: 1.25, lines: EXAM_PAPER_LIMITS.lines, mark: 'underline', prompt: '' });
    expect(one({ points: -3, answerLines: -1 })).toMatchObject({ points: 0, lines: 0 });
    // No points printed: 0, for the builder to share the exam's.
    expect(one({ points: 'two' }).points).toBe(0);
    expect(one({ type: 'mark', mark: 'bold' }).mark).toBe('underline');
    expect(readImportedPaper(null)).toEqual({ text: null, parts: [] });
    expect(readImportedPaper({ readingText: { body: '  ' }, parts: 'none' })).toEqual({ text: null, parts: [] });
  });

  it('cuts texts and lists to the paper’s limits, and never answers more questions than a paper holds', () => {
    const long = readImportedPaper({
      readingText: { title: '', body: 'x'.repeat(EXAM_PAPER_LIMITS.textBody + 50) },
      parts: [{
        title: 'y'.repeat(500),
        questions: [
          question({ instruction: 'p'.repeat(EXAM_PAPER_LIMITS.prompt + 1) }),
          question({ type: 'mcq', choices: Array.from({ length: 12 }, (_, index) => ({ text: `c${index}`, correct: false })) }),
          question({ type: 'table', columns: Array.from({ length: 12 }, () => 'h'), cells: Array.from({ length: 30 }, () => Array.from({ length: 12 }, () => '')) }),
        ],
      }],
    });
    expect(long.text?.body).toHaveLength(EXAM_PAPER_LIMITS.textBody);
    expect(long.parts[0].title).toHaveLength(EXAM_PAPER_LIMITS.partTitle);
    const [prompt, choices, table] = long.parts[0].questions;
    expect(prompt.prompt).toHaveLength(EXAM_PAPER_LIMITS.prompt);
    expect(choices.choices).toHaveLength(EXAM_PAPER_LIMITS.choices);
    expect(table.table.columns).toHaveLength(EXAM_PAPER_LIMITS.tableColumns);
    expect(table.table.rows).toHaveLength(EXAM_PAPER_LIMITS.tableRows);
    expect(table.table.rows[0]).toHaveLength(EXAM_PAPER_LIMITS.tableColumns);

    const many = readImportedPaper({ parts: Array.from({ length: 30 }, () => ({ title: '', questions: Array.from({ length: 10 }, () => question()) })) });
    expect(many.parts.length).toBeLessThanOrEqual(EXAM_PAPER_LIMITS.parts);
    expect(many.parts.reduce((sum, part) => sum + part.questions.length, 0)).toBe(EXAM_PAPER_LIMITS.questions);
  });
});

describe('what the builder may send', () => {
  const ok = (body: unknown) => examPaperImportDto.safeParse(body).success;

  it('takes a Word file’s text, one PDF, or photos of the pages', () => {
    expect(ok({ language: 'fr', text: '1) Question (1p)' })).toBe(true);
    expect(ok({ language: 'ar', files: [pdf] })).toBe(true);
    expect(ok({ language: 'ar', files: [photo, photo, photo] })).toBe(true);
    expect(ok({ language: 'ar', files: [pdf], fresh: true })).toBe(true);
  });

  it('refuses nothing to read, a PDF with other files, too many files, other kinds and what is not base64', () => {
    expect(ok({ language: 'fr' })).toBe(false);
    expect(ok({ language: 'fr', text: '   ', files: [] })).toBe(false);
    expect(ok({ language: 'fr', files: [pdf, photo] })).toBe(false);
    expect(ok({ language: 'fr', files: [pdf, pdf] })).toBe(false);
    expect(ok({ language: 'fr', files: Array.from({ length: 7 }, () => photo) })).toBe(false);
    expect(ok({ language: 'fr', files: [{ mediaType: 'image/svg+xml', data: 'PHN2Zz4=' }] })).toBe(false);
    expect(ok({ language: 'fr', files: [{ ...pdf, data: 'not base64!' }] })).toBe(false);
    expect(ok({ language: 'en', text: 'x' })).toBe(false);
    expect(ok({ language: 'fr', text: 'x', model: 'openai/gpt-6' })).toBe(false);
  });
});

describe('the OpenRouter key', () => {
  it('is the AI settings’ when they choose OpenRouter on its own address, else the environment’s', () => {
    expect(importKey({ provider: 'openrouter', apiKey: 'saved', baseUrl: 'https://openrouter.ai/api/v1/' }, 'env')).toBe('saved');
    expect(importKey({ provider: 'openrouter', apiKey: 'saved', baseUrl: null }, 'env')).toBe('saved');
    expect(importKey({ provider: 'openrouter', apiKey: 'saved', baseUrl: 'https://proxy.example/v1' }, 'env')).toBe('env');
    expect(importKey({ provider: 'cerebras', apiKey: 'theirs', baseUrl: null }, 'env')).toBe('env');
    expect(importKey(null, undefined)).toBeUndefined();
  });
});
