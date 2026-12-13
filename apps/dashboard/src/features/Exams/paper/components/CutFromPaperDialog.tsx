'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Scissors } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, cn } from 'najm-kit';
import type { ExamPaperImage } from '@sms/contracts';
import { cutDrawn, cutPlace, hasImportPages, onImportPages, openImportPages, pageView, type Box, type ImportPages } from '../config/paperImportPictures';
import { usePartTranslation } from './partLanguage';

/** Whether this tab holds the pages of the paper imported last, to cut a picture from. */
export const useImportPages = () => useSyncExternalStore(onImportPages, hasImportPages, () => false);

type Page = Awaited<ReturnType<ImportPages['page']>>;
type Props = {
  open: boolean;
  /** The picture cut before, to open on its page and box. */
  from?: string;
  onClose: () => void;
  onCut: (image: ExamPaperImage) => void;
};

/** Where a new box starts, in per cent of the page. */
const START: Box = { left: 30, top: 30, right: 70, bottom: 55 };
/** A box narrower or lower than this, in per cent, was a click: the box stays as it was. */
const SMALLEST = 2;
const CORNERS = { nw: ['right', 'bottom'], ne: ['left', 'bottom'], sw: ['right', 'top'], se: ['left', 'top'] } as const;
type Corner = keyof typeof CORNERS;
/** A box being drawn from a fixed corner, or moved from where it was taken. */
type Drag = { mode: 'draw' | 'move'; x: number; y: number; start: Box };

const clamp = (value: number) => Math.min(100, Math.max(0, value));
const between = (x1: number, y1: number, x2: number, y2: number): Box =>
  ({ left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) });

/**
 * A page of the paper imported last, with the box of the picture to cut out
 * of it: dragged across the page to draw it, moved by its middle, resized by
 * a corner. The cut is trimmed of its blank edges and replaces the picture.
 * The pages never leave the browser.
 */
