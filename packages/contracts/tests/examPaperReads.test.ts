import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_PIECE_VALUES, EXAM_PAPER_READS, examPaperNeeds, readsPapers } from '../src';

const plain = { parts: [], freeBlocks: [] } as any;
const marked = { parts: [{ questions: [{ review: 'marked' }] }] } as any;

describe('what a page must read to write over a paper', () => {
  it('names the pieces in the order they came', () => {
    expect(EXAM_PAPER_PIECE_VALUES).toEqual(['pointsWritten', 'pictureLine', 'correctChoiceIds', 'ungraded', 'planned', 'marked', 'scoreGroup']);
    const grouped = { parts: [{ scoreGroup: 0, questions: [] }] } as any;
    expect(readsPapers(2, [grouped])).toBe(false);
    expect(readsPapers(EXAM_PAPER_READS, [grouped])).toBe(true);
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
