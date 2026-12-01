'use client';

import { useRef, useState } from 'react';
import { Clock3, LogOut, Pencil, X } from 'lucide-react';
import { TimeInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * An arrival or departure in the staff register. Read-only, it is the time
 * alone. Editable, it reads the same until clicked, then becomes a bordered
 * time field with a clear button.
 *
 * What is typed stays in the field until Enter or leaving it: handing each
 * keystroke to the register redrew the table, which closed the field after
 * every key. Escape drops the edit. The time then waits, like a mark, for
 * "Save attendance". `warn` colours a late arrival or an early departure, and
 * `hint` (the expected time) shows on hover.
 */
export default function RosterTimeCell({ kind, value, onChange, readOnly, warn = false, hint, label }: {
  kind: 'arrival' | 'departure';
  value: string;
  onChange?: (value: string) => void;
  readOnly: boolean;
  warn?: boolean;
  hint?: string;
  label: string;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  // The latest keystroke, read on blur before the state above has updated.
  const latest = useRef(value);
  const Icon = kind === 'arrival' ? Clock3 : LogOut;
  const text = value
    ? <><Icon className="h-3.5 w-3.5" aria-hidden />{value}</>
    : <span className="text-muted-foreground">—</span>;
  const tone = `inline-flex items-center gap-1 font-medium tabular-nums ${warn ? 'text-amber-700' : ''}`;

  if (readOnly || !onChange) return <span dir="ltr" title={hint} className={tone}>{text}</span>;

  const open = () => { latest.current = value; setDraft(value); setEditing(true); };
  const type = (next: string) => { latest.current = next; setDraft(next); };
  // A whole time or an empty field is kept; a half-typed one is dropped.
  const commit = () => {
    const next = latest.current;
    setEditing(false);
    if ((next === '' || CLOCK.test(next)) && next !== value) onChange(next);
  };

  if (!editing) {
    return (
      <button type="button" dir="ltr" title={hint ?? label} aria-label={label}
        onClick={(event) => { event.stopPropagation(); open(); }}
        className={`group ${tone} rounded-md border border-transparent px-1.5 py-1 hover:border-input hover:bg-muted/50`}>
        {text}
        <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden />
      </button>
    );
  }

  return (
    <div dir="ltr" className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); (event.target as HTMLElement).blur(); }
        if (event.key === 'Escape') { latest.current = value; setEditing(false); }
      }}>
      <TimeInput
        value={draft}
        onChange={type}
        autoFocus
        onBlur={commit}
        icon={<Icon className="h-3.5 w-3.5" aria-hidden />}
        aria-label={label}
        className="h-8 w-24 tabular-nums"
      />
      {draft && (
        <button type="button" title={t('attendance.roster.clearTime')} aria-label={t('attendance.roster.clearTime')}
          // Keeps the field focused: the click empties it and you can type again.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => type('')}
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
