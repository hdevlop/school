'use client';

import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { CaseSensitive, ChevronDown, ChevronUp, Replace, WholeWord, X } from 'lucide-react';
import { cn, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { findInPaper, matchContext, matchFrom, replaceInPaper, type FindAnchor, type FindMatch, type FindOptions, type FindPlace, type FindScope } from '../config/paperFind';
import { shortcutKey } from '../config/shortcutKey';
import { clearFound, FIND_CSS, paintFound, roomAbove, showFound } from './findHighlight';
import { Tool } from './paperTools';

/** What a paper's bars need to open the search: the words alone, or the words and what replaces them. */
export type PaperFindBar = { open: (replace: boolean) => void; replace: boolean; node: ReactNode };

/** What was last looked for, kept while the paper is open: F3 goes on with it once the bar is closed, in the pupils' copy. */
type Asked = Required<FindOptions> & { query: string; inserted: string; scope: FindScope };

type Options = {
  paper: ExamPaper;
  /** The paper as written now: what a click replaces in. */
  latest: () => ExamPaper;
  /** One change, taken back by one undo. */
  change: (next: ExamPaper) => void;
  /** Reading only: nothing is replaced. */
  readOnly: boolean;
  pages: RefObject<HTMLElement | null>;
  showKey: boolean;
  onShowKey: (show: boolean) => void;
  /** Where the teacher is on the paper, for the search to go on from there. */
  from: () => FindAnchor | null;
  /** The bar closed: the words found are selected where they are typed. */
  onLeave: (match: FindMatch) => void;
  onUndo: () => void;
  /** Everything replaced at once, said with its undo. */
  onReplaced: (message: string) => void;
};

/** The words selected in a text of the paper, when they are a few on one line. */
function selectedWords(pages: HTMLElement | null) {
  const field = document.activeElement;
  const selection = window.getSelection();
  const text = field instanceof HTMLTextAreaElement && pages?.contains(field) ? field.value.slice(field.selectionStart, field.selectionEnd)
    : selection?.anchorNode && pages?.contains(selection.anchorNode) ? selection.toString() : '';
  return text.trim() && text.length <= 100 && !/[\r\n]/u.test(text) ? text : '';
}

/**
 * Rechercher and Remplacer on a paper, as Word's: Ctrl+F, Ctrl+H and F3, and
 * the same from the bars. `onKey` tells whether a key was one of these;
 * `bar` is what the paper's panel shows, floating over the sheets.
 */
export function usePaperFind(options: Options) {
  const [open, setOpen] = useState<{ replace: boolean; times: number; from: FindAnchor | null } | null>(null);
  const [asked, setAsked] = useState<Asked>({ query: '', inserted: '', scope: 'copy', matchCase: false, wholeWord: false });
  const stepRef = useRef<((by: 1 | -1) => void) | null>(null);
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });

  const start = useCallback((replace: boolean) => {
    const { pages, from, readOnly } = latest.current;
    const words = selectedWords(pages.current);
    if (words) setAsked((current) => ({ ...current, query: words }));
    // Asked for again from the bar itself, the search goes on where it is.
    const anchor = document.activeElement?.closest('[data-paper-find]') ? null : from();
    setOpen((current) => ({ replace: replace && !readOnly, times: (current?.times ?? 0) + 1, from: anchor }));
  }, []);

  const onKey = useCallback((event: KeyboardEvent): boolean => {
    const key = shortcutKey(event);
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (key === 'f' || (key === 'h' && !latest.current.readOnly))) {
      event.preventDefault();
      start(key === 'h');
      return true;
    }
    if (key === 'f3' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      if (stepRef.current) stepRef.current(event.shiftKey ? -1 : 1);
      else start(false);
      return true;
    }
    return false;
  }, [start]);

  const bar: PaperFindBar = {
    open: start,
    replace: !options.readOnly,
    node: open && <FindBar {...options} opened={open} asked={asked} onAsked={setAsked} stepRef={stepRef} onMode={(replace) => setOpen({ ...open, replace })} onClose={() => { setOpen(null); setAsked((current) => ({ ...current, scope: 'copy' })); }} />,
  };
  return { bar, onKey };
}

