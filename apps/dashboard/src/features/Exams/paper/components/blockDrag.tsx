'use client';

import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Move } from 'lucide-react';
import type { ExamPaper, FreeBlock } from '@sms/contracts';
import { explode } from '../config/freeLines';
import { placeOfBlock, staysAt, type MovePlace, type MoveSide } from '../config/paperMove';
import { gaps, writingAt } from '../config/paperFreeText';
import { BLOCK } from '../config/paperPages';
import { scrollerOf } from './findHighlight';
import { blocksByKey } from './spanSheets';

/**
 * Tables, pictures and answer areas moved and made larger on the sheets with
 * the pointer. The paper changes once a moved one is let go; until then, a line
 * shows where it would go. Nothing is added to the paper's own markup but
 * handles, which the screen alone shows.
 */

/** How far the pointer goes before a press is a drag, and the edge of the paper's view that scrolls it. */
const DRAG_PX = 4;
const EDGE_PX = 36;
/** A finger hides what is under it: the place aimed at is a little above. */
const FINGER_PX = 24;

const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); };

/** The sheets a drag is on: the builder's own, or najm-editor's. */
const SHEETS = '.exam-pages, .ne-sheet';

/**
 * A press on a handle followed until it is let go, the sheets scrolling under
 * it at their edges. `move` is told where the pointer is, in pixels of the
 * window, once it has gone far enough to be a drag; `end`, whether it was let
 * go (true) or given up with Escape or by the browser (false).
 */
export function followPointer(event: ReactPointerEvent<HTMLElement>, { begin, move, end }: {
  begin?: () => void; move: (x: number, y: number) => void; end?: (dropped: boolean) => void;
}) {
  const root = event.currentTarget.closest<HTMLElement>(SHEETS);
  if (!root) return;
  const view = scrollerOf(root);
  const { pointerId, clientX, clientY } = event;
  let [x, y] = [clientX, clientY];
  let begun = false;
  let frame = 0;
  const step = () => {
    frame = 0;
    move(x, y);
    const room = view?.getBoundingClientRect();
    const past = !room ? 0 : y < room.top + EDGE_PX ? y - room.top - EDGE_PX : y > room.bottom - EDGE_PX ? y - room.bottom + EDGE_PX : 0;
    if (!past || !view) return;
    const top = view.scrollTop;
    view.scrollBy({ top: past / 2 });
    if (view.scrollTop !== top) frame = requestAnimationFrame(step);
  };
  const onMove = (moved: PointerEvent) => {
    if (moved.pointerId !== pointerId) return;
    // Let go outside the window.
    if (moved.pointerType === 'mouse' && !(moved.buttons & 1)) { stop(begun); return; }
    if (!begun) {
      if (Math.abs(moved.clientX - clientX) + Math.abs(moved.clientY - clientY) < DRAG_PX) return;
      begun = true;
      root.setAttribute('data-dragging-block', '');
      window.getSelection()?.removeAllRanges();
      begin?.();
    }
    [x, y] = [moved.clientX, moved.clientY];
    frame ||= requestAnimationFrame(step);
  };
  const stop = (dropped: boolean) => {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onCancel, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('contextmenu', swallow, true);
    cancelAnimationFrame(frame);
    root.removeAttribute('data-dragging-block');
    if (!begun) return;
    if (dropped) move(x, y);
    end?.(dropped);
    // The click the drag ends in chooses nothing.
    window.addEventListener('click', swallow, true);
    setTimeout(() => window.removeEventListener('click', swallow, true));
  };
  const onUp = (up: PointerEvent) => { if (up.pointerId === pointerId) stop(true); };
  const onCancel = (cancelled: PointerEvent) => { if (cancelled.pointerId === pointerId) stop(false); };
  const onKey = (key: KeyboardEvent) => { if (begun && key.key === 'Escape') { swallow(key); stop(false); } };
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onCancel, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('contextmenu', swallow, true);
}

// ---------------------------------------------------------------------------
// Moving
// ---------------------------------------------------------------------------

export type BlockMover = {
  latest: () => ExamPaper;
  place: (id: string, to: MovePlace, side?: MoveSide) => void;
  /** What the handle does, and its keys. */
  label: string;
};

const keyOf = (block: FreeBlock) => (block.kind === 'table' ? BLOCK.table(block.id) : block.kind === 'image' ? BLOCK.image(block.id)
  : block.kind === 'lines' ? BLOCK.lines(block.id) : BLOCK.free(block.id));

