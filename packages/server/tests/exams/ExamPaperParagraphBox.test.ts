import { describe, expect, it } from 'bun:test';
import { examPaperFreeBlocksDto } from '../../src/modules/exams/ExamPaperDto';

const LINE = { width: 0.5, color: 'a6a6a6', space: 4 };
const text = (layout: object) => [{ id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Domaine'], layout: [{ index: 0, ...layout }] }];
const takes = (layout: object) => examPaperFreeBlocksDto.safeParse(text(layout)).success;

describe('a paragraph’s colour and lines on save', () => {
  it('are kept: a colour, a line over it, under it or both', () => {
    for (const layout of [{ shading: 'dde7f3' }, { lines: { top: LINE } }, { lines: { bottom: { width: 1.5, color: '000000' } } }, { lines: { top: LINE, bottom: LINE } }]) expect(takes(layout)).toBe(true);
    expect(examPaperFreeBlocksDto.parse(text({ lines: { top: LINE, bottom: LINE } }))[0]).toMatchObject({ layout: [{ lines: { top: LINE, bottom: LINE } }] });
  });

  it('are refused when the editor could not open them', () => {
    for (const layout of [{ shading: 'red' }, { shading: 'DDE7F3' }, { lines: {} }, { lines: { left: LINE } }, { lines: { top: { ...LINE, space: 32 } } }, { lines: { top: { ...LINE, width: 0 } } }]) expect(takes(layout)).toBe(false);
  });
});
