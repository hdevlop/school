import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_IMPORT_LIMITS, examPaperPictureMark } from '@sms/contracts';
import { EXAM_PAPER_IMPORT_SCHEMA, examPaperImportBody, readImportedPaper, unmarked, withWordMarks } from '../../src/modules/exams/examPaperImport';
import { examPaperImportDto } from '../../src/modules/exams/ExamPaperImportDto';

/** A Word file's pictures and layout in the AI import: what the model is sent, and its marks read back. */

const picture = { mediaType: 'image/jpeg' as const, data: '/9j/4AAQSkZJRg==' };
const question = (change: Record<string, unknown> = {}) => ({ type: 'short_answer', instruction: 'Pourquoi ?', points: 2, check: '', lines: [], answerLines: 2, layout: '', ...change });
const one = (change: Record<string, unknown>, text?: string) => readImportedPaper({ parts: [{ title: '', questions: [question(change)] }] }, text).parts[0].questions[0];

describe('a Word file’s pictures in the request', () => {
  it('follows the text with each picture after its mark, and a word on what to do with the marks', () => {
    const body = examPaperImportBody('m/x', { language: 'ar', text: 'أصل كل صورة باسمها:\n[picture 1] قط', pictures: [picture, picture] });
    const content = (body.messages[1] as { content: any[] }).content;
    expect(content[1]).toEqual({ type: 'text', text: 'أصل كل صورة باسمها:\n[picture 1] قط' });
    expect(content[2].text).toContain('Copy every mark');
    expect(content.slice(3).map((part) => part.type === 'text' ? part.text : part.image_url.url)).toEqual([
      '[picture 1]', `data:image/jpeg;base64,${picture.data}`, '[picture 2]', `data:image/jpeg;base64,${picture.data}`,
    ]);
  });

  it('sends no word on pictures when there are none', () => {
    const body = examPaperImportBody('m/x', { language: 'fr', text: '1) Calcule' });
    const { content } = body.messages[1] as { content: any[] };
    expect(content).toHaveLength(2);
    // Beside a paper's own text: numbered instructions inside an exercise are questions of their own.
    expect(content[0].text).toContain('each of those is a question of its own');
    const scanned = examPaperImportBody('m/x', { language: 'fr', files: [{ mediaType: 'application/pdf', data: 'JVBERi0=' }] });
    expect((scanned.messages[1] as { content: any[] }).content[0].text).not.toContain('each of those');
  });

  it('asks for the layout in one field: two would make the grammar too large', () => {
    const fields = EXAM_PAPER_IMPORT_SCHEMA.properties.parts.items.properties.questions.items.properties;
    expect(fields.layout).toEqual({ type: 'string', enum: ['', 'two_per_line', 'three_per_line', 'seyes_lines'] });
    expect('perLine' in fields || 'seyes' in fields).toBe(false);
  });

  it('takes the pictures with the text, small and few enough', () => {
    const ok = (body: unknown) => examPaperImportDto.safeParse(body).success;
    expect(ok({ language: 'ar', text: '[picture 1] قط', pictures: [picture] })).toBe(true);
    expect(ok({ language: 'ar', text: 'x', pictures: Array.from({ length: EXAM_PAPER_IMPORT_LIMITS.pictures + 1 }, () => picture) })).toBe(false);
    expect(ok({ language: 'ar', text: 'x', pictures: [{ mediaType: 'image/gif', data: 'R0lGOD==' }] })).toBe(false);
    expect(ok({ language: 'ar', text: 'x', pictures: [{ ...picture, data: 'not base64!' }] })).toBe(false);
    expect(ok({ language: 'ar', text: 'x', pictures: [{ ...picture, data: 'A'.repeat(EXAM_PAPER_IMPORT_LIMITS.picture + 4) }] })).toBe(false);
    // Pictures alone are nothing to read.
    expect(ok({ language: 'ar', pictures: [picture] })).toBe(false);
  });
});

