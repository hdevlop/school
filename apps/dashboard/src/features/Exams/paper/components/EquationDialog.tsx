'use client';

import { Fragment, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Sigma } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import {
  addBrackets, addStructure, addWords, equationProblem, eraseBefore, readEquation, typeWords, writeEquation,
  type EquationKind, type EquationPath, type EquationRow, type EquationStart, type EquationState, type EquationStructure,
} from '../config/equation';
import { shortcutKey } from '../config/shortcutKey';
import { Tool } from './paperTools';

/** What may be put in an equation, with how each is shown on its button. */
export const EQUATION_STRUCTURES = [
  ['fraction', 'fraction', undefined, <span key="f" className="inline-flex flex-col items-center text-[0.7rem] leading-none"><span className="border-b border-current px-0.5 pb-px">a</span><span className="px-0.5 pt-px">b</span></span>],
  ['power', 'power', undefined, <span key="p">x<sup>n</sup></span>],
  ['index', 'index', undefined, <span key="i">x<sub>n</sub></span>],
  ['root', 'root', '√', '√x'],
  ['cubeRoot', 'root', '∛', '∛x'],
] as const satisfies readonly (readonly [name: string, kind: EquationKind, sign: string | undefined, shown: ReactNode])[];

/** Signs a keyboard lacks. */
export const MATH_SIGNS = ['×', '÷', '−', '±', '=', '≠', '≈', '<', '>', '≤', '≥', '%', '°', 'π', '∠', '⊥', '∥', '∈'] as const;

const SLOT_NAMES = { fraction: ['num', 'den'], power: ['power'], index: ['index'], root: ['root'] } as const;

type Props = {
  /** The equation's notation, empty for a new one. */
  text: string;
  /** A structure to start with. */
  start?: EquationStart;
  onClose: () => void;
  onApply: (text: string) => void;
};

const keyOf = (path: EquationPath) => path.join('.');
const atEnd = (row: EquationRow): EquationState => ({ row, at: { path: [row.length - 1], start: (row.at(-1) as string).length, end: (row.at(-1) as string).length } });

/**
 * An equation written as it prints: each number, term and exponent in a box
 * of its own, under its bar, raised, lowered or under its root. The keyboard
 * makes them too: « / », « ^ » and « _ », the arrows and Tab going from one to
 * the next. It is always written from left to right, whatever the paper's
 * language. Nothing changes on the paper until it is put there.
 */
