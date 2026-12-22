'use client';

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { FREE_CELL_PICTURE, type ExamPaper } from '@sms/contracts';
import type { RefusalReason } from 'najm-editor';
import { NDocumentEditor, NDocumentPages, type NDocumentEditorHandle, type NDocumentPagesHandle } from 'najm-editor/react';
import 'najm-editor/styles.css';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';
import type { DocumentRefusal } from '../adapter/applyDocumentChange';
import { schoolHost } from '../adapter/schoolHost';
import { SchoolBlocks, schoolExtensions, schoolPages, schoolPageStyle, schoolParagraphMark, type SchoolBlockLabels, type SchoolPages } from '../adapter/schoolExtensions';
import { toDocument } from '../adapter/toDocument';
import { toOutput, type OutputAudience } from '../adapter/toOutput';
import { firstPlace, usePaperDocument } from '../adapter/usePaperDocument';
import { cellPictureData, paperImageData } from '../config/paperImage';
import { WRITING_FONTS } from '../config/writingFonts';
import type { useExamPaperEditor } from '../hooks/useExamPaperEditor';
import { PAPER_BLOCK_CSS } from './PaperPreview';

const FONTS = Object.fromEntries(Object.entries(WRITING_FONTS).map(([name, font]) => [name, font.stack]));
/** Printing is School's: one copy, for its audience, never what the editor shows. */
const PERMISSIONS = { print: false };

/** What a teacher is told when a change is not taken; nothing for what is plain to see (nothing selected). */
const REFUSED: Record<DocumentRefusal | RefusalReason, string | null> = {
  owner: 'changed', stale: 'changed', structure: 'place', format: 'format', paper: 'limit',
  invalid: 'place', place: 'place', kept: 'place', locked: 'place', limit: 'limit', unreadable: 'unreadable', selection: null, empty: null,
};

export type PaperDocumentHandle = {
  /** The keyboard where it was last, else where writing begins. */
  focus: () => void;
  /** Prints one copy, as it is when asked. False when it could not be printed, or this account may not have the key. */
  print: (audience: OutputAudience, title?: string) => Promise<boolean>;
};

type Props = {
  /** Whose paper it is, in the builder's own words: `exams:<id>`, `assessments:<id>`. */
  owner: string;
  /** The paper written, its undo steps and its saving. */
  editor: Pick<ReturnType<typeof useExamPaperEditor>, 'paper' | 'latest' | 'change' | 'undo' | 'redo' | 'canUndo' | 'canRedo'>;
  /** The paper as it shows and prints, from what is written: the exam's facts and the school's name over it. */
  describe: (written: ExamPaper) => ExamPaper;
  readOnly?: boolean;
  showKey: boolean;
  /** Whether this account may have the answer key: shown, or printed. */
  canSeeKey: boolean;
  logo?: string | null;
  ministry?: string | null;
  handle?: Ref<PaperDocumentHandle>;
};

type Print = { pages: SchoolPages; title?: string; done: (printed: boolean) => void };

