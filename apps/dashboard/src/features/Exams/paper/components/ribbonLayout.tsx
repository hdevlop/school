'use client';

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from 'najm-kit';
import { MenuTool, Tool } from './paperTools';

/**
 * How much of a bar must be put away for it to fit its room: 0 with all of it
 * shown, one step more each time it is still too wide, up to `steps`. Measured
 * before it is painted, when its room or what it holds (`key`) changes; never
 * while it is used, so a tool in use does not move.
 */
export function useFit(key: string, steps: number) {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  const [fit, setFit] = useState({ for: '', level: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    const update = () => setWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  const now = `${key}|${width}`;
  const level = fit.for === now ? fit.level : 0;
  useLayoutEffect(() => {
    if (element && width && level < steps && element.scrollWidth > element.clientWidth + 1) setFit({ for: now, level: level + 1 });
  }, [element, width, now, level, steps]);
  return { ref, level };
}

/** How many of the ribbon's groups are put away in a menu of their own, by their `order`. */
export const RibbonFit = createContext(0);

const ROW = 'flex h-[30px] items-center gap-0.5 [&>button]:h-7';

/**
 * A group of the ribbon: two rows of tools over its name. Where the ribbon is
 * too narrow, the groups with an `order` become a button that opens their two
 * rows, the first in order first.
 */
export function RibbonGroup({ label, icon: Icon, order, upper, lower, className }: {
  label: string; icon?: LucideIcon; order?: number; upper: ReactNode; lower?: ReactNode; className?: string;
}) {
  const fit = useContext(RibbonFit);
  const rows = <><div className={ROW}>{upper}</div><div className={ROW}>{lower}</div></>;
  if (Icon && order && fit >= order) return (
    <div className="flex shrink-0 items-stretch border-e px-1 py-px">
      <MenuTool keepFocus label={label} className="h-auto min-w-14 flex-col gap-1 px-2"
        trigger={<><Icon className="size-4" aria-hidden /><span className="max-w-24 truncate text-[11px]">{label}</span><ChevronDown className="size-3" aria-hidden /></>}>
        {rows}
      </MenuTool>
    </div>
  );
  return (
    <div role="group" aria-label={label} className={cn('shrink-0 border-e px-1.5', className)}>
      {rows}
      <p className="h-[18px] truncate text-center text-[11px] leading-[18px] text-muted-foreground" aria-hidden>{label}</p>
    </div>
  );
}

/** A tool of the ribbon: its icon, and its name beside it unless `text` is null or a shorter one. `hint` says in its tooltip where it acts, or its keys. */
export function RibbonTool({ icon: Icon, label, text = label, hint, flip, danger, onClick, disabled, pressed, keepFocus = true }: {
  icon: LucideIcon; label: string; text?: string | null; hint?: string;
  /** Its icon points along the line: turned round where the interface reads right to left. */
  flip?: boolean;
  danger?: boolean; onClick?: () => void; disabled?: boolean; pressed?: boolean; keepFocus?: boolean;
}) {
  return (
    <Tool keepFocus={keepFocus} label={hint ? `${label} — ${hint}` : label} disabled={disabled} pressed={pressed} onClick={onClick} className={cn(danger && 'text-destructive')}>
      <Icon className={cn('size-4 shrink-0', flip && 'rtl:-scale-x-100')} aria-hidden />
      {text && <span className="max-w-44 truncate text-xs">{text}</span>}
    </Tool>
  );
}
