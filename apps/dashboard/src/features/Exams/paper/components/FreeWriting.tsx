'use client';

import { useLayoutEffect, useRef } from 'react';
import type { FreeTextBlock } from '@sms/contracts';
import { newPaperId } from '../config/examPaperModel';
import { displayWriting, reconcileWriting, freeGapKey, freeValue, type FreeGap, type FreeSelection } from '../config/paperFreeText';
import { BLOCK, type RowRange } from '../config/paperPages';

export type FreeWritingEdit = {
  label: string;
  hint: string;
  select: (at: FreeSelection) => void;
  enter: () => void;
  write: (gap: FreeGap, id: string, value: string, separate: boolean) => boolean;
  history: (redo: boolean) => void;
  focus?: FreeSelection | null;
  focused: () => void;
};

function fields(element: HTMLElement) {
  return Array.from(element.closest('.exam-pages')?.querySelectorAll<HTMLTextAreaElement>('textarea[data-writing]') ?? []);
}

function contains(field: HTMLTextAreaElement, offset: number) {
  return offset >= Number(field.dataset.start) && (!field.dataset.end || offset < Number(field.dataset.end));
}

/** Each sheet shows its own lines. The active field always edits the entire block,
 * so a selection, copy or paste can cross a page boundary. */
export function FreeWriting({ block, gap, range, edit, initial }: {
  block?: FreeTextBlock; gap: FreeGap; range: RowRange; edit?: FreeWritingEdit; initial?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const wasFocused = useRef(false);
  const value = block ? freeValue(block) : '';
  const { from, to } = range;
  const portion = displayWriting(value.slice(from, to ?? undefined));
  const selected = (field: HTMLTextAreaElement) => edit?.select({
    ...gap, id: field.dataset.writing || undefined, start: field.selectionStart, end: field.selectionEnd,
  });

  // A new layout can move the active gap to a different sheet. Restore its
  // selection only if the old field disappeared and focus did not move elsewhere.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const root = field.closest('.exam-pages');
    return () => {
      if (!root || document.activeElement !== field || !field.dataset.writing || composing.current) return;
      const { selectionStart, selectionEnd } = field;
      const id = field.dataset.writing;
      queueMicrotask(() => {
        if (!root.isConnected || document.activeElement !== document.body) return;
        const next = Array.from(root.querySelectorAll<HTMLTextAreaElement>('textarea[data-writing]'))
          .find((item) => item.dataset.writing === id && contains(item, selectionStart));
        next?.focus({ preventScroll: true });
        next?.setSelectionRange(selectionStart, selectionEnd);
      });
    };
  }, []);

  // Match the textarea's vertical scroll to the lines assigned to this sheet.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || !edit) return;
    const request = edit.focus;
    const asked = request && (request.id ? request.id === block?.id : freeGapKey(request) === freeGapKey(gap));
    const offset = Math.min(request?.start ?? 0, value.length);
    if (asked && contains(field, offset)) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(offset, request.end);
      field.scrollIntoView({ block: 'nearest' });
      selected(field);
      edit.focused();
    } else if (initial && !wasFocused.current && document.activeElement === document.body && window.matchMedia('(pointer:fine)').matches) {
      field.focus({ preventScroll: true });
    }
    wasFocused.current = true;
    if (composing.current) return;
    if (document.activeElement === field) {
      selected(field);
      if (field.selectionStart !== field.selectionEnd) return;
      if (!contains(field, field.selectionStart)) {
        const next = fields(field).find((item) => item.dataset.writing === block?.id && contains(item, field.selectionStart));
        if (next) {
          const start = field.selectionStart;
          next.focus({ preventScroll: true });
          next.setSelectionRange(start, start);
          next.scrollIntoView({ block: 'nearest' });
        }
      }
    }
    field.scrollTop = from ? fields(field).filter((item) => item.dataset.writing === block?.id && Number(item.dataset.start) < from)
      .reduce((height, item) => height + parseFloat(getComputedStyle(item).height), 0) : 0;
  });

  function write(field: HTMLTextAreaElement, text: string, separate: boolean, caret?: number) {
    const id = block?.id ?? newPaperId();
    if (!edit?.write(gap, id, text, separate)) return;
    const start = caret ?? field.selectionStart;
    const end = caret ?? field.selectionEnd;
    edit.select({ ...gap, id: text ? id : undefined, start, end });
    if (caret !== undefined) {
      field.value = displayWriting(text);
      field.setSelectionRange(start, end);
    }
  }

  function insert(field: HTMLTextAreaElement, text: string) {
    write(field, value.slice(0, field.selectionStart) + text + value.slice(field.selectionEnd), true, field.selectionStart + text.length);
  }

  return (
    <div className={block ? 'free-writing' : initial ? 'free-start' : 'free-gap'} data-block={block && BLOCK.free(block.id)}
      data-screen-only={block ? undefined : ''}>
      {block && <div className="free-copy">{to === null && portion.endsWith('\n') ? portion + '\u200b' : portion}</div>}
      {edit && <textarea ref={ref} data-screen-only="" data-writing={block?.id ?? ''} data-start={from} data-end={to ?? ''}
        rows={1} dir="auto" value={displayWriting(value)} placeholder={edit.hint} aria-label={edit.label}
        onFocus={(event) => { edit.enter(); selected(event.currentTarget); }}
        onSelect={(event) => {
          const field = event.currentTarget;
          if (composing.current) return;
          selected(field);
          if (field.selectionStart === field.selectionEnd && !contains(field, field.selectionStart)) {
            const offset = field.selectionStart;
            const next = fields(field).find((item) => item.dataset.writing === block?.id && contains(item, offset));
            if (next) { next.focus(); next.setSelectionRange(offset, offset); }
          }
        }}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={(event) => { composing.current = false; selected(event.currentTarget); }}
        onChange={(event) => {
          const kind = (event.nativeEvent as InputEvent).inputType;
          if (kind === 'historyUndo' || kind === 'historyRedo') {
            edit.history(kind === 'historyRedo');
            return;
          }
          write(event.currentTarget, reconcileWriting(value, event.currentTarget.value, event.currentTarget.selectionStart), ['deleteByCut', 'insertFromDrop', 'insertLineBreak'].includes(kind));
        }}
        onPaste={(event) => {
          if (composing.current) return;
          event.preventDefault();
          const plain = event.clipboardData.getData('text/plain').replace(/\r\n?|\u2029/g, '\n');
          if (plain) insert(event.currentTarget, plain);
        }}
        onKeyDown={(event) => {
          if (composing.current || event.nativeEvent.isComposing) return;
          const field = event.currentTarget;
          const key = event.key.toLowerCase();
          if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
            event.preventDefault();
            event.stopPropagation();
            edit.history(key === 'y' || event.shiftKey);
          } else if (event.shiftKey && key === 'enter') {
            event.preventDefault();
            insert(field, '\u2028');
          } else if (!event.shiftKey && field.selectionStart === field.selectionEnd) {
            const up = key === 'arrowup' && field.selectionStart === 0;
            const down = key === 'arrowdown' && field.selectionEnd === value.length;
            if (!up && !down) return;
            const nodes = Array.from(field.closest('.exam-pages')?.querySelectorAll<HTMLElement>('textarea[data-writing], [data-question]') ?? []);
            const next = nodes[nodes.indexOf(field) + (up ? -1 : 1)];
            if (!next) return;
            event.preventDefault();
            if (next instanceof HTMLTextAreaElement) {
              next.focus();
              const offset = up ? next.value.length : 0;
              next.setSelectionRange(offset, offset);
            } else next.click();
          }
        }}
      />}
    </div>
  );
}