/** One copy sent to the printer: laid out of sight, from its own paper alone, and gone once it is sent. */
function PrintedCopy({ print, locale, onEnd }: { print: Print; locale: string; onEnd: () => void }) {
  const sheets = useRef<NDocumentPagesHandle>(null);
  const sent = useRef(false);
  useEffect(() => {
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
  return (
    <div aria-hidden inert style={{ position: 'fixed', insetInlineStart: 0, top: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}>
      <NDocumentPages ref={sheets} {...print.pages} fonts={FONTS} locale={locale} title={print.title} />
    </div>
  );
}

/**
 * The paper in najm-editor (E11 of the reusable editor plan). The paper, its
 * undo steps and its saving are the builder's (`useExamPaperEditor`): the
 * editor writes in them, and keeps neither steps nor drafts of its own.
 */
export function PaperDocument({ owner, editor, describe, readOnly = false, showKey, canSeeKey, logo, ministry, handle }: Props) {
  const { t, language: locale } = useTranslation();
  const inner = useRef<NDocumentEditorHandle>(null);
  const labels = useMemo(() => Object.fromEntries((['header', 'text', 'part', 'question', 'answerArea'] as const)
    .map((kind) => [kind, t(`examPaper.editorBlocks.${kind}`)])) as SchoolBlockLabels, [t]);
  const paper = useMemo(() => describe(editor.paper), [describe, editor.paper]);

  const refused = useCallback((reason: DocumentRefusal | RefusalReason) => {
    const said = REFUSED[reason];
    if (said) toast.error(t(`examPaper.editorRefused.${said}`), { id: 'paper-document-refused' });
  }, [t]);

  const [print, setPrint] = useState<Print | null>(null);
  const endPrint = useCallback(() => setPrint(null), []);
  const { latest } = editor;
  useImperativeHandle(handle, () => ({
    focus: () => { const at = inner.current; at?.focus(at.getState().selection ?? firstPlace(toDocument(latest()))); },
    print: (audience, title) => new Promise<boolean>((done) => {
      // Taken now: what is written, shown or chosen after this changes nothing on paper.
      const output = toOutput(describe(latest()), audience, { canSeeKey });
      if (output.status !== 'done') { done(false); return; }
      const asked = { pages: schoolPages(output, labels, { logo, ministry }), title, done };
      setPrint((now) => { if (now) { done(false); return now; } return asked; });
    }),
  }), [canSeeKey, describe, labels, latest, logo, ministry]);

  return (
    <>
      <style>{PAPER_BLOCK_CSS}</style>
      {readOnly
        ? <PaperReader {...{ owner, paper, labels, locale, logo, ministry }} audience={showKey && canSeeKey ? 'key' : 'pupil'} canSeeKey={canSeeKey} />
        : <PaperWriter {...{ owner, editor, paper, labels, locale, logo, ministry, inner }} showKey={showKey && canSeeKey} onRefused={refused} />}
      {print && <PrintedCopy print={print} locale={locale} onEnd={endPrint} />}
    </>
  );
}

type Around = { owner: string; paper: ExamPaper; labels: SchoolBlockLabels; locale: string; logo?: string | null; ministry?: string | null };

/** To read: one copy, from its own paper alone, so a pupils' copy holds no answer even on the page. */
function PaperReader({ owner, paper, labels, locale, logo, ministry, audience, canSeeKey }: Around & { audience: OutputAudience; canSeeKey: boolean }) {
  const pages = useMemo(() => {
    const output = toOutput(paper, audience, { canSeeKey });
    return output.status === 'done' ? schoolPages(output, labels, { logo, ministry }) : null;
  }, [audience, canSeeKey, labels, logo, ministry, paper]);
  return pages && <NDocumentEditor {...pages} documentId={`${owner}:${audience}`} readOnly permissions={PERMISSIONS} fonts={FONTS} locale={locale} layout="fill" status />;
}

function PaperWriter({ owner, editor, paper, labels, locale, logo, ministry, showKey, inner, onRefused }: Around & {
  editor: Props['editor']; showKey: boolean; inner: Ref<NDocumentEditorHandle> & { current: NDocumentEditorHandle | null }; onRefused: (reason: DocumentRefusal | RefusalReason) => void;
}) {
  const { undo, redo, canUndo, canRedo, change, latest } = editor;
  const { value, onChange } = usePaperDocument({ owner, paper: editor.paper, latest, change, onRefused });
  const extensions = useMemo(() => schoolExtensions(labels), [labels]);
  const source = useMemo(() => ({ paper, showKey, logo, ministry }), [logo, ministry, paper, showKey]);
  const paragraphMark = useMemo(() => schoolParagraphMark(paper), [paper]);
  const style = useMemo(() => schoolPageStyle(paper), [paper]);
  const history = useMemo(() => ({ undo: () => { undo(); }, redo: () => { redo(); }, canUndo, canRedo }), [canRedo, canUndo, redo, undo]);
  // Made as small here as one inserted by hand: nothing leaves the device, and the paper has room for it.
  const storePicture = useCallback((picture: Blob) => (inner.current?.getState().table ? cellPictureData(picture, FREE_CELL_PICTURE.max) : paperImageData(picture)), [inner]);
  return (
    <SchoolBlocks value={source}>
      <NDocumentEditor ref={inner} value={value} documentId={owner} onChange={onChange} onRefused={({ reason }) => onRefused(reason)} host={schoolHost} extensions={extensions}
        history={history} permissions={PERMISSIONS} storePicture={storePicture} fonts={FONTS} locale={locale} paragraphMark={paragraphMark} style={style} ribbon status layout="fill" />
    </SchoolBlocks>
  );
}
