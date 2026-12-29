'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ExamPaper } from '@sms/contracts';
import type { Block, DocumentSelection, EditorDocument } from 'najm-editor';
import type { DocumentChange as EditorChange } from 'najm-editor/react';
import { alike } from './alike';
import { lastCopied } from './copied';
import { applyDocumentChange, isEmptyText, isFixed, type DocumentRefusal } from './applyDocumentChange';
import { applyNativeChange, toNativeDocument, trialQuestions } from './nativePrompts';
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
};

/**
 * The paper as a document najm-editor writes in, and what it writes taken
 * back into the paper. The paper, its undo steps and its saving stay
 * `useExamPaperEditor`'s alone: each change of the editor's is one change
 * there, typing that goes on one step, as the editor names it.
 */
export function usePaperDocument({ owner, paper, latest, change, onRefused }: Options) {
  // F4a's trial: the questions whose words are the editor's own text, settled when the paper is opened. None but for a developer.
  const [native] = useState(() => trialQuestions(paper));
  const draw = useMemo((): Draw => (native ? (from) => toNativeDocument(from, native) : toDocument), [native]);
  const [shown, setShown] = useState<Shown>(() => ({ paper, document: draw(paper) }));
  const value = useMemo(() => documentShown(shown, paper, draw), [draw, shown, paper]);
  // What the editor has: the paper it was drawn from, its document, and the one it gave last, which it goes on from until the next render.
  const has = useRef<{ paper: ExamPaper; document: EditorDocument; given: EditorDocument }>({ paper, document: value, given: value });
  useLayoutEffect(() => { has.current = { paper, document: value, given: value }; }, [paper, value]);
  const onChange = useCallback((document: EditorDocument, made: EditorChange): false | void => {
    const { paper: from, document: known, given } = has.current;
    if (made.base !== known && made.base !== given) { onRefused('stale'); return false; }
    const asked = { document, from: { owner, paper: from }, moved: questionMoved(document, made) };
    const result = native ? applyNativeChange({ owner, paper: latest() }, asked, native, lastCopied) : applyDocumentChange({ owner, paper: latest() }, asked, lastCopied);
    if (result.status === 'refused') { onRefused(result.reason); return false; }
    const next = { paper: result.paper, document: documentKept(document, result.paper, draw) };
    has.current = { ...next, given: document };
    setShown(next);
    if (result.changed) change(() => result.paper, made.typing ? { typingId: made.typing } : { undoable: true });
  }, [change, draw, latest, native, onRefused, owner]);
  /** The document on the sheet at this moment, the paper as it is now: with it, an empty paragraph the paper never keeps still has its place. */
  const onSheet = useCallback(() => documentShown(has.current, latest(), draw), [draw, latest]);
  return { value, onChange, onSheet, native };
}