export function EquationDialog({ text, start, onClose, onApply }: Props) {
  const { t } = useTranslation();
  const [states, setStates] = useState<{ past: EquationState[]; now: EquationState; next: EquationState[] }>(() => {
    const read = atEnd(readEquation(text));
    return { past: [], now: start ? addStructure(read, start.kind, start.sign) : read, next: [] };
  });
  const { row, at } = states.now;
  const board = useRef<HTMLDivElement>(null);
  const problem = equationProblem(row);

  const move = (now: EquationState) => setStates((states) => ({ ...states, now }));
  const change = (now: EquationState) => setStates((states) => (now.row === states.now.row ? { ...states, now } : { past: [...states.past.slice(-99), states.now], now, next: [] }));
  const undo = () => setStates((states) => (states.past.length ? { past: states.past.slice(0, -1), now: states.past.at(-1)!, next: [states.now, ...states.next] } : states));
  const redo = () => setStates((states) => (states.next.length ? { past: [...states.past, states.now], now: states.next[0], next: states.next.slice(1) } : states));

  const selected = (field: HTMLInputElement) => ({ path: field.dataset.words!.split('.').map(Number), start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 });

  // A place read from a box is where its caret already is: put back there, it would undo what the browser is selecting.
  const read = useRef<EquationState['at'] | null>(null);
  const follow = (field: HTMLInputElement) => {
    const place = selected(field);
    if (keyOf(place.path) === keyOf(at.path) && place.start === at.start && place.end === at.end) return;
    read.current = place;
    move({ row, at: place });
  };
  useLayoutEffect(() => {
    if (read.current === at) return;
    const field = board.current?.querySelector<HTMLInputElement>(`[data-words="${keyOf(at.path)}"]`);
    if (!field) return;
    if (document.activeElement !== field) field.focus();
    if (field.selectionStart !== at.start || field.selectionEnd !== at.end) field.setSelectionRange(at.start, at.end);
  }, [at, row]);

  /** The box the arrows go to: the one before or after in the order they are written. */
  const step = (field: HTMLInputElement, by: 1 | -1) => {
    const fields = [...board.current!.querySelectorAll<HTMLInputElement>('input')];
    const next = fields[fields.indexOf(field) + by];
    if (!next) return false;
    const caret = by > 0 ? 0 : next.value.length;
    move({ row, at: { ...selected(next), start: caret, end: caret } });
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const field = event.currentTarget;
    const place = selected(field);
    const bare = place.start === place.end;
    const key = shortcutKey(event);
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo(); else undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Backspace' && bare && place.start === 0) {
      const next = eraseBefore({ row, at: place });
      if (next) { event.preventDefault(); change(next); }
    } else if (event.key === 'ArrowLeft' && !event.shiftKey && bare && place.start === 0) {
      if (step(field, -1)) event.preventDefault();
    } else if (event.key === 'ArrowRight' && !event.shiftKey && bare && place.end === field.value.length) {
      if (step(field, 1)) event.preventDefault();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      // A fraction's other term, from any depth inside this one.
      const to = event.key === 'ArrowDown' ? 1 : 0;
      for (let depth = place.path.length - 2; depth > 0; depth -= 2) {
        const path = place.path.slice(0, depth);
        const owner = structureAt(row, path);
        if (owner?.kind !== 'fraction' || place.path[depth] === to) continue;
        event.preventDefault();
        const last = owner.slots[to].length - 1;
        const end = (owner.slots[to][last] as string).length;
        move({ row, at: { path: [...path, to, last], start: end, end } });
        return;
      }
    }
  };

  const words = (value: string, path: EquationPath, label: string, alone: boolean) => (
    <span className={cn('inline-grid max-w-full items-center', value ? '' : alone ? 'min-w-[0.9em]' : 'min-w-[0.35em] pointer-coarse:min-w-[0.6em]')}>
      <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-pre px-px">{value || ' '}</span>
      <input data-words={keyOf(path)} aria-label={label} value={value} size={1} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        className="col-start-1 row-start-1 w-0 min-w-full rounded-sm border-0 bg-transparent p-0 px-px font-[inherit] text-[length:inherit] leading-[inherit] outline-none focus:bg-primary/10"
        onFocus={(event) => follow(event.currentTarget)}
        onSelect={(event) => { if (document.activeElement === event.currentTarget) follow(event.currentTarget); }}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          event.preventDefault();
          change(addWords({ row, at: selected(event.currentTarget) }, event.clipboardData.getData('text/plain').replace(/\s+/gu, ' ')));
        }}
        onChange={(event) => change(typeWords({ row, at: { ...at, path } }, event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length))} />
    </span>
  );

  const drawRow = (items: EquationRow, path: EquationPath, label: string): ReactNode => items.map((item, index) => (
    <Fragment key={index}>{typeof item === 'string' ? words(item, [...path, index], label, items.length === 1) : drawStructure(item, [...path, index])}</Fragment>
  ));
  const box = (item: EquationStructure, path: EquationPath, slot: number, className?: string) => (
    <span className={cn('inline-flex items-center justify-center rounded-sm', item.slots[slot].length === 1 && !item.slots[slot][0] && 'outline-1 outline-dashed outline-muted-foreground/60', className)}>
      {drawRow(item.slots[slot], [...path, slot], t(`examPaper.math.slots.${SLOT_NAMES[item.kind][slot as 0]}`))}
    </span>
  );
  const drawStructure = (item: EquationStructure, path: EquationPath): ReactNode => {
    switch (item.kind) {
      case 'fraction': return (
        <span className="mx-0.5 inline-flex flex-col items-stretch text-[0.85em] leading-tight">
          {box(item, path, 0, 'border-b border-foreground px-1 pb-0.5')}
          {box(item, path, 1, 'px-1 pt-0.5')}
        </span>
      );
      case 'power': return <span className="relative -top-[0.55em] inline-flex text-[0.7em]">{box(item, path, 0)}</span>;
      case 'index': return <span className="relative top-[0.45em] inline-flex text-[0.7em]">{box(item, path, 0)}</span>;
      case 'root': return (
        <span className="mx-0.5 inline-flex items-stretch">
          {/* The sign as tall as what is under it; its 3 or 4 in its corner. */}
          <span aria-hidden className="relative flex w-[0.6em] items-stretch">
            {item.sign !== '√' && <span className="absolute start-0 top-0 text-[0.45em] leading-none">{item.sign === '∛' ? 3 : 4}</span>}
            <svg viewBox="0 0 10 20" preserveAspectRatio="none" className="h-full w-full overflow-visible" fill="none" stroke="currentColor">
              <path d="M0 13 L2.5 11.5 L6 20 L10 0" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
          </span>
          {box(item, path, 0, 'rounded-none border-t border-foreground px-0.5 pt-0.5')}
        </span>
      );
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-4 overflow-hidden rounded-xl p-4 sm:p-6"
        onOpenAutoFocus={(event) => { event.preventDefault(); board.current?.querySelector<HTMLInputElement>(`[data-words="${keyOf(at.path)}"]`)?.focus(); }}
        // The caret goes back to the paper: the editor puts it there, not the dialog.
        onCloseAutoFocus={(event) => event.preventDefault()}>
        <form className="flex min-h-0 flex-col gap-4" onSubmit={(event) => { event.preventDefault(); if (!problem) onApply(writeEquation(row).trim()); }}>
          <DialogHeader className="flex-row items-center gap-3 text-start">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Sigma className="size-5" /></span>
            <div className="grid gap-1">
              <DialogTitle>{t(text ? 'examPaper.math.equationEdit' : 'examPaper.math.equationInsert')}</DialogTitle>
              <DialogDescription>{t('examPaper.math.equationLead')}</DialogDescription>
            </div>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto">
            <div role="group" aria-label={t('examPaper.math.structures')} className="grid gap-0.5 rounded-t-lg border border-b-0 bg-muted/40 p-1">
              <div className="flex flex-wrap items-center gap-0.5">
                {EQUATION_STRUCTURES.map(([name, kind, sign, shown]) => (
                  <Tool key={name} keepFocus label={t(`examPaper.math.${name}`)} className="h-9 min-w-10 font-serif text-foreground" onClick={() => change(addStructure(states.now, kind, sign))}>
                    <span dir="ltr">{shown}</span>
                  </Tool>
                ))}
                <Tool keepFocus label={t('examPaper.math.brackets')} className="h-9 min-w-10 font-serif text-foreground" onClick={() => change(addBrackets(states.now))}><span dir="ltr">( )</span></Tool>
              </div>
              <div dir="ltr" className="grid grid-cols-9 gap-0.5 border-t pt-0.5">
                {MATH_SIGNS.map((sign) => (
                  <Tool key={sign} keepFocus label={t('examPaper.math.insert', { symbol: sign })} className="h-8" onClick={() => change(addWords(states.now, sign))}>{sign}</Tool>
                ))}
              </div>
            </div>
            {/* Wider than the dialog, it scrolls; a click beside the boxes writes at the end. */}
            <div ref={board} dir="ltr" role="group" aria-label={t('examPaper.math.equation')} data-equation=""
              className="flex min-h-28 cursor-text items-center overflow-x-auto rounded-b-lg border bg-background px-4 py-5 text-2xl focus-within:border-primary"
              // The paper's own letters and digits.
              style={{ fontFamily: "'Times New Roman', Times, serif" }}
              onMouseDown={(event) => {
                if (event.target instanceof HTMLInputElement) return;
                event.preventDefault();
                if (event.target === event.currentTarget) move(atEnd(row));
              }}>
              <span className="inline-flex shrink-0 items-center">{drawRow(row, [], t('examPaper.math.equation'))}</span>
            </div>
          </div>
          <p className={cn('text-xs', problem === 'unclear' ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">
            {t(problem === 'unclear' ? 'examPaper.math.unclear' : problem === 'empty' && row.length > 1 ? 'examPaper.math.emptyBoxes' : 'examPaper.math.equationKeys')}
          </p>
          <DialogFooter className="gap-2">
            <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.grid.cancel')}</NButton>
            <NButton type="submit" autoLoading={false} disabled={Boolean(problem)}>{t(text ? 'examPaper.math.change' : 'examPaper.math.put')}</NButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The structure at `path`, the one a box belongs to. */
function structureAt(row: EquationRow, path: EquationPath): EquationStructure | undefined {
  const item = row[path[0]];
  if (typeof item !== 'object') return undefined;
  return path.length < 3 ? item : structureAt(item.slots[path[1]], path.slice(2));
}