/** Where a match is, in words: « Question 3 · consigne ». */
function usePlaceName() {
  const { t } = useTranslation();
  return (place: FindPlace) => {
    switch (place.kind) {
      case 'writing': return t('examPaper.find.place.writing');
      case 'grid': return t('examPaper.find.place.grid', { row: place.row + 1, column: place.column + 1 });
      case 'text': return t('examPaper.spelling.place.text.body');
      case 'part': return t('examPaper.spelling.place.part', { number: place.index + 1 });
      case 'question': return t('examPaper.spelling.place.question', { number: place.number, field: t(`examPaper.spelling.place.field.${place.field}`) });
    }
  };
}

const BOX = 'h-9 min-w-0 rounded-md border bg-background focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-primary sm:h-8';
const INPUT = 'h-full w-full min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none sm:text-sm';

function FindBar({ paper, latest, change, readOnly, pages, showKey, onShowKey, onLeave, onUndo, onReplaced, opened, asked, onAsked, stepRef, onMode, onClose }: Options & {
  opened: { replace: boolean; times: number; from: FindAnchor | null };
  asked: Asked; onAsked: (asked: Asked) => void;
  stepRef: RefObject<((by: 1 | -1) => void) | null>;
  onMode: (replace: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const placeName = usePlaceName();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { query, inserted, scope, matchCase, wholeWord } = asked;
  const [anchor, setAnchor] = useState<FindAnchor | null>(opened.from);
  const [said, setSaid] = useState('');
  // Typed words change the count a moment later on a long paper, never the typing.
  const search = useDeferredValue(useMemo(() => ({ query, options: { matchCase, wholeWord } }), [query, matchCase, wholeWord]));
  const shown = useDeferredValue(paper);
  const found = useMemo(() => ({ copy: findInPaper(shown, search.query, 'copy', search.options), key: findInPaper(shown, search.query, 'key', search.options) }), [shown, search]);
  const { matches } = found[scope];
  const at = matchFrom(found[scope], anchor);
  const current = matches[at] as FindMatch | undefined;

  // Opened, or asked for again: the words ready to be typed over, the search going on from where the teacher is.
  const times = useRef(0);
  useLayoutEffect(() => {
    if (times.current === opened.times) return;
    times.current = opened.times;
    if (opened.from) setAnchor(opened.from);
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [opened]);

  useLayoutEffect(() => (pages.current && box.current ? roomAbove(pages.current, box.current) : undefined), [pages, opened.replace]);

  // Brought into view when the search moves, never when the paper changes under it.
  const wanted = useRef(true);

  // The key is shown on the paper while it is searched, then as it was.
  const keyBefore = useRef<boolean | null>(null);
  const showKeyRef = useRef(onShowKey);
  useEffect(() => { showKeyRef.current = onShowKey; });
  const searchIn = (next: FindScope) => {
    if (next === scope) return;
    onAsked({ ...asked, scope: next });
    setSaid('');
    wanted.current = true;
  };
  useEffect(() => {
    if (scope !== 'key') return;
    keyBefore.current = showKey;
    showKeyRef.current(true);
    return () => { if (keyBefore.current === false) showKeyRef.current(false); };
    // As it was when the search turned to it, not at every change of it since.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  // Coloured once the sheets are laid out, and again whenever they change under it.
  const moved = current ? `${current.key}:${current.start}:${search.query}` : '';
  useEffect(() => { wanted.current = true; }, [moved]);
  useEffect(() => {
    const root = pages.current;
    if (!root) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const place = paintFound(root, matches, at, search, scope === 'key');
      if (place && wanted.current) { wanted.current = false; showFound(root, place, box.current); }
    };
    const soon = () => { frame ||= requestAnimationFrame(paint); };
    soon();
    const observer = new MutationObserver(soon);
    observer.observe(root, { childList: true, characterData: true, subtree: true });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [pages, matches, at, search, scope]);
  useEffect(() => { const root = pages.current; return () => clearFound(root); }, [pages]);

  // A replacement is read on the paper as it is at the click, whatever is still being drawn.
  const now = () => {
    const result = findInPaper(latest(), query, scope, { matchCase, wholeWord });
    return { result, index: matchFrom(result, anchor) };
  };
  const go = (by: 1 | -1) => {
    const { result, index } = now();
    if (index < 0) return;
    const count = result.matches.length;
    const next = result.matches[(index + by + count) % count];
    setAnchor({ key: next.key, start: next.start });
    wanted.current = true;
    setSaid('');
  };
  useEffect(() => { stepRef.current = go; return () => { stepRef.current = null; }; });

  // The paper as each replacement left it. While it is still so, Ctrl+Z in a field takes the last one back, then the
  // one before; once something else is typed, in the field or on the paper, it is theirs again.
  const replaced = useRef<ExamPaper[]>([]);
  const replaceWith = (next: ExamPaper) => {
    if (replaced.current.at(-1) !== latest()) replaced.current = [];
    change(next);
    replaced.current.push(latest());
  };
  const left = (skipped: number) => (skipped ? ` · ${t('examPaper.find.skipped', { count: skipped })}` : '');
  const replaceOne = () => {
    const { result, index } = now();
    const match = result.matches[index];
    if (!match) return;
    const before = latest();
    const done = replaceInPaper(before, [match], inserted, scope);
    if (done.paper !== before) replaceWith(done.paper);
    // On to the next one, past the new words even when they hold the old ones; a refused one is passed over.
    setAnchor({ key: match.key, start: done.replaced ? match.start + inserted.length : match.end });
    wanted.current = true;
    setSaid(done.replaced ? '' : t('examPaper.find.skipped', { count: 1 }));
  };
  const replaceAll = () => {
    const { result } = now();
    if (!result.matches.length) return;
    const before = latest();
    const done = replaceInPaper(before, result.matches, inserted, scope);
    if (done.paper !== before) replaceWith(done.paper);
    const message = t('examPaper.find.replaced', { count: done.replaced }) + left(done.skipped);
    setSaid(message);
    if (done.paper !== before) onReplaced(message);
  };

  const close = () => {
    const { result, index } = now();
    onClose();
    // With a keyboard, the words found are selected to type over; a finger would only bring its keyboard back up.
    if (result.matches[index] && window.matchMedia('(pointer:fine)').matches) onLeave(result.matches[index]);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.shiftKey && shortcutKey(event) === 'z' && replaced.current.length && replaced.current.at(-1) === latest()) {
      event.preventDefault();
      event.stopPropagation();
      replaced.current.pop();
      setSaid('');
      onUndo();
    }
  };
  const set = (patch: Partial<Asked>) => { replaced.current = []; setSaid(''); onAsked({ ...asked, ...patch }); };

  const context = current && matchContext(current);
  const scopes = (['copy', 'key'] as const).map((value) => (
    <button key={value} type="button" role="radio" aria-checked={scope === value} onClick={() => searchIn(value)}
      className="h-8 min-w-0 flex-1 truncate rounded px-2 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm sm:h-6">
      {t(`examPaper.find.scope.${value}`)}{query && <span className="tabular-nums"> · {found[value].matches.length}</span>}
    </button>
  ));

  return (
    <div ref={box} role="search" aria-label={t(opened.replace ? 'examPaper.find.replaceTitle' : 'examPaper.find.title')} data-keep-panel="" data-paper-find="" onKeyDown={onKeyDown}
      className="grid gap-1.5 rounded-lg border bg-card p-2 shadow-lg">
      <style>{FIND_CSS}</style>
      <div className="flex items-center gap-1">
        {/* The count is beside the words, whichever way they read. */}
        <div className={cn(BOX, 'flex flex-1 items-center', query && !matches.length && 'border-destructive/60')}>
          <input ref={input} type="text" dir="auto" value={query} maxLength={200} spellCheck={false} autoComplete="off" enterKeyHint="search"
            aria-label={t('examPaper.find.title')} aria-describedby={`${id}-where`} placeholder={t('examPaper.find.title')}
            onChange={(event) => set({ query: event.target.value })}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); go(event.shiftKey ? -1 : 1); } }}
            className={INPUT} />
          {query && <span className="shrink-0 px-2.5 text-xs tabular-nums text-muted-foreground" dir="ltr" aria-hidden>{at + 1} / {matches.length}</span>}
        </div>
        <Tool label={t('examPaper.find.previous')} shortcut="Shift F3" disabled={!matches.length} onClick={() => go(-1)}><ChevronUp className="size-4" aria-hidden /></Tool>
        <Tool label={t('examPaper.find.next')} shortcut="F3" disabled={!matches.length} onClick={() => go(1)}><ChevronDown className="size-4" aria-hidden /></Tool>
        {!readOnly && <Tool label={t('examPaper.find.replaceTitle')} shortcut="Ctrl H" pressed={opened.replace} onClick={() => onMode(!opened.replace)}><Replace className="size-4" aria-hidden /></Tool>}
        <Tool label={t('examPaper.find.close')} onClick={close}><X className="size-4" aria-hidden /></Tool>
      </div>
      {opened.replace && (
        <div className="flex flex-wrap items-center gap-1">
          <div className={cn(BOX, 'flex flex-1 basis-32 items-center')}>
            <input type="text" dir="auto" value={inserted} maxLength={200} autoComplete="off" aria-label={t('examPaper.find.with')} placeholder={t('examPaper.find.with')}
              onChange={(event) => set({ inserted: event.target.value })}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); replaceOne(); } }}
              className={INPUT} />
          </div>
          <NButton type="button" size="sm" variant="outline" autoLoading={false} className="h-9 px-2.5 text-xs sm:h-8" disabled={!matches.length} onClick={replaceOne}>{t('examPaper.find.replace')}</NButton>
          <NButton type="button" size="sm" autoLoading={false} className="h-9 px-2.5 text-xs sm:h-8" disabled={!matches.length} onClick={replaceAll}>{t('examPaper.find.replaceAll')}</NButton>
        </div>
      )}
      <div className="flex items-center gap-1">
        <div role="radiogroup" aria-label={t('examPaper.find.scope.label')} className="flex min-w-0 flex-1 rounded-md bg-muted p-0.5">{scopes}</div>
        <Tool label={t('examPaper.find.matchCase')} pressed={matchCase} onClick={() => set({ matchCase: !matchCase })}><CaseSensitive className="size-4" aria-hidden /></Tool>
        <Tool label={t('examPaper.find.wholeWord')} pressed={wholeWord} onClick={() => set({ wholeWord: !wholeWord })}><WholeWord className="size-4" aria-hidden /></Tool>
      </div>
      <div id={`${id}-where`} role="status" className="min-h-8 px-0.5 text-xs leading-4 text-muted-foreground">
        {said && <p className="font-medium text-foreground">{said}</p>}
        {current && context ? (
          <>
            <p className="truncate"><span className="sr-only">{at + 1} / {matches.length} · </span>{placeName(current.place)}</p>
            <p dir="auto" className="truncate">{context.before}<b className="font-semibold text-foreground">{context.word}</b>{context.after}</p>
          </>
        ) : !said && <p>{t(query ? 'examPaper.find.none' : `examPaper.find.scope.${scope}Hint`)}</p>}
      </div>
    </div>
  );
}
