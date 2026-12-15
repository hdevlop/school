import { describe, expect, it } from 'bun:test';
import { BLOCK, PAGE_BODY_PX, paginate, readKey, samePages, type MeasuredBlock } from '@/features/Exams/paper/config/paperPages';

/** Blocks stacked one after another, each `height` tall with `gap` between them. */
const stack = (items: Array<[key: string, height: number]>, gap = 0): MeasuredBlock[] => {
  let top = 0;
  return items.map(([key, height]) => {
    const block = { key, top, bottom: top + height };
    top += height + gap;
    return block;
  });
};

describe('paginate', () => {
  it('keeps a paper that fits on one page', () => {
    expect(paginate(stack([[BLOCK.header, 150], [BLOCK.question('a'), 300], [BLOCK.closing, 30]]), 1000)).toEqual([
      [BLOCK.header, BLOCK.question('a'), BLOCK.closing],
    ]);
  });

  it('starts a new page with the question that does not fit, never cutting it', () => {
    const pages = paginate(stack([[BLOCK.header, 150], [BLOCK.question('a'), 400], [BLOCK.question('b'), 450], [BLOCK.question('c'), 100]], 10), 1000);
    expect(pages).toEqual([[BLOCK.header, BLOCK.question('a')], [BLOCK.question('b'), BLOCK.question('c')]]);
  });

  it('counts a page from its first block, so the gaps on the page before do not', () => {
    const pages = paginate(stack([['q:a', 600], ['q:b', 600], ['q:c', 390]], 0), 1000);
    expect(pages).toEqual([['q:a'], ['q:b', 'q:c']]);
  });

  it('takes a part heading along with its first question', () => {
    const pages = paginate(stack([['q:a', 900], [BLOCK.part('p2'), 30], ['q:b', 200]]), 1000);
    expect(pages).toEqual([['q:a'], [BLOCK.part('p2'), 'q:b']]);
  });

  it('begins a page at a page break, its part heading with it, and never leaves a page empty', () => {
    const broken = (key: string, height: number): MeasuredBlock => ({ key, top: 0, bottom: height, breakBefore: true });
    const blocks = stack([[BLOCK.header, 100], ['q:a', 100], [BLOCK.part('p2'), 30], ['q:b', 100], ['q:c', 100]]);
    blocks[3] = { ...broken('q:b', 100), top: blocks[3].top, bottom: blocks[3].bottom };
    expect(paginate(blocks, 1000)).toEqual([[BLOCK.header, 'q:a'], [BLOCK.part('p2'), 'q:b', 'q:c']]);
    // A break on what already begins a page changes nothing.
    const first = stack([[BLOCK.part('p1'), 30], ['q:a', 100]]);
    first[1] = { ...first[1], breakBefore: true };
    expect(paginate(first, 1000)).toEqual([[BLOCK.part('p1'), 'q:a']]);
  });

  it('takes the last question along with the closing line', () => {
    const pages = paginate(stack([['q:a', 500], ['q:b', 480], [BLOCK.closing, 40]]), 1000);
    expect(pages).toEqual([['q:a'], ['q:b', BLOCK.closing]]);
  });

  it('gives a block taller than a page a page of its own', () => {
    const pages = paginate(stack([['q:a', 100], [BLOCK.text, 1500], ['q:b', 100]]), 1000);
    expect(pages).toEqual([['q:a'], [BLOCK.text], ['q:b']]);
  });

  it('keeps a question with rows whole when it fits on a page of its own', () => {
    const table = { key: 'q:t', top: 600, bottom: 1100, rows: [{ top: 650, bottom: 1100 }], lead: 20 };
    expect(paginate([{ key: 'q:a', top: 0, bottom: 590 }, table], 1000)).toEqual([['q:a'], ['q:t']]);
  });

  it('continues a question taller than a page row by row, from where the page has room', () => {
    // A head 40 tall, then twenty rows of 100: 2040 in all, from 300.
    const rows = Array.from({ length: 20 }, (_, index) => ({ top: 340 + index * 100, bottom: 440 + index * 100 }));
    const table = { key: 'q:t', top: 300, bottom: 2340, rows, lead: 30 };
    const pages = paginate([{ key: BLOCK.header, top: 0, bottom: 290 }, table, { key: BLOCK.closing, top: 2360, bottom: 2390 }], 1000);
    // Page 1 to 1000: rows 0–6 (bottom 1040 > 1000 stops at row 6). Then 30 of header and 9 rows a page.
    expect(pages).toEqual([
      [BLOCK.header, 'q:t@0-6'],
      ['q:t@6-15'],
      ['q:t@15-', BLOCK.closing],
    ]);
  });

  it('starts a tall question on the next page when not even its first row fits', () => {
    const rows = Array.from({ length: 15 }, (_, index) => ({ top: 990 + index * 100, bottom: 1090 + index * 100 }));
    const pages = paginate([{ key: 'q:a', top: 0, bottom: 950 }, { key: 'q:t', top: 960, bottom: 2490, rows, lead: 0 }], 1000);
    expect(pages[0]).toEqual(['q:a']);
    expect(pages[1][0]).toBe('q:t@0-9');
  });

  it('reads a page key back to its block and rows', () => {
    expect(readKey('q:t@6-15')).toEqual({ key: 'q:t', range: { from: 6, to: 15 } });
    expect(readKey('q:t@15-')).toEqual({ key: 'q:t', range: { from: 15, to: null } });
    expect(readKey('q:a')).toEqual({ key: 'q:a', range: { from: 0, to: null } });
  });

  it('measures an A4 page inside the sheet padding', () => {
    // 297 mm less 10 mm above and 11 mm below.
    expect(PAGE_BODY_PX).toBeCloseTo((276 / 25.4) * 96, 5);
  });
});

describe('samePages', () => {
  it('tells an unchanged layout from a changed one', () => {
    expect(samePages([['a'], ['b']], [['a'], ['b']])).toBe(true);
    expect(samePages([['a', 'b']], [['a'], ['b']])).toBe(false);
    expect(samePages(null, [['a']])).toBe(false);
  });
});
