'use client';

import {
  createContext, useContext, useLayoutEffect, useRef, useState,
  type ClipboardEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject,
} from 'react';
import { ArrowDown, ArrowUp, Copy, Trash2, X } from 'lucide-react';
import { cn, SimpleTooltip } from 'najm-kit';
import { usePartTranslation } from './partLanguage';
import type { ExamPaperPart, ExamPaperQuestion } from '@sms/contracts';
import { blankRoom, isBoxAnswer } from '../config/examPaperModel';
import { typedText, type QuestionEdit } from '../config/paperEdits';
import { PointsBadge } from './QuestionRow';

/**
 * What a writer changes on the paper itself: a question, a part's title, the
 * reading text. A text typed on the paper is one change, made when its field
 * is left, so Ctrl+Z takes it back whole.
 */
export type PaperEdit = {
  question: (questionId: string, update: QuestionEdit) => void;
  part: (partId: string, patch: Pick<ExamPaperPart, 'title'>) => void;
  text: (body: string) => void;
};

const PaperEditContext = createContext<PaperEdit | null>(null);

/** Around the sheets shown on screen only: the measured flow and a reader's paper print their texts as they are. */
export const PaperEditing = PaperEditContext.Provider;

type CaretDocument = Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };

/** How many characters of `element`'s text stand before the point clicked; null when the browser cannot tell. */
function offsetAt(element: HTMLElement, x: number, y: number): number | null {
  const doc = element.ownerDocument as CaretDocument;
  let node: Node | null = null;
  let offset = 0;
  if (doc.caretPositionFromPoint) {
    const at = doc.caretPositionFromPoint(x, y);
    if (at) { node = at.offsetNode; offset = at.offset; }
  } else if (doc.caretRangeFromPoint) {
    const at = doc.caretRangeFromPoint(x, y);
    if (at) { node = at.startContainer; offset = at.startOffset; }
  }
  if (!node || !element.contains(node)) return null;
  const range = doc.createRange();
  range.setStart(element, 0);
  range.setEnd(node, offset);
  return range.toString().length;
}

/**
 * What a text holds between braces, shown in its field as the paper prints
 * it: a fill-in question's (or a table cell's) blanks as blanks, with their
 * answers; a « mark » question's words marked. Each is one piece, deleted
 * whole and never typed inside, so no brace shows; braces typed make a new one.
 */
export type FieldPieces = 'blanks' | 'marks';

const BRACED = /(\{[^{}\n]*\})/u;

function piece(doc: Document, raw: string, kind: FieldPieces) {
  const inner = raw.slice(1, -1);
  const span = doc.createElement('span');
  span.contentEditable = 'false';
  span.dataset.raw = raw;
  if (kind === 'marks') {
    span.className = 'marked under ed-piece';
    span.textContent = inner;
    return span;
  }
  const answer = inner.trim();
  span.className = ['blank', isBoxAnswer(inner) && 'box', answer && 'filled', 'ed-piece'].filter(Boolean).join(' ');
  span.style.setProperty('--room', String(blankRoom(inner)));
  span.textContent = answer;
  return span;
}

/** The field's text and pieces, from the text as kept. */
function fillField(element: HTMLElement, text: string, kind: FieldPieces | undefined) {
  const doc = element.ownerDocument;
  element.replaceChildren(...(kind ? text.split(BRACED) : [text]).flatMap((part, index): Node[] => {
    if (index % 2 === 1 && kind) return [piece(doc, part, kind)];
    return part ? [doc.createTextNode(part)] : [];
  }));
}

/** The text as kept, from the field: each piece as it was typed, a line the browser started (a <br>, a <div>) as "\n". */
function readField(node: Node): string {
  let text = '';
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) { text += child.textContent ?? ''; return; }
    if (!(child instanceof HTMLElement)) return;
    if (child.dataset.raw !== undefined) text += child.dataset.raw;
    else if (child.tagName === 'BR') text += '\n';
    else if (child.tagName === 'DIV' || child.tagName === 'P') text += `${text ? '\n' : ''}${readField(child)}`;
    else text += readField(child);
  });
  return text;
}