/** A place of the paper as a sheet shows it: how far down, from the top of the sheets. */
type Spot = { to: MovePlace; sheet: HTMLElement; top: number; bottom: number };

/** Every place a block may go to, in the order of the sheets: before and after each paragraph, block and question. */
function spotsOf(root: HTMLElement, paper: ExamPaper): Spot[] {
  const blocks = blocksByKey(root);
  const origin = root.getBoundingClientRect().top;
  const spots: Spot[] = [];
  const add = (to: MovePlace, element: HTMLElement | undefined, edge: 'top' | 'bottom') => {
    const sheet = element?.closest<HTMLElement>('.exam-paper');
    if (!element || !sheet) return;
    const y = element.getBoundingClientRect()[edge] - origin;
    const last = spots.at(-1);
    // Under one thing and above the next: one place, between the two.
    if (last && last.sheet === sheet && last.to.index === to.index && last.to.partId === to.partId && last.to.beforeQuestionId === to.beforeQuestionId) last.bottom = Math.max(last.top, y);
    else spots.push({ to, sheet, top: y, bottom: y });
  };
  let before: HTMLElement[] | undefined = blocks.get(BLOCK.text) ?? blocks.get(BLOCK.header);
  let part: string | null = null;
  let last: MovePlace | null = null;
  for (const gap of gaps(paper)) {
    if (gap.partId !== part) {
      const title = blocks.get(BLOCK.part(gap.partId!));
      if (last) add(last, title?.[0], 'top');
      part = gap.partId;
      before = title;
    }
    add({ ...gap, index: 0 }, before?.at(-1), 'bottom');
    let index = 0;
    for (const block of writingAt(paper, gap.partId, gap.beforeQuestionId)) {
      const own = blocks.get(keyOf(block)) ?? [];
      if (block.kind === 'text') {
        const value = explode([block]).flatMap((item) => (item.kind === 'para' ? [item.start] : []));
        const shown = own.flatMap((piece) => Array.from(piece.querySelectorAll<HTMLElement>('.free-copy [data-paragraph]')));
        value.forEach((start, at) => {
          const end = value[at + 1] ?? Infinity;
          const pieces = shown.filter((piece) => { const from = Number(piece.dataset.paragraph); return from >= start && from < end; });
          add({ ...gap, index: index + at }, pieces[0], 'top');
          add({ ...gap, index: index + at + 1 }, pieces.at(-1), 'bottom');
        });
        index += value.length;
      } else {
        add({ ...gap, index }, own[0], 'top');
        index += 1;
        add({ ...gap, index }, own.at(-1), 'bottom');
      }
    }
    last = { ...gap, index };
    const question = gap.beforeQuestionId ? blocks.get(BLOCK.question(gap.beforeQuestionId)) : undefined;
    if (question) add(last, question[0], 'top');
    if (gap.beforeQuestionId) before = question;
  }
  return spots;
}

/** The writing's left edge and width on a sheet, in pixels of the window. */
function writingBox(sheet: HTMLElement) {
  const box = sheet.getBoundingClientRect();
  const scale = sheet.offsetWidth ? box.width / sheet.offsetWidth : 1;
  const style = getComputedStyle(sheet);
  const [left, right] = [parseFloat(style.paddingLeft) * scale, parseFloat(style.paddingRight) * scale];
  return { left: box.left + left, width: box.width - left - right };
}

/** The line that shows where the block goes; with a picture's side, thicker where the picture would stand. */
function marker() {
  const line = document.createElement('div');
  line.dataset.moveLine = '';
  line.setAttribute('aria-hidden', 'true');
  Object.assign(line.style, { position: 'fixed', zIndex: '60', height: '3px', borderRadius: '2px', background: '#4675a9', pointerEvents: 'none', display: 'none' });
  const there = document.createElement('div');
  Object.assign(there.style, { position: 'absolute', top: '-2px', height: '7px', borderRadius: '3px', background: '#4675a9', display: 'none' });
  line.append(there);
  document.body.append(line);
  return { line, there };
}

/** The side of the page a picture is brought to; undefined while it goes up or down only, or is too wide to have one. */
function sideAt(box: DOMRect, across: number, room: { left: number; width: number }, wrapped: boolean): MoveSide | undefined {
  if (Math.abs(across) < room.width * 0.12 || box.width > room.width * 0.85) return undefined;
  const middle = (box.left + box.width / 2 + across - room.left) / room.width;
  // Text beside it stays beside it: one side or the other.
  if (wrapped) return middle < 0.5 ? 'left' : 'right';
  return middle < 1 / 3 ? 'left' : middle > 2 / 3 ? 'right' : 'center';
}

