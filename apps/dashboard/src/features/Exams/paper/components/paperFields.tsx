'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from 'najm-kit';
import { isPointStep } from '@sms/contracts';
import { usePartTranslation } from './partLanguage';
import { typedDirection } from '../config/examPaperModel';
import { digitsOf } from '../config/writtenPoints';

/**
 * The builder's small fields. Every text field takes its direction from what
 * is typed, so Arabic reads right to left in a French paper and the reverse. A
 * text box takes one direction for its whole text (`typedDirection`), so a new
 * line under Arabic starts on the right.
 */

/**
 * The direction a field takes from its text. Until letters decide, none: the
 * field keeps its part's, so an empty Arabic field shows its hint right to
 * left, colon included, and does not flip at the first letter typed.
 */
export function fieldDirection(text: string): 'rtl' | 'ltr' | undefined {
  const typed = typedDirection(text);
  return typed === 'auto' ? undefined : typed;
}

export function Field({ label, hint, className, children }: { label: ReactNode; hint?: ReactNode; className?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={cn('grid min-w-0 gap-1', className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>
      {children(id)}
      {hint}
    </div>
  );
}

export function TextField(props: ComponentProps<typeof Input>) {
  return <Input {...props} dir={props.dir ?? fieldDirection(String(props.value ?? ''))} className={cn('h-9 min-w-0', props.className)} />;
}

export function AreaField(props: ComponentProps<typeof Textarea>) {
  return <Textarea {...props} dir={props.dir ?? fieldDirection(String(props.value ?? ''))} className={cn('min-h-16 min-w-0 resize-y', props.className)} />;
}

/**
 * A number typed freely: "1," or "" stay on screen while typing, and the
 * value changes as soon as what is typed reads as a number, in Arabic digits
 * too. Marks (`step` 0.5) move by halves and are typed to the quarter: « 1,3 » is no mark, and is never told. Left empty,
 * it falls back to the minimum.
 */
export function NumberField({ value, onValue, step = 1, min = 0, max, blankZero = false, ...props }: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: number;
  /** Shows 0 as an empty field, its placeholder in its place: for a value where 0 means « none set ». */
  blankZero?: boolean;
  onValue: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (next: number) => Math.max(min, max !== undefined ? Math.min(max, next) : next);
  const read = (typed: string) => {
    const next = typed.trim() ? digitsOf(typed.trim()) : NaN;
    return Number.isFinite(next) && (step !== 0.5 || isPointStep(next)) ? next : null;
  };
  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      aria-invalid={draft?.trim() && read(draft) === null ? true : props['aria-invalid']}
      value={draft ?? (blankZero && !value ? '' : String(Number.isFinite(value) ? value : 0))}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = read(event.target.value);
        if (next !== null) onValue(clamp(next));
      }}
      onKeyDown={(event) => {
        props.onKeyDown?.(event);
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        setDraft(null);
        onValue(clamp(Math.round((value + (event.key === 'ArrowUp' ? step : -step)) / step) * step));
      }}
      onBlur={(event) => {
        props.onBlur?.(event);
        if (draft !== null && !draft.trim()) onValue(clamp(min));
        setDraft(null);
      }}
      className={cn('h-9 min-w-0 tabular-nums', props.className)}
    />
  );
}

/**
 * A choice among a few: najm-kit's select, its trigger labelled by the field
 * (`id`). Its list opens in a portal, outside the part: it is given the part's
 * direction, so an Arabic part's list reads right to left too.
 */
export function SelectField<T extends string>({ id, value, options, onValue, className, disabled, ...props }: Omit<ComponentProps<typeof SelectTrigger>, 'value' | 'onChange'> & {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onValue: (value: T) => void;
}) {
  const { words } = usePartTranslation();
  return (
    <Select value={value} onValueChange={(next) => onValue(next as T)} disabled={disabled} dir={words.dir}>
      <SelectTrigger {...props} id={id} className={cn('h-9 w-full min-w-0 bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
