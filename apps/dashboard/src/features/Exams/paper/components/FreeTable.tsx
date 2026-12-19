'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { EXAM_PAPER_LIMITS, type ExamPaper, type FreeTableBlock } from '@sms/contracts';
import { BLOCK, type RowRange } from '../config/paperPages';
import { cellAfter, editTable, insertFreeTable, mergeAt, ownerCell, resizeColumn, selectedRect, setCell, updateFreeTable, type TableAction, type TableCell, type TablePaste } from '../config/freeTable';
import { newPaperId } from '../config/examPaperModel';
import { freeValue, writingAt, type FreeSelection } from '../config/paperFreeText';
import { shortcutKey } from '../config/shortcutKey';

export type TableEditor = {
  active: TableCell | null;
  label: (row: number, column: number) => string;
  choose: (cell: TableCell) => void;
  paste: (at: FreeSelection, content: TablePaste) => void;
  commit: (next: FreeTableBlock, cell: TableCell, separate: boolean) => void;
  action: (cell: TableCell, action: TableAction | 'remove' | 'exit') => void;
  history: (redo: boolean) => void;
};

export function tableEditor(input: Pick<TableEditor, 'active' | 'label' | 'choose' | 'history'> & {
  latest: () => ExamPaper;
  save: (paper: ExamPaper, typingId?: string) => void;
  invalid: () => void;
  remove: () => boolean;
  write: (at: FreeSelection) => void;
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
      save(next, separate ? undefined : [cell.id, cell.row, cell.column].join(':'));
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
      const updated = editTable(table, cell, action);
      const next = updateFreeTable(paper, id, updated);
      if (!next) return invalid();
      save(next);
      choose({ id, ...cellAfter(table, updated, cell, action) });
    },
  };
}

/** Measure and print the same cell text. Only the screen overlays inputs.
 * The header repeats outside the numbered body rows on continuation pages.
 * A merged cell spans its rows and columns; a page never begins inside one. */