/**
 * A press on a block leaves the focus where it is; the click then chooses the
 * block. Taken at the press, on a phone, it closes the writing's tools: the
 * sheets move up under the finger and the click lands on something else.
 */
export const keepFocusUntilClick = (event: ReactMouseEvent) => { if (event.button === 0) event.preventDefault(); };

/** A block pressed, which a drag takes to another place. */
export function dragBlock(event: ReactPointerEvent<HTMLElement>, id: string, mover: BlockMover) {
  const root = event.currentTarget.closest<HTMLElement>('.exam-pages');
  if (!root || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  const paper = mover.latest();
  const block = paper.freeBlocks?.find((item) => item.id === id);
  const from = placeOfBlock(paper, id);
  if (!block || !from) return;
  const lift = event.pointerType === 'mouse' ? 0 : FINGER_PX;
  const { clientX } = event;
  const frame = event.currentTarget.closest<HTMLElement>('[data-block]')!;
  const box = (frame.querySelector('.free-pic') ?? frame).getBoundingClientRect();
  const image = block.kind === 'image' ? block : null;
  let spots: Spot[] = [];
  let shown: ReturnType<typeof marker> | null = null;
  let target: { to: MovePlace; side?: MoveSide } | null = null;
  const pieces = () => blocksByKey(root).get(keyOf(block)) ?? [];
  followPointer(event, {
    begin() {
      spots = spotsOf(root, paper);
      shown = marker();
      pieces().forEach((piece) => piece.setAttribute('data-moving', ''));
    },
    move(x, y) {
      const origin = root.getBoundingClientRect().top;
      const at = y - lift - origin;
      const far = (spot: Spot) => Math.max(0, spot.top - at, at - spot.bottom);
      const nearest = spots.reduce<Spot | null>((best, spot) => (!best || far(spot) < far(best) ? spot : best), null);
      target = null;
      if (!nearest || !shown) return;
      const room = writingBox(nearest.sheet);
      const side = image ? sideAt(box, x - clientX, room, Boolean(image.wrap)) : undefined;
      const turned = side && side !== image?.align ? side : undefined;
      const stays = staysAt(from, nearest.to);
      const { line, there } = shown;
      line.style.display = stays && !turned ? 'none' : 'block';
      if (stays && !turned) return;
      target = { to: nearest.to, side: turned };
      Object.assign(line.style, { left: `${room.left}px`, width: `${room.width}px`, top: `${origin + (nearest.top + nearest.bottom) / 2 - 1.5}px` });
      const align = side ?? image?.align;
      there.style.display = align ? 'block' : 'none';
      if (align) Object.assign(there.style, { width: `${box.width}px`, left: `${align === 'left' ? 0 : align === 'right' ? room.width - box.width : (room.width - box.width) / 2}px` });
    },
    end(dropped) {
      shown?.line.remove();
      pieces().forEach((piece) => piece.removeAttribute('data-moving'));
      // Changed meanwhile (an undo from the keyboard): the places measured are no longer its own.
      if (dropped && target && mover.latest() === paper) mover.place(id, target.to, target.side);
    },
  });
}

/** The handle a block is moved by: a table's at its corner as in Word, and on a touch screen a picture's and an answer area's too. */
export function MoveGrip({ id, mover, onPress }: { id: string; mover: BlockMover; onPress?: () => void }) {
  return (
    <span className="move-grip" data-screen-only="" aria-hidden="true" title={mover.label}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        dragBlock(event, id, mover);
      }}
      onClick={(event) => { event.stopPropagation(); onPress?.(); }}>
      <Move aria-hidden />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Answer lines
// ---------------------------------------------------------------------------

/** The edge under answer lines, pulled down for more of them and up for fewer. Every number of one drag is one change. */
export function LinesGrip({ count, min, max, label, onCount }: {
  count: number; min: number; max: number; label: string; onCount: (count: number, drag: string) => void;
}) {
  return (
    <span className="lines-grip" data-screen-only="" aria-hidden="true" title={label} onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        const area = event.currentTarget.closest<HTMLElement>('[data-lines]');
        const root = event.currentTarget.closest<HTMLElement>(SHEETS);
        if (event.button !== 0 || !area || !root) return;
        event.preventDefault();
        event.stopPropagation();
        const rows = Array.from(area.querySelectorAll<HTMLElement>('[data-row]'), (row) => row.getBoundingClientRect());
        const height = rows.length ? (rows.at(-1)!.bottom - rows[0].top) / rows.length : area.getBoundingClientRect().height / count;
        // Against the sheets: they may scroll under the pointer.
        const start = event.clientY - root.getBoundingClientRect().top;
        const drag = `drag:lines:${event.timeStamp}`;
        let now = count;
        followPointer(event, { move(_x, y) {
          const next = Math.max(min, Math.min(max, count + Math.round((y - root.getBoundingClientRect().top - start) / height)));
          if (next === now) return;
          now = next;
          onCount(next, drag);
        } });
      }} />
  );
}

