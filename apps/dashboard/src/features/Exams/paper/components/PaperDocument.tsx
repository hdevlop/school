'use client';

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { FREE_CELL_PICTURE, type ExamPaper } from '@sms/contracts';
import { selectAll, type EditorDocument, type EditorHost, type RefusalReason } from 'najm-editor';
import { NDocumentEditor, NDocumentPages, type NDocumentEditorHandle, type HostWords, type NDocumentEditorProps, type NDocumentPagesHandle, type NDocumentPagesProps } from 'najm-editor/react';
import 'najm-editor/styles.css';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';
import { isFixed, type DocumentRefusal } from '../adapter/applyDocumentChange';
import { partLanguage, questionNames } from '../config/examPaperModel';
import { markAt, withMark } from '../config/paperMarks';
import { wordCommand } from '../config/questionLooks';
import { shortcutKey } from '../config/shortcutKey';
import { askedIn, placeOf, selectionOf, spanOf, splitsQuestion, wholeBlock, wordsAt, writingPlaceOf } from '../adapter/places';
import { BLOCK_ID, documentBlockId, paperBlockId, SCHOOL_TYPES, schoolHost } from '../adapter/schoolHost';
import { SchoolBlocks, schoolExtensions, schoolPageFrame, schoolPages, schoolPageStyle, schoolParagraphMark, type SchoolBlockLabels, type SchoolBlockTools, type SchoolPages } from '../adapter/schoolExtensions';
import { nativeAsked, nativeCss, nativeHost, nativePictures } from '../adapter/nativePrompts';
import { askId, idOf, isRest, wordsOf } from '../adapter/nativeWords';
import { lineAtCaret } from '../config/pictureLine';
import { toDocument } from '../adapter/toDocument';
import { toOutput, type OutputAudience } from '../adapter/toOutput';
import { firstPlace, usePaperDocument } from '../adapter/usePaperDocument';
import type { FreeSelection } from '../config/paperFreeText';
import type { PaperSpan } from '../config/paperSpan';
import { cellPictureData, paperImageData } from '../config/paperImage';
import { WRITING_FONTS } from '../config/writingFonts';
import { WRITING_PRESETS } from '../config/writingFormat';
import { copiedPictures } from '../config/writingPaste';
import type { useExamPaperEditor } from '../hooks/useExamPaperEditor';
import { LIVE_BLOCK_CSS, PAPER_BLOCK_CSS, type LiveBlock } from './PaperPreview';
import { caretAcross, edgeField, isDrawn, leaving, nextText, onNumber, textTyped } from './paperArrows';
import { MarkControl } from './MarkControl';
import { caretAfter, drawnMarkAt, writtenMark, type MarkOnSheet } from './markOnSheet';
import { fieldKey, keptSelection, type FieldPlace } from './PaperEditing';
import { useStyleTarget } from './styleTarget';

const FONTS = Object.fromEntries(Object.entries(WRITING_FONTS).map(([name, font]) => [name, font.stack]));
/**
 * The styles after Normal and Titre, as the builder's ribbon names them, with
 * the room `WRITING_PRESETS` gives them and the look their names have there.
 */
const styleSet = (t: (key: string) => string): NonNullable<NDocumentEditorProps['styles']> => [
  { key: 'subtitle', label: t('examPaper.ribbon.presets.subtitle'), preset: { paragraph: { before: WRITING_PRESETS.subtitle.before, after: WRITING_PRESETS.subtitle.after }, style: { bold: true } }, preview: { fontWeight: 700 } },
  { key: 'instruction', label: t('examPaper.ribbon.presets.instruction'), preset: { paragraph: { after: WRITING_PRESETS.instruction.after }, style: { italic: true } }, preview: { fontStyle: 'italic' } },
];
/** Printing is School's: one copy, for its audience, never what the editor shows. */
const PERMISSIONS = { print: false };

/** What a teacher is told when a change is not taken; nothing for what is plain to see (nothing selected). */
const REFUSED: Record<DocumentRefusal | RefusalReason, string | null> = {
  owner: 'changed', stale: 'changed', structure: 'place', format: 'format', paper: 'limit',
  invalid: 'place', place: 'place', kept: 'place', locked: 'place', limit: 'limit', unreadable: 'unreadable', selection: null, empty: null,
};

