'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn, Popover, PopoverContent, PopoverTrigger, SimpleTooltip } from 'najm-kit';

/** A flat button of the paper's bars: the same look in the ribbon, the strip above it, the status bar and a phone's rows. */
export const TOOL = 'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary active:bg-muted-foreground/20 disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-primary/10 aria-pressed:text-primary data-[state=open]:bg-muted data-[state=open]:text-foreground';

/** How long the pointer rests on a tool before its hint shows: crossing the bars shows none. */
export const HINT_DELAY = 1000;

/** A tool of the paper's bars: an icon, or an icon and a word; its full name and its keys said when the pointer rests on it. */
export function Tool({ label, shortcut, disabled, pressed, onClick, keepFocus, className, children }: {
  label: string; shortcut?: string; disabled?: boolean; pressed?: boolean; onClick?: () => void;
  /** A click leaves the focus, and the selection, in the text typed in. */
  keepFocus?: boolean;
  className?: string; children: ReactNode;
}) {
  return (
    <SimpleTooltip delayDuration={HINT_DELAY} content={shortcut ? `${label} (${shortcut})` : label}>
      <button type="button" aria-label={label} aria-pressed={pressed} aria-keyshortcuts={shortcut?.replace(/ /g, '+')}
        disabled={disabled} onClick={onClick} onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
        className={cn(TOOL, className)}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/**
 * A tool whose choices open beside it on a click. Opened with the pointer, it
 * leaves the focus, and the selection, in the text typed in; opened with the
 * keyboard, the focus goes to its first choice, and back when it closes.
 * `hover` opens it as the pointer comes over it too, for what is only read
 * (the checklist): never in the ribbon, where it would cover the row below.
 */
export function MenuTool({ label, trigger, onClick, hover, align = 'center', className, keepFocus, disabled, children }: {
  label: string; trigger: ReactNode; align?: 'start' | 'center' | 'end'; className?: string;
  hover?: boolean;
  /** With `hover`: what a click does in place of opening the choices. */
  onClick?: () => void;
  /** Opening leaves the caret, and the selection, in the text typed in. */
  keepFocus?: boolean; disabled?: boolean;
  /** Its choices; given `close`, a choice that goes elsewhere puts them away. */
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const byKeyboard = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  // A moment's grace: the pointer crosses the gap between the tool and its choices.
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 160); };
  const byMouse = (handler: () => void) => hover ? (event: { pointerType: string }) => { if (event.pointerType === 'mouse') handler(); } : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild
        onClick={(event) => {
          // Not the popover's own toggle: the tool has a click of its own, or a hover already opened it.
          event.preventDefault();
          byKeyboard.current = event.detail === 0;
          if (onClick) { setOpen(false); onClick(); } else setOpen(hover ? true : !open);
        }}>
        <button type="button" aria-label={label} disabled={disabled} onPointerEnter={byMouse(show)} onPointerLeave={byMouse(hide)} className={cn(TOOL, className)}
          onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}>
          {trigger}
        </button>
      </PopoverTrigger>
      {/* A part of the writing tools, wherever it is drawn: the text stays the one they act on. */}
      <PopoverContent align={align} sideOffset={6} className="w-auto min-w-48 p-2" data-writing-tools={keepFocus ? '' : undefined}
        onPointerEnter={byMouse(show)} onPointerLeave={byMouse(hide)}
        onOpenAutoFocus={(event) => { if (!byKeyboard.current) event.preventDefault(); }}
        onCloseAutoFocus={(event) => { if (!byKeyboard.current) event.preventDefault(); }}>
        <p className="mb-1.5 px-1 text-xs font-semibold text-muted-foreground">{label}</p>
        {typeof children === 'function' ? children(() => setOpen(false)) : children}
      </PopoverContent>
    </Popover>
  );
}

/** A row of a popover: an action, its icon and words, and its keys. */
export function PopoverItem({ icon: Icon, label, keys, onClick, keepFocus }: {
  icon: LucideIcon; label: string; keys?: string; onClick: () => void; keepFocus?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      {keys && <span className="ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>}
    </button>
  );
}

export const Separator = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />;

/** A colour's swatch under its tool's letter, as Word shows the colour it gives. */
export const swatch = (Icon: LucideIcon, color: string | undefined) => (
  <span className="grid justify-items-center">
    <Icon className="size-4" aria-hidden />
    <span className="-mt-0.5 h-1 w-4 rounded-sm border border-black/10" style={{ background: color ?? 'transparent' }} aria-hidden />
  </span>
);