describe('a picture mark', () => {
  it('is taken out of its text, its number kept when it names a picture sent', () => {
    expect(unmarked('..........تحب لعب كرة القدم ؟   [picture 4]')).toEqual({ text: '..........تحب لعب كرة القدم ؟', pictures: [4] });
    expect(unmarked('[Picture 2] le chat [picture 3]')).toEqual({ text: 'le chat', pictures: [2, 3] });
    // Without a number, or past the pictures sent: no picture.
    expect(unmarked('[picture] le chat')).toEqual({ text: 'le chat', pictures: [] });
    expect(unmarked(`le chat ${examPaperPictureMark(EXAM_PAPER_IMPORT_LIMITS.pictures + 1)}`)).toEqual({ text: 'le chat', pictures: [] });
    // A line of marks alone goes; the others keep their words and spaces.
    expect(unmarked('Le texte :\n[picture 1]\nIl était   une fois.')).toEqual({ text: 'Le texte :\nIl était   une fois.', pictures: [1] });
    expect(unmarked('sans image')).toEqual({ text: 'sans image', pictures: [] });
  });
});

describe('the model’s answer with a Word file’s pictures', () => {
  it('gives a choice its picture, and keeps a choice that is a picture alone', () => {
    const mcq = one({ type: 'mcq', instruction: 'Entoure l’animal qui vole :', choices: [{ text: '[picture 1] un oiseau', correct: false }, { text: '[picture 2]', correct: false }, { text: '', correct: false }] });
    expect(mcq.choices).toEqual([{ text: 'un oiseau', correct: false, picture: 1 }, { text: '', correct: false, picture: 2 }]);
    expect(mcq.review).toBeNull();
  });

  it('gives a statement or a row to rewrite its picture, and an operation none', () => {
    const statements = one({ type: 'true_false', rows: [{ text: '[picture 1] Le chat aboie.', answer: '' }, { text: '[picture 2]', answer: '' }] });
    expect(statements.pairs).toEqual([{ left: 'Le chat aboie.', right: '', leftPicture: 1 }, { left: '', right: '', leftPicture: 2 }]);
    const names = one({ type: 'transform', instruction: 'أكتب اسم كل صورة', rows: [{ text: '[picture 3] .....', answer: '' }] });
    expect(names.pairs).toEqual([{ left: '', right: '', leftPicture: 3 }]);
    const sums = one({ type: 'operations', rows: [{ text: '[picture 4] 12 + 5', answer: '' }] });
    expect(sums.pairs).toEqual([{ left: '12 + 5', right: '' }]);
    expect(sums.review).toBe('picture');
  });

  it('keeps each matching item’s picture with its words, through the links', () => {
    const matching = one({ type: 'matching', instruction: 'أصل كل صورة باسمها:', left: ['[picture 2]', '[picture 3]'], right: ['مغص', 'دنب'], links: [2, 1] });
    expect(matching.pairs).toEqual([{ left: '', right: 'دنب', leftPicture: 2 }, { left: '', right: 'مغص', leftPicture: 3 }]);
    expect(matching.order).toEqual([1, 0]);
    const pictured = one({ type: 'matching', left: ['سنون', 'بساط'], right: ['[picture 5]', '[picture 4]'], links: [2, 1] });
    expect(pictured.pairs).toEqual([{ left: 'سنون', right: '', rightPicture: 4 }, { left: 'بساط', right: '', rightPicture: 5 }]);
  });

  it('puts a picture beside its line, the instruction’s at its end, and one alone on its line as the question’s own', () => {
    const fill = one({
      type: 'fill_blank',
      instruction: 'أضع الأسلوب مكان النقط :',
      lines: ['............ذهب التلاميذ إلى الرحلة ؟ [picture 1]', '........... يعيش الذئب ؟', '[picture 2] ......... لم تنجز واجباتك؟'],
    });
    expect(fill.prompt).toBe('أضع الأسلوب مكان النقط :\n............ذهب التلاميذ إلى الرحلة ؟\n........... يعيش الذئب ؟\n......... لم تنجز واجباتك؟');
    expect(fill.linePictures).toEqual([0, 1, 0, 2]);
    expect(fill.pictures).toBeUndefined();

    const verb = one({ type: 'transform', instruction: 'أحول الفعل حسب الضمير المناسب: لعب [picture 5]', rows: [{ text: 'نحن', answer: '' }] });
    expect(verb.prompt).toBe('أحول الفعل حسب الضمير المناسب: لعب');
    expect(verb.linePictures).toEqual([5]);

    const figure = one({ type: 'fill_blank', instruction: 'Je mesure les segments :', lines: ['[picture 2]', 'Le segment [AB] mesure : ..... cm'] });
    expect(figure.prompt).toBe('Je mesure les segments :\nLe segment [AB] mesure : ..... cm');
    expect(figure.pictures).toEqual([2]);
    expect(figure.linePictures).toBeUndefined();
  });

  it('keeps a picture line’s place when the instruction is empty', () => {
    const lines = one({ type: 'fill_blank', instruction: '', lines: ['Le chat ..... [picture 1]', 'Le chien .....'] });
    expect(lines.prompt).toBe('Le chat .....\nLe chien .....');
    expect(lines.linePictures).toEqual([1]);
  });

  it('drops a mark where no picture prints, and asks for the picture to be checked', () => {
    const lost = one({ type: 'reorder', instruction: 'Range les phrases :', sentences: ['[picture 1] Il mange.', 'Il dort.'], correctOrder: [2, 1] });
    expect(lost.sentences).toEqual(['Il dort.', 'Il mange.']);
    expect(lost.review).toBe('picture');
    // A second picture beside one line has no place either.
    expect(one({ type: 'fill_blank', instruction: 'x', lines: ['Le chat ..... [picture 1] [picture 2]'] }).review).toBe('picture');
    // Nor a picture the browser could not show.
    expect(one({ type: 'fill_blank', instruction: 'x', lines: ['Le chat ..... [picture]'] }).review).toBe('picture');
    // A reading text or a part title keeps its words only.
    const paper = readImportedPaper({ readingText: { title: 'Le loup [picture 1]', body: 'Il était une fois.\n[picture 2]\nFin.' }, parts: [{ title: 'Lecture [picture 3]', questions: [question()] }] });
    expect(paper.text).toEqual({ title: 'Le loup', body: 'Il était une fois.\nFin.' });
    expect(paper.parts[0].title).toBe('Lecture');
  });

  it('drops the model’s « picture » on a question whose every mark found its place', () => {
    expect(one({ type: 'transform', check: 'picture', instruction: 'أحول الفعل: لعب [picture 5]', rows: [{ text: 'نحن', answer: '' }] }).review).toBeNull();
    // Without marks, or with one lost, it stays.
    expect(one({ check: 'picture' }).review).toBe('picture');
    expect(one({ type: 'fill_blank', check: 'picture', instruction: 'x [picture 1]', sentences: ['[picture 2] y'] }).review).toBe('picture');
  });

  it('gives a figure drawn from the shape bank no picture of its own', () => {
    const drawn = one({ type: 'short_answer', instruction: 'Calcule l’aire :', lines: ['[picture 1]'], shape: { kind: 'square', measures: ['side: 4 cm'], corners: '', pieces: [] } });
    expect(drawn.shape?.kind).toBe('square');
    expect(drawn.pictures).toBeUndefined();
    expect(drawn.review).toBe('shape');
  });
});

