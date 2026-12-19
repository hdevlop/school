import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { PaperPreview } from '../../../src/features/Exams/paper/components/PaperPreview';
import { imageEditor, type ImageCommand } from '../../../src/features/Exams/paper/components/FreeImage';
import { withWritingBlock, type FreeSelection } from '../../../src/features/Exams/paper/config/paperFreeText';
import { pictureRatio } from '../../../src/features/Exams/paper/config/freeImage';
import { cellPictureData, paperImageData } from '../../../src/features/Exams/paper/config/paperImage';
import { placeWordItems, resolveDocxPictures } from '../../../src/features/Exams/paper/config/paperWordImport';
import { clearedPaper, emptyPaper, newPaperId, questionNumbers } from '../../../src/features/Exams/paper/config/examPaperModel';
import { paperPrintHtml } from '../../../src/features/Exams/paper/config/paperDocument';
import { useExamPaperEditor } from '../../../src/features/Exams/paper/hooks/useExamPaperEditor';

const root = createRoot(document.getElementById('app')!);
let saved: ExamPaper | undefined;
let revision = 0;
let kept: ExamPaper | undefined;
let latest: () => ExamPaper;
const refused: string[] = [];

/** A picture drawn in the page, as a teacher's file would be. */
const drawn = (width: number, height: number) => new Promise<Blob>((resolve) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#2563eb';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fbbf24';
  context.fillRect(width / 4, height / 4, width / 2, height / 2);
  canvas.toBlob((blob) => resolve(blob!), 'image/png');
});

function Fixture() {
  const editor = useExamPaperEditor({
    initial: saved ?? clearedPaper(emptyPaper({ language: 'fr' })),
    save: async (paper) => {
      saved = structuredClone(paper);
      return { updatedAt: 'saved' } as ExamPaperState;
    },
  });
  const [active, choose] = useState<string | null>(null);
  const [focus, setFocus] = useState<FreeSelection | null>(null);
  const at = useRef<FreeSelection>({ partId: null, beforeQuestionId: null, start: 0, end: 0 });
  const history = (forward: boolean) => { if (forward) editor.redo(); else editor.undo(); };
  const image = imageEditor({
    active, label: 'Picture', resizeLabel: 'Resize', choose, latest: editor.latest,
    save: (next, typingId) => editor.change(() => next, { undoable: !typingId, typingId }),
    write: (request) => { choose(null); setFocus(request); },
    refuse: (reason) => { refused.push(reason); },
    confirmReduced: (width) => window.confirm('reduced:' + width),
  });
  useEffect(() => {
    latest = editor.latest;
    Object.assign(window, { insert: async (width: number, height: number) => image.insert(at.current, await drawn(width, height)) });
  });

  return (
    // The builder undoes from anywhere but a text field, as here.
    <main data-status={editor.status} onKeyDown={(event) => {
      const target = event.target as HTMLElement;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !target.isContentEditable) history(false);
    }}>
      {active && (['smaller', 'larger', 'left', 'right', 'up', 'down', 'remove', 'exit'] as ImageCommand[]).map((key) => (
        <button key={key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => image.action(active, key)}>{key}</button>
      ))}
      <PaperPreview paper={editor.paper} numbers={questionNumbers(editor.paper)} activeQuestionId={null}
        showKey={false} emptyText="" edit={{
          question() {}, part() {}, text() {}, textStyle() {},
          writing: {
            image, label: 'Text', history, focus, focused: () => setFocus(null),
            confirmPaste: (reason) => window.confirm(reason), pasteError: (error) => { refused.push(error); },
            pasteWord: async (at, read) => {
              const { items } = await resolveDocxPictures(read, async (picture, cell) => {
                const file = new Blob([picture.bytes.slice().buffer], { type: picture.mediaType });
                const src = await (cell ? cellPictureData(file, cell.width, cell.crop) : paperImageData(file));
                return { src, ratio: await pictureRatio(src) };
              });
              const placed = placeWordItems(editor.latest(), items, 'caret', at, newPaperId);
              if (placed.outcome !== 'placed') { refused.push(placed.outcome); return; }
              editor.change(() => placed.paper, { undoable: true });
              setFocus(placed.focus);
            },
            enter: () => choose(null), select: (selection) => { at.current = selection; },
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
  refused, drawn,
  reopen: () => open(),
  /** A blank paper, what was on it kept aside, and that paper back. */
  empty: () => { kept ??= structuredClone(latest()); saved = undefined; open(); },
  restore: () => { saved = kept; open(); },
  stored: () => saved,
  latest: () => latest(),
  printed: () => paperPrintHtml(document.querySelector('.exam-pages')!, { title: 'Test', language: 'fr', origin: 'https://example.invalid' }),
});
open();
