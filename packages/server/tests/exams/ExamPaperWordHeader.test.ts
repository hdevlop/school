import { describe, expect, it } from 'bun:test';
import { examPaperDto } from '../../src/modules/exams/ExamPaperDto';

const top = { partId: null, beforeQuestionId: null };
const header = [{ id: 'h', kind: 'text', ...top, paragraphs: ['Groupe scolaire', 'Nom : ……'] }];
const paper = (wordHeader?: unknown) => ({
  version: 1, title: 'Contrôle', language: 'fr',
  header: { kind: 'continuous', subject: '', component: '', level: '', session: '', duration: '', direction: '', school: 'École', totalPoints: 20, finalScale: 20, showPoints: true },
  text: { none: true, title: '', body: '' }, freeBlocks: [{ id: 'w', kind: 'text', ...top, paragraphs: ['Calcule.'] }], parts: [],
  ...(wordHeader !== undefined && { wordHeader }),
});
const takes = (wordHeader?: unknown) => examPaperDto.safeParse(paper(wordHeader)).success;

describe('a Word file’s own header kept aside, on save', () => {
  it('is kept as it is sent, beside the writing', () => {
    expect(examPaperDto.parse(paper(header))).toMatchObject({ wordHeader: header });
    expect(examPaperDto.parse(paper())).not.toHaveProperty('wordHeader');
  });

  it('may have the name of the table on the paper that its mark stood in', () => {
    expect(examPaperDto.parse(paper([{ ...header[0], id: 'w' }]))).toMatchObject({ wordHeader: [{ id: 'w' }], freeBlocks: [{ id: 'w' }] });
  });

  it('is refused empty, or standing in an exercise it is no part of', () => {
    expect(takes()).toBe(true);
    expect(takes([])).toBe(false);
    expect(takes([{ ...header[0], partId: 'elsewhere' }])).toBe(false);
    expect(takes([{ ...header[0], kind: 'script' }])).toBe(false);
  });
});