describe('a question’s layout as read', () => {
  it('sets its items 2 or 3 to a line, and nothing else', () => {
    expect(one({ type: 'mcq', layout: 'two_per_line', choices: [{ text: 'a', correct: false }, { text: 'b', correct: false }] }).perLine).toBe(2);
    expect(one({ type: 'true_false', layout: 'three_per_line', rows: [{ text: 'a', answer: '' }] }).perLine).toBe(3);
    expect(one({ layout: '' }).perLine).toBeUndefined();
    // Lines printed with several items each stay as printed: set side by side, two lines would share one row.
    expect(one({ type: 'mark', layout: 'three_per_line', lines: ['{a} b {c}', 'd {e} f'] }).perLine).toBeUndefined();
    expect(one({ type: 'fill_blank', layout: 'two_per_line', lines: ['طبيب ..... منزل .....'] }).perLine).toBeUndefined();
    // Split one to a line, they may.
    expect(one({ type: 'fill_blank', layout: 'two_per_line', lines: ['*المعلمتان.....', '*المهندسان.....'] }).perLine).toBe(2);
    expect(one({ layout: 'four_per_line' }).perLine).toBeUndefined();
  });

  it('answers on Seyès lines only a question answered on lines', () => {
    const copy = one({ type: 'writing', instruction: 'النقل', answerLines: 8, layout: 'seyes_lines' });
    expect(copy.ruling).toBe('seyes');
    expect(copy.lines).toBe(8);
    expect(one({ type: 'short_answer', layout: 'seyes_lines' }).ruling).toBe('seyes');
    expect(one({ type: 'mcq', layout: 'seyes_lines', choices: [{ text: 'a', correct: false }] }).ruling).toBeUndefined();
    expect(one({ type: 'writing', layout: '' }).ruling).toBeUndefined();
  });
});