export type PaperDocumentHandle = {
  /** The paragraph of this question's words a picture put at the caret stands under; none where the caret is elsewhere. */
  line: (questionId: string) => number | undefined;
  /** The keyboard where it was last, else where writing begins. */
  focus: () => void;
  /** Prints one copy, as it is when asked. False when it could not be printed, or this account may not have the key. */
  print: (audience: OutputAudience, title?: string) => Promise<boolean>;
  /** Where the teacher is, or was last, as School's insertions take a place; null before anything was chosen. */
  place: () => FreeSelection | null;
  /** The same for words written there: in a table, the cell. */
  writing: () => FreeSelection | null;
  /** What the teacher selected, when it is more than words of one text. */
  span: () => PaperSpan | null;
  /** The same, only when things are selected as such, never the table of the cell being written in. */
  range: () => PaperSpan | null;
  /** Whether that ends within the words of a question, which is not taken then: `span` and `range` leave it out. */
  splits: () => boolean;
  /** What is selected taken away. False when it stays. */
  clear: () => boolean;
  /** The keyboard to a question's words, by their field, where they are the document's own text; false where they are not. */
  write: (field: string, at?: FieldPlace) => boolean;
  /** The keyboard to a place of the paper, as after something was put there. */
  goTo: (at: FreeSelection) => void;
  /** A block (`q:<id>`, `part:<id>`) chosen from outside the sheet, and shown: the keyboard stays in the field it is in. `then`: once it is; `near`: the sheets move no more than it takes. */
  select: (block: string, then?: () => void, near?: boolean) => void;
  /** A block brought into sight, nothing chosen. */
  show: (block: string) => void;
  /** A question's first or last text as it is drawn now, by its field (paperArrows). */
  edgeField: (questionId: string, side: 'start' | 'end', across?: number) => string | null;
  /** Whether a text of School's own is on the sheet, by its field. */
  isDrawn: (field: string) => boolean;
};

type Props = {
  /** Whose paper it is, in the builder's own words: `exams:<id>`, `assessments:<id>`. */
  owner: string;
  /** The paper written, its undo steps and its saving. */
  editor: Pick<ReturnType<typeof useExamPaperEditor>, 'paper' | 'latest' | 'change' | 'undo' | 'redo' | 'canUndo' | 'canRedo'> & Partial<Pick<ReturnType<typeof useExamPaperEditor>, 'accepts'>>;
  /** Set to false while the server pauses questions' words typed as the document's own (`newEditing`). */
  newEditing?: boolean;
  /** The paper as it shows and prints, from what is written: the exam's facts and the school's name over it. */
  describe: (written: ExamPaper) => ExamPaper;
  readOnly?: boolean;
  showKey: boolean;
  /** Whether this account may have the answer key: shown, or printed. */
  canSeeKey: boolean;
  logo?: string | null;
  ministry?: string | null;
  handle?: Ref<PaperDocumentHandle>;
  /** What a click on School's blocks, and typing in them, do. Keep it from one render to the next. */
  live?: LiveBlock;
  /** So many questions were deleted on the sheet, chosen to be. */
  onRemoved?: (count: number) => void;
  /** Told of the School block selected alone, by its name on the paper (`q:<id>`), null once none is. */
  onChosen?: (block: string | null) => void;
  /** The ribbon's tools of School's blocks. Keep them from one render to the next. */
  tools?: SchoolBlockTools;
} & Pick<NDocumentEditorProps, 'ribbon' | 'status' | 'onPages' | 'onFocusMode'>;

type PageReport = NonNullable<NDocumentPagesProps['onPages']>;

/**
 * The engine carries one heading across a page turn. A question kept with
 * its answer table or picture can leave the part title behind. Ask for a
 * break before that title on the next measurement, never in saved content.
 * Only fix the earliest break at a time, since it can shift later pages.
 */
function useHeadingLayout(value: EditorDocument | undefined, host: EditorHost, report?: PageReport) {
  const [layout, setLayout] = useState<{ value: EditorDocument; breaks: Set<string> }>();
  const breaks = layout?.value === value ? layout?.breaks : undefined;
  const adjusted = useMemo<EditorHost>(() => {
    if (!breaks) return host;
    const part = host.extensions![SCHOOL_TYPES.part];
    return { ...host, extensions: { ...host.extensions, [SCHOOL_TYPES.part]: {
      ...part, layout: (data) => ({ keepNext: true, breakBefore: breaks.has((data as { partId: string }).partId) }),
    } } };
  }, [breaks, host]);
  const last = useRef<Parameters<PageReport>[0]['pages'] | null>(null);
  const onPages = useCallback<PageReport>((result) => {
    // The previous layout can be reported again while a new value is measured.
    if (last.current !== result.pages && value) {
      last.current = result.pages;
      for (const page of result.pages.slice(0, -1)) {
        if (page.length < 2) continue;
        const key = paperBlockId(page[page.length - 1].blockId);
        if (!key.startsWith(BLOCK_ID.part)) continue;
        const id = key.slice(BLOCK_ID.part.length);
        if (breaks?.has(id)) continue;
        setLayout({ value, breaks: new Set(breaks).add(id) });
        return;
      }
    }
    report?.(result);
  }, [value, breaks, report]);
  return { host: adjusted, onPages };
}

