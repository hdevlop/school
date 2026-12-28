import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_BOLD_LIMIT } from '@sms/contracts';
import { saveExamPaperDto } from '../../src/modules/exams/ExamPaperDto';

/** A vowelization passage; "الرَّبِيعِ" stores shadda before fatha, an order NFC would rewrite. */
const BODY = 'فِي صَبَاحِ يَوْمٍ مِنْ أَيَّامِ الرَّبِيعِ، دعا أبا أنير جِيرَانَهُ هٰذِهِ سَنَةَ 2016.';

const paper = (text: Record<string, unknown>) => ({
  paper: {
    version: 1,
    title: '',
    language: 'ar',
    header: {
      kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20,
    },
    text: { none: false, title: '', body: BODY, source: '', ...text },
    parts: [],
  },
});

const parse = (text: Record<string, unknown>) => saveExamPaperDto.parse(paper(text)).paper.text;

describe('the reading text bold runs on save', () => {
  it('stores the text exactly as typed, never normalized', () => {
    expect(BODY.normalize('NFC')).not.toBe(BODY);
    const start = BODY.indexOf('دعا');
    const saved = parse({ bold: [{ start, end: start + 'دعا أبا أنير'.length }] });
    expect(saved.body).toBe(BODY);
    expect(saved.bold).toEqual([{ start, end: start + 'دعا أبا أنير'.length }]);
  });

  it('moves a run edge that falls between a letter and its diacritic onto the whole letter', () => {
    const word = BODY.indexOf('جِيرَانَهُ');
    // From between "ج" and its kasra, to between "ه" and its damma.
    const saved = parse({ bold: [{ start: word + 1, end: word + 'جِيرَانَهُ'.length - 1 }] });
    expect(saved.bold).toEqual([{ start: word, end: word + 'جِيرَانَهُ'.length }]);
  });

  it('orders and merges the runs it is sent', () => {
    const at = (words: string) => ({ start: BODY.indexOf(words), end: BODY.indexOf(words) + words.length });
    expect(parse({ bold: [at('أبا'), at('دعا'), at('أبا أنير')] }).bold).toEqual([at('دعا'), at('أبا أنير')]);
  });

  it('keeps a paper without bold as it was: no bold field', () => {
    expect('bold' in parse({})).toBe(false);
    expect('bold' in parse({ bold: [] })).toBe(false);
    expect('bold' in parse({ bold: [{ start: 3, end: 3 }] })).toBe(false);
  });

  it('refuses offsets that are not offsets, and too many runs', () => {
    expect(saveExamPaperDto.safeParse(paper({ bold: [{ start: -1, end: 4 }] })).success).toBe(false);
    expect(saveExamPaperDto.safeParse(paper({ bold: [{ start: 1.5, end: 4 }] })).success).toBe(false);
    expect(saveExamPaperDto.safeParse(paper({ bold: [{ start: 1, end: 4, type: 'italic' }] })).success).toBe(false);
    const many = Array.from({ length: EXAM_PAPER_BOLD_LIMIT + 1 }, (_, index) => ({ start: index, end: index + 1 }));
    expect(saveExamPaperDto.safeParse(paper({ bold: many })).success).toBe(false);
  });
});

/** A paper with one part holding `question`, and the header and text given. */
const withQuestion = (question: Record<string, unknown>, extra: { header?: Record<string, unknown>; text?: Record<string, unknown> } = {}) => {
  const base = paper(extra.text ?? {});
  return {
    paper: {
      ...base.paper,
      header: { ...base.paper.header, ...extra.header },
      parts: [{
        id: 'p1', title: '', planned: 0,
        questions: [{
          id: 'q1', type: 'mark', prompt: '', points: 1, choices: [], correctChoiceId: null, answer: null,
          expected: '', lines: 0, sentences: [], ...question,
        }],
      }],
    },
  };
};

