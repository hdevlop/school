'use client';

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { usePartTranslation } from './partLanguage';
import { EditableText, fieldKey, usePaperEdit, type PaperEdit } from './PaperEditing';
import { useTellSheetTools, type SheetTool } from './sheetTools';
import { Words } from './Words';
import { withExpected } from '../config/paperEdits';

/**
 * What the question chosen on najm-editor's sheet shows besides what it
 * prints, to be set where it stands: a row more or less and, with the answer
 * key shown, its boxes to tick and its right answer in green. None of it is on the pupils' copy, and none of it
 * takes room: a question chosen stands exactly as it prints, and nothing on
 * the paper moves. What is added to it is in the ribbon (sheetTools).
 */

/** A press that leaves the words being typed as they are: the click then acts. */
const keep = (event: MouseEvent) => event.preventDefault();

/** What is being typed on the paper kept, its field left: Ctrl+Z then takes back what is done next. */
export const leaveField = () => { if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) document.activeElement.blur(); };

/** A box of the paper, ticked to tell the right answer. */
export function TickBox({ ticked, label, onTick }: { ticked: boolean; label: string; onTick: (edit: PaperEdit) => void }) {
  const edit = usePaperEdit();
  const tick = () => { if (edit) onTick(edit); };
  return (
    <span className={ticked ? 'box ok w-tick' : 'box w-tick'} role="checkbox" aria-checked={ticked} aria-label={label} title={label} tabIndex={edit ? 0 : undefined}
      onMouseDown={keep} onClick={tick}
      onKeyDown={(event: KeyboardEvent) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); tick(); } }}>
      {ticked ? '✓' : ''}
    </span>
  );
}

/** A box as the pupils' copy prints it, the answer key hidden: it says how to tick it. */
export function AskedBox() {
  const { t } = usePartTranslation();
  return <span className="box" title={t('examPaper.onPaper.tickHint')} />;
}

/** A box naming which answer it marks right, in the question's language. */
export function ChoiceBox({ number, ...props }: { number: number; ticked: boolean; onTick: (edit: PaperEdit) => void }) {
  const { t } = usePartTranslation();
  return <TickBox {...props} label={t('examPaper.question.markCorrect', { number })} />;
}

/** What an empty text is for, where it is typed. */
export function Hint({ name, number }: { name: string; number?: number }) {
  const { t } = usePartTranslation();
  return <span className="ph">{t(name, number === undefined ? undefined : { number })}</span>;
}

/** The line between two words that go together, which says the copy mixes them. */
export function MixedNote({ name, className }: { name: string; className: string }) {
  const { t } = usePartTranslation();
  return <span className={className} title={t(name)} />;
}

/** Takes a row away, at its end. */
export function RemoveRow({ name = 'examPaper.question.removeRow', number, onRemove }: { name?: string; number?: number; onRemove: (edit: PaperEdit) => void }) {
  const { t } = usePartTranslation();
  const edit = usePaperEdit();
  const label = t(name, number === undefined ? undefined : { number });
  return (
    <button type="button" className="w-x" data-screen-only="" contentEditable={false} aria-label={label} title={label} onMouseDown={keep}
      onClick={() => { if (!edit) return; leaveField(); onRemove(edit); }}>×</button>
  );
}

/** What is added to the question, or done to its picture: in the ribbon while it is chosen. */
export function PaperTools({ tools }: { tools: SheetTool[] }) {
  useTellSheetTools(tools, usePaperEdit());
  return null;
}

function ExpectedField({ questionId, value }: { questionId: string; value: string }) {
  return (
    <EditableText at="expected" value={value} multiline onCommit={(edit, text) => edit.question(questionId, withExpected(text))}>
      {value.trim() ? <Words at="expected" text={value} /> : <Hint name="examPaper.onPaper.answerHere" />}
    </EditableText>
  );
}

const toExpected = (questionId: string, name: string): SheetTool => ({ name, plain: true, run: (edit) => { leaveField(); edit.open?.(fieldKey(questionId, 'expected'), 'all'); } });

/** The answer key hidden, only the ribbon's way to the answer: it shows the key, and opens it. */
export function ExpectedTool({ questionId, criteria }: { questionId: string; criteria?: boolean }) {
  return <PaperTools tools={[toExpected(questionId, criteria ? 'examPaper.onPaper.criteria' : 'examPaper.onPaper.expected')]} />;
}

/** The right answer typed on the lines the pupil answers on, as the answer key writes it there. */
export function ExpectedOnLines({ questionId, value }: { questionId: string; value: string }) {
  return (
    <span className="w-first" dir="auto" data-screen-only="">
      <ExpectedTool questionId={questionId} />
      <ExpectedField questionId={questionId} value={value} />
    </span>
  );
}

/**
 * The right answer, or how it is marked, where the question has no line for
 * it, the answer key shown: where the key prints it, or, not written yet, over
 * what follows while it is typed. The ribbon opens it.
 */
export function ExpectedLine({ questionId, label, value, criteria }: { questionId: string; label: ReactNode; value: string; criteria?: boolean }) {
  const filled = Boolean(value.trim());
  const line = (className: string) => <div className={className} dir="auto" data-screen-only="">{label} :{' '}<ExpectedField questionId={questionId} value={value} /></div>;
  return (
    <>
      <ExpectedTool questionId={questionId} criteria={criteria} />
      {filled ? line('key') : <div className="w-under" data-screen-only="">{line('key w-key')}</div>}
    </>
  );
}

/** Its look, the same where it is measured: on every School block of najm-editor's sheet. */
export const ON_PAPER_CSS = `
.exam-paper .ph{font-style:italic;font-weight:400}
.exam-paper .w-tick{cursor:pointer;position:relative}
/* A finger's reach around a box of 4 mm. */
.exam-paper .w-tick::after{content:'';position:absolute;inset:-1.6mm}
.exam-paper .w-tick:hover{border-color:#15803d;background:#dcfce7}
/* No room of its own: over the space after the row, off its last letter, where a click puts the caret. */
.exam-paper .w-x{all:unset;box-sizing:border-box;display:inline-block;width:5mm;margin-inline:1mm -6mm;position:relative;z-index:2;text-align:center;color:#9ca3af;font:400 11pt/1 system-ui,sans-serif;cursor:pointer;flex:none}
.exam-paper .w-x:hover,.exam-paper .w-x:focus-visible{color:#dc2626}
/* On the lines to answer on, one line of it on each. */
.exam-paper .w-first{align-self:flex-start;position:relative;z-index:1;flex:1;min-width:0;line-height:7.5mm}
.exam-paper .w-under{position:relative;height:0}
/* Nor the space between a problem's rows. */
.exam-paper .problem:has(>.w-under){position:relative}
.exam-paper .problem>.w-under{position:absolute;bottom:0;inset-inline:0}
.exam-paper .w-key{position:absolute;top:0.6mm;inset-inline:7.6mm 0;z-index:3;margin:0;padding:0.8mm 2mm;background:#fff;border:0.9pt dashed #15803d;border-radius:1mm}
/* It would hide what follows: there only while it is typed. */
.exam-paper .w-key:not(:has(.is-editing)){visibility:hidden}
.exam-paper .w-answer{color:#15803d;font-weight:700}
.exam-paper .w-row,.exam-paper .tf-boxes,.exam-paper .match-table td{position:relative}
.exam-paper :is(.w-row,.tf-boxes,.match-table td)>.w-x{position:absolute;top:0.6mm;inset-inline-end:-4.6mm;margin:0}
.exam-paper .match-link{height:0;border-top:1.2pt solid #15803d}
`;