const GRIP_CSS = `.exam-pages .lines-grip{position:absolute;z-index:2;inset-inline:0;bottom:calc(-5px / var(--zoom,1));height:calc(10px / var(--zoom,1));cursor:ns-resize;touch-action:none}
.exam-pages .lines-grip::after{content:'';position:absolute;left:50%;top:50%;width:calc(28px / var(--zoom,1));height:calc(7px / var(--zoom,1));transform:translate(-50%,-50%);box-sizing:border-box;border:calc(1.5px / var(--zoom,1)) solid #4675a9;border-radius:calc(4px / var(--zoom,1));background:#fff}
`;
/** The same edge on najm-editor's sheet. */
export const SHEET_GRIP_CSS = GRIP_CSS.replaceAll('.exam-pages', '.najm-editor .ne-sheet');

/** A handle's size stays the same on screen at any zoom of the sheets (`--zoom`); on a touch screen, a finger's. */
export const DRAG_CSS = `
.exam-pages .free-table,.exam-pages [data-lines]{position:relative}
.exam-pages .free-table .col-grip{position:absolute;top:0;bottom:0;inset-inline-end:-3px;width:6px;cursor:col-resize;z-index:2;touch-action:none}
.exam-pages .free-table .row-grip{position:absolute;inset-inline:0;bottom:-3px;height:6px;cursor:row-resize;z-index:2;touch-action:none}
.exam-pages .free-table :is(.col-grip,.row-grip):is(:hover,[data-dragging]){background:#4675a9}
.exam-pages .move-grip{--size:calc(20px / var(--zoom,1));position:absolute;z-index:3;bottom:100%;inset-inline-end:100%;width:var(--size);height:var(--size);display:none;place-items:center;box-sizing:border-box;border:1px solid #4675a9;border-radius:calc(4px / var(--zoom,1));background:#fff;color:#4675a9;cursor:move;touch-action:none;line-height:0}
.exam-pages .move-grip svg{width:70%;height:70%}
.exam-pages .free-table:is(:hover,[data-active]) > .move-grip{display:grid}
.exam-pages :is(.free-pic,.free-lines)[data-selected]{cursor:move}
${GRIP_CSS}.exam-pages [data-moving]{opacity:.4}
/* Where it may go is not under its tools. */
.exam-pages:has([data-moving]) ~ [data-floating-tools]{visibility:hidden}
.exam-pages[data-dragging-block],.exam-pages[data-dragging-block] *{user-select:none}
@media (pointer:coarse){
.exam-pages .move-grip{--size:calc(32px / var(--zoom,1));inset-inline:0 auto;margin-bottom:calc(4px / var(--zoom,1))}
.exam-pages .free-table:hover:not([data-active]) > .move-grip{display:none}
.exam-pages :is(.free-pic,.free-lines)[data-selected] > .move-grip{display:grid}
.exam-pages .free-table :is(.col-grip,.row-grip){display:none}
.exam-pages .free-table [data-active] > :is(.col-grip,.row-grip){--size:calc(32px / var(--zoom,1));display:block;width:var(--size);height:var(--size);background:none}
.exam-pages .free-table [data-active] > .col-grip{top:calc(50% - var(--size) / 2);bottom:auto;inset-inline-end:calc(var(--size) / -2)}
.exam-pages .free-table [data-active] > .row-grip{inset-inline:calc(50% - var(--size) / 2) auto;bottom:calc(var(--size) / -2)}
.exam-pages .free-table [data-active] > :is(.col-grip,.row-grip)::after{content:'';position:absolute;inset:30%;box-sizing:border-box;border:calc(1.5px / var(--zoom,1)) solid #4675a9;border-radius:50%;background:#fff}
.exam-pages .lines-grip{bottom:calc(-16px / var(--zoom,1));height:calc(32px / var(--zoom,1))}
.exam-pages .lines-grip::after{width:calc(44px / var(--zoom,1));height:calc(12px / var(--zoom,1))}
}
`;
