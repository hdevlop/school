import { describe, expect, test } from 'bun:test';
import { schoolParagraphMark } from '../../../../src/features/Exams/paper/adapter/schoolExtensions';
import { toDocument } from '../../../../src/features/Exams/paper/adapter/toDocument';
import { BASELINE } from '../baseline/papers';

/** Every mark the editor draws on a paper's document, in its order. */
function marks(paper: Parameters<typeof toDocument>[0]) {
  const mark = schoolParagraphMark(paper);
  return toDocument(paper).blocks.flatMap((block) => (block.kind !== 'text' ? [] : (block.layout ?? []).flatMap((layout) =>
    (layout.annotations ? [mark?.(layout.annotations, { blockId: block.id })] : []))));
}

describe('the points of a written instruction on the editor’s pages', () => {
  test('as the paper prints them: in brackets, in the part’s language', () => {
    expect(marks(BASELINE.mixed.paper)).toEqual(['(2p)', '(1,5p)']);
    expect(marks(BASELINE.table.paper)).toEqual(['(10p)']);
    expect(marks(BASELINE.bilingual.paper)).toEqual(['(2 ن)', '(1 ن)']);
  });

  test('none where a continuous assessment hides its points', () => {
    const { paper } = BASELINE.mixed;
    expect(schoolParagraphMark({ ...paper, header: { ...paper.header, kind: 'continuous', showPoints: false } })).toBeUndefined();
  });

  test('nothing for a note of another kind', () => {
    expect(schoolParagraphMark(BASELINE.mixed.paper)?.({ 'other.note': 3 }, { blockId: 'free:m-one' })).toBeUndefined();
  });
});
