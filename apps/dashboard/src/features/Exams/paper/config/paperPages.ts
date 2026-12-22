/**
 * The paper's A4 pages, as the preview shows them and the printer prints them.
 * The paper is laid out once as one flow; each block of it (the letterhead,
 * the reading text, a part's heading, a question) is
 * measured there, and the blocks are dealt onto pages in order. A block that
 * moves to a fresh page if needed. Free writing wraps across sheets by line,
 * and tall questions can continue on the next page by row.
 */

/** The sheet, and the room inside its padding, in millimetres: kept in step with `.exam-paper` in PAPER_CSS. */
export const PAGE_MM = { height: 297, paddingTop: 10, paddingBottom: 11 } as const;
/** The height a usual page's blocks may take, in CSS pixels (96 to the inch); a page set up otherwise, pageRoom (paperPage). */
export const PAGE_BODY_PX = ((PAGE_MM.height - PAGE_MM.paddingTop - PAGE_MM.paddingBottom) * 96) / 25.4;

/** The blocks a paper is made of, as `data-block` names them. */
export const BLOCK = {
  header: 'header',
  text: 'text',
  empty: 'empty',
  table: (id: string) => 'grid:' + id,
  image: (id: string) => 'pic:' + id,
  lines: (id: string) => 'ans:' + id,
  free: (id: string) => 'free:' + id,
  part: (id: string) => `part:${id}`,
  question: (id: string) => `q:${id}`,
} as const;

/** A stretch of a block, from its top to its bottom in the flow. */
export type Span = { top: number; bottom: number };
/**
 * A row of a block; `breakBefore`: it begins a new page (a paragraph after
 * Word's page break); `join`: a cell merged from the row above reaches it, so
 * it begins one only when the rows joined are taller than a page.
 */
export type RowSpan = Span & { breakBefore?: boolean; join?: boolean };

/**
 * A block's place in the flow, its border box measured from the flow's top.
 * A question that can continue on the next page lists its `rows` (a table's,
 * the lines to write on); `lead` is what each continuation repeats above
 * them (a table's header row); `after` is its bottom margin, which the last
 * block of a page still takes inside the sheet. `breakBefore`: a page break
 * before it, as a Word paper's. `keep`: how far down the flow the page must
 * reach for the block's last line to stay on it, the first line of the answer
 * area under it going along. `whole`: an answer area kept in one piece on a
 * page, when it fits one.
 */
export type MeasuredBlock = Span & {
  key: string; rows?: readonly RowSpan[]; lead?: number; after?: number; breakBefore?: boolean; keep?: number; whole?: boolean;
};

/** The rows of a question a page shows: from the first, to the end when `to` is null. */
export type RowRange = { from: number; to: number | null };

/** A question's share of a page: its rows `from` to `to`, `to` empty to the end. */
export const sliceKey = (key: string, from: number, to: number | null) => (from === 0 && to === null ? key : `${key}@${from}-${to ?? ''}`);

/** A page's key read back: the block, and the rows of it the page shows. */
export function readKey(key: string): { key: string; range: RowRange } {
  const at = key.lastIndexOf('@');
  if (at < 0) return { key, range: { from: 0, to: null } };
  const [from, to] = key.slice(at + 1).split('-');
  return { key: key.slice(0, at), range: { from: Number(from), to: to ? Number(to) : null } };
}

/** Browser line boxes include the actual font sizes, list indents and paragraph spacing.
 * Only a line at a page boundary needs a character lookup. */
export type WritingLine = RowSpan & { offset: () => number };

export function measureWriting(block: HTMLElement, origin: number): WritingLine[] {
  const rows: WritingLine[] = [];
  for (const paragraph of block.querySelectorAll<HTMLElement>('[data-paragraph]')) {
    const box = paragraph.getBoundingClientRect();
    const lines: { top: number; bottom: number; node: HTMLElement }[] = [];
    for (const node of paragraph.querySelectorAll<HTMLElement>('[data-offset]')) {
      // A stacked fraction is one box on its line, its terms above and below the others' middle.
      for (const rect of (node.closest('.frac') ?? node).getClientRects()) {
        if (!rect.height) continue;
        const last = lines.at(-1);
        // Adjacent runs and bidi fragments on the same baseline share a line.
        if (last && rect.top < last.bottom - Math.min(rect.height, last.bottom - last.top) / 2) {
          last.top = Math.min(last.top, rect.top);
          last.bottom = Math.max(last.bottom, rect.bottom);
        } else lines.push({ top: rect.top, bottom: rect.bottom, node });
      }
    }
    if (!lines.length) lines.push({ top: box.top, bottom: box.bottom, node: paragraph });
    let top = box.top;
    lines.forEach((line, i) => {
      const next = lines[i + 1];
      const bottom = next ? (line.bottom + next.top) / 2 : box.bottom;
      const y = top;
      rows.push({ top: top - origin, bottom: bottom - origin, breakBefore: !i && paragraph.dataset.pageBreak !== undefined, offset: () => {
        if (!i) return Number(paragraph.dataset.paragraph);
        const text = line.node.firstChild;
        const base = Number(line.node.dataset.offset);
        if (!text || text.nodeType !== Node.TEXT_NODE) return base;
        const probe = document.createRange();
        let low = 0;
        let high = text.textContent?.length ?? 0;
        while (low < high) {
          const mid = (low + high) >> 1;
          probe.setStart(text, mid);
          probe.setEnd(text, mid + 1);
          const rect = probe.getBoundingClientRect();
          if ((rect.top + rect.bottom) / 2 < y) low = mid + 1;
          else high = mid;
        }
        return base + low;
      } });
      top = bottom;
    });
  }
  return rows;
}

