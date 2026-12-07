'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn, Input, Textarea } from 'najm-kit';

/**
 * The builder's small fields. Every text field takes its direction from what
 * is typed (`dir="auto"`), so Arabic reads right to left in a French paper and
 * the reverse.
 */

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
  return <Input dir="auto" {...props} className={cn('h-9 min-w-0', props.className)} />;
}

export function AreaField(props: ComponentProps<typeof Textarea>) {
  return <Textarea dir="auto" {...props} className={cn('min-h-16 min-w-0 resize-y', props.className)} />;
}

/**
 * A number typed freely: "1," or "" stay on screen while typing, and the
 * value changes as soon as what is typed reads as a number. Left empty, it
 * falls back to the minimum.
 */
export function NumberField({ value, onValue, step = 1, min = 0, max, ...props }: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: number;
  onValue: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (next: number) => Math.max(min, max !== undefined ? Math.min(max, next) : next);
  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      value={draft ?? String(Number.isFinite(value) ? value : 0)}
      onChange={(event) => {
        setDraft(event.target.value);
        const text = event.target.value.trim().replace(',', '.');
        const next = Number(text);
        if (text && Number.isFinite(next)) onValue(clamp(next));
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

export function SelectField<T extends string>({ value, options, onValue, className, ...props }: Omit<ComponentProps<'select'>, 'value' | 'onChange'> & {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onValue: (value: T) => void;
}) {
  return (
    <select
      {...props}
      value={value}
      onChange={(event) => onValue(event.target.value as T)}
      className={cn('h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60', className)}
    >
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}