export function FreeTable({ block, range, edit }: {
  block: FreeTableBlock; range: RowRange; edit?: TableEditor;
}) {
  const selected = useRef<HTMLTextAreaElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const dragging = useRef<{ row: number; column: number } | null>(null);
  const [grip, setGrip] = useState<number | null>(null);
  const active = edit?.active?.id === block.id ? edit.active : null;
  useLayoutEffect(() => {
    if (selected.current && document.activeElement !== selected.current) {
      selected.current.focus({ preventScroll: true });
    }
    // Clear of the table's tools; a cell pressed with the mouse waits for the button's release, so nothing moves under it.
    if (!dragging.current) selected.current?.scrollIntoView({ block: 'nearest' });
  }, [active?.row, active?.column, range.from, range.to]);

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
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    setGrip(column);
    const move = (moved: PointerEvent) => {
      const delta = ((moved.clientX - start) / width) * 100 * (rtl ? -1 : 1);
      const next = resizeColumn(base, column, delta);
      if (next) edit.commit(next, { id: block.id, row: -1, column }, false);
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      setGrip(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end, { once: true });
    target.addEventListener('pointercancel', end, { once: true });
  };

  /** A merged cell's part on a later page pressed: the cell itself, on the page its words are on, to go on after them. */
  const goOn = (from: HTMLElement, cell: TableCell) => {
    edit?.choose(cell);
    const field = (from.closest('.exam-pages') ?? from.ownerDocument)
      .querySelector<HTMLTextAreaElement>(`[data-block="${CSS.escape(BLOCK.table(block.id))}"] textarea[data-cell="${cell.row}:${cell.column}"]`);
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollIntoView({ block: 'nearest' });
  };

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
          let value = cellValue;
          let continued = false;
          let rowSpan = 1;
          let colSpan = 1;
          if (merge) {
            const startsHere = merge.row === row && merge.column === column;
            // A merge begun on an earlier page goes on here, its words staying where they began.
            const continues = merge.row < top && row === top && merge.column === column;
            if (!startsHere && !continues) return null;
            if (continues) { continued = true; value = ''; }
            rowSpan = Math.min(merge.row + merge.rows - 1, bottom) - row + 1;
            colSpan = merge.columns;
          }
          const owner = merge ? { row: merge.row, column: merge.column } : { row, column };
          const cell = { id: block.id, ...owner };
          const current = active?.row === owner.row && active.column === owner.column;
          const color = shade.get(owner.row * columns + owner.column);
          const inSelection = chosen && (!heading || range.from === 0) && owner.row >= chosen.top && owner.row <= chosen.bottom && owner.column >= chosen.left && owner.column <= chosen.right;
          // Typed in where the words are: the part on a later page shows none, and a field there would replace them unseen.
          const typing = edit && (!heading || range.from === 0) && !continued;
          const rightEdge = column + colSpan - 1;
          return (
            <Cell key={column} scope={heading ? (colSpan > 1 ? 'colgroup' : 'col') : undefined}
              rowSpan={rowSpan > 1 ? rowSpan : undefined} colSpan={colSpan > 1 ? colSpan : undefined}
              data-selected={inSelection ? '' : undefined}
              data-at={continued ? undefined : `${owner.row}:${owner.column}`}
              style={{ textAlign: block.align[column], ...(color ? { backgroundColor: `#${color}`, '--cell': `#${color}` } : {}) } as CSSProperties}
              onPointerDown={edit ? (event) => {
                if (event.button !== 0) return;
                if (event.shiftKey && active) {
                  event.preventDefault();
                  edit.choose({ ...active, to: owner });
                  return;
                }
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
                selected.current?.scrollIntoView({ block: 'nearest' });
              } : undefined}
              data-continued={continued && edit ? '' : undefined}
              onMouseDown={continued && edit ? (event) => event.preventDefault() : undefined}
              onClick={continued && edit ? (event) => { if (!event.shiftKey) goOn(event.currentTarget, cell); } : undefined}>
              <span dir="auto">{value}{value.endsWith('\n') && <br />}</span>
              {typing && (
                <textarea ref={current ? selected : undefined} data-screen-only="" data-cell={`${owner.row}:${owner.column}`} dir="auto" rows={1}
                  aria-label={edit.label(owner.row + 1, owner.column + 1)} value={value}
                  onFocus={() => { if (!current) edit.choose(cell); }}
                  onChange={(event) => edit.commit(setCell(block, owner.row, owner.column, event.target.value), cell, false)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    const key = shortcutKey(event);
                    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                      event.preventDefault();
                      event.stopPropagation();
                      edit.history(key === 'y' || event.shiftKey);
                      return;
                    }
                    if (key === 'escape') {
                      // A menu of the table's tools open: Escape puts it away, the choice stays.
                      if (document.querySelector('[data-radix-popper-content-wrapper] [role="dialog"]')) return;
                      event.preventDefault();
                      event.stopPropagation();
                      if (active?.to) edit.choose(cell);
                      else edit.action(cell, 'exit');
                      return;
                    }
                    if (key !== 'tab') return;
                    const index = step(owner.row, owner.column, !event.shiftKey);
                    if (index < 0) return;
                    event.preventDefault();
                    if (index >= block.rows.length * columns) {
                      edit.action(cell, block.rows.length < EXAM_PAPER_LIMITS.freeTableRows ? 'row' : 'exit');
                    } else edit.choose({ id: block.id, row: Math.floor(index / columns), column: index % columns });
                  }} />
              )}
              {edit && row === top && rightEdge < columns - 1 && (
                <span className="col-grip" data-screen-only="" aria-hidden="true" data-dragging={grip === rightEdge ? '' : undefined}
                  onPointerDown={(event) => resize(event, rightEdge)} />
              )}
            </Cell>
          );
        })}
      </tr>
    );
  };
  return (
    <div className="free-table" data-block={BLOCK.table(block.id)}>
      <table ref={table} data-borders={block.borders && block.borders !== 'all' ? block.borders : undefined}>
        {block.widths && <colgroup>{block.widths.map((width, column) => <col key={column} style={{ width: `${width}%` }} />)}</colgroup>}
        {block.header && <thead>{render(block.rows[0], 0, true)}</thead>}
        <tbody>{block.rows.slice(first, last + 1).map((values, index) => render(values, index + first, false))}</tbody>
      </table>
    </div>
  );
}