export function writingPages(pages: string[][], rows: Map<string, WritingLine[]>) {
  return pages.map((page) => page.map((entry) => {
    if (!entry.startsWith('free:') || !entry.includes('@')) return entry;
    const { key, range } = readKey(entry);
    const lines = rows.get(key);
    if (!lines) return entry;
    return sliceKey(key, lines[range.from].offset(), range.to === null ? null : lines[range.to].offset());
  }));
}

const isPart = (key: string) => key.startsWith('part:');

/** A page's entry: its key, and where its page would start in the flow if it began the page. */
type Entry = { key: string; top: number };

/**
 * The blocks of each page. A page takes blocks while the span from its first
 * block's top to the last one's bottom fits `limit`. A part's heading goes
 * with its first question, so it is not left alone at a page's edge. A question is kept whole, unless it
 * is taller than a page and has rows: then it fills the page and continues on
 * the next, row by row, its table header repeated. A block taller than a page
 * without rows has a page to itself. A block with a page break before it
 * begins a page, its part's heading with it; so does a paragraph of free
 * writing with one, the paragraphs before it ending the page.
 * The first page may be taller than the others (`first`): it has no running
 * header above its writing.
 */
export function paginate(blocks: readonly MeasuredBlock[], limit = PAGE_BODY_PX, first = limit): string[][] {
  const pages: Entry[][] = [];
  let page: Entry[] = [];
  const fits = (bottom: number, top: number) => bottom - (page.length ? page[0].top : top) <= (pages.length ? limit : first) - 1;
  // A new page; what must not stay behind moves along: a heading before this question.
  const turn = () => {
    const carried = page.length && isPart(page[page.length - 1].key) ? 1 : 0;
    const moved = carried && page.length > carried ? page.splice(page.length - carried) : [];
    pages.push(page);
    page = moved;
  };

  for (const block of blocks) {
    // A page break: a new page, unless this one holds nothing yet but a part's heading, which goes along.
    if (block.breakBefore && page.some((entry) => !isPart(entry.key))) turn();
    const rows = block.rows ?? [];
    const after = block.after ?? 0;
    // Free writing and answer lines break between any two lines, unless kept whole; anything else that fits a page stays whole.
    const flows = block.key.startsWith('free:') || (block.key.startsWith('ans:') && !block.whole);
    if (rows.length === 0 || (!flows && block.bottom + after - block.top <= limit)) {
      if (page.length > 0 && !fits(block.bottom + after, block.top)) turn();
      page.push({ key: block.key, top: block.top });
      continue;
    }
    // Taller than a page: as many rows as the page has room for, then the rest on the pages after.
    // Below each page's last row comes what ends the question (the table's edge, its padding and margin).
    const tail = block.bottom + after - rows[rows.length - 1].bottom;
    // An instruction's last line goes to the next page with its first answer line rather than stay behind alone.
    const ending = (bottom: number) => Math.max(bottom, block.keep ?? 0);
    let from = 0;
    let top = block.top;
    for (;;) {
      let to = from;
      while (to < rows.length && !(to > from && rows[to].breakBefore) && fits(to === rows.length - 1 ? ending(rows[to].bottom + tail) : rows[to].bottom + tail, top)) to += 1;
      const rest = to === rows.length && fits(ending(block.bottom + after), top);
      if (rest) { page.push({ key: sliceKey(block.key, from, null), top }); break; }
      // What follows the rows (an expected answer) must go with the last of them.
      if (to === rows.length) to -= 1;
      // Rows a merged cell joins go to a page together, unless no page holds them all: those are cut between two rows.
      if (rows[to]?.join) {
        let start = to;
        while (start > 0 && rows[start].join) start -= 1;
        let end = to;
        while (end + 1 < rows.length && rows[end + 1].join) end += 1;
        if (rows[end].bottom + tail - rows[start].top + (block.lead ?? 0) <= limit - 1) while (to > from && rows[to].join) to -= 1;
      }
      if (to <= from) {
        if (page.length) { turn(); continue; }
        // One row taller than a page has the page to itself; the last one keeps what follows it.
        to = from + 1;
        if (to >= rows.length) { page.push({ key: sliceKey(block.key, from, null), top }); break; }
      }
      page.push({ key: sliceKey(block.key, from, to), top });
      pages.push(page);
      page = [];
      from = to;
      top = rows[from].top - (block.lead ?? 0);
    }
  }
  if (page.length) pages.push(page);
  return pages.map((entries) => entries.map((entry) => entry.key));
}

/** Two layouts the same: the preview keeps the one it has instead of rendering again. */
export const samePages = (a: readonly (readonly string[])[] | null, b: readonly (readonly string[])[]) =>
  a !== null && a.length === b.length && a.every((page, index) => page.length === b[index].length && page.every((key, at) => key === b[index][at]));
