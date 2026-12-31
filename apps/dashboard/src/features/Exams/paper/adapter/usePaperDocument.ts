'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ExamPaper } from '@sms/contracts';
import type { Block, DocumentSelection, EditorDocument } from 'najm-editor';
import type { DocumentChange as EditorChange } from 'najm-editor/react';
import { withWrittenMarks } from '@/features/Exams/paper/config/paperFreeText';
import { alike } from './alike';
import { lastCopied } from './copied';
import { applyDocumentChange, isEmptyText, isFixed, type DocumentRefusal } from './applyDocumentChange';
import { applyNativeChange, nativeAsked, toNativeDocument, type NativeChange } from './nativePrompts';
import { standsIn } from './places';
import { SCHOOL_TYPES } from './schoolHost';
import { toDocument } from './toDocument';

/** How a paper is drawn as a document. */
type Draw = (paper: ExamPaper) => EditorDocument;
/** A paper, and the document najm-editor shows of it. */
export type Shown = { paper: ExamPaper; document: EditorDocument };

/**
 * What stays on the sheet once the paper took the editor's document: that
 * very document where the paper says the same, so the caret and an empty
 * paragraph just begun (which a paper never keeps) stay; else the paper's own,
 * as when a head question moved alone and its letters followed it.
 */
export function documentKept(document: EditorDocument, paper: ExamPaper, draw: Draw = toDocument): EditorDocument {
  const own = draw(paper);
  // A copied part or question is known by the id it holds: the paper names its block by it, and forgets what it was copied from.
  const said = (block: Block, index: number) => {
    if (block.kind !== 'extension') return block;
    const { from: _from, ...data } = block.data as { from?: string };
    const other = own.blocks[index];
    return { ...block, data, id: other?.kind === 'extension' && other.type === block.type ? other.id : block.id };
  };
  return alike({ ...document, blocks: document.blocks.filter((block) => !isEmptyText(block)).map(said) }, own) ? document : own;
}

/** The document of the paper as it is now: the one already shown, unless what a document says of the paper changed (an undo, a question added). */
export function documentShown(shown: Shown, paper: ExamPaper, draw: Draw = toDocument): EditorDocument {
  if (paper === shown.paper) return shown.document;
  const own = draw(paper);
  return alike(own, draw(shown.paper)) ? shown.document : own;
}

/** Where writing begins: the first words after the header and the reading text, or the place before what stands there. */
export function firstPlace({ blocks }: EditorDocument): DocumentSelection {
  const first = blocks.find((block) => !isFixed(block));
  return first?.kind === 'text' ? { blockId: first.id, start: 0, end: 0 } : { before: first?.id ?? null };
}

/** The one question the editor moved, dragged on the sheet by its grip: it stays chosen where it was dropped. */
export function questionMoved({ blocks }: EditorDocument, { operation, selection }: Pick<EditorChange, 'operation' | 'selection'>): string | undefined {
  if (operation !== 'move' || !selection || !('anchor' in selection) || selection.anchor.blockId !== selection.focus.blockId) return undefined;
  const block = blocks.find(({ id }) => id === selection.anchor.blockId);
  return block?.kind === 'extension' && block.type === SCHOOL_TYPES.question ? (block.data as { questionId: string }).questionId : undefined;
}

type Options = {
  /** Whose paper it is (`exams:<id>`): a change made from another's is refused. */
  owner: string;
  paper: ExamPaper;
  /** The paper at this moment, a change made since the last render included. */
  latest: () => ExamPaper;
  /** School's own change (`useExamPaperEditor`): its undo step and its save. */
  change: (update: (paper: ExamPaper) => ExamPaper, options: { undoable?: boolean; typingId?: string }) => boolean;
  onRefused: (reason: DocumentRefusal) => void;
  /** What is selected on the sheet, before the change being made. */
  selected: () => DocumentSelection | null;
  /** The caret, or what is selected, put there once the sheet shows the change. */
  onSelect: (at: DocumentSelection) => void;
  /** A key at the edge of a question's words: the question is to be chosen before anything of it goes. */
  onBoundary: (questionId: string) => void;
  /** These questions go with the change, their marks and their answers with them, though they were not what was asked to go: false to keep everything. */
  confirmLoss: (questionIds: readonly string[]) => boolean;
  /** So many questions were deleted, chosen to be. */
  onRemoved?: (count: number) => void;
  /** Whether a question's words are typed as the document's own (`nativeAsked`). */
  words?: boolean;
  /** Whether School takes the paper a change makes; it tells why not. */
  accepts?: (paper: ExamPaper) => boolean;
};

