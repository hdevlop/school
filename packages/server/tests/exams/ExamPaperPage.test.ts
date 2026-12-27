import { describe, expect, it } from 'bun:test';
import { saveExamPaperDto } from '../../src/modules/exams/ExamPaperDto';

const save = (page?: unknown) => saveExamPaperDto.safeParse({
  paper: {
    version: 1, title: '', language: 'fr',
    header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20, ...(page === undefined ? {} : { page }) },
    text: { none: true, title: '', body: '' },
    parts: [],
  },
});
const margins = { top: 10, right: 9, bottom: 11, left: 9 };

describe('a paper’s page on save', () => {
  it('keeps a paper saved before it, with none', () => {
    const result = save();
    expect(result.success).toBe(true);
    if (result.success) expect('page' in result.data.paper.header).toBe(false);
  });

  it('persists the letterhead choice without changing older papers', () => {
    const original = save();
    if (!original.success) throw original.error;
    const { paper } = original.data;
    expect(paper.header.showLetterhead).toBeUndefined();
    const withChoice = (showLetterhead: unknown) => saveExamPaperDto.safeParse({ paper: { ...paper, header: { ...paper.header, showLetterhead } } });
    const hidden = withChoice(false);
    expect(hidden.success && hidden.data.paper.header.showLetterhead === false).toBe(true);
    expect(withChoice('false').success).toBe(false);
  });

  it('keeps its orientation, margins, running lines, numbers and frame', () => {
    const page = { orientation: 'landscape', margins: { top: 8, right: 12.3, bottom: 40, left: 25 }, header: 'Classe A', footer: 'مدرسة', numbers: 'total', frame: 'thick' };
    const result = save(page);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.paper.header.page).toEqual(page as never);
    expect(save({ numbers: 'none', frame: 'none' }).success).toBe(true);
  });

  it('refuses a margin that would not print, a line too long or of several lines, and what it does not know', () => {
    for (const page of [
      { margins: { ...margins, top: 7.9 } }, { margins: { ...margins, left: 40.1 } }, { margins: { top: 10 } },
      { header: 'x'.repeat(121) }, { footer: 'a\nb' },
      { orientation: 'sideways' }, { numbers: 'roman' }, { frame: 'double' }, { size: 'A3' },
    ]) expect([page, save(page).success]).toEqual([page, false]);
  });
});