describe('pictures the model left out', () => {
  const TEXT = [
    '[picture 1]\tContrôle continu',
    '4- أحول الفعل حسب الضمير المناسب:  لعب  [picture 5]',
    '............ذهب التلاميذ إلى الرحلة ؟  [picture 2]',
    '*المعلمتان.....   [picture 3]\tقط [picture 4]',
    'وحدها [picture 6]',
    'وحدها [picture 7]',
  ].join('\n');

  it('come back beside the words the Word file prints them with', () => {
    const paper = readImportedPaper({
      parts: [{
        title: '',
        questions: [
          question({ type: 'transform', check: 'picture', instruction: 'أحول الفعل حسب الضمير المناسب: لعب', rows: [{ text: 'نحن', answer: '' }] }),
          question({ type: 'fill_blank', instruction: 'أضع الأسلوب', lines: ['............ذهب التلاميذ إلى الرحلة ؟'] }),
          question({ type: 'mcq', instruction: 'x', choices: [{ text: 'قط', correct: false }, { text: 'كلب', correct: false }] }),
          question({ type: 'matching', instruction: 'y', left: ['*المعلمتان.....'], right: ['قط'], links: [1] }),
        ],
      }],
    }, TEXT);
    const [verb, fill, mcq, matching] = paper.parts[0].questions;
    // A number before the instruction is no matter; the model's « picture » goes with the picture found.
    expect(verb.linePictures).toEqual([5]);
    expect(verb.review).toBeNull();
    expect(fill.linePictures).toEqual([0, 2]);
    expect(mcq.choices[0].picture).toBe(4);
    expect(mcq.choices[1].picture).toBeUndefined();
    // Picture 4 is the choice's already: once on the paper.
    expect(matching.pairs[0]).toEqual({ left: '*المعلمتان.....', right: 'قط', leftPicture: 3 });
  });

  it('never twice, never for words found with two pictures, and never for a word alone', () => {
    const text = 'Le chat [picture 1]\nLe chat [picture 2]\nLe chien [picture 3]\nA [picture 4]';
    const paper = readImportedPaper({
      parts: [{
        title: '',
        questions: [
          question({ type: 'fill_blank', instruction: 'x', lines: ['Le chat', 'Le chien [picture 3]'] }),
          question({ type: 'mcq', instruction: 'y', choices: [{ text: 'Le chien', correct: false }, { text: 'A', correct: false }] }),
        ],
      }],
    }, text);
    const [fill, mcq] = paper.parts[0].questions;
    expect(fill.linePictures).toEqual([0, 0, 3]);
    expect(mcq.choices.map((choice) => choice.picture)).toEqual([undefined, undefined]);
  });

  it('leaves a paper alone without a Word file’s text or its marks', () => {
    const paper = readImportedPaper({ parts: [{ title: '', questions: [question({ type: 'fill_blank', lines: ['Le chat'] })] }] });
    expect(withWordMarks(paper, undefined)).toBe(paper);
    expect(withWordMarks(paper, 'Le chat')).toBe(paper);
  });
});
