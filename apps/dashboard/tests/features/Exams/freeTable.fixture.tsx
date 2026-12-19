import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExamPaper, ExamPaperState, FreeTableBlock } from '@sms/contracts';
import { PaperPreview } from '../../../src/features/Exams/paper/components/PaperPreview';
import { tableEditor } from '../../../src/features/Exams/paper/components/FreeTable';
import { blankTable, type TableCell } from '../../../src/features/Exams/paper/config/freeTable';
import { withWritingBlock, type FreeSelection } from '../../../src/features/Exams/paper/config/paperFreeText';
import { clearedPaper, emptyPaper, questionNumbers } from '../../../src/features/Exams/paper/config/examPaperModel';
import { paperPrintHtml } from '../../../src/features/Exams/paper/config/paperDocument';
import { useExamPaperEditor } from '../../../src/features/Exams/paper/hooks/useExamPaperEditor';

const root = createRoot(document.getElementById('app')!);
let saved: ExamPaper | undefined;
let revision = 0;

function Fixture({ arabic }: { arabic: boolean }) {
  const editor = useExamPaperEditor({
    initial: saved ?? clearedPaper(emptyPaper({ language: arabic ? 'ar' : 'fr' })),
    save: async (paper) => {
      saved = structuredClone(paper);
      return { updatedAt: 'saved' } as ExamPaperState;
    },
  });
  const [active, choose] = useState<TableCell | null>(null);
  const [focus, setFocus] = useState<FreeSelection | null>(null);
  const at = useRef<FreeSelection>({ partId: null, beforeQuestionId: null, start: 0, end: 0 });
  const history = (forward: boolean) => { if (forward) editor.redo(); else editor.undo(); };
  const table = tableEditor({
    active, choose, history, latest: editor.latest, label: (r, c) => r + ':' + c,
    invalid: () => { throw Error('Invalid table'); }, remove: () => true, refuse: (reason) => { throw Error(reason); },
    save: (next, typingId) => editor.change(() => next, { undoable: !typingId, typingId }),
    write: (request) => { choose(null); setFocus(request); },
  });

  // The toolbar's buttons leave the caret in its cell, as these do.
  return (
    <main data-status={editor.status}>
      <button type="button" onClick={() => table.paste(at.current, { table: blankTable() })}>Insert</button>
      {active && (['column', 'deleteRow', 'deleteColumn', 'row', 'right', 'header', 'remove', 'exit'] as const).map((key) => (
        <button key={key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => table.action(active, key)}>{key}</button>
      ))}
      <PaperPreview paper={editor.paper} numbers={questionNumbers(editor.paper)} activeQuestionId={null}
        showKey={false} emptyText="" edit={{
          question() {}, part() {}, text() {}, textStyle() {},
          writing: {
            table, label: 'Text', history, focus, focused: () => setFocus(null),
            pasteWord() {}, confirmPaste: (reason) => window.confirm(reason), pasteError: (error) => { throw Error(error); },
            enter: () => choose(null), select: (selection) => { at.current = selection; },
            commit: (block, separate, before) => editor.change((paper) => withWritingBlock(paper, block, before) ?? paper,
              { undoable: separate, typingId: block.id }),
          },
        }} />
    </main>
  );
}

function open(arabic = false) {
  root.render(<Fixture key={++revision} arabic={arabic} />);
}
Object.assign(window, {
  /** A paper holding this table alone. */
  place: (table: Omit<FreeTableBlock, 'id' | 'kind' | 'partId' | 'beforeQuestionId'>) => {
    saved = { ...clearedPaper(emptyPaper({ language: 'fr' })), freeBlocks: [{ ...table, id: 'placed', kind: 'table', partId: null, beforeQuestionId: null }] };
    open();
  },
  reopen: () => open(), arabic: () => { saved = undefined; open(true); },
  printed: () => paperPrintHtml(document.querySelector('.exam-pages')!, { title: 'Test', language: 'ar', origin: 'https://example.invalid' }),
});
open();
