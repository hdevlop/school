'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { freeValue, type WritingCommand } from '../config/writingFormat';
import {
  caretAt, copySpan, formatSpan, paperUnits, pointOf, removeSpan, spanCounts, spanFits, spanPieces, spanRange, spanReuse, spanState, stepSpan, unitText, wholeSpan,
  type PaperSpan as Span, type SpanContent, type SpanPoint, type SpanRange,
} from '../config/paperSpan';
import { shortcutKey } from '../config/shortcutKey';
import { plainWriting, readClipboard } from '../config/writingPaste';
import { scrollerOf } from './findHighlight';
import { copiedSpan, holdSpan, keptClipboard, placeSpan, spanOpener, type SpanEditor } from './spanClipboard';
import { clearSpan, paintSpan, pointAt, readsFromRight, showPoint, SPAN_CSS, spanCopies } from './spanSheets';
import { openWritingMenu, refreshStyleTarget, takePainter, useFieldStyleTarget } from './styleTarget';
import { readWritingRange } from './writingSelection';

/** How far the pointer goes before a press is a drag, and the edge of the paper's view that scrolls it. */
const DRAG_PX = 4;
const EDGE_PX = 36;
/** What a press acts on by itself: a handle, a button, a form's field. */
const CONTROLS = 'button, input, select, textarea, a, .col-grip, .free-pic-handle';
/** What the place the keyboard goes to holds, selected: a browser copies, cuts and replaces a selection only. */
const HELD = '\u00a0';

const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
const collapsed = (at: SpanPoint): Span => ({ anchor: at, focus: at });
const placeOf = ({ units }: SpanRange, { index, offset }: SpanRange['from']): SpanPoint => ({ key: units[index].key, offset });

/** Whether a point is in what is selected. */
function holds(paper: ExamPaper, range: SpanRange, point: SpanPoint) {
  const at = spanRange(paper, collapsed(point));
  if (!at) return false;
  const before = (a: SpanRange['from'], b: SpanRange['from']) => a.index < b.index || (a.index === b.index && a.offset <= b.offset);
  return before(range.from, at.from) && before(at.to, range.to);
}

/** A touch on the paper takes the selection to there: past an end it goes on to it, inside it stops at it. Words by the paragraph. */
function reached(paper: ExamPaper, range: SpanRange, point: SpanPoint): Span | null {
  const at = spanRange(paper, collapsed(point));
  if (!at) return null;
  const before = at.from.index < range.from.index || (at.from.index === range.from.index && at.to.offset < range.from.offset);
  const text = unitText(range.units[at.from.index]);
  let focus = point;
  if (text) {
    const value = freeValue(text);
    const end = value.indexOf('\n', at.from.offset);
    focus = { key: point.key, offset: before ? value.lastIndexOf('\n', at.from.offset - 1) + 1 : end < 0 ? value.length : end };
  }
  return { anchor: placeOf(range, before ? range.to : range.from), focus };
}

/**
 * One selection over the paper's texts, tables, pictures, answer areas and
 * questions, as in Word: dragged over, or taken further with Shift and the
 * arrows from a text; then copied, cut, deleted, replaced or formatted as one.
 * Each text is an editable field of its own, which no browser selects past: a
 * selection that leaves one is held here, and the keyboard with it.
 */
