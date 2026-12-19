'use client';

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { EXAM_PAPER_TEXT_SCALE, graphemeBounds, type ExamPaperTextSize, type FreeImageBlock, type FreeTextBlock, type WritingStyle } from '@sms/contracts';
import { newPaperId } from '../config/examPaperModel';
import { displayWriting, freeGapKey, freeValue, type FreeGap, type FreeSelection } from '../config/paperFreeText';
import {
  breakPage, changeStyle, fitWritingFragment, formatWriting, isCharacterCommand, replaceWriting, typedPoints, writingState, type TextRange, type WritingCommand, type WritingFragment, type WritingState,
} from '../config/writingFormat';
import { copiedWriting, writingHtml } from '../config/writingCopy';
import { pastedPicture, plainWriting, readClipboard, readWritingPaste, type PasteWarning } from '../config/writingPaste';
import type { DocxWriting } from '../config/docxWriting';
import { BLOCK, type RowRange } from '../config/paperPages';
import type { EquationStart } from '../config/equation';
import { shortcutKey } from '../config/shortcutKey';
import { wrapStyle } from './FreeImage';
import { copiedSpan, keptClipboard, placeSpan, spanOpener, type SpanEditor } from './spanClipboard';
import { openWritingMenu, refreshStyleTarget, takePainter, useFieldStyleTarget } from './styleTarget';
import { containsOffset, moveToSheet, placeWritingRange, readWritingRange, writingFields } from './writingSelection';
import { WritingText } from './WritingText';

export type FreeWritingEdit = {
  table?: import('./FreeTable').TableEditor;
  image?: import('./FreeImage').ImageEditor;
  lines?: import('./FreeLines').LinesEditor;
  /** Several things of the paper selected together (PaperSpan), and pasted. */
  span?: SpanEditor;
  /** The selected paragraphs a paragraph up or down, the answer areas under them going along. */
  move?: (at: FreeSelection, direction: 'up' | 'down') => void;
  /** The selection, or the caret's paragraph, turned into a guided question after a preview. */
  toQuestion?: (at: FreeSelection) => void;
  /** The selection, or the exercise the caret is in, kept in the bank after the teacher says what goes. */
  toBank?: (at: FreeSelection) => void;
  /** The bank opened, for the caret's place. */
  fromBank?: (at: FreeSelection) => void;
  /** The equation editor opened, on the equation the caret is in or for a new one. */
  equation?: (at: FreeSelection, start?: EquationStart) => void;
  label: string;
  /** Shown above a paragraph that begins a new page, on screen only. */
  pageBreakLabel?: string;
  confirmPaste: (warning: PasteWarning) => boolean;
  /** Words and pictures copied together, placed at the caret as one change; without it, their words alone. */
  pasteWord?: (at: FreeSelection, read: DocxWriting) => void;
  pasteError: (reason: 'pasteEmpty' | 'pasteDenied' | 'pasteKeys' | 'pastePicture') => void;
  select: (at: FreeSelection) => void;
  enter: () => void;
  commit: (block: FreeTextBlock, separate: boolean, beforeBlockId?: string) => boolean;
  history: (redo: boolean) => void;
  focus?: FreeSelection | null;
  focused: () => void;
  /** The text is a table's cell. */
  cell?: CellEdit;
};

/** What a table's cell does its own way. */
export type CellEdit = {
  /** Where it is: « row:column ». */
  at: string;
  /** Whether a key is the table's: from cell to cell, out of the table, or on the chosen cells. */
  key: (event: KeyboardEvent<HTMLElement>, at: TextRange) => boolean;
  /** With several cells chosen: the formatting they share, and a command on them all. */
  several: () => { state: WritingState; format: (command: WritingCommand) => void } | null;
};

const collapsed = (offset: number) => ({ start: offset, end: offset });

/** The editable copy keeps the entire selection across page breaks. The measured
 * and printed copies contain only their own paragraphs and visible text runs. */
