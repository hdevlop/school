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
