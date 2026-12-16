'use client';

import { useLayoutEffect, useRef } from 'react';
import { EXAM_PAPER_LIMITS, type ExamPaper, type FreeTableBlock } from '@sms/contracts';
import { BLOCK, type RowRange } from '../config/paperPages';
import { editTable, insertFreeTable, setCell, updateFreeTable, type TableAction, type TableCell, type TablePaste } from '../config/freeTable';
import { newPaperId } from '../config/examPaperModel';
import { freeValue, writingAt, type FreeSelection } from '../config/paperFreeText';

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
        choose({ ...active, row: Math.min(active.row, table.rows.length - 1), column: Math.min(active.column, table.align.length - 1) });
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
      const { id, row, column } = cell;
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
      choose({ id, row: Math.min(row + Number(action === 'row'), updated.rows.length - 1),
        column: action === 'row' ? 0 : Math.min(column + Number(action === 'column'), updated.align.length - 1) });
    },
  };
}

/** Measure and print the same cell text. Only the screen overlays inputs.
 * The header repeats outside the numbered body rows on continuation pages. */
export function FreeTable({ block, range, edit }: {
  block: FreeTableBlock; range: RowRange; edit?: TableEditor;
}) {
  const selected = useRef<HTMLTextAreaElement>(null);
  const active = edit?.active;
  useLayoutEffect(() => {
    if (selected.current && document.activeElement !== selected.current) {
      selected.current.focus({ preventScroll: true });
      selected.current.scrollIntoView({ block: 'nearest' });
    }
  }, [active, range.from, range.to]);

  const header = Number(block.header);
  const columns = block.align.length;
  const render = (values: string[], row: number, heading: boolean) => {
    const Cell = heading ? 'th' : 'td';
    return (
      <tr key={row} data-row={heading ? undefined : ''}>
        {values.map((value, column) => {
          const cell = { id: block.id, row, column };
          const current = active?.id === cell.id && active.row === row && active.column === column;
          return (
            <Cell key={column} scope={heading ? 'col' : undefined} style={{ textAlign: block.align[column] }}>
              <span dir="auto">{value}{value.endsWith('\n') && <br />}</span>
              {edit && (!heading || range.from === 0) && (
                <textarea ref={current ? selected : undefined} data-screen-only="" dir="auto" rows={1}
                  aria-label={edit.label(row + 1, column + 1)} value={value}
                  onFocus={() => { if (!current) edit.choose(cell); }}
                  onChange={(event) => edit.commit(setCell(block, row, column, event.target.value), cell, false)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    const key = event.key.toLowerCase();
                    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
                      event.preventDefault();
                      event.stopPropagation();
                      edit.history(key === 'y' || event.shiftKey);
                      return;
                    }
                    if (key === 'escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      edit.action(cell, 'exit');
                      return;
                    }
                    if (key !== 'tab') return;
                    const index = row * columns + column + (event.shiftKey ? -1 : 1);
                    if (index < 0) return;
                    event.preventDefault();
                    if (index === block.rows.length * columns) {
                      edit.action(cell, block.rows.length < EXAM_PAPER_LIMITS.freeTableRows ? 'row' : 'exit');
                    } else edit.choose({ ...cell, row: Math.floor(index / columns), column: index % columns });
                  }} />
              )}
            </Cell>
          );
        })}
      </tr>
    );
  };
  return (
    <div className="free-table" data-block={BLOCK.table(block.id)}>
      <table>
        {block.header && <thead>{render(block.rows[0], 0, true)}</thead>}
        <tbody>{block.rows.slice(range.from + header, range.to === null ? undefined : range.to + header)
          .map((values, index) => render(values, index + range.from + header, false))}</tbody>
      </table>
    </div>
  );
}
