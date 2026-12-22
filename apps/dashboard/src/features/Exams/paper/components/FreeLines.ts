'use client';

import type { ExamPaper, FreeLinesBlock } from '@sms/contracts';
import { clampLines, editLines, insertFreeLines, moveFreeLines, newFreeLines, updateFreeLines, type LinesAction } from '../config/freeLines';
import { writingAt, type FreeSelection } from '../config/paperFreeText';
import { freeValue } from '../config/writingFormat';

export type LinesCommand = LinesAction | 'up' | 'down' | 'remove' | 'exit';

export type LinesEditor = {
  active: string | null;
  label: string;
  /** What its lower edge does, dragged. */
  resizeLabel: string;
  choose: (id: string) => void;
  /** Lines under the caret's instruction; the caret then goes under them. */
  insert: (at: FreeSelection) => void;
  action: (id: string, command: LinesCommand) => void;
  /** Its number of lines; the numbers of one drag (`drag`) are one change. */
  count: (id: string, count: number, drag?: string) => void;
};

/** Where writing continues under an area: the text after it, else the gap there. */
function below(paper: ExamPaper, block: FreeLinesBlock): FreeSelection {
  const { partId, beforeQuestionId } = block;
  const siblings = writingAt(paper, partId, beforeQuestionId);
  const after = siblings[siblings.findIndex((item) => item.id === block.id) + 1];
  return after?.kind === 'text'
    ? { partId, beforeQuestionId, id: after.id, start: 0, end: 0 }
    : { partId, beforeQuestionId, beforeBlockId: after?.id, start: 0, end: 0 };
}

export function linesEditor(input: {
  active: string | null;
  label: string;
  resizeLabel: string;
  choose: (id: string) => void;
  latest: () => ExamPaper;
  save: (paper: ExamPaper, typingId?: string) => void;
  write: (at: FreeSelection) => void;
  /** Nothing changed: the paper has no room left for it. */
  refuse: () => void;
}): LinesEditor {
  const { active, label, resizeLabel, choose, latest, save, write, refuse } = input;
  const find = (id: string) => {
    const block = latest().freeBlocks?.find((item) => item.id === id);
    return block?.kind === 'lines' ? block : null;
  };
  return {
    active, label, resizeLabel, choose,
    insert(at) {
      const lines = newFreeLines();
      const next = insertFreeLines(latest(), at, lines);
      if (!next) return refuse();
      save(next);
      const placed = next.freeBlocks?.find((item) => item.id === lines.id);
      if (placed?.kind === 'lines') write(below(next, placed));
    },
    count(id, count, drag) {
      const block = find(id);
      if (!block || clampLines(count) === block.count) return;
      const next = updateFreeLines(latest(), id, { ...block, count });
      if (next) save(next, drag);
    },
    action(id, command) {
      const paper = latest();
      const block = find(id);
      if (!block) return;
      if (command === 'exit') return write(below(paper, block));
      if (command === 'remove') {
        const { partId, beforeQuestionId } = block;
        const siblings = writingAt(paper, partId, beforeQuestionId);
        const before = siblings[siblings.indexOf(block) - 1];
        const next = updateFreeLines(paper, id, null);
        if (!next) return refuse();
        save(next);
        // The caret at the end of its instruction, which keeps its id when the text after joins it.
        const end = before?.kind === 'text' ? freeValue(before).length : 0;
        write(before?.kind === 'text' ? { partId, beforeQuestionId, id: before.id, start: end, end } : below(paper, block));
        return;
      }
      const next = command === 'up' || command === 'down' ? moveFreeLines(paper, id, command) : updateFreeLines(paper, id, editLines(block, command));
      if (!next) return;
      save(next);
      choose(id);
    },
  };
}
