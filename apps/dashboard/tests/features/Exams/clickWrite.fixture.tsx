import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { PaperPreview } from '../../../src/features/Exams/paper/components/PaperPreview';
import { withWritingBlock, type FreeSelection } from '../../../src/features/Exams/paper/config/paperFreeText';
import { clearedPaper, createQuestion, emptyPaper, insertPaperQuestion, questionNumbers } from '../../../src/features/Exams/paper/config/examPaperModel';
import { useExamPaperEditor } from '../../../src/features/Exams/paper/hooks/useExamPaperEditor';

const root = createRoot(document.getElementById('app')!);
let saved: ExamPaper | undefined;
let revision = 0;
/** A second question too tall to follow the first on its page, or not; and the opening text, or none. */
let tall = false;

/** An opening instruction, then two questions: the empty space around them is where a click writes. */
function startingPaper() {
  let paper = clearedPaper(emptyPaper({ language: 'fr' }));
  paper = insertPaperQuestion(paper, null, createQuestion('short_answer', { id: 'q1', prompt: 'Quelle est la capitale du Maroc ?' }));
  paper = insertPaperQuestion(paper, paper.parts[0].id, createQuestion('short_answer', { id: 'q2', prompt: 'Combien font 7 × 8 ?', lines: tall ? 30 : 1 }), 'q1');
  if (tall) return paper;
  return withWritingBlock(paper, { id: 't1', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Consigne A : lis bien.', 'Deuxième ligne.'] })!;
}

function Fixture() {
  const editor = useExamPaperEditor({
    initial: startingPaper(),
    save: async (paper) => {
      saved = structuredClone(paper);
      return { updatedAt: 'saved' } as ExamPaperState;
    },
  });
  const [focus, setFocus] = useState<FreeSelection | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const history = (forward: boolean) => { if (forward) editor.redo(); else editor.undo(); };
  Object.assign(window, { latest: () => editor.latest() });
  return (
    <main data-status={editor.status} data-opened={opened ?? ''}>
      <PaperPreview paper={editor.paper} numbers={questionNumbers(editor.paper)} activeQuestionId={opened}
        showKey={false} emptyText="" onSelectQuestion={setOpened} edit={{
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

root.render(<Fixture key={revision} />);
Object.assign(window, {
  stored: () => saved,
  /** Starts again on a paper whose second question goes to the next page. */
  tallSecond: () => { tall = true; saved = undefined; root.render(<Fixture key={++revision} />); },
});
