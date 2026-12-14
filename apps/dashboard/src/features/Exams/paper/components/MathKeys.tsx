'use client';

import { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { cn, Popover, PopoverContent, PopoverTrigger, SimpleTooltip } from 'najm-kit';
import { usePartTranslation } from './partLanguage';

export type TextInput = HTMLInputElement | HTMLTextAreaElement;

/**
 * The signs a keyboard lacks. A French keyboard has no × or ÷, an Arabic one
 * not even / or the decimal comma. The first ones are always shown; the rest
 * open under « … ». « / » is a fraction's bar: the paper stacks 3/4.
 */
const SHOWN = ['×', '÷', '−', '/', ',', '(', ')'] as const;
const MORE = ['[', ']', '=', '%', '°', '<', '>', '≤', '≥', '≠', '≈', 'π', '²', '³'] as const;

const KEY = 'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-1 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground';

/**
 * `text` typed into the field where its cursor is, replacing what is selected,
 * as the keyboard would: the field's own Ctrl+Z takes it back, and React hears
 * it as the field's change.
 */
export function typeInto(field: TextInput, text: string) {
  field.focus();
  // Deprecated, but still the only way a script types into a field so its own undo keeps the step.
  if (document.execCommand('insertText', false, text)) return;
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  field.setRangeText(text, start, end, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * A mathematics paper's signs, typed into the field of the open question the
 * cursor was last in (`target`): its words, an operation, the answer key. Each
 * button keeps the field's focus and selection, so the sign goes where the
 * cursor is.
 */
export function MathKeys({ target }: { target: () => TextInput | null }) {
  const { t, words } = usePartTranslation();
  const [open, setOpen] = useState(false);
  const type = (sign: string) => { const field = target(); if (field) typeInto(field, sign); };
  const key = (sign: string) => (
    <SimpleTooltip key={sign} content={t('examPaper.math.insert', { symbol: sign })}>
      <button type="button" aria-label={t('examPaper.math.insert', { symbol: sign })}
        onMouseDown={(event) => event.preventDefault()} onClick={() => type(sign)} className={KEY}>
        {sign}
      </button>
    </SimpleTooltip>
  );
  return (
    <div role="group" aria-label={t('examPaper.math.signs')} dir="ltr" className="flex flex-wrap items-center gap-0.5 rounded-md border px-0.5">
      {SHOWN.map(key)}
      <Popover open={open} onOpenChange={setOpen}>
        <SimpleTooltip content={t('examPaper.math.more')}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={t('examPaper.math.more')} onMouseDown={(event) => event.preventDefault()} className={cn(KEY, open && 'bg-muted text-foreground')}>
              <Ellipsis className="size-4" aria-hidden />
            </button>
          </PopoverTrigger>
        </SimpleTooltip>
        {/* The field keeps its focus while the signs are open, so several can be typed in a row. */}
        <PopoverContent {...words} align="end" className="w-auto p-1" onOpenAutoFocus={(event) => event.preventDefault()} onCloseAutoFocus={(event) => event.preventDefault()}>
          <div dir="ltr" className="grid grid-cols-7 gap-0.5">{MORE.map(key)}</div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
