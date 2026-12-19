import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EXAM_PAPER_TEXT_STYLES, type FreeTextBlock } from '@sms/contracts';
import { FreeWriting } from '../../../src/features/Exams/paper/components/FreeWriting';
import { useStyleTarget } from '../../../src/features/Exams/paper/components/styleTarget';

/** Exercise the same subscription as the formatting row, without a login or database. */
function BlankPaper() {
  const [block, setBlock] = useState<FreeTextBlock>();
  const previous = useRef<FreeTextBlock | undefined>(undefined);
  const { writing, active, target } = useStyleTarget();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Only assert after the development cleanup and second setup have completed.
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <main data-ready={ready} style={{ whiteSpace: 'pre-wrap' }}>
      {writing && <output>{EXAM_PAPER_TEXT_STYLES.filter((key) => active[key]).join(' ')}</output>}
      <FreeWriting initial block={block} gap={{ partId: null, beforeQuestionId: null }} range={{ from: 0, to: null }}
        edit={{
          label: 'Free text', enter() {}, focused() {}, select() {}, history() { setBlock(previous.current); },
          confirmPaste: (warning) => window.confirm(warning), pasteError: (reason) => window.alert(reason),
          pasteWord: (_, read) => { document.title = JSON.stringify(read.items.map((item) => item.kind)); },
          commit(next, separate) { if (separate) previous.current = block; setBlock(next); return true; },
        }} />
      {writing && <button type="button" data-writing-tools="" onMouseDown={(event) => event.preventDefault()}
        onClick={() => target?.pastePlain?.()}>Plain</button>}
      <button type="button">Outside</button>
    </main>
  );
}

createRoot(document.getElementById('app')!).render(<StrictMode><BlankPaper /></StrictMode>);