type Print = { pages: SchoolPages; title?: string; done: (printed: boolean) => void };

/** One copy sent to the printer: laid out of sight, from its own paper alone, and gone once it is sent. */
function PrintedCopy({ print, locale, onEnd }: { print: Print; locale: string; onEnd: () => void }) {
  const sheets = useRef<NDocumentPagesHandle>(null);
  const sent = useRef(false);
  const send = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    // What does not fit a sheet prints as it is, as from the paper's preview.
    const end = (printed: boolean) => {
      // Gone before it is answered: another print may be asked at once.
      flushSync(onEnd);
      print.done(printed);
    };
    void sheets.current!.print({ anyway: true }).then(() => end(true), () => end(false));
  }, [onEnd, print]);
  const layout = useHeadingLayout(print.pages.value, schoolHost, send);
  return (
    <div aria-hidden inert style={{ position: 'fixed', insetInlineStart: 0, top: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}>
      <NDocumentPages ref={sheets} {...print.pages} {...layout} fonts={FONTS} locale={locale} title={print.title} />
    </div>
  );
}

/** The names of School's blocks on the paper, for a screen reader. */
function useBlockLabels() {
  const { t } = useTranslation();
  return useMemo(() => Object.fromEntries((['header', 'text', 'part', 'question', 'answerArea'] as const)
    .map((kind) => [kind, t(`examPaper.editorBlocks.${kind}`)])) as SchoolBlockLabels, [t]);
}

/** Prints the pupils' copy of a paper that is not open, as it shows (`paperShown`): from a list. */
export function PaperPrint({ paper, title, logo, ministry, done, onEnd }: { paper: ExamPaper; title: string; logo: string | null; ministry: string; done: (printed: boolean) => void; onEnd: () => void }) {
  const { language: locale } = useTranslation();
  const labels = useBlockLabels();
  // Taken once: what the list does meanwhile changes nothing on paper.
  const [print] = useState<Print | null>(() => {
    const output = toOutput(paper, 'pupil', { canSeeKey: false });
    return output.status === 'done' ? { pages: schoolPages(output, labels, { logo, ministry }), title, done } : null;
  });
  return print && <><style>{PAPER_BLOCK_CSS}</style><PrintedCopy print={print} locale={locale} onEnd={onEnd} /></>;
}

/**
 * The pupils' copy of a paper on its pages, to look at before it is taken: laid
 * out as it prints, by the very component that prints it, so that its pages
 * are those on paper. Never one drawn another way.
 */
export function PaperPages({ paper, logo, ministry, zoom, onPages }: { paper: ExamPaper; zoom: number } & Pick<NDocumentPagesProps, 'onPages'> & Pick<Props, 'logo' | 'ministry'>) {
  const { language: locale } = useTranslation();
  const labels = useBlockLabels();
  const pages = useMemo(() => {
    const output = toOutput(paper, 'pupil', { canSeeKey: false });
    return output.status === 'done' ? schoolPages(output, labels, { logo, ministry }) : null;
  }, [labels, logo, ministry, paper]);
  const layout = useHeadingLayout(pages?.value, schoolHost, onPages);
  // najm-editor scales its read pages from the left even in Arabic, which moves them out of their box: they are placed from the left, each page keeping its own direction.
  return pages && <div className="paper-pages"><style>{`${PAPER_BLOCK_CSS}.paper-pages .ne-seen{direction:ltr}`}</style><NDocumentPages {...pages} {...layout} fonts={FONTS} locale={locale} zoom={zoom} /></div>;
}

/**
 * The paper in najm-editor (E11 of the reusable editor plan). The paper, its
 * undo steps and its saving are the builder's (`useExamPaperEditor`): the
 * editor writes in them, and keeps neither steps nor drafts of its own.
 */
