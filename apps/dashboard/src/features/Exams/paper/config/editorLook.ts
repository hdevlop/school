import type { CSSProperties } from 'react';
import { cn } from 'najm-kit';

/** The app's own colours for the editor's tools, in either theme; the sheet stays white. */
export const EDITOR_COLORS = {
  '--ne-accent': 'var(--primary)', '--ne-surface': 'var(--card)', '--ne-text': 'var(--foreground)', '--ne-border': 'var(--border)', '--ne-muted': 'var(--muted-foreground)', '--ne-field': 'var(--background)',
  '--ne-desk': 'color-mix(in srgb, var(--muted) 94%, var(--foreground))',
} as CSSProperties;
/**
 * The ribbon's words a little smaller and its style tiles narrower, so that
 * more groups of Accueil stay open before any folds; the title gives way at its
 * end, never on both sides.
 */
export const EDITOR_FIT = cn(
  '[&_.ne-ribbon]:text-[13px] [&_.ne-tiles_button]:min-w-15! [&_.ne-tiles_button]:px-1.5! [&_.ne-group]:px-1.5!',
  '[&_.ne-title>*]:min-w-0! [&_.ne-title>*]:shrink! [&_.ne-title>*]:px-0!',
  // Each tab as tall as Home: the paper does not move as the tab follows what is chosen.
  '[&_.ne-ribbon:not([data-compact])_.ne-panel]:min-h-[83px]',
  // Keep the details button reachable when the tabs and header actions share a tablet's width.
  '[&_.ne-ribbon:not([data-compact])_.ne-title]:min-w-24! max-lg:[&_.ne-strip_[role=tab]]:px-1.5!',
  'max-lg:[&_.ne-panel_.ne-group]:px-0.5! max-lg:[&_.ne-group[data-folded]>button]:px-0.5!',
);

/** On a laptop with the menu open, narrower than this: the tabs stand closer, so that the chosen question's own is read whole. */
export const EDITOR_NARROW_PX = 1360;
export const EDITOR_NARROW = '[&_.ne-strip_[role=tab]]:px-1.5!';

// Najm keeps the ribbon mounted in Focus. Leave its exit button in a small
// margin above the paper so neither it nor the tools button covers the text.
export const EDITOR_FOCUS = cn(
  'fixed inset-0 z-40 h-dvh rounded-none border-0',
  '[&_.najm-editor[data-focus]]:pt-11 [&_.ne-leave-focus]:absolute! [&_.ne-leave-focus]:end-2 [&_.ne-leave-focus]:top-1.5! [&_.ne-leave-focus]:m-0!',
  'max-sm:[&_.ne-leave-focus_kbd]:hidden',
);
// The phone ribbon uses display:contents to put its editing tools below the sheet.
export const FOCUS_TOOLS = '[&_.najm-editor[data-focus]>.ne-ribbon]:block! [&_.najm-editor[data-focus]>.ne-ribbon[data-compact]]:contents!';
export const FOCUS_SHEET = '[&_.ne-ruler]:hidden! [&_.ne-vruler]:hidden!';