export function CutFromPaperDialog({ open, from, onClose, onCut }: Props) {
  const { t, words } = usePartTranslation();
  const [pages, setPages] = useState<ImportPages | null>(null);
  const [number, setNumber] = useState(1);
  const [view, setView] = useState<string | null>(null);
  const [box, setBox] = useState<Box>(START);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'cutting' | 'empty'>('loading');
  const drawn = useRef(new Map<number, Page>());
  const frame = useRef<HTMLDivElement>(null);
  const outline = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  // Open the pages with the dialog, on the page and box of the picture cut before; close them with it.
  useEffect(() => {
    if (!open) return;
    const place = cutPlace(from);
    setNumber(place?.page ?? 1);
    setBox(place ? { left: place.left, top: place.top, right: place.right, bottom: place.bottom } : START);
    setState('loading');
    let opened: ImportPages | null = null;
    let gone = false;
    const cache = drawn.current;
    openImportPages().then((made) => {
      opened = made;
      if (gone) { void made?.close(); return; }
      if (made) setPages(made); else setState('failed');
    }, () => { if (!gone) setState('failed'); });
    return () => {
      gone = true;
      cache.clear();
      setPages(null);
      void opened?.close();
    };
  }, [open, from]);

  // The page shown, drawn once and kept for the cut.
  useEffect(() => {
    if (!pages) return;
    let url: string | null = null;
    let gone = false;
    setView(null);
    setState('loading');
    (async () => {
      const page = drawn.current.get(number) ?? await pages.page(number);
      drawn.current.set(number, page);
      url = await pageView(page);
      if (gone) { URL.revokeObjectURL(url); return; }
      setView(url);
      setState('ready');
    })().catch(() => { if (!gone) setState('failed'); });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pages, number]);

  const at = (event: { clientX: number; clientY: number }) => {
    const place = frame.current!.getBoundingClientRect();
    return { x: clamp(((event.clientX - place.left) / Math.max(1, place.width)) * 100), y: clamp(((event.clientY - place.top) / Math.max(1, place.height)) * 100) };
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (state !== 'ready' && state !== 'empty') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = at(event);
    const handle = (event.target as HTMLElement).dataset.handle;
    if (handle === 'move') {
      drag.current = { mode: 'move', x: point.x, y: point.y, start: box };
    } else if (handle && handle in CORNERS) {
      const [x, y] = CORNERS[handle as Corner];
      drag.current = { mode: 'draw', x: box[x], y: box[y], start: box };
    } else {
      drag.current = { mode: 'draw', x: point.x, y: point.y, start: box };
      setBox(between(point.x, point.y, point.x, point.y));
    }
    setState('ready');
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const now = drag.current;
    if (!now) return;
    const point = at(event);
    if (now.mode === 'draw') { setBox(between(now.x, now.y, point.x, point.y)); return; }
    const dx = Math.min(100 - now.start.right, Math.max(-now.start.left, point.x - now.x));
    const dy = Math.min(100 - now.start.bottom, Math.max(-now.start.top, point.y - now.y));
    setBox({ left: now.start.left + dx, right: now.start.right + dx, top: now.start.top + dy, bottom: now.start.bottom + dy });
  };
  const end = () => {
    const now = drag.current;
    drag.current = null;
    if (now && (box.right - box.left < SMALLEST || box.bottom - box.top < SMALLEST)) setBox(now.start);
  };
  const nudge = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 5 : 0.5;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!by) return;
    event.preventDefault();
    setBox((now) => {
      const dx = Math.min(100 - now.right, Math.max(-now.left, by[0]));
      const dy = Math.min(100 - now.bottom, Math.max(-now.top, by[1]));
      return { left: now.left + dx, right: now.right + dx, top: now.top + dy, bottom: now.bottom + dy };
    });
  };

  const cutOut = async () => {
    if (!pages) return;
    setState('cutting');
    try {
      const page = drawn.current.get(number) ?? await pages.page(number);
      const image = await cutDrawn(page, { page: number, ...box });
      if (!image) { setState('empty'); return; }
      onCut(image);
      onClose();
    } catch {
      setState('failed');
    }
  };

  const count = pages?.count ?? 0;
  const busy = state === 'loading' || state === 'cutting';
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && state !== 'cutting') onClose(); }}>
      <DialogContent {...words} className="max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-3xl gap-4 overflow-y-auto rounded-xl p-5 sm:p-6">
        <DialogHeader className="text-start">
          <DialogTitle>{t('examPaper.question.cutTitle')}</DialogTitle>
          <DialogDescription>{t('examPaper.question.cutDescription')}</DialogDescription>
        </DialogHeader>

        {count > 1 && (
          <div className="flex items-center justify-center gap-2 text-sm" dir="ltr">
            <button type="button" aria-label={t('examPaper.question.cutPrevious')} disabled={busy || number <= 1} onClick={() => setNumber((now) => now - 1)}
              className="flex size-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="min-w-28 text-center tabular-nums" {...words}>{t('examPaper.question.cutPage', { number, count })}</span>
            <button type="button" aria-label={t('examPaper.question.cutNext')} disabled={busy || number >= count} onClick={() => setNumber((now) => now + 1)}
              className="flex size-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40">
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        )}

        <div className="flex max-h-[68dvh] justify-center overflow-auto rounded-lg border bg-muted/40 p-2">
          {view ? (
            <div ref={frame} dir="ltr" role="presentation" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
              className="relative h-fit w-full max-w-2xl cursor-crosshair touch-none select-none">
              {/* Once the page has its height, it scrolls to the box, which may lie below the part in view. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={view} alt="" draggable={false} className="block w-full bg-white"
                onLoad={() => outline.current?.scrollIntoView({ block: 'center', inline: 'nearest' })} />
              <div ref={outline} data-handle="move" role="group" tabIndex={0} aria-label={t('examPaper.question.cutBox')} onKeyDown={nudge}
                style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.right - box.left}%`, height: `${box.bottom - box.top}%` }}
                className="absolute cursor-move border-2 border-primary bg-primary/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] outline-none focus-visible:ring-2 focus-visible:ring-primary/60">
                {(Object.keys(CORNERS) as Corner[]).map((corner) => (
                  <span key={corner} data-handle={corner} aria-hidden
                    className={cn('absolute size-3.5 rounded-full border-2 border-primary bg-background',
                      corner[0] === 'n' ? '-top-2' : '-bottom-2', corner[1] === 'w' ? '-left-2' : '-right-2',
                      corner === 'nw' || corner === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize')} />
                ))}
              </div>
            </div>
          ) : (
            <div className="flex min-h-64 w-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              {state === 'failed' ? t('examPaper.question.cutFailed') : <><Loader2 className="size-6 animate-spin" aria-hidden />{t('examPaper.question.cutLoading')}</>}
            </div>
          )}
        </div>

        {state === 'empty' && <p className="text-xs font-medium text-destructive">{t('examPaper.question.cutEmpty')}</p>}
        {state === 'failed' && view && <p className="text-xs font-medium text-destructive">{t('examPaper.question.cutFailed')}</p>}

        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={onClose} disabled={state === 'cutting'}>{t('examPaper.paste.cancel')}</NButton>
          <NButton type="button" autoLoading={false} loading={state === 'cutting'} disabled={!view || busy} onClick={() => void cutOut()}>
            {state !== 'cutting' && <Scissors className="size-4" aria-hidden />}{t('examPaper.question.cutDo')}
          </NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