/** The cursor after `offset` characters of what the field shows; never inside a piece. */
function placeCaret(element: HTMLElement, offset: number) {
  const doc = element.ownerDocument;
  const selection = doc.getSelection();
  if (!selection) return;
  const range = doc.createRange();
  range.setStart(element, element.childNodes.length);
  let left = offset;
  for (const child of Array.from(element.childNodes)) {
    const length = child.textContent?.length ?? 0;
    if (child.nodeType === Node.TEXT_NODE && left <= length) { range.setStart(child, left); break; }
    left -= length;
    if (left <= 0) { range.setStartAfter(child); break; }
  }
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Puts plain text where the cursor is, in place of what is selected. */
function insertPlain(element: HTMLElement, text: string) {
  const selection = element.ownerDocument.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = element.ownerDocument.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  element.normalize();
}

/**
 * A text the paper prints, changed where it stands: a click turns it into a
 * field holding the text as the editor's field does (a fill-in question's
 * answers in braces), the cursor where the click fell. Leaving the field,
 * Enter in a field of one line, saving or printing keep what was typed;
 * Escape puts the text back. Without PaperEditing around it, the text alone.
 *
 * `block` for a text of several printed lines (a question's words, the
 * reading text), which then frames as a whole. `fill` for a text that is
 * the whole of its box (a table's cell): it takes the box, to click and to
 * type in, empty or not.
 */
export function EditableText({ value, onCommit, multiline = false, block = false, fill = false, pieces, children }: {
  value: string;
  onCommit: (edit: PaperEdit, text: string) => void;
  multiline?: boolean;
  block?: boolean;
  fill?: boolean;
  /** What its braces hold, shown as the paper prints it (FieldPieces); absent, the text is plain. */
  pieces?: FieldPieces;
  children: ReactNode;
}) {
  const edit = useContext(PaperEditContext);
  const [editing, setEditing] = useState(false);
  const field = useRef<HTMLSpanElement>(null);
  const started = useRef('');
  const caret = useRef(0);
  const done = useRef(false);
  const piecesKind = useRef<FieldPieces | undefined>(undefined);

  // When the field opens: the text as typed, and the cursor where the click fell.
  useLayoutEffect(() => {
    const element = field.current;
    if (!editing || !element) return;
    done.current = false;
    fillField(element, started.current, piecesKind.current);
    element.focus({ preventScroll: true });
    placeCaret(element, caret.current);
  }, [editing]);

  if (!edit) return <>{children}</>;

  const finish = (keep: boolean) => {
    const element = field.current;
    if (done.current || !element) return;
    done.current = true;
    const typed = typedText(pieces ? readField(element) : element.innerText, multiline);
    setEditing(false);
    if (keep && typed !== typedText(started.current, multiline)) onCommit(edit, typed);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (event.key === 'Escape') {
      // Handled here: the builder's Escape would close the question.
      event.preventDefault();
      finish(false);
      return;
    }
    if (event.key === 'Enter' && !multiline && !mod && !event.altKey) {
      event.preventDefault();
      finish(true);
      return;
    }
    // Bold, italic and the browser's page source (Ctrl+U): the paper's text is plain here, its underlining set in the editor.
    if (mod && ['b', 'i', 'u'].includes(key)) { event.preventDefault(); return; }
    // Saving, printing, adding a question after it or moving it take what was typed first, then go on to the builder.
    if ((mod && ['s', 'p', 'enter'].includes(key)) || (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))) finish(true);
  };

  const onPaste = (event: ClipboardEvent<HTMLSpanElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    insertPlain(event.currentTarget, multiline ? text.replace(/\r\n?/gu, '\n') : text.replace(/\s*[\r\n]+\s*/gu, ' '));
  };

  // Keyed apart: the field's text is the browser's, so it is never reused for the printed text, or that would follow it.
  if (editing) {
    return (
      <span
        key="field"
        ref={field}
        className={cn('ed is-editing', block && 'ed-block', fill && 'ed-fill')}
        // With pieces in it, a field of text and pieces: its own keys and paste keep it plain.
        contentEditable={pieces ? 'true' : 'plaintext-only'}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        spellCheck
        onBlur={() => finish(true)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={(event) => event.preventDefault()}
        // A click inside the field moves the cursor; the question is already the one open.
        onClick={(event) => event.stopPropagation()}
      />
    );
  }

  const start = (event: MouseEvent<HTMLSpanElement>) => {
    // Words selected to copy are left selected.
    if (event.currentTarget.ownerDocument.getSelection()?.toString()) return;
    started.current = value;
    piecesKind.current = pieces;
    caret.current = offsetAt(event.currentTarget, event.clientX, event.clientY) ?? value.length;
    setEditing(true);
  };
  return <span key="text" className={cn('ed', block && 'ed-block', fill && 'ed-fill')} onClick={start}>{children}</span>;
}

/** The screen's look of a text that changes where it stands: framed on hover, and while it is typed in. */
export const EDITABLE_CSS = `
.exam-pages .ed-piece{cursor:default;user-select:all}
.exam-pages .ed{border-radius:1mm;cursor:text;transition:box-shadow .15s}
.exam-pages .ed-block{display:block}
.exam-pages .ed:hover{box-shadow:0 0 0 1px color-mix(in oklab,var(--primary) 45%,transparent)}
.exam-pages .ed.is-editing{outline:none;white-space:pre-wrap;background:#fff;box-shadow:0 0 0 1.5px var(--primary)}
.exam-pages .ed.is-editing:empty{padding-inline-end:4em}
/* A table's cell: the field is the cell, to click anywhere in it and to type across it. */
.exam-pages .ed-fill{display:block;width:100%;min-height:1.4em;line-height:1.4em}
.exam-pages .ed-fill.is-editing:empty{padding-inline-end:0}
/* A question's words frame the whole question, its number in it: the field is the question's head. */
.exam-pages .q-head .ed:hover,.exam-pages .q-head .ed.is-editing{box-shadow:none}
.exam-pages .q:has(.q-head .ed:hover){box-shadow:0 0 0 1px color-mix(in oklab,var(--primary) 45%,transparent)}
.exam-pages .q:has(.q-head .ed.is-editing){box-shadow:0 0 0 1.5px var(--primary)}
.exam-pages .q-head .ed.is-editing{background:none}
`;

function ToolButton({ label, side, onClick, disabled, className, children }: {
  label: string; side: ToolSide; onClick: () => void; disabled?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <SimpleTooltip content={label} side={side}>
      <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
        className={cn('flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40', className)}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

const Divider = () => <span className="my-0.5 h-px w-5 shrink-0 bg-border" aria-hidden />;

/** The side of the paper the tools stand on, and their tooltips open to: away from the words. */
export type ToolSide = 'left' | 'right';

/**
 * The open question's tools, in the margin beside it: its number (its type
 * in its tooltip), its points, up and down, duplicate, delete, close. In the
 * question's own language, as its form is. What is not typed on the paper
 * (the answer key, the type, a picture, a table's size) is in its form,
 * which the click on the paper opened.
 */
export function QuestionTools({ question, number, side, canMoveUp, canMoveDown, onPoints, onMove, onDuplicate, onDelete, onClose }: {
  question: ExamPaperQuestion;
  number: number | undefined;
  side: ToolSide;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onPoints: (points: number) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t, words } = usePartTranslation();
  const name = t('examPaper.onPaper.toolbar', { number: number ?? '' });
  return (
    <div role="toolbar" aria-orientation="vertical" aria-label={name} {...words}
      className="flex w-10 flex-col items-center gap-0.5 rounded-lg border bg-popover py-1 text-popover-foreground shadow-lg">
      <SimpleTooltip content={`${name} · ${t(`examPaper.typeShort.${question.type}`)}`} side={side}>
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground">{number}</span>
      </SimpleTooltip>
      <PointsBadge points={question.points} onPoints={onPoints} compact />
      <Divider />
      <ToolButton side={side} label={t('examPaper.onPaper.moveUp')} disabled={!canMoveUp} onClick={() => onMove(-1)}><ArrowUp className="size-3.5" aria-hidden /></ToolButton>
      <ToolButton side={side} label={t('examPaper.onPaper.moveDown')} disabled={!canMoveDown} onClick={() => onMove(1)}><ArrowDown className="size-3.5" aria-hidden /></ToolButton>
      <ToolButton side={side} label={t('examPaper.actions.duplicate')} onClick={onDuplicate}><Copy className="size-3.5" aria-hidden /></ToolButton>
      <ToolButton side={side} label={t('examPaper.actions.deleteQuestion')} onClick={onDelete} className="hover:text-destructive"><Trash2 className="size-3.5" aria-hidden /></ToolButton>
      <Divider />
      <ToolButton side={side} label={t('examPaper.onPaper.close')} onClick={onClose}><X className="size-3.5" aria-hidden /></ToolButton>
    </div>
  );
}

/** Room left between the question and its tools. */
const GAP_PX = 4;

/**
 * `children` in the margin beside the open question, level with its top: at
 * the paper's end side (the right of a French paper, the left of an Arabic
 * one), so they cover no word of the paper, the question above included.
 * Outside the sheets, so they are never printed, and unscaled by the paper's
 * zoom. `frame` is the positioned box around the sheets, with room beside
 * them; `layout` changes whenever the sheets may have moved.
 */
export function FloatingTools({ frame, questionId, side, layout, children }: {
  frame: RefObject<HTMLDivElement | null>;
  questionId: string | null;
  side: ToolSide;
  layout: unknown;
  children: ReactNode;
}) {
  const own = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; x: number } | null>(null);
  useLayoutEffect(() => {
    const container = frame.current;
    if (!container || !questionId) { setPlace(null); return; }
    const update = () => {
      // A question continued on the next page: its first piece.
      const target = container.querySelector(`.exam-pages [data-question="${CSS.escape(questionId)}"]`);
      if (!target) { setPlace(null); return; }
      const box = target.getBoundingClientRect();
      const base = container.getBoundingClientRect();
      // Level with the question, kept inside the frame at the end of the last page.
      const height = own.current?.offsetHeight ?? 0;
      const top = Math.max(0, Math.min(box.top - base.top, base.height - height));
      const next = { top, x: side === 'left' ? box.left - base.left : box.right - base.left };
      setPlace((current) => (current && Math.abs(current.top - next.top) < 0.5 && Math.abs(current.x - next.x) < 0.5 ? current : next));
    };
    update();
    // The sheets are dealt again after a change, in the paint after it.
    const frameId = requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(container);
    if (own.current) observer.observe(own.current);
    return () => { cancelAnimationFrame(frameId); observer.disconnect(); };
  }, [frame, questionId, side, layout]);

  if (!questionId) return null;
  return (
    <div ref={own} className={cn('absolute z-10', !place && 'invisible')}
      style={{
        top: place?.top ?? 0,
        left: place ? (side === 'left' ? place.x - GAP_PX : place.x + GAP_PX) : 0,
        transform: side === 'left' ? 'translateX(-100%)' : undefined,
      }}>
      {children}
    </div>
  );
}