export function PaperDocument({ owner, editor, newEditing = true, describe, readOnly = false, showKey, canSeeKey, logo, ministry, handle, live, onRemoved, onChosen, tools, ribbon, status, onPages, onFocusMode }: Props) {
  const { t, language: locale } = useTranslation();
  const inner = useRef<NDocumentEditorHandle>(null);
  const labels = useBlockLabels();
  const paper = useMemo(() => describe(editor.paper), [describe, editor.paper]);

  const refused = useCallback((reason: DocumentRefusal | RefusalReason) => {
    const said = REFUSED[reason];
    if (said) toast.error(t(`examPaper.editorRefused.${said}`), { id: 'paper-document-refused' });
  }, [t]);

  const [print, setPrint] = useState<Print | null>(null);
  const endPrint = useCallback(() => setPrint(null), []);
  const { latest } = editor;
  // The writer's own, once there is one; to read, the paper's.
  const written = useRef<(() => EditorDocument) | null>(null);
  const sheet = useCallback(() => written.current?.() ?? toDocument(latest()), [latest]);
  const root = useRef<HTMLDivElement>(null);
  // A new paper is ready for typing. Leave the touch keyboard and any open dialog alone.
  useEffect(() => {
    if (readOnly || document.activeElement !== document.body || !window.matchMedia('(pointer:fine)').matches) return;
    const current = sheet();
    if (current.blocks.every(isFixed)) inner.current?.focus(firstPlace(current));
  }, [owner, readOnly, sheet]);
  const show = useCallback((block: string, near = false) => {
    const element = root.current?.querySelector(`.ne-sheet [data-block="${CSS.escape(documentBlockId(block))}"]`);
    const desk = element?.closest('.ne-desk');
    if (!element || !desk) return;
    const [box, view] = [element.getBoundingClientRect(), desk.getBoundingClientRect()];
    if (box.top < view.top || box.bottom > view.bottom) element.scrollIntoView({ block: near ? 'nearest' : box.height < view.height ? 'center' : 'start' });
  }, []);
  /** The caret brought into sight, once it is drawn: what was put on the paper may be pages away. */
  const showCaret = useCallback(() => requestAnimationFrame(() => {
    const desk = root.current?.querySelector('.ne-desk');
    const field = document.activeElement;
    if (!desk || !field || !desk.contains(field)) return;
    const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
    // An empty paragraph gives its caret no box: its own is as good.
    const box = (range && field.contains(range.startContainer) && range.getClientRects()[0]) || field.getBoundingClientRect();
    const view = desk.getBoundingClientRect();
    if (box.top < view.top || box.bottom > view.bottom) desk.scrollBy({ top: box.top - view.top - view.height / 2 });
  }), []);
  const lineIn = useCallback((questionId: string) => {
    const at = inner.current?.getState().selection;
    const words = at && 'start' in at && !at.cell && at.blockId === askId(questionId) ? sheet().blocks.find(({ id }) => id === at.blockId) : undefined;
    return words?.kind === 'text' && at && 'start' in at ? lineAtCaret(wordsOf(words), at.start) : undefined;
  }, [sheet]);
  useImperativeHandle(handle, () => ({
    place: () => placeOf(sheet(), latest(), inner.current?.getState().selection ?? null),
    writing: () => writingPlaceOf(sheet(), latest(), inner.current?.getState().selection ?? null),
    span: () => spanOf(sheet(), latest(), inner.current?.getState().selection ?? null),
    range: () => { const at = inner.current?.getState().selection ?? null; return at && 'anchor' in at ? spanOf(sheet(), latest(), at) : null; },
    line: lineIn,
    splits: () => splitsQuestion(sheet(), inner.current?.getState().selection ?? null),
    clear: () => Boolean(inner.current?.run({ type: 'delete' })),
    write: (field, at) => {
      const question = latest().parts.flatMap((part) => part.questions).find(({ id }) => field === fieldKey(id, 'prompt'));
      if (!question) return false;
      const edge = typeof at === 'object' && 'edge' in at ? at.edge : null;
      const place = wordsAt(sheet(), question.id, edge ? (edge === 'start' ? 0 : Infinity) : (at as Exclude<typeof at, { edge: unknown }>) ?? Infinity);
      if (!place) return false;
      inner.current?.focus(place);
      showCaret();
      return true;
    },
    goTo: (at) => { inner.current?.focus(selectionOf(sheet(), latest(), at) ?? firstPlace(sheet())); showCaret(); },
    show,
    edgeField: (questionId, side, across) => { const on = root.current?.querySelector<HTMLElement>('.ne-sheet'); return on ? edgeField(on, questionId, side, across) : null; },
    isDrawn: (field) => { const on = root.current?.querySelector<HTMLElement>('.ne-sheet'); return Boolean(on && isDrawn(on, field)); },
    select: (block, then, near) => {
      // Asked as what it is about is being drawn: once it is, all at once, so that no key typed meanwhile is lost.
      queueMicrotask(() => {
        const at = inner.current;
        const id = documentBlockId(block);
        if (!at || !toDocument(latest()).blocks.some((item) => item.id === id)) { then?.(); return; }
        if (at.getState().extension?.blockId !== id) {
          const held = document.activeElement;
          flushSync(() => at.focus(wholeBlock(id)));
          if (held instanceof HTMLElement && held !== document.body && !root.current?.querySelector('.ne-desk')?.contains(held)) held.focus({ preventScroll: true });
        }
        show(block, near);
        then?.();
      });
    },
    focus: () => { const at = inner.current; at?.focus(at.getState().selection ?? firstPlace(sheet())); },
    print: (audience, title) => new Promise<boolean>((done) => {
      // Taken now: what is written, shown or chosen after this changes nothing on paper.
      const output = toOutput(describe(latest()), audience, { canSeeKey });
      if (output.status !== 'done') { done(false); return; }
      const asked = { pages: schoolPages(output, labels, { logo, ministry }), title, done };
      setPrint((now) => { if (now) { done(false); return now; } return asked; });
    }),
  }), [canSeeKey, describe, labels, latest, lineIn, logo, ministry, sheet, show, showCaret]);

  // How far across the page the arrows go up and down, from the first of them: a short line on the way does not change it.
  const across = useRef<number | null>(null);
  /** An arrow out of a text of School's own, or into it, from the text beside: najm-editor's own go from its words to its words. True when it did. */
  const arrow = (event: ReactKeyboardEvent<HTMLElement>) => {
    const upright = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    if (!upright) across.current = null;
    const enter = live?.edit.enter;
    if (!enter || (!upright && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || event.defaultPrevented || event.nativeEvent.isComposing
      || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false;
    const text = textTyped(event.target);
    if (!text) return false;
    if (upright) across.current ??= caretAcross(text);
    const way = leaving(text, event.key);
    const x = upright ? across.current ?? undefined : undefined;
    const next = way && nextText(text.closest<HTMLElement>('.ne-sheet')!, text, way, x);
    if (!next) return false;
    event.preventDefault();
    event.stopPropagation();
    // What was typed is the paper's first.
    if (text.matches('.ed')) text.blur();
    if (next.kind === 'field') { enter(next.field, { edge: way === 'after' ? 'start' : 'end', across: x, outside: next.outside }); return true; }
    queueMicrotask(() => {
      const at = next.place();
      if (at) { inner.current?.focus(at); showCaret(); }
    });
    return true;
  };

  // A mark of the sheet being changed, and where the caret goes back to: the document's selection, or a text of School's own.
  const [marking, setMarking] = useState<(MarkOnSheet & { language: ExamPaper['language']; back: () => void }) | null>(null);
  const marked = marking && markAt(paper, marking.target);
  /** Where the keyboard is now, to give it back there once a mark is changed: its words may be longer or shorter by then. */
  const caretKept = () => {
    const field = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>('.ne-sheet .ed[data-field]') : null;
    const [name, at] = [field?.dataset.field, field && keptSelection(field)];
    if (name) return () => live?.edit.enter?.(name, at ?? 'all');
    const selection = inner.current?.getState().selection ?? null;
    const textOf = () => {
      const block = selection && 'start' in selection ? sheet().blocks.find(({ id }) => id === selection.blockId) : undefined;
      if (!selection || !('start' in selection) || !block) return null;
      if (selection.cell) return block.kind === 'table' ? block.rows[selection.cell.row]?.[selection.cell.column] ?? null : null;
      return block.kind === 'text' ? wordsOf(block) : null;
    };
    const before = textOf();
    return () => {
      const after = textOf();
      if (!selection || (before !== null && after === null)) return;
      inner.current?.focus(before !== null && after !== null && 'start' in selection
        ? { ...selection, start: caretAfter(before, after, selection.start), end: caretAfter(before, after, selection.end) } : selection);
    };
  };
  const openMark = (mark: MarkOnSheet) => {
    const now = latest();
    const { target } = mark;
    const partId = target.kind === 'part' ? target.partId : target.kind === 'question' ? now.parts.find((part) => part.questions.some(({ id }) => id === target.questionId))?.id
      : now.freeBlocks?.find(({ id }) => id === target.blockId)?.partId;
    const part = now.parts.find(({ id }) => id === partId);
    setMarking({ ...mark, language: part ? partLanguage(part, now.language) : now.language, back: caretKept() });
  };
  /** A press on a mark drawn beside the words: the caret stays where it is, and nothing under the mark is chosen. */
  const pressed = (event: ReactPointerEvent | ReactMouseEvent) => {
    if (readOnly || event.button || event.shiftKey || !drawnMarkAt(event, sheet(), latest())) return;
    if (event.type !== 'pointerdown') event.preventDefault();
    event.stopPropagation();
  };

  /** The question whose words, the document's own text, have the keyboard. */
  const askedNow = (target: EventTarget) => {
    const block = target instanceof HTMLElement && target.matches('.ne-sheet .ne-text[data-ne-field]') ? target.dataset.block : undefined;
    return block === undefined ? null : askedIn(sheet(), block);
  };
  /** A key of the question's while its words are typed, as in a field of School's. True when it was one. */
  const questionKey = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return false;
    const mod = event.ctrlKey || event.metaKey;
    const { key } = event;
    if (key === 'Escape' && event.target instanceof HTMLElement && event.target.matches('.ne-holder')) {
      // Chosen whole, then let go: back to its own words, where najm-editor would go on to the next question's.
      const chosen = sheet().blocks.find(({ id }) => id === inner.current?.getState().extension?.blockId);
      const own = isRest(chosen) ? wordsAt(sheet(), idOf(chosen), Infinity) : null;
      if (!own) return false;
      event.preventDefault();
      event.stopPropagation();
      inner.current?.focus(own);
      return true;
    }
    const next = mod && key === 'Enter';
    const move = event.altKey && !mod && (key === 'ArrowUp' || key === 'ArrowDown');
    if (next || move) {
      // Or chosen whole: Ctrl+Enter adds one after it too. Moving it is najm-editor's then.
      const chosen = next && event.target instanceof HTMLElement && event.target.matches('.ne-holder') && inner.current?.getState().extension?.type === SCHOOL_TYPES.question;
      if (!chosen && !askedNow(event.target)) return false;
      event.preventDefault();
      event.stopPropagation();
      // The builder's own keys, which it hears from the page: najm-editor would break the page there, or move the paragraph.
      window.dispatchEvent(new KeyboardEvent('keydown', { key, code: event.code, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey, cancelable: true }));
      return true;
    }
    if (key !== 'Tab' || mod || event.altKey) return false;
    const text = event.target as HTMLElement;
    const asked = askedNow(text);
    const on = text.closest<HTMLElement>('.ne-sheet');
    if (asked) {
      const field = on && !event.shiftKey ? edgeField(on, asked, 'start') : null;
      // Else the browser's: out of the words, to what comes next on the page. A question's words hold no tab.
      event.stopPropagation();
      if (field && live?.edit.open) { event.preventDefault(); live.edit.open(field, 'all'); }
      return true;
    }
    const question = event.shiftKey && on ? text.closest<HTMLElement>('[data-question]')?.dataset.question : undefined;
    const words = question && text.dataset.field && edgeField(on!, question, 'start') === text.dataset.field ? wordsAt(sheet(), question, 'all') : null;
    if (!words) return false;
    event.preventDefault();
    event.stopPropagation();
    text.blur();
    queueMicrotask(() => inner.current?.focus(words));
    return true;
  };

  return (
    <div ref={root} className="h-full min-h-0" onPointerDownCapture={(event) => { across.current = null; pressed(event); }} onMouseDownCapture={pressed} onClickCapture={readOnly ? undefined : (event) => {
      const mark = event.shiftKey ? null : drawnMarkAt(event, sheet(), latest());
      if (mark) { event.preventDefault(); event.stopPropagation(); openMark(mark); return; }
      // One the paper's own words give: the click puts the caret there first.
      if (event.detail === 1 && !event.shiftKey && event.target instanceof Element && event.target.closest('.ne-sheet .ne-text, .ne-sheet .ne-cell')) requestAnimationFrame(() => {
        const at = inner.current?.getState().selection;
        const own = at && 'start' in at ? writtenMark(latest(), at) : null;
        if (own) openMark(own);
      });
      // A question's number, drawn before its words: it chooses the question whole, as in a block of School's. A press there that went on to select words is not one.
      const asked = event.detail === 1 && !event.shiftKey && onNumber(event) ? askedNow(event.target) : null;
      if (!asked || window.getSelection()?.toString()) return;
      event.stopPropagation();
      inner.current?.focus(wholeBlock(documentBlockId(`${BLOCK_ID.question}${asked}`)));
    }} onPasteCapture={readOnly || !live?.edit.picture ? undefined : (event) => {
      // A picture alone pasted in a question's words is the question's own, as in a field of School's.
      const question = askedNow(event.target);
      const pictures = question ? copiedPictures(event.clipboardData) : [];
      if (!question || pictures.length !== 1 || event.clipboardData.getData('text/plain').trim()) return;
      event.preventDefault();
      event.stopPropagation();
      live.edit.picture?.(question, pictures[0], lineIn(question));
    }} onKeyDownCapture={readOnly ? undefined : (event) => {
      if (arrow(event) || questionKey(event)) return;
      // Only the document body. A question's own inputs and a table cell keep their local Select All.
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.shiftKey || event.altKey ||
          !(event.ctrlKey || event.metaKey) || shortcutKey(event) !== 'a' ||
          !(event.target instanceof HTMLElement) || !event.target.matches('.ne-holder, .ne-sheet .ne-text[data-ne-field]')) return;
      const document = sheet();
      // In a question's words, those words first, as in a field of School's; everything once they are, or when there are none.
      const asked = askedNow(event.target);
      const words = asked === null ? null : wordsAt(document, asked, 'all');
      const at = inner.current?.getState().selection;
      if (words && 'start' in words && words.end > 0 && !(at && 'start' in at && at.blockId === words.blockId && at.start === 0 && at.end === words.end)) {
        event.preventDefault();
        inner.current?.focus(words);
        return;
      }
      const all = selectAll({ ...document, blocks: document.blocks.filter((block) => !isFixed(block)) }, nativeAsked(newEditing) ? nativeHost : schoolHost);
      event.preventDefault();
      if (all) inner.current?.focus(all);
    }}>
      <style>{readOnly || !live ? PAPER_BLOCK_CSS : PAPER_BLOCK_CSS + LIVE_BLOCK_CSS}</style>
      {readOnly
        ? <PaperReader {...{ owner, paper, labels, locale, logo, ministry, status, onPages }} audience={showKey && canSeeKey ? 'key' : 'pupil'} canSeeKey={canSeeKey} />
        : <PaperWriter {...{ owner, editor, newEditing, paper, labels, locale, logo, ministry, inner, written, live, onRemoved, onChosen, tools, ribbon, status, onPages, onFocusMode }} showKey={showKey && canSeeKey} onRefused={refused} />}
      {marking && marked && (
        <MarkControl key={JSON.stringify(marking.target)} at={marking.at} kind={marking.target.kind} mark={marked} language={marking.language}
          onValue={(value) => { editor.change((current) => withMark(current, marking.target, value), { undoable: true }); }}
          onClose={(keys) => { setMarking(null); if (keys) requestAnimationFrame(marking.back); }} />
      )}
      {print && <PrintedCopy print={print} locale={locale} onEnd={endPrint} />}
    </div>
  );
}