export function PaperSpan({ paper, pages, editor, showKey, chosen }: {
  paper: ExamPaper; pages: RefObject<HTMLDivElement | null>; editor: SpanEditor; showKey: boolean;
  /** What is open or chosen on the paper by itself: the two do not stand together. */
  chosen: string | null;
}) {
  const { t } = useTranslation();
  const holder = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const range = useMemo(() => (span ? spanRange(paper, span) : null), [paper, span]);
  // On a phone, a touch takes the selection further; with a mouse, it ends it.
  const touching = useRef(false);
  const dragging = useRef(false);
  const composing = useRef(false);
  const plainShortcut = useRef(false);

  /** The selection on the paper as it is now. */
  const current = () => (span ? spanRange(editor.latest(), span) : null);

  function focusHolder() {
    const field = holder.current;
    if (!field) return;
    if (field.textContent !== HELD) field.textContent = HELD;
    field.focus({ preventScroll: true });
    window.getSelection()?.selectAllChildren(field);
  }

  function choose(next: Span | null, options: { touch?: boolean; show?: boolean } = {}) {
    if (!next) { touching.current = false; setSpan(null); return; }
    if (!span) editor.begin();
    touching.current = options.touch ?? touching.current;
    setSpan(next);
    focusHolder();
    if (options.show && pages.current) showPoint(pages.current, scrollerOf(pages.current), next.focus);
  }

  /** The caret back in the paper, at an end of the selection. */
  function leave(place: 'from' | 'to' | 'focus') {
    const now = current();
    const latest = editor.latest();
    const focus = span && spanRange(latest, collapsed(span.focus));
    choose(null);
    if (now) editor.write(caretAt(latest, place === 'focus' && focus ? focus.to : now[place === 'from' ? 'from' : 'to']));
  }

  /** The selection gone, `typed` in its place. */
  function remove(typed = '', joined = false) {
    const now = current();
    if (!now) return null;
    const questions = spanCounts(now).questions;
    const next = removeSpan(editor.latest(), now, typed);
    if (!spanFits(next.paper)) { editor.refuse('limit'); return null; }
    if (!editor.save(next.paper, joined)) return null;
    choose(null);
    if (questions && !joined) editor.removed(questions);
    return next;
  }
  function replace(typed = '') {
    const next = remove(typed);
    if (next) editor.write(next.at);
  }

  function format(command: WritingCommand) {
    const now = current();
    if (!now) return;
    // A tool with a field of its own (a size typed) gives the keyboard back.
    if (document.activeElement !== holder.current) focusHolder();
    const next = formatSpan(editor.latest(), now, command);
    if (next === editor.latest()) return;
    if (!spanFits(next)) { editor.refuse('limit'); return; }
    editor.save(next);
  }

  function copyTo(data: DataTransfer) {
    const now = current();
    const content = now && copySpan(now);
    if (!now || !content || !pages.current) return false;
    const copies = spanCopies(pages.current, now, showKey);
    data.setData('text/plain', copies.plain);
    data.setData('text/html', holdSpan(content, copies));
    return true;
  }

  /** What was copied on a paper, in the place of the selection, as one change. */
  function pasteOver(content: SpanContent) {
    const now = current();
    if (!now) return;
    const gone = removeSpan(editor.latest(), now);
    if (placeSpan(editor, gone.at, content, gone.paper)) choose(null);
  }

  /** Anything else: the selection goes, and the text the caret is then in takes the clipboard its own way, both one step to undo. */
  function pasteOther(data: DataTransfer, plainOnly: boolean) {
    const text = plainWriting(data.getData('text/plain'));
    if (plainOnly) { if (text) replace(text); else editor.refuse('pasteEmpty'); return; }
    if (!text.trim() && !data.getData('text/html') && !data.files.length) { editor.refuse('pasteEmpty'); return; }
    const next = remove('', true);
    if (!next) return;
    flushSync(() => editor.write(next.at));
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.matches('[data-writing]')) {
      field.dispatchEvent(new window.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }
  }
  function paste(data: DataTransfer, plainOnly: boolean) {
    const copied = plainOnly ? null : copiedSpan(data);
    const kept = keptClipboard(data);
    if (copied instanceof Promise) void copied.then((found) => { if (found) pasteOver(found); else pasteOther(kept, false); });
    else if (copied) pasteOver(copied);
    else pasteOther(kept, plainOnly);
  }
  async function pasteFromMenu(plainOnly: boolean) {
    let data: DataTransfer;
    try {
      if (plainOnly) { data = new DataTransfer(); data.setData('text/plain', await navigator.clipboard.readText()); } else data = await readClipboard();
    } catch {
      editor.refuse(plainOnly ? 'pasteDenied' : 'pasteKeys');
      return;
    }
    // The clipboard's permission can outlive the selection.
    if (document.activeElement !== holder.current) focusHolder();
    live.current.paste(data, plainOnly);
  }

  /** A copy by a button: the browser's own, on what the holder has selected. */
  const command = (name: 'copy' | 'cut') => { focusHolder(); document.execCommand(name); };
  const counts = range && spanCounts(range);
  const said = counts ? t('examPaper.span.selected', {
    what: Object.entries(counts).flatMap(([kind, count]) => (count ? [t(`examPaper.span.${kind}`, { count })] : [])).join(t('examPaper.span.join')) || t('examPaper.span.nothing'),
  }) : '';

  const target = useFieldStyleTarget({
    writing: () => (range ? { ...spanState(range), span: said } : undefined),
    active: () => {
      const style = range ? spanState(range).style : {};
      return { bold: !!style.bold, italic: !!style.italic, underline: !!style.underline };
    },
    toggle: (toggle) => format({ toggle }),
    format,
    restore: focusHolder,
    insert: (text) => replace(text),
    paste: () => void pasteFromMenu(false),
    pastePlain: () => void pasteFromMenu(true),
    toBank: () => {
      const now = current();
      if (!now) return;
      const latest = editor.latest();
      const { partId, keys } = spanReuse(now);
      const at = caretAt(latest, now.from);
      const part = latest.parts.find((item) => item.id === partId);
      choose(null);
      editor.toBank(at.partId === partId ? at : { partId, beforeQuestionId: part?.questions[0]?.id ?? null, start: 0, end: 0 }, keys);
    },
    span: range ? {
      grow: (direction) => { if (span) choose(stepSpan(editor.latest(), span, 'block', direction), { show: true }); },
      copy: () => command('copy'),
      cut: () => command('cut'),
      remove: () => replace(),
      close: () => leave('focus'),
    } : undefined,
  });

  // ---- on the sheets ------------------------------------------------------

  /** Opened from where the teacher is writing: the words selected there, else the caret's paragraph. */
  function open(at: Parameters<NonNullable<typeof spanOpener.current>>[0]) {
    const latest = editor.latest();
    const point = pointOf(latest, at);
    if (!point) return;
    const text = unitText(paperUnits(latest).find((unit) => unit.key === point.key));
    if (!text || point.whole) { choose(collapsed(point), { touch: true }); return; }
    const value = freeValue(text);
    const end = value.indexOf('\n', at.end);
    const [from, to] = at.start !== at.end ? [at.start, at.end] : [value.lastIndexOf('\n', at.start - 1) + 1, end < 0 ? value.length : end];
    choose({ anchor: { key: point.key, offset: from }, focus: { key: point.key, offset: to } }, { touch: true });
  }

  /** From a text, where the browser's own selection stops: Shift with an arrow at its edge, or everything once its words all are. */
  function fromField(event: globalThis.KeyboardEvent) {
    const field = event.target;
    if (!(field instanceof HTMLElement) || !field.matches('[data-writing]') || event.isComposing || event.altKey) return;
    const at = readWritingRange(field);
    if (!at) return;
    const latest = editor.latest();
    const key = shortcutKey(event);
    const all = document.createRange();
    all.selectNodeContents(field);
    const length = readWritingRange(field, all)?.end ?? 0;
    if ((event.ctrlKey || event.metaKey) && key === 'a' && !event.shiftKey) {
      if (at.start === 0 && at.end >= length) { swallow(event); choose(wholeSpan(latest)); }
      return;
    }
    const native = window.getSelection();
    if (!event.shiftKey || !key.startsWith('arrow') || !native?.anchorNode || !native.focusNode) return;
    const caretOf = (node: Node, offset: number) => {
      const caret = document.createRange();
      caret.setStart(node, offset);
      return readWritingRange(field, caret)?.start ?? at.end;
    };
    const focus = caretOf(native.focusNode, native.focusOffset);
    const anchor = caretOf(native.anchorNode, native.anchorOffset);
    const point = pointOf(latest, { partId: null, beforeQuestionId: null, ...(editor.caret() ?? {}), ...(field.dataset.writing ? { id: field.dataset.writing } : {}), start: focus, end: focus });
    if (!point) return;
    const element = native.focusNode instanceof Element ? native.focusNode : native.focusNode.parentElement;
    const rtl = getComputedStyle(element?.closest('[data-paragraph]') ?? field).direction === 'rtl';
    const direction = key === 'arrowdown' || key === (rtl ? 'arrowleft' : 'arrowright') ? 1 : -1;
    if (direction > 0 ? focus < length : focus > 0) return;
    // In a table: Shift with the arrows chooses nothing in a cell's words, the table itself is taken.
    const start: SpanPoint = point.whole ? point : { key: point.key, offset: field.dataset.writing ? anchor : point.offset };
    const by = key === 'arrowdown' || key === 'arrowup' ? 'block' : 'character';
    const next = point.whole ? collapsed(point) : stepSpan(latest, { anchor: start, focus: point }, by, direction);
    if (!point.whole && next.focus.key === point.key && next.focus.offset === point.offset) return;
    swallow(event);
    choose(next, { show: true });
  }

  /** A press that may become a drag over the paper. */
  function press(event: PointerEvent) {
    const root = pages.current;
    if (!root || !(event.target instanceof Element)) return;
    const units = paperUnits(editor.latest());
    if (event.button === 2 && range) {
      const point = pointAt(root, units, event.clientX, event.clientY);
      if (point && holds(paper, range, point)) return;
    }
    if (touching.current && event.pointerType !== 'mouse') return;
    if (event.button !== 0 || event.target.closest(CONTROLS)) { if (span) choose(null); return; }
    const pressed = pointAt(root, units, event.clientX, event.clientY);
    if (event.shiftKey) {
      const from = span?.anchor ?? anchorBefore(pressed);
      if (!from || !pressed || (!span && from.key === pressed.key)) return;
      suppress(root);
      choose({ anchor: from, focus: pressed });
      return;
    }
    if (span) choose(null);
    if (event.pointerType !== 'mouse' || !pressed || event.ctrlKey || event.metaKey || event.altKey) return;
    drag(event, root, pressed);
  }

  /** Where a Shift+click begins: the end of the caret's own selection away from the click, or the open question. */
  function anchorBefore(to: SpanPoint | null): SpanPoint | null {
    const latest = editor.latest();
    const caret = editor.caret();
    if (!caret || !to) return chosen && paperUnits(latest).some((unit) => unit.key === chosen) ? { key: chosen, whole: true } : null;
    const point = pointOf(latest, caret);
    if (!point || point.whole) return point;
    const order = paperUnits(latest).map((unit) => unit.key);
    return { key: point.key, offset: order.indexOf(to.key) > order.indexOf(point.key) && caret.id ? Math.min(caret.start, point.offset) : point.offset };
  }

  /** The press and the click it ends in are the selection's: nothing on the paper takes them. */
  function suppress(root: HTMLElement) {
    const stop = () => {
      root.removeEventListener('mousedown', swallow, true);
      window.removeEventListener('click', swallow, true);
      window.removeEventListener('pointerup', later, true);
      window.removeEventListener('pointercancel', later, true);
    };
    const later = () => { setTimeout(stop); };
    root.addEventListener('mousedown', swallow, true);
    window.addEventListener('click', swallow, true);
    window.addEventListener('pointerup', later, true);
    window.addEventListener('pointercancel', later, true);
  }

  function drag(event: PointerEvent, root: HTMLElement, anchor: SpanPoint) {
    const first = (event.target as Element).closest('[data-block]');
    const view = scrollerOf(root);
    let [x, y] = [event.clientX, event.clientY];
    let now: Span | null = null;
    let frame = 0;
    const held = event.pointerId;
    const step = () => {
      frame = 0;
      const latest = editor.latest();
      const under = document.elementFromPoint(x, y)?.closest('[data-block]');
      const focus = pointAt(root, paperUnits(latest), x, y);
      // Still in the text or the table it began in: the browser's own selection there.
      const own = !focus || (focus.key === anchor.key && (!under || under === first));
      const next = own ? null : { anchor, focus };
      const taken = next && spanRange(latest, next);
      now = taken && spanPieces(taken).length ? next : null;
      dragging.current = now !== null;
      root.toggleAttribute('data-spanning', now !== null);
      paintSpan(root, now ? taken : null);
      const room = view?.getBoundingClientRect();
      const past = !room ? 0 : y < room.top + EDGE_PX ? y - room.top - EDGE_PX : y > room.bottom - EDGE_PX ? y - room.bottom + EDGE_PX : 0;
      if (now && past && view) {
        view.scrollBy({ top: past / 2 });
        frame = requestAnimationFrame(step);
      }
    };
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== held) return;
      if (!(moved.buttons & 1)) { end(); return; }
      if (!now && Math.abs(moved.clientX - event.clientX) + Math.abs(moved.clientY - event.clientY) < DRAG_PX) return;
      [x, y] = [moved.clientX, moved.clientY];
      frame ||= requestAnimationFrame(step);
    };
    // Over other cells while it goes past their table, the table chooses none of them.
    const quiet = (over: Event) => { if (now) over.stopPropagation(); };
    const end = (ended?: Event) => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      root.removeEventListener('pointerover', quiet, true);
      root.removeEventListener('pointerout', quiet, true);
      if (frame) { cancelAnimationFrame(frame); step(); cancelAnimationFrame(frame); }
      root.removeAttribute('data-spanning');
      dragging.current = false;
      if (!now) return;
      ended?.stopPropagation();
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true));
      live.current.dropped(now);
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
    root.addEventListener('pointerover', quiet, true);
    root.addEventListener('pointerout', quiet, true);
  }

  /** The drag let go: the selection is there, or takes the format painter's formatting. */
  function dropped(next: Span) {
    const style = takePainter();
    const at = style && spanRange(editor.latest(), next);
    choose(next);
    if (style && at) editor.save(formatSpan(editor.latest(), at, { apply: style }));
  }

  function touched(event: Event) {
    if (!touching.current || !range || !(event instanceof MouseEvent) || !pages.current) return;
    swallow(event);
    if (event.type !== 'click') return;
    const latest = editor.latest();
    const point = pointAt(pages.current, paperUnits(latest), event.clientX, event.clientY);
    const now = point && current();
    const next = now && reached(latest, now, point);
    if (next) choose(next);
  }

  function menu(event: MouseEvent) {
    if (!range || event.ctrlKey || event.metaKey || touching.current) return;
    swallow(event);
    focusHolder();
    openWritingMenu({ x: event.clientX, y: event.clientY });
  }

  // The sheets' listeners stay; what they do follows the selection and the paper.
  const live = useRef({ press, touched, menu, fromField, dropped, open, choose, paste, range });
  useLayoutEffect(() => { live.current = { press, touched, menu, fromField, dropped, open, choose, paste, range }; });
  useEffect(() => {
    const root = pages.current;
    if (!root) return;
    const onPress = (event: PointerEvent) => live.current.press(event);
    const onTouch = (event: Event) => live.current.touched(event);
    const onMenu = (event: MouseEvent) => live.current.menu(event);
    const onKey = (event: globalThis.KeyboardEvent) => live.current.fromField(event);
    const onRight = (event: MouseEvent) => { if (event.button === 2 && live.current.range) swallow(event); };
    // Writing again, or a thing chosen by its own click: the selection is over.
    const onFocus = () => { if (!dragging.current && live.current.range) live.current.choose(null); };
    // Ctrl+A with nothing being typed in: the paper, not the whole page around it.
    const onAll = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || shortcutKey(event) !== 'a' || event.defaultPrevented) return;
      if (document.activeElement !== document.body || document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      live.current.choose(wholeSpan(editor.latest()));
    };
    const noDrag = (event: DragEvent) => event.preventDefault();
    root.addEventListener('pointerdown', onPress, true);
    root.addEventListener('mousedown', onRight, true);
    root.addEventListener('mousedown', onTouch, true);
    root.addEventListener('click', onTouch, true);
    root.addEventListener('contextmenu', onMenu, true);
    root.addEventListener('keydown', onKey, true);
    root.addEventListener('focusin', onFocus);
    root.addEventListener('dragstart', noDrag);
    window.addEventListener('keydown', onAll);
    spanOpener.current = (at) => live.current.open(at);
    return () => {
      root.removeEventListener('pointerdown', onPress, true);
      root.removeEventListener('mousedown', onRight, true);
      root.removeEventListener('mousedown', onTouch, true);
      root.removeEventListener('click', onTouch, true);
      root.removeEventListener('contextmenu', onMenu, true);
      root.removeEventListener('keydown', onKey, true);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('dragstart', noDrag);
      window.removeEventListener('keydown', onAll);
      spanOpener.current = null;
      clearSpan(root);
    };
    // The editor changes with every render of the builder; what is used of it here reads the paper as it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages]);

  // Something opened or chosen by itself since, or what was selected gone with an undo: no selection any more.
  useEffect(() => { if (chosen) setSpan(null); }, [chosen]);
  const gone = span !== null && range === null;
  useEffect(() => { if (gone) { touching.current = false; setSpan(null); } }, [gone]);

  useLayoutEffect(() => {
    if (range) editor.select(caretAt(paper, range.to));
    refreshStyleTarget();
    if (!range && document.activeElement === holder.current) holder.current?.blur();
    // Told when the selection or the paper changes, not at each render of the builder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  // Coloured once the sheets are laid out, and again whenever they change under it.
  useEffect(() => {
    const root = pages.current;
    if (!root || !range) { if (!dragging.current) clearSpan(root); return; }
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; paintSpan(root, range); }); };
    paintSpan(root, range);
    const observer = new MutationObserver(soon);
    observer.observe(root, { childList: true, characterData: true, subtree: true });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); clearSpan(root); };
  }, [pages, range]);

  // ---- the keyboard, while several things are selected ---------------------

  useLayoutEffect(() => {
    const field = holder.current;
    if (!field) return;
    const before = (event: InputEvent) => {
      if (event.isComposing || composing.current || !event.cancelable) return;
      event.preventDefault();
      const kind = event.inputType;
      if (kind === 'historyUndo' || kind === 'historyRedo') editor.history(kind === 'historyRedo');
      else if (kind === 'insertParagraph') replace('\n');
      else if (kind === 'insertLineBreak') replace('\u2028');
      else if (kind === 'insertText' || kind === 'insertReplacementText') { if (event.data) replace(event.data); } else if (kind.startsWith('delete')) replace();
    };
    field.addEventListener('beforeinput', before);
    return () => field.removeEventListener('beforeinput', before);
  });

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!span || !pages.current || composing.current || event.nativeEvent.isComposing) return;
    const key = shortcutKey(event);
    const mod = event.ctrlKey || event.metaKey;
    const taken = () => { event.preventDefault(); event.stopPropagation(); };
    plainShortcut.current = mod && event.shiftKey && key === 'v';
    if (key === 'escape') { taken(); leave('focus'); return; }
    if (key === 'home' || key === 'end') {
      taken();
      const whole = wholeSpan(editor.latest());
      if (event.shiftKey && whole) choose({ anchor: span.anchor, focus: key === 'home' ? whole.anchor : whole.focus }, { show: true });
      else if (!event.shiftKey) leave(key === 'home' ? 'from' : 'to');
      return;
    }
    if (key === 'pageup' || key === 'pagedown') {
      taken();
      const view = scrollerOf(pages.current);
      view?.scrollBy({ top: (key === 'pageup' ? -0.9 : 0.9) * view.clientHeight });
      return;
    }
    if (key.startsWith('arrow') && !event.altKey) {
      taken();
      const across = key === 'arrowleft' || key === 'arrowright';
      const forward = across ? (key === 'arrowleft') === readsFromRight(pages.current, span.focus) : key === 'arrowdown';
      if (!event.shiftKey) { leave(forward ? 'to' : 'from'); return; }
      const next = stepSpan(editor.latest(), span, across && !mod ? 'character' : 'block', forward ? 1 : -1);
      const taking = spanRange(editor.latest(), next);
      // Brought back to where it began: the caret again.
      if (taking && !spanPieces(taking).length) leave('from');
      else choose(next, { show: true });
      return;
    }
    if (!mod || event.altKey) return;
    if (['b', 'i', 'u'].includes(key)) { taken(); format({ toggle: key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline' }); }
    else if ([']', '[', '>', '<'].includes(event.key)) { taken(); format({ size: event.key === ']' || event.key === '>' ? 1 : -1 }); }
    else if (key === 'm') { taken(); format({ indent: event.shiftKey ? -1 : 1 }); }
    else if (key === ' ') { taken(); format({ clear: true }); }
    else if (key === 'a') { taken(); const whole = wholeSpan(editor.latest()); if (whole) choose(whole); }
    else if (key === 'z' || key === 'y') { taken(); editor.history(key === 'y' || event.shiftKey); }
    else if (key === 'enter') taken();
  }

  const clip = (event: ClipboardEvent, cut: boolean) => {
    event.preventDefault();
    if (!copyTo(event.clipboardData) || !cut) return;
    replace();
  };

  return (
    <>
      <style>{SPAN_CSS}</style>
      {/* Where the keyboard is while several things are selected: not seen, its name and what is selected are said. */}
      <div ref={holder} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={said || t('examPaper.span.label')}
        tabIndex={-1} inputMode="none" spellCheck={false} data-writing-tools="" data-span=""
        className="pointer-events-none fixed start-1/2 top-1/2 size-px overflow-hidden opacity-0"
        onFocus={target.onFocus}
        onBlur={(event) => {
          plainShortcut.current = false;
          if (!(event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-writing-tools]'))) target.onBlur();
        }}
        onKeyDown={onKeyDown} onKeyUp={() => { plainShortcut.current = false; }}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={(event) => {
          composing.current = false;
          if (event.data) replace(event.data); else focusHolder();
        }}
        onDrop={(event) => event.preventDefault()}
        onCopy={(event) => clip(event, false)} onCut={(event) => clip(event, true)}
        onPaste={(event) => {
          event.preventDefault();
          const plainOnly = plainShortcut.current;
          plainShortcut.current = false;
          paste(event.clipboardData, plainOnly);
        }} />
      <div className="sr-only" role="status">{said}</div>
    </>
  );
}