describe('underlined words, marked words and the paper layout on save', () => {
  it('stores a question’s underlined runs on whole characters of its prompt, and none when empty', () => {
    const prompt = 'أسطّر الفعل:\nيَلْعَبُ الطِّفْلُ';
    const word = prompt.indexOf('يَلْعَبُ');
    const saved = saveExamPaperDto.parse(withQuestion({ prompt, underline: [{ start: word + 1, end: word + 'يَلْعَبُ'.length - 1 }] }));
    expect(saved.paper.parts[0].questions[0].underline).toEqual([{ start: word, end: word + 'يَلْعَبُ'.length }]);
    expect('underline' in saveExamPaperDto.parse(withQuestion({ prompt, underline: [] })).paper.parts[0].questions[0]).toBe(false);
  });

  it('stores the reading text’s underlined runs beside its bold ones, and its line numbers', () => {
    const at = (words: string) => ({ start: BODY.indexOf(words), end: BODY.indexOf(words) + words.length });
    const saved = parse({ bold: [at('دعا')], underline: [at('أبا أنير')], lineNumbers: true });
    expect(saved).toMatchObject({ bold: [at('دعا')], underline: [at('أبا أنير')], lineNumbers: true });
  });

  it('stores a question’s bold and italic runs beside its underlined ones, and its page break', () => {
    const prompt = 'Lis la phrase :\nLe chat dort sur le mur.';
    const at = (words: string) => ({ start: prompt.indexOf(words), end: prompt.indexOf(words) + words.length });
    const saved = saveExamPaperDto.parse(withQuestion({ prompt, bold: [at('chat')], italic: [at('le mur')], underline: [at('dort')], pageBreak: true }));
    expect(saved.paper.parts[0].questions[0]).toMatchObject({ bold: [at('chat')], italic: [at('le mur')], underline: [at('dort')], pageBreak: true });
    const plain = saveExamPaperDto.parse(withQuestion({ prompt, bold: [], italic: [] })).paper.parts[0].questions[0];
    expect('bold' in plain || 'italic' in plain || 'pageBreak' in plain).toBe(false);
    expect(() => saveExamPaperDto.parse(withQuestion({ prompt, pageBreak: 'yes' }))).toThrow();
  });

  it('stores the reading text’s italic runs', () => {
    const at = (words: string) => ({ start: BODY.indexOf(words), end: BODY.indexOf(words) + words.length });
    expect(parse({ italic: [at('دعا')] })).toMatchObject({ italic: [at('دعا')] });
    expect('italic' in parse({ italic: [] })).toBe(false);
  });

  it('takes a mark question’s way of marking, the coefficient and the numbering, and refuses others', () => {
    const saved = saveExamPaperDto.parse(withQuestion({ prompt: 'Le chat {mange}.', mark: 'circle' }, { header: { coefficient: '2', numbering: 'part', numberStyle: 'exercise', scoring: 'part' } }));
    expect(saved.paper.parts[0].questions[0].mark).toBe('circle');
    expect(saved.paper.header).toMatchObject({ coefficient: '2', numbering: 'part', numberStyle: 'exercise', scoring: 'part' });
    expect(saveExamPaperDto.safeParse(withQuestion({ mark: 'highlight' })).success).toBe(false);
    expect(saveExamPaperDto.safeParse(withQuestion({}, { header: { numbering: 'section' } })).success).toBe(false);
    expect(saveExamPaperDto.safeParse(withQuestion({}, { header: { scoring: 'section' } })).success).toBe(false);
    expect(saveExamPaperDto.safeParse(withQuestion({}, { header: { numberStyle: 'roman' } })).success).toBe(false);
    // How a teacher labels an exercise's sub-questions; none on a paper saved before.
    expect(saveExamPaperDto.parse(withQuestion({ subLabels: 'arabic' })).paper.parts[0].questions[0].subLabels).toBe('arabic');
    expect(saveExamPaperDto.parse(withQuestion({})).paper.parts[0].questions[0].subLabels).toBeUndefined();
    expect(saveExamPaperDto.safeParse(withQuestion({ subLabels: 'roman' })).success).toBe(false);
    expect(saveExamPaperDto.safeParse(withQuestion({ type: 'classify', table: { columns: ['Noms', 'Verbes'], rows: [['chat', 'manger']] } })).success).toBe(true);
  });
});
