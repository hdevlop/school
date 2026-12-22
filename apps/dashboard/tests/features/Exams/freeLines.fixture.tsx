import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { PaperPreview } from '../../../src/features/Exams/paper/components/PaperPreview';
import { linesEditor, type LinesCommand } from '../../../src/features/Exams/paper/components/FreeLines';
import { moveFreeParagraphs } from '../../../src/features/Exams/paper/config/freeLines';
import { withWritingBlock, type FreeSelection } from '../../../src/features/Exams/paper/config/paperFreeText';
import { clearedPaper, emptyPaper, questionNumbers } from '../../../src/features/Exams/paper/config/examPaperModel';
import { paperPrintHtml } from '../../../src/features/Exams/paper/config/paperDocument';
import { useExamPaperEditor } from '../../../src/features/Exams/paper/hooks/useExamPaperEditor';

const root = createRoot(document.getElementById('app')!);
let saved: ExamPaper | undefined;
let revision = 0;
const refused: string[] = [];
const COMMANDS: LinesCommand[] = ['more', 'fewer', 'dotted', 'seyes', 'seyes_large', 'box', 'up', 'down', 'remove', 'exit'];

function Fixture({ language }: { language: 'fr' | 'ar' }) {
  const editor = useExamPaperEditor({
    initial: saved ?? clearedPaper(emptyPaper({ language })),
    save: async (paper) => {
      saved = structuredClone(paper);
      return { updatedAt: 'saved' } as ExamPaperState;
    },
  });
  const [active, choose] = useState<string | null>(null);
  const [focus, setFocus] = useState<FreeSelection | null>(null);
  const at = useRef<FreeSelection>({ partId: null, beforeQuestionId: null, start: 0, end: 0 });
  const history = (forward: boolean) => { if (forward) editor.redo(); else editor.undo(); };
  const lines = linesEditor({
    active, label: 'Answer lines', resizeLabel: 'Resize', choose, latest: editor.latest,
    save: (next) => editor.change(() => next, { undoable: true }),
    write: (request) => { choose(null); setFocus(request); },
    refuse: () => { refused.push('limit'); },
  });

  return (
    // The builder undoes from anywhere but a text field, as here.
    <main data-status={editor.status} onKeyDown={(event) => {
      const target = event.target as HTMLElement;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !target.isContentEditable) history(false);
    }}>
      {/* The writing row's « Lignes de réponse »: the caret stays in the text. */}
      <button type="button" data-add-lines="" onMouseDown={(event) => event.preventDefault()} onClick={() => lines.insert(at.current)}>lines</button>
      {active && COMMANDS.map((key) => (
        <button key={key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => lines.action(active, key)}>{key}</button>
      ))}
      <PaperPreview paper={editor.paper} numbers={questionNumbers(editor.paper)} activeQuestionId={null}
        showKey={false} emptyText="" edit={{
          question() {}, part() {}, text() {}, textStyle() {},
          writing: {
            lines, label: 'Text', history, focus, focused: () => setFocus(null),
            pasteWord() {}, confirmPaste: (reason) => window.confirm(reason), pasteError: (error) => { throw Error(error); },
            enter: () => choose(null), select: (selection) => { at.current = selection; },
            commit: (block, separate, before) => editor.change((paper) => withWritingBlock(paper, block, before) ?? paper,
              { undoable: separate, typingId: block.id }),
            move: (selection, direction) => {
              const moved = moveFreeParagraphs(editor.latest(), selection, direction);
              if (!moved) return;
              editor.change(() => moved.paper, { undoable: true });
              setFocus(moved.at);
            },
          },
        }} />
    </main>
  );
}

function open(language: 'fr' | 'ar' = 'fr') {
  root.render(<Fixture key={++revision} language={language} />);
}
Object.assign(window, {
  refused,
  reopen: () => open(),
  arabic: () => { saved = undefined; open('ar'); },
  stored: () => saved,
  printed: () => paperPrintHtml(document.querySelector('.exam-pages')!, { title: 'Test', language: 'fr', origin: 'https://example.invalid' }),
});
open();
