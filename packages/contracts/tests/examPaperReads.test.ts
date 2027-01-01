import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_PIECE_VALUES, EXAM_PAPER_READS, examPaperNeeds, readsPapers } from '../src';

const plain = { parts: [], freeBlocks: [] } as any;
const marked = { parts: [{ questions: [{ review: 'marked' }] }] } as any;

describe('what a page must read to write over a paper', () => {
  it('names the pieces in the order they came', () => {
    expect(EXAM_PAPER_PIECE_VALUES).toEqual(['pointsWritten', 'pictureLine', 'correctChoiceIds', 'ungraded', 'planned', 'marked', 'scoreGroup', 'paragraphBox', 'plainLook', 'linesBeside', 'titleBox', 'quarterPoints', 'wordHeader']);
    const grouped = { parts: [{ scoreGroup: 0, questions: [] }] } as any;
    expect(readsPapers(2, [grouped])).toBe(false);
    expect(readsPapers(EXAM_PAPER_READS, [grouped])).toBe(true);
  });
  it('is more for a colour behind a paragraph or a line by it, on the page or in a cell', () => {
    const line = { width: 0.5, color: 'a6a6a6' };
    for (const freeBlocks of [[{ kind: 'text', layout: [{ index: 0, shading: 'dde7f3' }] }], [{ kind: 'text', layout: [{ index: 0, lines: { top: line } }] }], [{ kind: 'table', formats: [{ layout: [{ index: 0, shading: 'dde7f3' }] }] }]]) {
      expect(examPaperNeeds({ parts: [], freeBlocks } as any)).toBe(4);
      expect(readsPapers(3, [{ parts: [], freeBlocks } as any])).toBe(false);
    }
    expect(examPaperNeeds({ parts: [], freeBlocks: [{ kind: 'text', layout: [{ index: 0, align: 'center' }] }, { kind: 'table' }] } as any)).toBe(1);
  });
  it('is more for a paper numbered as typed, an answer begun on the question’s line, or a line over an exercise’s title', () => {
    for (const newer of [{ ...plain, header: { numberStyle: 'plain' } }, { parts: [{ questions: [{ linesBeside: true }] }] }, { parts: [{ titleBox: { shading: 'dde7f3' }, questions: [] }] }] as any[]) {
      expect(examPaperNeeds(newer)).toBe(5);
      expect(readsPapers(4, [newer])).toBe(false);
      expect(readsPapers(EXAM_PAPER_READS, [newer])).toBe(true);
    }
    expect(examPaperNeeds({ ...plain, header: { numberStyle: 'exercise' } })).toBe(1);
  });
  it('is more for a mark that is no half point, wherever the paper says one', () => {
    const [question, part, writing] = [{ points: 1 }, { planned: 2, questions: [] }, { kind: 'text', layout: [{ index: 0, points: 0.5 }] }];
    expect(examPaperNeeds({ header: { totalPoints: 10, finalScale: 10 }, parts: [{ ...part, questions: [question, { points: 0.5, planned: 1.5 }] }], freeBlocks: [writing] } as any)).toBe(2);
    for (const newer of [
      { parts: [{ ...part, questions: [{ points: 0.25 }] }] }, { parts: [{ ...part, questions: [{ points: 1, planned: 1.75 }] }] }, { parts: [{ ...part, planned: 2.25 }] },
      { ...plain, freeBlocks: [{ ...writing, layout: [{ index: 0, points: 0.75 }] }] }, { ...plain, header: { totalPoints: 9.75, finalScale: 10 } },
    ] as any[]) {
      expect(examPaperNeeds(newer)).toBe(6);
      expect(readsPapers(5, [newer])).toBe(false);
      expect(readsPapers(EXAM_PAPER_READS, [newer])).toBe(true);
    }
  });
  it('is more for a Word file’s own header kept aside, which a page from before would lose', () => {
    const newer = { ...plain, wordHeader: [{ kind: 'text', paragraphs: ['École'] }] } as any;
    expect(examPaperNeeds(newer)).toBe(7);
    expect(readsPapers(6, [newer])).toBe(false);
    expect(readsPapers(EXAM_PAPER_READS, [newer])).toBe(true);
  });
  it('is what every build does, until the paper has a newer piece', () => {
    expect([null, undefined, plain, marked].map(examPaperNeeds)).toEqual([1, 1, 1, 2]);
    // Another reason to look again is as old as the AI import.
    expect(examPaperNeeds({ parts: [{ questions: [{ review: 'unclear' }] }] } as any)).toBe(1);
  });
  it('a page that says nothing is one from before; this build reads all it writes', () => {
    expect(readsPapers(undefined, [plain, null])).toBe(true);
    expect(readsPapers(undefined, [plain, marked])).toBe(false);
    expect(readsPapers(1, [marked])).toBe(false);
    expect(readsPapers(EXAM_PAPER_READS, [marked, plain])).toBe(true);
  });
});