type Around = { owner: string; paper: ExamPaper; labels: SchoolBlockLabels; locale: string } & Pick<Props, 'logo' | 'ministry' | 'status' | 'onPages'>;

/** To read: one copy, from its own paper alone, so a pupils' copy holds no answer even on the page. */
function PaperReader({ owner, paper, labels, locale, logo, ministry, status = true, onPages, audience, canSeeKey }: Around & { audience: OutputAudience; canSeeKey: boolean }) {
  const pages = useMemo(() => {
    const output = toOutput(paper, audience, { canSeeKey });
    return output.status === 'done' ? schoolPages(output, labels, { logo, ministry }) : null;
  }, [audience, canSeeKey, labels, logo, ministry, paper]);
  const layout = useHeadingLayout(pages?.value, schoolHost, onPages);
  return pages && <NDocumentEditor {...pages} {...layout} documentId={`${owner}:${audience}`} readOnly find={false} permissions={PERMISSIONS} fonts={FONTS} locale={locale} layout="fill" status={status} />;
}

function PaperWriter({ owner, editor, newEditing, paper, labels, locale, logo, ministry, showKey, inner, written, live, onRemoved, onChosen, tools, ribbon = true, status = true, onPages, onFocusMode, onRefused }: Around & Pick<Props, 'newEditing' | 'live' | 'onRemoved' | 'onChosen' | 'tools' | 'ribbon' | 'onFocusMode'> & {
  editor: Props['editor']; showKey: boolean; inner: Ref<NDocumentEditorHandle> & { current: NDocumentEditorHandle | null }; written: Ref<() => EditorDocument>; onRefused: (reason: DocumentRefusal | RefusalReason) => void;
}) {
  const { undo, redo, canUndo, canRedo, change, latest } = editor;
  const { t } = useTranslation();
  const { value, onChange, onSheet, onTravelled, native } = usePaperDocument({
    owner, paper: editor.paper, latest, change, onRefused, onRemoved, words: nativeAsked(newEditing), accepts: editor.accepts,
    selected: () => inner.current?.getState().selection ?? null,
    onSelect: (at) => inner.current?.focus(at),
    onBoundary: (questionId) => queueMicrotask(() => inner.current?.focus(wholeBlock(documentBlockId(`${BLOCK_ID.question}${questionId}`)))),
    confirmLoss: (ids) => {
      const names = questionNames(latest());
      return window.confirm(t('examPaper.editorLoss', { names: ids.map((id) => names.get(id)).join(', ') }));
    },
  });
  const layout = useHeadingLayout(value, native ? nativeHost : schoolHost, onPages);
  useImperativeHandle(written, () => onSheet, [onSheet]);
  const styles = useMemo(() => styleSet(t), [t]);
  const extensions = useMemo(() => schoolExtensions(labels, tools), [labels, tools]);
  // From one block to another, the last one is let go and the next one chosen in one go: told once, of what is chosen in the end.
  const chosen = useRef<{ now: string | null; told: string | null; soon: boolean }>({ now: null, told: null, soon: false });
  const tell = useRef(onChosen);
  useEffect(() => { tell.current = onChosen; });
  const onSelected = useCallback((block: string, selected: boolean) => {
    const { current } = chosen;
    if (selected) current.now = block; else if (current.now === block) current.now = null;
    if (current.soon) return;
    current.soon = true;
    queueMicrotask(() => {
      current.soon = false;
      if (current.now === current.told) return;
      current.told = current.now;
      tell.current?.(current.now);
    });
  }, []);
  // A question's words being typed: najm-editor's tools for words are theirs while they are.
  const { target, writing } = useStyleTarget();
  const words = useMemo((): HostWords | null => (target && writing ? {
    text: { style: writing.style, mixed: writing.mixed, mixedSize: writing.mixedSize }, ranged: Boolean(writing.ranged),
    format: (command) => { const own = wordCommand(command); if (own) target.format?.(own); return Boolean(own); },
    insert: (text) => target.insert?.(text), focus: () => target.restore?.(),
  } : null), [target, writing]);
  const source = useMemo(() => ({ paper, showKey, logo, ministry, live, onSelected }), [live, logo, ministry, onSelected, paper, showKey]);
  const paragraphMark = useMemo(() => schoolParagraphMark(paper), [paper]);
  const style = useMemo(() => schoolPageStyle(paper), [paper]);
  const follow = live?.edit.follow;
  const history = useMemo(() => {
    const travel = (go: () => boolean, forward: boolean) => () => {
      const before = latest();
      // A change made in a text of School's own: the caret goes to what it changed.
      if (go() && !onTravelled(forward)) follow?.(before);
    };
    return { undo: travel(undo, false), redo: travel(redo, true), canUndo, canRedo };
  }, [canRedo, canUndo, follow, latest, onTravelled, redo, undo]);
  // Made as small here as one inserted by hand: nothing leaves the device, and the paper has room for it.
  const storePicture = useCallback((picture: Blob) => (inner.current?.getState().table ? cellPictureData(picture, FREE_CELL_PICTURE.max) : paperImageData(picture)), [inner]);
  return (
    <SchoolBlocks value={source}>
      {native && <style>{nativePictures(paper)}</style>}
      {native && <style>{nativeCss(paper, t('examPaper.onPaper.titleHere'), showKey)}</style>}
      <NDocumentEditor ref={inner} value={value} documentId={owner} onChange={onChange} onRefused={({ reason }) => onRefused(reason)} {...layout} extensions={extensions} words={words}
        history={history} permissions={PERMISSIONS} storePicture={storePicture} fonts={FONTS} styles={styles} ruler locale={locale} paragraphMark={paragraphMark} decoratePage={schoolPageFrame(paper)} style={style} ribbon={ribbon} status={status} onFocusMode={onFocusMode} layout="fill" />
    </SchoolBlocks>
  );
}
