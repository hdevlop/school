'use client';

import { memo, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { EXAM_PAPER_LIMITS, type ExamPaper, type FreeCellFormat, type FreeCellPicture, type FreeTableBlock } from '@sms/contracts';
import { BLOCK, type RowRange } from '../config/paperPages';
import { cellAfter, cellPictures, cellPictureWidth, cellRoom, cellsState, clearCells, editTable, formatCells, insertFreeTable, mergeAt, ownerCell, resizeColumn, resizeRow, selectedRect, updateFreeTable, withCellPictures, type TableAction, type TableCell, type TablePaste } from '../config/freeTable';
import { newPaperId } from '../config/examPaperModel';
import { freeValue, writingAt, type FreeSelection } from '../config/paperFreeText';
import { clampRatio, pictureRatio } from '../config/freeImage';
import { cellPictureData, paperItemPictureCount } from '../config/paperImage';
import { moveFreeBlock } from '../config/paperMove';
import { pageSetup } from '../config/paperPage';
import { shortcutKey } from '../config/shortcutKey';
import { cellFormat, cellId, cellText, type CellPlace } from '../config/tableWriting';
import { followPointer, MoveGrip, type BlockMover } from './blockDrag';
import { WritingField, type FreeWritingEdit } from './FreeWriting';
import { refreshStyleTarget } from './styleTarget';
import { placeWritingRange } from './writingSelection';
import { WritingText } from './WritingText';

export type TableEditor = {
  active: TableCell | null;
  label: (row: number, column: number) => string;
  choose: (cell: TableCell) => void;
  paste: (at: FreeSelection, content: TablePaste) => void;
  /** `separate`: a change of its own; a drag's name: one change with that drag's others. */
  commit: (next: FreeTableBlock, cell: TableCell, separate: boolean | string) => void;
  action: (cell: TableCell, action: TableAction | 'up' | 'down' | 'remove' | 'exit') => void;
  /** A picture file put in the cell, over its words, and chosen. */
  picture: (cell: TableCell, file: Blob) => Promise<void>;
  history: (redo: boolean) => void;
};

export function tableEditor(input: Pick<TableEditor, 'active' | 'label' | 'choose' | 'history'> & {
  latest: () => ExamPaper;
  save: (paper: ExamPaper, typingId?: string) => void;
  invalid: () => void;
  remove: () => boolean;
  write: (at: FreeSelection) => void;
  /** Why a picture was not put in. */
  refuse: (reason: 'full' | 'unreadable') => void;
}): TableEditor {
  const { active, label, choose, history, latest, save, invalid, write } = input;
  return {
    active, label, choose,
    history(redo) {
      const original = latest().freeBlocks?.find((block) => block.id === active?.id);
      history(redo);
      if (!active || !original) return;
      const { partId, beforeQuestionId } = original;
      const siblings = writingAt(latest(), partId, beforeQuestionId);
      const table = siblings.find((block) => block.id === active.id);
      if (table?.kind === 'table') {
        choose({ id: active.id, ...ownerCell(table, active.row, active.column) });
      } else {
        const first = siblings[0];
        write({ partId, beforeQuestionId, id: first?.kind === 'text' ? first.id : undefined,
          beforeBlockId: first?.kind === 'table' ? first.id : undefined, start: 0, end: 0 });
      }
    },
    paste(at, content) {
      const id = newPaperId();
      const next = insertFreeTable(latest(), at, content, id);
      if (!next) return invalid();
      save(next);
      choose({ id, row: 0, column: 0 });
    },
    commit(table, cell, separate) {
      const next = updateFreeTable(latest(), cell.id, table);
      if (!next) return invalid();
      save(next, typeof separate === 'string' ? separate : separate ? undefined : [cell.id, cell.row, cell.column].join(':'));
    },
    async picture(cell, file) {
      const at = { row: cell.row, column: cell.column };
      const tableNow = () => { const found = latest().freeBlocks?.find((item) => item.id === cell.id); return found?.kind === 'table' && found.rows[at.row]?.[at.column] !== undefined ? found : null; };
      const full = () => paperItemPictureCount(latest()) >= EXAM_PAPER_LIMITS.itemPictures;
      const before = tableNow();
      if (!before) return;
      if (full()) return input.refuse('full');
      const room = cellRoom(before, at, pageSetup(latest().header).textWidth);
      let added: { src: string; width: number; ratio: number };
      try {
        const src = await cellPictureData(file, room);
        const ratio = clampRatio(await pictureRatio(src));
        added = { src, ratio, width: cellPictureWidth(NEW_PICTURE_MM, ratio, room) };
      } catch { return input.refuse('unreadable'); }
      // The paper as it is once the picture is ready.
      const table = tableNow();
      if (!table) return;
      if (full()) return input.refuse('full');
      const pictures = cellPictures(table, at);
      const next = updateFreeTable(latest(), cell.id, withCellPictures(table, at, [...pictures, added]));
      if (!next) return invalid();
      save(next);
      choose({ id: cell.id, ...at, picture: pictures.length });
    },
    action(cell, action) {
      const { id } = cell;
      const paper = latest();
      const table = paper.freeBlocks?.find((item) => item.id === id);
      if (table?.kind !== 'table') return;
      if (action === 'exit' || action === 'remove') {
        const { partId, beforeQuestionId } = table;
        const siblings = writingAt(paper, partId, beforeQuestionId);
        const index = siblings.indexOf(table);
        const after = siblings[index + 1];
        const before = siblings[index - 1];
        if (action === 'remove') {
          if (!input.remove()) return;
          const next = updateFreeTable(paper, id, null);
          if (!next) return invalid();
          save(next);
        }
        const text = after?.kind === 'text' ? after : action === 'remove' && before?.kind === 'text' ? before : null;
        const offset = text && text === before ? freeValue(text).length : 0;
        write({ partId, beforeQuestionId, id: text?.id, beforeBlockId: text ? undefined : after?.id, start: offset, end: offset });
        return;
      }
      if (action === 'up' || action === 'down') {
        const moved = moveFreeBlock(paper, id, action);
        if (!moved) return;
        save(moved);
        choose(cell);
        return;
      }
      const updated = editTable(table, cell, action);
      const next = updateFreeTable(paper, id, updated);
      if (!next) return invalid();
      save(next);
      choose({ id, ...cellAfter(table, updated, cell, action) });
    },
  };
}

/** A table set at its own place and width, as najm-editor draws it (`.ne-table[data-placed]`). */
const placedTable = (placement: FreeTableBlock['placement']) => (placement ? {
  'data-placed': '', 'data-boxes': placement.boxes,
  style: {
    width: `${placement.width}%`, marginLeft: `${placement.left}%`, '--pad': `${placement.padding}mm`,
    '--rule': `#${placement.color ?? '222222'}`, '--valign': placement.middle ? 'middle' : 'top',
  } as CSSProperties,
} : {});

/** A picture as it is put in a cell, in millimetres: made larger or smaller there. */
const NEW_PICTURE_MM = 30;

/** Where the caret was in the cell last typed in: found again there when its row goes to another sheet. */
let typed: Pick<FreeSelection, 'id' | 'start' | 'end'> | null = null;

/** What the cells act on, as last drawn: a cell whose own words did not change is not drawn again. */
type Live = { block: FreeTableBlock; edit: TableEditor; writing: FreeWritingEdit; active: TableCell | null; key: NonNullable<FreeWritingEdit['cell']>['key'] };

/** A cell's words, as measured and printed, and on the screen the paper's own editor over them. */
const CellText = memo(function CellText({ tableId, partId, beforeQuestionId, row, column, words, format, label, focus, live }: CellPlace & Pick<FreeTableBlock, 'partId' | 'beforeQuestionId'> & {
  tableId: string; words: string; format?: FreeCellFormat;
  label?: string; focus?: FreeSelection | null; live?: RefObject<Live | null>;
}) {
  const block = useMemo(() => cellText({ id: cellId(tableId, { row, column }), partId, beforeQuestionId }, words, format), [tableId, partId, beforeQuestionId, row, column, words, format]);
  const edit = useMemo<FreeWritingEdit | null>(() => {
    if (!live || label === undefined) return null;
    const cell = { id: tableId, row, column };
    const now = () => live.current!;
    const chosen = () => { const { active } = now(); return active?.id === tableId && active.row === row && active.column === column ? active : null; };
    return {
      label, focus,
      focused: () => now().writing.focused(),
      enter: () => { if (!chosen()) now().edit.choose(cell); },
      select: ({ start, end }) => { typed = { id: cellId(tableId, cell), start, end }; },
      commit: (next, separate) => now().writing.commit(next, separate),
      history: (redo) => now().edit.history(redo),
      confirmPaste: (warning) => now().writing.confirmPaste(warning),
      pasteError: (reason) => now().writing.pasteError(reason),
      equation: (at, start) => now().writing.equation?.(at, start),
      cell: {
        at: `${row}:${column}`,
        key: (event, at) => now().key(event, at),
        several: () => {
          const active = chosen();
          if (!active?.to) return null;
          const { block: table, edit: editor } = now();
          const rect = selectedRect(table, active);
          return { state: cellsState(table, rect), format: (command) => editor.commit(formatCells(table, rect, command), cell, true) };
        },
      },
    };
  }, [live, label, focus, tableId, row, column]);
  return (
    <>
      <div className="cell-copy" aria-hidden={edit ? true : undefined}><WritingText block={block} /></div>
      {edit && <WritingField block={block} gap={block} range={WHOLE} edit={edit} />}
    </>
  );
});
const WHOLE: RowRange = { from: 0, to: null };

/** A cell's pictures over its words, or under them, each at its width, never wider than the cell. */
function CellPictures({ pictures, below, align, chosen, onChoose }: {
  pictures: readonly FreeCellPicture[]; below: boolean; align: FreeTableBlock['align'][number];
  /** The one chosen, by its place among the cell's. */
  chosen?: number; onChoose?: (picture: number) => void;
}) {
  const shown = pictures.flatMap((picture, index) => (Boolean(picture.below) === below ? [{ picture, index }] : []));
  if (!shown.length) return null;
  return (
    <div className="cell-pics" data-edit={onChoose ? '' : undefined} style={{ textAlign: shown[0].picture.align ?? align }}>
      {shown.map(({ picture, index }) => (
        // A data: URL kept in the paper: next/image has nothing to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={index} src={picture.src} alt="" draggable={false} style={{ width: `${picture.width}mm`, aspectRatio: picture.ratio }}
          data-chosen={onChoose && chosen === index ? '' : undefined}
          // The caret goes to the cell's own words, not where the picture is.
          onMouseDown={onChoose ? (event) => event.preventDefault() : undefined}
          onClick={onChoose ? (event) => { if (!event.shiftKey) onChoose(index); } : undefined} />
      ))}
    </div>
  );
}

/** Measure and print the same cell text. Only the screen overlays inputs.
 * The header repeats outside the numbered body rows on continuation pages.
 * A merged cell spans its rows and columns; a page never begins inside one. */
export function FreeTable({ block, range, dir, edit, writing }: {
  /** `dir`: the way its columns run, the paper's in every part of it. */
  block: FreeTableBlock; range: RowRange; dir: 'ltr' | 'rtl'; edit?: TableEditor; writing?: FreeWritingEdit;
}) {
  const mover: BlockMover | undefined = writing?.mover;
  const table = useRef<HTMLTableElement>(null);
  const dragging = useRef<{ row: number; column: number } | null>(null);
  /** The column's or the row's edge being dragged. */
  const [grip, setGrip] = useState<{ column?: number; row?: number } | null>(null);
  const active = edit?.active?.id === block.id ? edit.active : null;
  const live = useRef<Live | null>(null);
  const fieldOf = (cell: CellPlace) => table.current?.querySelector<HTMLElement>(`[data-cell="${cell.row}:${cell.column}"]`);
  /** The chosen cell typed in, its caret where it was there, else after its words. */
  const enter = (cell: CellPlace) => {
    const field = fieldOf(cell);
    if (!field) return;
    if (document.activeElement !== field) {
      const id = cellId(block.id, cell);
      const end = block.rows[cell.row][cell.column].length;
      const at = typed?.id === id ? { start: Math.min(typed.start, end), end: Math.min(typed.end, end) } : { start: end, end };
      field.focus({ preventScroll: true });
      placeWritingRange(field, at);
    }
    // Clear of the table's tools; a cell pressed with the mouse waits for the button's release, so nothing moves under it.
    if (!dragging.current) field.scrollIntoView({ block: 'nearest' });
  };
  useLayoutEffect(() => {
    if (active) enter(active);
    // The cell chosen, or its row on another sheet: never its words changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.row, active?.column, range.from, range.to]);
  // Several cells chosen, or one again: the bar shows what they share.
  useLayoutEffect(() => { if (active) refreshStyleTarget(); }, [active, block]);

  const header = Number(block.header);
  const columns = block.align.length;
  const first = range.from + header;
  const last = range.to === null ? block.rows.length - 1 : range.to + header - 1;
  const chosen = active?.to ? selectedRect(block, active) : null;
  const merges = block.merges ?? [];
  const shade = new Map((block.shading ?? []).map((item) => [item.row * columns + item.column, item.color]));
  /** The cell a Tab press goes to: the next one in reading order that is not covered by a merge. */
  const step = (row: number, column: number, forward: boolean) => {
    let index = row * columns + column;
    for (;;) {
      index += forward ? 1 : -1;
      if (index < 0 || index >= block.rows.length * columns) return index;
      const merge = mergeAt(block, Math.floor(index / columns), index % columns);
      if (!merge || (merge.row === Math.floor(index / columns) && merge.column === index % columns)) return index;
    }
  };

  /** A column grip dragged: the column wider by as much as the pointer moved, one undo step for the whole drag. */
  const resize = (event: ReactPointerEvent<HTMLSpanElement>, column: number) => {
    if (!edit || !table.current) return;
    event.preventDefault();
    event.stopPropagation();
    const width = table.current.getBoundingClientRect().width;
    const rtl = getComputedStyle(table.current).direction === 'rtl';
    const start = event.clientX;
    const base = block;
    const drag = `drag:${block.id}:${event.timeStamp}`;
    followPointer(event, {
      begin: () => setGrip({ column }),
      move(x) {
        const next = resizeColumn(base, column, ((x - start) / width) * 100 * (rtl ? -1 : 1));
        if (next) edit.commit(next, { id: block.id, row: -1, column }, drag);
      },
      end: () => setGrip(null),
    });
  };

  /** A row's lower edge dragged: its least height, in one undo step; never less than its words need, which the page sees to. */
  const resizeHeight = (event: ReactPointerEvent<HTMLSpanElement>, row: number) => {
    const line = table.current?.querySelector<HTMLElement>(`tr[data-index="${row}"]`);
    const pages = table.current?.closest<HTMLElement>('.exam-pages');
    if (!edit || !line || !pages || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    // A computed height is the one before the paper's zoom.
    const height = parseFloat(getComputedStyle(line).height);
    const zoom = line.getBoundingClientRect().height / height;
    const from = event.clientY - pages.getBoundingClientRect().top;
    const base = block;
    const drag = `drag:${block.id}:${event.timeStamp}`;
    followPointer(event, {
      begin: () => setGrip({ row }),
      move(_x, y) {
        const now = height + (y - pages.getBoundingClientRect().top - from) / zoom;
        edit.commit(resizeRow(base, row, (now * 25.4) / 96), { id: block.id, row, column: -1 }, drag);
      },
      end: () => setGrip(null),
    });
  };

  /** A merged cell's part on a later page pressed: the cell itself, on the page its words are on, to go on after them. */
  const goOn = (from: HTMLElement, cell: TableCell) => {
    edit?.choose(cell);
    const field = (from.closest('.exam-pages') ?? from.ownerDocument)
      .querySelector<HTMLElement>(`[data-block="${CSS.escape(BLOCK.table(block.id))}"] [data-cell="${cell.row}:${cell.column}"]`);
    if (!field) return;
    const end = block.rows[cell.row][cell.column].length;
    field.focus({ preventScroll: true });
    placeWritingRange(field, { start: end, end });
    field.scrollIntoView({ block: 'nearest' });
  };

  /** The field above or below a cell, as Word's arrows go: the next row's cell, else what is written before or after the table. */
  const beyond = (cell: CellPlace, up: boolean) => {
    const merge = mergeAt(block, cell.row, cell.column);
    const row = up ? cell.row - 1 : cell.row + (merge?.rows ?? 1);
    const pages = table.current?.closest('.exam-pages');
    const own = `[data-block="${CSS.escape(BLOCK.table(block.id))}"]`;
    if (row >= 0 && row < block.rows.length) {
      const to = ownerCell(block, row, cell.column);
      return pages?.querySelector<HTMLElement>(`${own} [data-cell="${to.row}:${to.column}"]`);
    }
    const nodes = Array.from(pages?.querySelectorAll<HTMLElement>('[data-writing], [data-question]') ?? []);
    const inTable = (node: HTMLElement) => Boolean(node.closest(own));
    return up ? nodes[nodes.findIndex(inTable) - 1] : nodes[nodes.findLastIndex(inTable) + 1];
  };

  const key: Live['key'] = (event, at) => {
    if (!edit || !active) return false;
    const cell = { id: block.id, row: active.row, column: active.column };
    const name = shortcutKey(event);
    const taken = () => { event.preventDefault(); event.stopPropagation(); return true; };
    if (event.ctrlKey || event.metaKey) return name === 'enter' ? taken() : false;
    if (event.altKey) {
      if (name !== 'arrowup' && name !== 'arrowdown') return false;
      // The table a paragraph up or down, as a picture; with Shift, the keys that move a text's paragraphs do nothing here.
      if (!event.shiftKey) edit.action(cell, name === 'arrowup' ? 'up' : 'down');
      return taken();
    }
    if (name === 'escape') {
      // A menu of the table's tools open: Escape puts it away, the choice stays.
      if (document.querySelector('[data-radix-popper-content-wrapper] [role="dialog"]')) return false;
      if (active.to) edit.choose(cell);
      else edit.action(cell, 'exit');
      return taken();
    }
    if (active.picture !== undefined) {
      // The chosen picture: Delete takes it away; any other key goes to the cell's words.
      if (!active.to && (name === 'delete' || name === 'backspace')) {
        edit.commit(withCellPictures(block, cell, cellPictures(block, cell).filter((_, index) => index !== active.picture)), cell, true);
        edit.choose(cell);
        return taken();
      }
      edit.choose(cell);
    }
    if (active.to && name.startsWith('arrow') && !event.shiftKey) edit.choose(cell);
    if (active.to && (name === 'delete' || name === 'backspace')) {
      edit.commit(clearCells(block, selectedRect(block, active)), cell, true);
      return taken();
    }
    if (name === 'tab') {
      const index = step(cell.row, cell.column, !event.shiftKey);
      if (index < 0) return false;
      if (index >= block.rows.length * columns) edit.action(cell, block.rows.length < EXAM_PAPER_LIMITS.freeTableRows ? 'row' : 'exit');
      else edit.choose({ id: block.id, row: Math.floor(index / columns), column: index % columns });
      return taken();
    }
    const up = name === 'arrowup' && at.start === 0;
    const down = name === 'arrowdown' && at.end === block.rows[cell.row][cell.column].length;
    if (event.shiftKey || at.start !== at.end || (!up && !down)) return false;
    const next = beyond(cell, up);
    if (!next) return false;
    if (next.isContentEditable) {
      next.focus();
      placeWritingRange(next, up ? { start: Number.MAX_SAFE_INTEGER, end: Number.MAX_SAFE_INTEGER } : { start: 0, end: 0 });
    } else next.click();
    return taken();
  };
  // Before the cells' own effects: one takes the caret as it is drawn, and asks for this.
  useInsertionEffect(() => { live.current = edit && writing ? { block, edit, writing, active, key } : null; });

  const render = (values: string[], row: number, heading: boolean) => {
    const Cell = heading ? 'th' : 'td';
    const top = heading ? 0 : first;
    const bottom = heading ? 0 : last;
    // A row a merge reaches from the row above never begins a page.
    const join = !heading && merges.some((merge) => merge.row < row && merge.row + merge.rows > row);
    const height = block.heights?.[row];
    return (
      <tr key={row} data-row={heading ? undefined : ''} data-index={row} data-join={join ? '' : undefined} data-height={height ? '' : undefined}
        style={height ? { height: `${height}mm` } : undefined}>
        {values.map((cellValue, column) => {
          const merge = mergeAt(block, row, column);
          let continued = false;
          let rowSpan = 1;
          let colSpan = 1;
          if (merge) {
            const startsHere = merge.row === row && merge.column === column;
            // A merge begun on an earlier page goes on here, its words staying where they began.
            const continues = merge.row < top && row === top && merge.column === column;
            if (!startsHere && !continues) return null;
            if (continues) continued = true;
            rowSpan = Math.min(merge.row + merge.rows - 1, bottom) - row + 1;
            colSpan = merge.columns;
          }
          const owner = merge ? { row: merge.row, column: merge.column } : { row, column };
          const cell = { id: block.id, ...owner };
          const color = shade.get(owner.row * columns + owner.column);
          const inSelection = chosen && (!heading || range.from === 0) && owner.row >= chosen.top && owner.row <= chosen.bottom && owner.column >= chosen.left && owner.column <= chosen.right;
          // Typed in where the words are: the part on a later page shows none, and a field there would replace them unseen.
          const typing = edit && writing && (!heading || range.from === 0) && !continued;
          const asked = typing && writing.focus?.id === cellId(block.id, owner) ? writing.focus : null;
          const rightEdge = column + colSpan - 1;
          const lowerEdge = row + rowSpan - 1;
          const pictures = continued ? [] : cellPictures(block, owner);
          const words = (
            <CellText tableId={block.id} partId={block.partId} beforeQuestionId={block.beforeQuestionId} row={owner.row} column={owner.column}
              words={continued ? '' : cellValue} format={continued ? undefined : cellFormat(block, owner)}
              label={typing ? edit.label(owner.row + 1, owner.column + 1) : undefined} focus={asked} live={typing ? live : undefined} />
          );
          const look = {
            pictures, align: block.align[column],
            chosen: active?.row === owner.row && active.column === owner.column ? active.picture : undefined,
            onChoose: typing ? (picture: number) => edit.choose({ ...cell, picture }) : undefined,
          };
          return (
            <Cell key={column} scope={heading ? (colSpan > 1 ? 'colgroup' : 'col') : undefined}
              rowSpan={rowSpan > 1 ? rowSpan : undefined} colSpan={colSpan > 1 ? colSpan : undefined}
              data-selected={inSelection ? '' : undefined}
              data-align={block.align[column]}
              data-at={continued ? undefined : `${owner.row}:${owner.column}`}
              style={{ textAlign: block.align[column], ...(color ? { backgroundColor: `#${color}`, '--cell': `#${color}` } : {}) } as CSSProperties}
              onPointerDown={edit ? (event) => {
                if (event.button !== 0) return;
                if (event.shiftKey && active) {
                  event.preventDefault();
                  edit.choose({ ...active, to: owner });
                  return;
                }
                // A press on a cell chooses it alone again.
                if (active?.to) edit.choose(cell);
                dragging.current = owner;
              } : undefined}
              onPointerEnter={edit ? (event) => {
                // Dragged from one cell over others: those cells are chosen, as in Word.
                const from = dragging.current;
                if (!from || event.buttons !== 1 || event.pointerType !== 'mouse' || (from.row === owner.row && from.column === owner.column)) return;
                window.getSelection()?.removeAllRanges();
                edit.choose({ id: block.id, ...from, to: owner });
              } : undefined}
              onPointerUp={edit ? () => {
                dragging.current = null;
                if (active) fieldOf(active)?.scrollIntoView({ block: 'nearest' });
              } : undefined}
              data-continued={continued && edit ? '' : undefined}
              data-active={active?.row === owner.row && active.column === owner.column ? '' : undefined}
              onMouseDown={continued && edit ? (event) => event.preventDefault() : undefined}
              onClick={continued && edit ? (event) => { if (!event.shiftKey) goOn(event.currentTarget, cell); } : undefined}>
              {pictures.length ? (
                <>
                  <CellPictures {...look} below={false} />
                  <div className="cell-words" data-empty={cellValue ? undefined : ''}>{words}</div>
                  <CellPictures {...look} below />
                </>
              ) : words}
              {edit && rightEdge < columns - 1 && (
                <span className="col-grip" data-screen-only="" aria-hidden="true" data-dragging={grip?.column === rightEdge ? '' : undefined}
                  onPointerDown={(event) => resize(event, rightEdge)} />
              )}
              {edit && (
                <span className="row-grip" data-screen-only="" aria-hidden="true" data-dragging={grip?.row === lowerEdge ? '' : undefined}
                  onPointerDown={(event) => resizeHeight(event, lowerEdge)} />
              )}
            </Cell>
          );
        })}
      </tr>
    );
  };
  return (
    <div className="free-table" data-block={BLOCK.table(block.id)} data-active={active ? '' : undefined} {...placedTable(block.placement)}>
      {edit && mover && range.from === 0 && (
        <MoveGrip id={block.id} mover={mover} onPress={() => { if (!active) edit.choose({ id: block.id, row: 0, column: 0 }); }} />
      )}
      <table ref={table} dir={dir} data-borders={block.borders && block.borders !== 'all' ? block.borders : undefined}>
        {block.widths && <colgroup>{block.widths.map((width, column) => <col key={column} style={{ width: `${width}%` }} />)}</colgroup>}
        {block.header && <thead>{render(block.rows[0], 0, true)}</thead>}
        <tbody>{block.rows.slice(first, last + 1).map((values, index) => render(values, index + first, false))}</tbody>
      </table>
    </div>
  );
}
