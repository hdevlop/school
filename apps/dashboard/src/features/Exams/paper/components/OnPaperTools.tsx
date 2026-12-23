'use client';

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { usePartTranslation } from './partLanguage';
import { EditableText, usePaperEdit, type PaperEdit } from './PaperEditing';
import { withExpected } from '../config/paperEdits';

/**
 * What the question chosen on najm-editor's sheet shows besides what it
 * prints, to be set where it stands: its boxes to tick, a row more or less,
 * its right answer on a green line. None of it is on the pupils' copy. Where
 * the pages are measured, the same is drawn with nothing to click, so that it
 * takes the same room.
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

/** What is added to the question, on a line under it; `note`: what its copy will do with it. */
export function PaperTools({ tools, note }: { tools: { name: string; plain?: boolean; run: (edit: PaperEdit) => void }[]; note?: string }) {
  const { t } = usePartTranslation();
  const edit = usePaperEdit();
  return (
    <div className="w-add" data-screen-only="">
      {tools.map(({ name, plain, run }) => (
        <button key={name} type="button" onMouseDown={keep} onClick={() => { if (edit) run(edit); }}>{plain ? '' : '+ '}{t(name)}</button>
      ))}
      {note && <span>{t(note)}</span>}
    </div>
  );
}

/** The right answer, or how it is marked: typed on a green line only the answer key prints. */
export function ExpectedLine({ questionId, label, value }: { questionId: string; label: ReactNode; value: string }) {
  return (
    <div className="key w-key" dir="auto" data-screen-only="">
      {label} :{' '}
      <EditableText at="expected" value={value} multiline onCommit={(edit, text) => edit.question(questionId, withExpected(text))}>
        {value.trim() ? value : <Hint name="examPaper.onPaper.answerHere" />}
      </EditableText>
    </div>
  );
}

/** Its look, the same where it is measured: on every School block of najm-editor's sheet. */
export const ON_PAPER_CSS = `
.exam-paper .ph{font-style:italic;font-weight:400}
.exam-paper .w-tick{cursor:pointer;position:relative}
/* A finger's reach around a box of 4 mm. */
.exam-paper .w-tick::after{content:'';position:absolute;inset:-1.6mm}
.exam-paper .w-tick:hover{border-color:#15803d;background:#dcfce7}
.exam-paper .w-x{all:unset;box-sizing:border-box;display:inline-block;width:5mm;text-align:center;color:#9ca3af;font:400 11pt/1 system-ui,sans-serif;cursor:pointer;flex:none}
.exam-paper .w-x:hover,.exam-paper .w-x:focus-visible{color:#dc2626}
.exam-paper .w-add{display:flex;flex-wrap:wrap;align-items:center;gap:1.5mm 2mm;margin-top:1.8mm;padding-inline-start:7.6mm;font:400 9pt/1.3 system-ui,sans-serif;color:#6b7280}
.exam-paper .w-add button{all:unset;box-sizing:border-box;border:0.9pt dashed #9ca3af;border-radius:1mm;padding:0.7mm 2.4mm;color:#374151;cursor:pointer}
.exam-paper .w-add button:hover,.exam-paper .w-add button:focus-visible{border-color:#15803d;color:#15803d;background:#f0fdf4}
.exam-paper .w-key{margin-top:1.2mm}
.exam-paper .w-answer{color:#15803d;font-weight:700}
.exam-paper .w-row{position:relative;padding-inline-end:6mm}
.exam-paper .w-row>.w-x{position:absolute;top:0.6mm;inset-inline-end:0}
.exam-paper .match-row.w-row{grid-template-columns:1fr 4mm 20mm 4mm 1fr}
.exam-paper .match-link{height:0;border-top:1.2pt solid #15803d}
`;
