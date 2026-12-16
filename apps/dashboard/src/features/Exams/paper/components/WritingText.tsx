import { EXAM_PAPER_TEXT_SCALE, type FreeTextBlock } from '@sms/contracts';
import { writingPieces } from '../config/writingFormat';
import type { RowRange } from '../config/paperPages';

/** All three surfaces (typing, measurement, print) render the same paragraph
 * and span styles. Offsets include one unit for each paragraph separator. */
export function WritingText({ block, range, points, listFrom = 0 }: {
  block: FreeTextBlock; range?: RowRange;
  /** The number of the list item before this block, when its list goes on from one cut by a question or a block (`listStarts`). */
  listFrom?: number;
  /** An instruction's points as the paper prints them; nothing where the paper hides points. Drawn by CSS, outside the text and its offsets. */
  points?: (value: number) => string | undefined;
}) {
  const layouts = new Map(block.layout?.map(({ index, ...props }) => [index, props]));
  let next = 0;
  let number = listFrom;
  return block.paragraphs.map((paragraph, index) => {
    const attrs = layouts.get(index) ?? {};
    const base = next;
    const limit = base + paragraph.length;
    next = limit + 1;
    number = attrs.list === 'number' ? number + 1 : 0;
    const start = Math.max(base, range?.from ?? 0);
    const end = Math.min(limit, range?.to ?? limit);
    if (start > limit || (range?.to != null && base >= range.to)) return null;
    const marker = start > base ? undefined : number ? number + '.' : attrs.list ? '•' : undefined;
    const spacing = attrs.spacing === 'compact' ? 1.2 : attrs.spacing === 'airy' ? 2 : attrs.spacing === 'normal' ? 1.5 : undefined;
    const trailingBreak = end === limit && paragraph.endsWith('\n') && (range?.to == null || range.to > end);
    return (
      <div key={index} data-paragraph={start} data-marker={marker} data-list={attrs.list} dir={attrs.direction ?? 'auto'}
        data-points={attrs.points && start === base ? points?.(attrs.points) : undefined}
        style={{ textAlign: attrs.align, lineHeight: spacing, fontWeight: attrs.title ? 700 : undefined, fontSize: attrs.title ? '1.35em' : undefined }}>
        {writingPieces(block, { start, end }).map((run) => (
          <span key={run.start} data-offset={run.start} style={{
            fontWeight: run.bold ? 700 : undefined, fontStyle: run.italic ? 'italic' : undefined,
            textDecoration: run.underline ? 'underline' : undefined,
            fontSize: run.size ? EXAM_PAPER_TEXT_SCALE[run.size] + 'em' : undefined,
          }}>{paragraph.slice(run.start - base, run.end - base)}</span>
        ))}
        {(start === end || trailingBreak) && <br data-offset={end} />}
      </div>
    );
  });
}