const questionIds = (paper: ExamPaper) => paper.parts.flatMap((part) => part.questions.map(({ id }) => id));
/** Things alone are selected, each taken whole by name: a question chosen, not words dragged over it. */
const takesThings = (at: DocumentSelection | null) => Boolean(at && 'anchor' in at && at.anchor.whole && at.focus.whole);

/**
 * The paper as a document najm-editor writes in, and what it writes taken
 * back into the paper. The paper, its undo steps and its saving stay
 * `useExamPaperEditor`'s alone: each change of the editor's is one change
 * there, typing that goes on one step, as the editor names it.
 */
export function usePaperDocument({ owner, paper, latest, change, onRefused, selected, onSelect, onBoundary, confirmLoss, onRemoved, words = nativeAsked(), accepts }: Options) {
  // The words of short answers as the editor's own text.
  const [native] = useState(words);
  const draw: Draw = native ? toNativeDocument : toDocument;
  const [shown, setShown] = useState<Shown>(() => ({ paper, document: draw(paper) }));
  const value = useMemo(() => documentShown(shown, paper, draw), [draw, shown, paper]);
  // What the editor has: the paper it was drawn from, its document, and the one it gave last, which it goes on from until the next render.
  const has = useRef<{ paper: ExamPaper; document: EditorDocument; given: EditorDocument }>({ paper, document: value, given: value });
  useLayoutEffect(() => { has.current = { paper, document: value, given: value }; }, [paper, value]);
  // What was selected before a change of a paper, and after it: an undo and a redo go back there.
  const [places] = useState(() => ({ before: new WeakMap<ExamPaper, DocumentSelection>(), after: new WeakMap<ExamPaper, DocumentSelection>() }));
  const going = useRef<DocumentSelection | null>(null);
  const said = useRef({ selected, onSelect, onBoundary, confirmLoss, onRemoved, accepts });
  useLayoutEffect(() => {
    said.current = { selected, onSelect, onBoundary, confirmLoss, onRemoved, accepts };
    const { current: at } = going;
    going.current = null;
    if (at && standsIn(value, at)) onSelect(at);
  });
  const onChange = useCallback((document: EditorDocument, made: EditorChange): false | void => {
    const { paper: from, document: known, given } = has.current;
    if (made.base !== known && made.base !== given) { onRefused('stale'); return false; }
    const asked = { document, from: { owner, paper: from }, moved: questionMoved(document, made) };
    const own = latest();
    const before = said.current.selected();
    const result: NativeChange = native ? applyNativeChange({ owner, paper: own }, asked, { base: made.base, before, after: made.selection, operation: made.operation }, lastCopied)
      : applyDocumentChange({ owner, paper: own }, asked, lastCopied);
    if (result.status === 'refused') { onRefused(result.reason); return false; }
    if (result.status === 'boundary') { said.current.onBoundary(result.questionId); return false; }
    // Marks written in the words say what the words say now.
    const written = withWrittenMarks(own, result.paper);
    if (said.current.accepts?.(written) === false) return false;
    const left = new Set(questionIds(written));
    const gone = questionIds(own).filter((id) => !left.has(id));
    const meant = made.operation === 'delete' && takesThings(before);
    if (gone.length && !meant && !said.current.confirmLoss(gone)) return false;
    if (gone.length && meant) said.current.onRemoved?.(gone.length);
    if (result.selection) going.current = result.selection;
    const after = result.selection ?? made.selection;
    if (before) places.before.set(own, before);
    if (after) places.after.set(written, after);
    const next = { paper: written, document: documentKept(result.document ?? document, written, draw) };
    has.current = { ...next, given: document };
    setShown(next);
    if (result.changed) change(() => written, made.typing ? { typingId: made.typing } : { undoable: true });
  }, [change, draw, latest, native, onRefused, owner, places]);
  /** The document on the sheet at this moment, the paper as it is now: with it, an empty paragraph the paper never keeps still has its place. */
  const onSheet = useCallback(() => documentShown(has.current, latest(), draw), [draw, latest]);
  /** An undo or a redo of the paper just made: what was selected then is again, once the sheet shows it. False when the change was not made on the sheet. */
  const onTravelled = useCallback((forward: boolean) => {
    going.current = (forward ? places.after : places.before).get(latest()) ?? null;
    return going.current !== null;
  }, [latest, places]);
  return { value, onChange, onSheet, onTravelled, native };
}
