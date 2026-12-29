import type { ClipboardEvent } from 'react';
import { keepCopied } from '../adapter/copied';
import { copySpan, removeSpan, spanCounts, spanPieces, spanRange, type SpanContent } from '../config/paperSpan';
import type { PaperDocumentHandle } from './PaperDocument';
import { copiedSpan, holdSpan, keptClipboard, placeSpan, type SpanEditor } from './spanClipboard';

/** Where the editor's own clipboard is: its texts (a browser names the words at the caret), and the place that has the keyboard for things. A question's own fields keep theirs. */
const onSheet = (target: EventTarget) => target instanceof Element && target.closest('.ne-holder, [data-ne-field]') !== null;

/** The copy being made, from the press to the clipboard filled: one event. */
let taken: SpanContent | null = null;
/** A clipboard that named no copy still held, given back to the editor. */
let passing = false;

/**
 * Copy, cut and paste of parts and questions on najm-editor's sheet, as on
 * the builder's own: whole, as they were when copied, on this paper, another
 * one or another tab. The editor copies, cuts and pastes everything else.
 */
export function sheetClipboard(sheet: () => PaperDocumentHandle | null, editor: () => SpanEditor | undefined) {
  /** Before the editor fills the clipboard. Answers what is selected, when a part or a question is in it. */
  const take = ({ target }: ClipboardEvent) => {
    taken = null;
    const latest = onSheet(target) ? editor()?.latest() : undefined;
    const span = latest && sheet()?.span();
    const range = span && spanRange(latest, span);
    if (!range || !spanPieces(range).some(({ unit }) => unit.kind === 'question' || unit.kind === 'title')) return null;
    const content = copySpan(range);
    if (content) keepCopied(content.units);
    // Begun or ended within a question's words: the editor's own copy has them, the questions held whole known by it.
    if (!content || sheet()?.splits()) return null;
    taken = content;
    return range;
  };
  /** Once it did: the copy named in it. */
  const name = ({ clipboardData }: ClipboardEvent) => {
    if (taken) clipboardData.setData('text/html', holdSpan(taken, { plain: clipboardData.getData('text/plain'), html: clipboardData.getData('text/html') }));
    taken = null;
  };

  /**
   * Cut: the same copy, then what is selected taken away as the paper does,
   * which keeps the title of a part not all chosen, as its copy does not hold it.
   */
  const cut = (event: ClipboardEvent) => {
    const range = take(event);
    const on = editor();
    if (!range || !on) return;
    event.preventDefault();
    event.stopPropagation();
    const copy = new DataTransfer();
    event.target.dispatchEvent(new window.ClipboardEvent('copy', { clipboardData: copy, bubbles: true, cancelable: true }));
    // Nothing copied, nothing taken away.
    if (!copy.types.length) return;
    for (const type of copy.types) event.clipboardData.setData(type, copy.getData(type));
    const gone = removeSpan(on.latest(), range);
    if (!on.save(gone.paper)) return;
    on.write(gone.at);
    const { questions } = spanCounts(range);
    if (questions) on.removed(questions);
  };

  function put(content: SpanContent) {
    const [on, now] = [editor(), sheet()];
    if (!on || !now) return;
    const latest = on.latest();
    const span = now.range();
    const range = span && spanRange(latest, span);
    if (!range || now.splits()) {
      // Over some of a question's words: those go first, the question stays.
      if (now.splits() && !now.clear()) return;
      const at = now.place();
      if (at) placeSpan(on, at, content); else on.refuse('caret');
      return;
    }
    // In the place of what is selected, as one change.
    const gone = removeSpan(latest, range);
    const { questions } = spanCounts(range);
    if (placeSpan(on, gone.at, content, gone.paper) && questions) on.removed(questions);
  }
  const paste = (event: ClipboardEvent) => {
    const { target, clipboardData } = event;
    if (passing || !onSheet(target)) return;
    const found = copiedSpan(clipboardData);
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    if (!(found instanceof Promise)) { put(found); return; }
    const kept = keptClipboard(clipboardData);
    void found.then((content) => {
      if (content) { put(content); return; }
      // The tab it was copied in is closed: its words, as any other program's.
      const there = target instanceof Element && target.isConnected ? target : document.activeElement;
      passing = true;
      try { there?.dispatchEvent(new window.ClipboardEvent('paste', { clipboardData: kept, bubbles: true, cancelable: true })); } finally { passing = false; }
    });
  };
  return { onCopyCapture: take, onCutCapture: cut, onCopy: name, onPasteCapture: paste };
}
export type SheetClipboard = ReturnType<typeof sheetClipboard>;
