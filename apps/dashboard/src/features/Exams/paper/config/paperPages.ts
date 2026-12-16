/**
 * The paper's A4 pages, as the preview shows them and the printer prints them.
 * The paper is laid out once as one flow; each block of it (the letterhead,
 * the reading text, a part's heading, a question, the closing line) is
 * measured there, and the blocks are dealt onto pages in order. A block that
 * moves to a fresh page if needed. Free writing wraps across sheets by line,
 * and tall questions can continue on the next page by row.
 */

/** The sheet, and the room inside its padding, in millimetres: kept in step with `.exam-paper` in PAPER_CSS. */
export const PAGE_MM = { height: 297, paddingTop: 10, paddingBottom: 11 } as const;
/** The height a page's blocks may take, in CSS pixels (96 to the inch). */
export const PAGE_BODY_PX = ((PAGE_MM.height - PAGE_MM.paddingTop - PAGE_MM.paddingBottom) * 96) / 25.4;

/** The blocks a paper is made of, as `data-block` names them. */
export const BLOCK = {
  header: 'header',
  text: 'text',
  empty: 'empty',
  free: (id: string) => 'free:' + id,
  closing: 'closing',
  part: (id: string) => `part:${id}`,
  question: (id: string) => `q:${id}`,
} as const;

/** A stretch of a block, from its top to its bottom in the flow. */
export type Span = { top: number; bottom: number };

/**
 * A block's place in the flow, its border box measured from the flow's top.
 * A question that can continue on the next page lists its `rows` (a table's,
 * the lines to write on); `lead` is what each continuation repeats above
 * them (a table's header row); `after` is its bottom margin, which the last
 * block of a page still takes inside the sheet. `breakBefore`: a page break
 * before it, as a Word paper's.
 */
export type MeasuredBlock = Span & { key: string; rows?: readonly Span[]; lead?: number; after?: number; breakBefore?: boolean };

/** The rows of a question a page shows: from the first, to the end when `to` is null. */
export type RowRange = { from: number; to: number | null };

/** A question's share of a page: its rows `from` to `to`, `to` empty to the end. */
const sliceKey = (key: string, from: number, to: number | null) => (from === 0 && to === null ? key : `${key}@${from}-${to ?? ''}`);

/** A page's key read back: the block, and the rows of it the page shows. */
export function readKey(key: string): { key: string; range: RowRange } {
  const at = key.lastIndexOf('@');
  if (at < 0) return { key, range: { from: 0, to: null } };
  const [from, to] = key.slice(at + 1).split('-');
  return { key: key.slice(0, at), range: { from: Number(from), to: to ? Number(to) : null } };
}

/** Convert the first row on each continuation into a UTF-16 offset in the
 * actual laid-out text. Only page boundaries need a range lookup. */
export function writingPages(pages: string[][], nodes: Map<string, HTMLElement>) {
  const boundaries = new Map<string, number>();
  return pages.map((page) => page.map((entry) => {
    if (!entry.startsWith('free:') || !entry.includes('@')) return entry;
    const { key, range } = readKey(entry);
    const node = nodes.get(key)?.firstElementChild;
    const text = node?.firstChild;
    if (!node || !text || text.nodeType !== Node.TEXT_NODE) return entry;
    const offset = (line: number) => {
      if (!line) return 0;
      const id = key + '@' + line;
      const found = boundaries.get(id);
      if (found !== undefined) return found;
      const y = node.getBoundingClientRect().top + line * parseFloat(getComputedStyle(node).lineHeight);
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
      boundaries.set(id, low);
      return low;
    };
    return sliceKey(key, offset(range.from), range.to === null ? null : offset(range.to));
  }));
}

const isPart = (key: string) => key.startsWith('part:');

/** A page's entry: its key, and where its page would start in the flow if it began the page. */
type Entry = { key: string; top: number };

/**
 * The blocks of each page. A page takes blocks while the span from its first
 * block's top to the last one's bottom fits `limit`. A part's heading goes
 * with its first question, and the closing line with the last question, so
 * neither is left alone at a page's edge. A question is kept whole, unless it
 * is taller than a page and has rows: then it fills the page and continues on
 * the next, row by row, its table header repeated. A block taller than a page
 * without rows has a page to itself. A block with a page break before it
 * begins a page, its part's heading with it.
 */
export function paginate(blocks: readonly MeasuredBlock[], limit = PAGE_BODY_PX): string[][] {
  const pages: Entry[][] = [];
  let page: Entry[] = [];
  const fits = (bottom: number, top: number) => bottom - (page.length ? page[0].top : top) <= limit - 1;
  // A new page; what must not stay behind moves along: a heading before this question, the question before the closing line.
  const turn = (next: string) => {
    let carried = 0;
    if (page.length && isPart(page[page.length - 1].key)) carried = 1;
    else if (next === BLOCK.closing && page.length > 1) carried = 1;
    const moved = carried && page.length > carried ? page.splice(page.length - carried) : [];
    pages.push(page);
    page = moved;
  };

  for (const block of blocks) {
    // A page break: a new page, unless this one holds nothing yet but a part's heading, which goes along.
    if (block.breakBefore && page.some((entry) => !isPart(entry.key))) turn(block.key);
    const rows = block.rows ?? [];
    const after = block.after ?? 0;
    if (rows.length === 0 || (!block.key.startsWith('free:') && block.bottom + after - block.top <= limit)) {
      if (page.length > 0 && !fits(block.bottom + after, block.top)) turn(block.key);
      page.push({ key: block.key, top: block.top });
      continue;
    }
    // Taller than a page: as many rows as the page has room for, then the rest on the pages after.
    // Below each page's last row comes what ends the question (the table's edge, its padding and margin).
    const tail = block.bottom + after - rows[rows.length - 1].bottom;
    let from = 0;
    let top = block.top;
    for (;;) {
      let to = from;
      while (to < rows.length && fits(rows[to].bottom + tail, top)) to += 1;
      const rest = to === rows.length && fits(block.bottom + after, top);
      if (rest) { page.push({ key: sliceKey(block.key, from, null), top }); break; }
      // What follows the rows (an expected answer) must go with the last of them.
      if (to === rows.length) to -= 1;
      if (to <= from) {
        if (page.length) { turn(block.key); continue; }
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
