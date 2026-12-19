import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { PaperPreview } from '../../../src/features/Exams/paper/components/PaperPreview';
import { useStyleTarget } from '../../../src/features/Exams/paper/components/styleTarget';
import { withWritingBlock, type FreeSelection } from '../../../src/features/Exams/paper/config/paperFreeText';
import { clearedPaper, emptyPaper, paperPoints, questionNumbers } from '../../../src/features/Exams/paper/config/examPaperModel';
import { paperPrintHtml } from '../../../src/features/Exams/paper/config/paperDocument';
import { useExamPaperEditor } from '../../../src/features/Exams/paper/hooks/useExamPaperEditor';

const root = createRoot(document.getElementById('app')!);
let saved: ExamPaper | undefined;
let revision = 0;

/** The writing row's points, as the builder's: + Points, half a point more or less, remove. */
function PointsRow() {
  const { target, writing } = useStyleTarget();
  if (!target?.format || !writing) return null;
  const set = (points: number | null) => target.format?.({ points });
  const keep = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <div data-writing-tools="" data-points-now={writing.points ?? ''}>
      <button type="button" onMouseDown={keep} onClick={() => set(1)}>add</button>
      <button type="button" onMouseDown={keep} onClick={() => set((writing.points ?? 0) + 0.5)}>more</button>
      <button type="button" onMouseDown={keep} onClick={() => set((writing.points ?? 1) - 0.5)}>less</button>
      <button type="button" onMouseDown={keep} onClick={() => set(null)}>none</button>
      <button type="button" onMouseDown={keep} disabled={!writing.typed} onClick={() => target.format?.({ typedPoints: true })}>convert</button>
    </div>
  );
}

function Fixture() {
  const editor = useExamPaperEditor({
    initial: saved ?? clearedPaper(emptyPaper({ language: 'fr', header: { kind: 'continuous', showPoints: true, totalPoints: 10 } })),
    save: async (paper) => {
      saved = structuredClone(paper);
      return { updatedAt: 'saved' } as ExamPaperState;
    },
  });
  const [focus, setFocus] = useState<FreeSelection | null>(null);
  const history = (forward: boolean) => { if (forward) editor.redo(); else editor.undo(); };
  Object.assign(window, {
    total: () => paperPoints(editor.latest()),
    showPoints: (on: boolean) => editor.change((paper) => ({ ...paper, header: { ...paper.header, showPoints: on } }), { undoable: true }),
  });
  return (
    <main data-status={editor.status}>
      <PointsRow />
      <PaperPreview paper={editor.paper} numbers={questionNumbers(editor.paper)} activeQuestionId={null}
        showKey={false} emptyText="" edit={{
          question() {}, part() {}, text() {}, textStyle() {},
          writing: {
            label: 'Text', history, focus, focused: () => setFocus(null),
            pasteWord() {}, confirmPaste: (reason) => window.confirm(reason), pasteError: (error) => { throw Error(error); },
            enter: () => {}, select: () => {},
            commit: (block, separate, before) => editor.change((paper) => withWritingBlock(paper, block, before) ?? paper,
              { undoable: separate, typingId: block.id }),
          },
        }} />
    </main>
  );
}

function open() {
  root.render(<Fixture key={++revision} />);
}
Object.assign(window, {
  reopen: () => open(),
  stored: () => saved,
  printed: () => paperPrintHtml(document.querySelector('.exam-pages')!, { title: 'Test', language: 'fr', origin: 'https://example.invalid' }),
});
open();