export function FreeWriting({ block, gap, range, edit, initial, points, listFrom, beside }: {
  block?: FreeTextBlock; gap: FreeGap; range: RowRange; edit?: FreeWritingEdit; initial?: boolean;
  points?: (value: number) => string | undefined;
  listFrom?: number;
  /** The picture this text runs beside, on its first sheet. A later sheet's field, which holds the whole text moved up, keeps its room too: the lines break alike. */
  beside?: FreeImageBlock;
}) {
  return (
    <div className={block ? 'free-writing' : initial ? 'free-start' : 'free-gap'} data-block={block && BLOCK.free(block.id)}
      data-wraps={range.from ? undefined : beside?.align} data-beside={beside?.align} style={beside && wrapStyle(beside)}
      data-screen-only={block ? undefined : ''}>
      {block && <div className="free-copy" aria-hidden={edit ? true : undefined}><WritingText block={block} range={range} points={points} listFrom={listFrom} /></div>}
      {edit && <WritingField block={block} gap={gap} range={range} edit={edit} initial={initial} points={points} listFrom={listFrom} />}
    </div>
  );
}

export function WritingField({ block, gap, range, edit, initial, points, listFrom }: {
  block?: FreeTextBlock; gap: FreeGap; range: RowRange; edit: FreeWritingEdit; initial?: boolean;
  points?: (value: number) => string | undefined;
  listFrom?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [emptyId] = useState(newPaperId);
  const current: FreeTextBlock = block ?? { kind: 'text', partId: gap.partId, beforeQuestionId: gap.beforeQuestionId, id: emptyId, paragraphs: [''] };
  const value = freeValue(current);
  const caret = useRef<TextRange>(collapsed(range.from));
  const plainShortcut = useRef(false);
  const pending = useRef<WritingStyle | undefined>(undefined);
  const composing = useRef<TextRange | null>(null);
  const [revision, setRevision] = useState(0);
  const previous = useRef(block);
  const mounted = useRef(false);
  const { from, to } = range;

  function remember(at: TextRange) {
    if (at.start !== caret.current.start || at.end !== caret.current.end) pending.current = undefined;
    caret.current = at;
    edit.select({ ...gap, id: block?.id, ...at });
  }

  function selection() {
    const field = ref.current;
    return field && document.activeElement === field ? readWritingRange(field) ?? caret.current : caret.current;
  }

  function details(): WritingState {
    const cell = edit.cell && { cell: true as const };
    const chosen = edit.cell?.several();
    if (chosen) return { ...chosen.state, ...cell };
    const state = writingState(current, selection());
    const style = pending.current ?? state.style;
    return { ...state, ...cell, style, shownPt: shownPoints(ref.current, style.size) };
  }

  function format(command: WritingCommand) {
    const field = ref.current;
    if (!field || composing.current) return;
    if (edit.cell && ('points' in command || 'typedPoints' in command)) return;
    const chosen = edit.cell?.several();
    if (chosen) { chosen.format(command); refreshStyleTarget(); return; }
    const at = selection();
    // Points typed in the row's number field leave the focus there, digit after digit.
    if (document.activeElement !== field && !('points' in command) && !('typedPoints' in command)) {
      field.focus({ preventScroll: true });
      placeWritingRange(field, at);
    }
    remember(at);
    if ('typedPoints' in command) {
      // « (2 pts) » becomes the instruction's points: the caret stays by the same words.
      const mark = typedPoints(current, at);
      if (!mark || !edit.commit(formatWriting(current, at, command), true, gap.beforeBlockId)) return;
      const cut = mark.end - mark.start;
      const moved = (offset: number) => offset <= mark.start ? offset : Math.max(mark.start, offset - cut);
      remember({ start: moved(at.start), end: moved(at.end) });
      return;
    }
    if (isCharacterCommand(command) && at.start === at.end) {
      pending.current = changeStyle(details().style, command);
      // Clear formatting at the caret: its paragraph's look goes too.
      if ('clear' in command) edit.commit(formatWriting(current, at, command), true, gap.beforeBlockId);
      refreshStyleTarget();
      return;
    }
    edit.commit(formatWriting(current, at, command), true, gap.beforeBlockId);
  }

  /** The selected words alone, and with their formatting. */
  function copyTo(data: DataTransfer, at: TextRange) {
    if (at.start === at.end) return;
    data.setData('text/plain', displayWriting(value.slice(at.start, at.end)));
    if (block) data.setData('text/html', writingHtml(copiedWriting(block, at)));
  }

  function paste(data: DataTransfer, at: TextRange, plainOnly: boolean, fromMenu = false) {
    const place = { ...gap, id: block?.id, ...at };
    const { span } = edit;
    const copied = span && !plainOnly ? copiedSpan(data) : null;
    if (span && copied instanceof Promise) {
      // Copied in another tab: waited for, else the clipboard's own words.
      const kept = keptClipboard(data);
      void copied.then((found) => { if (found) placeSpan(span, place, found); else pasteWords(kept, at, plainOnly, fromMenu); });
      return;
    }
    if (span && copied && !(copied instanceof Promise)) { placeSpan(span, place, copied); return; }
    pasteWords(data, at, plainOnly, fromMenu);
  }

  function pasteWords(data: DataTransfer, at: TextRange, plainOnly: boolean, fromMenu: boolean) {
    const place = { ...gap, id: block?.id, ...at };
    const { content, warning: found, grid, word } = readWritingPaste(data, plainOnly);
    if (!word && !plainOnly && edit.image) {
      const picture = pastedPicture(data);
      if (picture) { void edit.image.insert(place, picture); return; }
    }
    // A page that reads the clipboard itself is not given Word's pictures: only Ctrl+V brings them.
    const missing = word && !edit.pasteWord ? found ?? 'pasteObjects' : found;
    const warning = fromMenu && (missing === 'pasteObjects' || missing === 'pastePartial') ? 'pasteMenu' : missing;
    if (word && edit.pasteWord) {
      if (!warning || edit.confirmPaste(warning)) edit.pasteWord(place, word);
      return;
    }
    if (grid && edit.table) {
      if (!warning || edit.confirmPaste(warning)) edit.table.paste(place, grid);
      return;
    }
    if (!content || (typeof content === 'string' && warning && !content.trim())) {
      edit.pasteError(warning === 'pasteMenu' ? 'pasteKeys' : found === 'pasteObjects' ? 'pastePicture' : 'pasteEmpty');
      return;
    }
    if (warning && !edit.confirmPaste(warning)) return;
    replace(at, typeof content === 'string' ? content : fitWritingFragment(value, at, content), true);
  }

  /** The menu's two pastes: as Ctrl+V does, or the words alone. */
  async function pasteFromMenu(plainOnly: boolean) {
    const field = ref.current;
    if (!field || composing.current) return;
    const at = selection();
    if (document.activeElement !== field) {
      field.focus({ preventScroll: true });
      placeWritingRange(field, at);
    }
    let text = '';
    let data: DataTransfer | null = null;
    try {
      if (plainOnly) text = plainWriting(await navigator.clipboard.readText());
      else data = await readClipboard();
    } catch {
      edit.pasteError(plainOnly ? 'pasteDenied' : 'pasteKeys');
      return;
    }
    // The clipboard permission prompt can outlive a selection or the paper.
    const now = selection();
    if (document.activeElement !== field || previous.current !== block || composing.current ||
        now.start !== at.start || now.end !== at.end) return;
    if (data) { paste(data, at, false, true); return; }
    if (!text) { edit.pasteError('pasteEmpty'); return; }
    replace(at, text, true);
  }

  /** The format painter's formatting for the words just selected, if it holds one. */
  function paint() {
    const field = ref.current;
    if (!field || composing.current || document.activeElement !== field) return;
    const at = readWritingRange(field);
    if (!at || at.start === at.end) return;
    const style = takePainter();
    if (style) format({ apply: style });
  }

  function placed(): FreeSelection {
    return { ...gap, id: block?.id, ...selection() };
  }

  const target = useFieldStyleTarget({
    paste: () => pasteFromMenu(false),
    pastePlain: () => pasteFromMenu(true),
    answerLines: () => { if (!composing.current) edit.lines?.insert(placed()); },
    move: (direction) => { if (block && !composing.current) edit.move?.(placed(), direction); },
    toQuestion: () => { if (block && !composing.current) edit.toQuestion?.(placed()); },
    toBank: () => { if (!composing.current) edit.toBank?.(placed()); },
    fromBank: () => { if (!composing.current) edit.fromBank?.(placed()); },
    equation: (start) => { if (!composing.current) edit.equation?.(placed(), start); },
    selectMore: () => { if (!composing.current) spanOpener.current?.(placed()); },
    insert: (text, inside) => {
      const field = ref.current;
      if (!field || composing.current) return;
      const at = selection();
      if (document.activeElement !== field) { field.focus({ preventScroll: true }); placeWritingRange(field, at); }
      if (replace(at, text, true) && inside !== undefined) caret.current = collapsed(at.start + inside);
    },
    writing: details,
    format,
    restore: () => {
      const field = ref.current;
      if (!field || composing.current || document.activeElement === field) return;
      const at = caret.current;
      field.focus({ preventScroll: true });
      placeWritingRange(field, at);
      remember(at);
    },
    active: () => {
      const { style } = details();
      return { bold: !!style.bold, italic: !!style.italic, underline: !!style.underline };
    },
    toggle: (toggle) => format({ toggle }),
  });

  function replace(at: TextRange, text: string | WritingFragment, separate: boolean) {
    const next = replaceWriting(current, at, text, pending.current);
    if (!edit.commit(next, separate, gap.beforeBlockId)) return false;
    caret.current = collapsed(at.start + (typeof text === 'string' ? text.length : freeValue(text).length));
    if (typeof text !== 'string' || text.includes('\n')) pending.current = undefined;
    return true;
  }

  // Capture the browser's intended replacement, including native word deletion
  // and autocorrect. Only composition temporarily edits the DOM directly.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const before = (event: InputEvent) => {
      if (event.isComposing || composing.current || !event.cancelable) return;
      event.preventDefault();
      const kind = event.inputType;
      const native = event.getTargetRanges?.()[0];
      const at = (native && readWritingRange(field, native)) || selection();
      if (kind === 'historyUndo' || kind === 'historyRedo') { edit.history(kind === 'historyRedo'); return; }
      if (kind === 'formatBold' || kind === 'formatItalic' || kind === 'formatUnderline') {
        target.toggle(kind === 'formatBold' ? 'bold' : kind === 'formatItalic' ? 'italic' : 'underline');
        return;
      }
      if (kind === 'insertParagraph') {
        const index = value.slice(0, at.start).split('\n').length - 1;
        if (!current.paragraphs[index] && details().paragraph.list && at.start === at.end) {
          format({ paragraph: { list: undefined } });
        } else replace(at, '\n', true);
      } else if (kind === 'insertLineBreak') replace(at, '\u2028', true);
      else if (kind === 'insertText' || kind === 'insertReplacementText') {
        const word = event.data ?? event.dataTransfer?.getData('text/plain');
        if (word != null) replace(at, word, false);
      } else if (kind.startsWith('delete')) {
        if (at.start === at.end) {
          const bounds = graphemeBounds(value);
          if (kind.endsWith('Backward')) at.start = bounds.findLast((i) => i < at.start) ?? 0;
          else at.end = bounds.find((i) => i > at.end) ?? value.length;
        }
        if (at.start !== at.end) replace(at, '', kind === 'deleteByCut');
      }
    };
    field.addEventListener('beforeinput', before);
    return () => field.removeEventListener('beforeinput', before);
  });

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || composing.current) return;
    const request = edit.focus;
    // A text answers a request by its id; a request without one is for the empty field in that gap, even one not shown yet.
    const asked = request && (request.id ? request.id === block?.id : !block && freeGapKey(request) === freeGapKey(gap));
    const changed = previous.current !== block;
    previous.current = block;
    // A change made from the row while the text is not focused (its points) shows there too.
    if (changed && mounted.current) refreshStyleTarget();
    if (asked && containsOffset(field, Math.min(request.start, value.length))) {
      field.focus({ preventScroll: true });
      caret.current = request;
      field.scrollIntoView({ block: 'nearest' });
      edit.focused();
    } else if (initial && !mounted.current && document.activeElement === document.body && window.matchMedia('(pointer:fine)').matches) {
      field.focus({ preventScroll: true });
    }
    mounted.current = true;
    if (document.activeElement === field && (changed || asked || !readWritingRange(field))) {
      const at = { start: Math.min(caret.current.start, value.length), end: Math.min(caret.current.end, value.length) };
      placeWritingRange(field, at);
      remember(at);
      refreshStyleTarget();
    }
    if (document.activeElement === field) {
      const at = readWritingRange(field);
      if (at) { remember(at); moveToSheet(field, at); }
    }
    if (edit.cell) return;
    field.scrollTop = from ? writingFields(field).filter((item) => item.dataset.writing === block?.id && Number(item.dataset.start) < from)
      .reduce((height, item) => height + parseFloat(getComputedStyle(item).height), 0) : 0;
  });

  // The focus back with no click is at the field's start: the caret returns to where the words were being typed. The
  // scrollbar, once ready, moves the whole paper into its box so, and hides that from all but the document.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const doc = field.ownerDocument;
    let pressed = false;
    const down = () => { pressed = true; };
    const up = () => { pressed = false; };
    const back = (event: FocusEvent) => {
      if (event.target !== field || pressed || composing.current) return;
      const { start, end } = caret.current;
      const at = readWritingRange(field);
      if ((at?.start !== start || at.end !== end) && containsOffset(field, start) && containsOffset(field, end)) placeWritingRange(field, caret.current);
    };
    doc.addEventListener('mousedown', down, true);
    doc.addEventListener('mouseup', up, true);
    doc.addEventListener('focusin', back, true);
    return () => {
      doc.removeEventListener('mousedown', down, true);
      doc.removeEventListener('mouseup', up, true);
      doc.removeEventListener('focusin', back, true);
    };
  }, []);

  // Restore the cursor when a new page layout moves its block to another sheet.
  useLayoutEffect(() => {
    const field = ref.current;
    const root = field?.closest('.exam-pages');
    return () => {
      if (!root || !field || document.activeElement !== field || !field.dataset.writing || composing.current) return;
      const at = caret.current;
      const id = field.dataset.writing;
      queueMicrotask(() => {
        if (!root.isConnected || document.activeElement !== document.body) return;
        const next = Array.from(root.querySelectorAll<HTMLElement>('[data-writing]'))
          .find((item) => item.dataset.writing === id && containsOffset(item, at.start));
        if (next) { next.focus({ preventScroll: true }); placeWritingRange(next, at); }
      });
    };
  }, []);

  return (
    <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={edit.label}
      data-screen-only="" data-cell={edit.cell?.at} data-writing={block?.id ?? ''} data-start={from} data-end={to ?? ''}
      onFocus={(event) => { edit.enter(); remember(caret.current); target.onFocus(event); }}
      onBlur={(event) => {
        plainShortcut.current = false;
        if (!(event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-writing-tools]'))) target.onBlur();
      }}
      onSelect={(event) => {
        const field = event.currentTarget;
        if (composing.current || document.activeElement !== field) return;
        const at = readWritingRange(field);
        if (at) { remember(at); refreshStyleTarget(); moveToSheet(field, at); }
      }}
      onCompositionStart={() => { composing.current = selection(); }}
      onCompositionEnd={(event) => {
        const at = composing.current;
        composing.current = null;
        if (at && event.data) replace(at, event.data, false);
        setRevision((n) => n + 1);
      }}
      onDragOver={(event) => { if (edit.image && event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
      onDrop={(event) => {
        event.preventDefault();
        const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith('image/'));
        if (!file || !edit.image || composing.current) return;
        // Where the picture was let go, else the caret.
        const field = event.currentTarget;
        const point = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        const at = (point && readWritingRange(field, point)) || selection();
        void edit.image.insert({ ...gap, id: block?.id, start: at.start, end: at.start }, file);
      }}
      onPaste={(event) => {
        event.preventDefault();
        if (composing.current) return;
        const plainOnly = plainShortcut.current;
        plainShortcut.current = false;
        paste(event.clipboardData, selection(), plainOnly);
      }}
      onCopy={(event) => {
        event.preventDefault();
        copyTo(event.clipboardData, selection());
      }}
      onCut={(event) => {
        const at = selection();
        event.preventDefault();
        if (at.start === at.end) return;
        copyTo(event.clipboardData, at);
        replace(at, '', true);
      }}
      onKeyUp={(event) => {
        plainShortcut.current = false;
        if (event.shiftKey) paint();
      }}
      onPointerUp={paint}
      onDoubleClick={(event) => {
        // Twice on a fraction, a power or a root: the equation it is in, to change.
        if (event.target instanceof Element && event.target.closest('.frac, .m-root, sup, sub') && !composing.current) edit.equation?.(placed());
      }}
      onContextMenu={(event) => {
        // Ctrl with the right click, or a finger's long press: the browser's own menu and its spelling.
        if (event.ctrlKey || event.metaKey || (event.nativeEvent as PointerEvent).pointerType === 'touch') return;
        event.preventDefault();
        openWritingMenu({ x: event.clientX, y: event.clientY });
      }}
      onKeyDown={(event) => {
        if (composing.current || event.nativeEvent.isComposing || edit.cell?.key(event, selection())) return;
        const key = shortcutKey(event);
        plainShortcut.current = key === 'v' && (event.ctrlKey || event.metaKey) && event.shiftKey;
        const field = event.currentTarget;
        if (event.ctrlKey || event.metaKey) {
          // Word's Ctrl+] and Ctrl+[ (size; Ctrl+> and Ctrl+< too, as a French keyboard has no bracket of its own), Ctrl+M (indent, with Shift back) and Ctrl+Space (clear formatting) too.
          if (!event.altKey && ([']', '[', '>', '<'].includes(event.key) || key === 'm' || key === ' ')) {
            event.preventDefault();
            event.stopPropagation();
            format(key === ' ' ? { clear: true } : key === 'm' ? { indent: event.shiftKey ? -1 : 1 } : { size: event.key === ']' || event.key === '>' ? 1 : -1 });
            return;
          }
          if (!['z', 'y', 'b', 'i', 'u', 'a', 'enter'].includes(key) || event.altKey) return;
          event.preventDefault();
          event.stopPropagation();
          // Word's Ctrl+Enter: what follows the caret begins a new page; at a paragraph's start, again, it takes the break away.
          if (key === 'enter') {
            const { block: next, caret: at } = breakPage(current, selection());
            if (edit.commit(next, true, gap.beforeBlockId)) { pending.current = undefined; caret.current = collapsed(at); }
          } else if (key === 'z' || key === 'y') { pending.current = undefined; edit.history(key === 'y' || event.shiftKey); }
          else if (key === 'a') placeWritingRange(field, { start: 0, end: value.length });
          else target.toggle(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
          return;
        }
        // Word's Alt+=: an equation, the one the caret is in or a new one.
        if (event.altKey && event.key === '=') {
          event.preventDefault();
          event.stopPropagation();
          edit.equation?.(placed());
          return;
        }
        // Word's Alt+Shift+↑/↓: the paragraph moves, its answer lines with it.
        if (event.altKey && event.shiftKey && (key === 'arrowup' || key === 'arrowdown')) {
          event.preventDefault();
          event.stopPropagation();
          if (block) edit.move?.(placed(), key === 'arrowup' ? 'up' : 'down');
          return;
        }
        const at = selection();
        if (event.shiftKey || at.start !== at.end) return;
        const up = key === 'arrowup' && at.start === 0;
        const down = key === 'arrowdown' && at.end === value.length;
        if (!up && !down) return;
        const nodes = Array.from(field.closest('.exam-pages')?.querySelectorAll<HTMLElement>('[data-writing], [data-question]') ?? []);
        const next = nodes[nodes.indexOf(field) + (up ? -1 : 1)];
        if (!next) return;
        event.preventDefault();
        if (next.isContentEditable) {
          next.focus();
          placeWritingRange(next, collapsed(up ? Number.MAX_SAFE_INTEGER : 0));
        } else next.click();
      }}>
      <WritingText key={revision} block={current} points={points} listFrom={listFrom} />
    </div>
  );
}

/**
 * The size words of the paper's size `size` show at in the caret's
 * paragraph, in points (to a half): the paragraph's own size (a heading's is
 * larger) times the size's share. The paper's zoom is not in it, as Word
 * shows a size whatever its zoom: a computed size is the one before zoom.
 */
function shownPoints(field: HTMLElement | null, size: ExamPaperTextSize | undefined): number | undefined {
  const node = field && document.activeElement === field ? window.getSelection()?.focusNode : null;
  const element = (node instanceof Element ? node : node?.parentElement)?.closest('[data-paragraph]');
  if (!field || !element || !field.contains(element)) return undefined;
  const px = parseFloat(getComputedStyle(element).fontSize) * EXAM_PAPER_TEXT_SCALE[size ?? 'normal'];
  return Number.isFinite(px) && px > 0 ? Math.round(px * 0.75 * 2) / 2 : undefined;
}
