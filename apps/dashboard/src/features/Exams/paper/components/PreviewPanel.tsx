'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronDown, FileCheck2, FileText, Info, Keyboard, Minus, Plus, Printer, Redo2, Save, Settings, SpellCheck2, Undo2 } from 'lucide-react';
import {
  Checkbox, cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, NajmScroll, NButton, SimpleTooltip,
  useMediaQuery,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { paperKeyCount } from '../config/examPaperModel';
import { PaperPreview } from './PaperPreview';
import { FloatingTools, type PaperEdit } from './PaperEditing';

const ZOOM = { min: 0.3, max: 2, step: 0.1 } as const;
/** The paper's width at 100 %: an A4 page, 210 mm. */
const PAPER_WIDTH_PX = 794;
/** The paper's zoom when the builder opens; a writer's narrower panel starts at what fits the page and its margins. */
const DEFAULT_ZOOM = 0.7;
/** On a phone, where the page shows whole at about half its size. */
const PHONE_ZOOM = 0.5;
const clampZoom = (value: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(value * 100) / 100));
/** Room beside the sheets, each side: a writer's question tools stand in it, beside the open question. */
const GUTTER_PX = { read: 16, edit: 40 } as const;

/** What a print gives: the paper as shown, the pupils' paper, or its answer key. */
export type PrintKind = 'shown' | 'pupil' | 'key';

type Props = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  activeQuestionId: string | null;
  showKey: boolean;
  onShowKeyChange: (show: boolean) => void;
  onSelectQuestion: (questionId: string) => void;
  onPrint: (kind: PrintKind) => void;
  paperRef: RefObject<HTMLDivElement | null>;
  logo?: string | null;
  ministry?: string | null;
  /** Hidden below 1180 px while the editor is shown. */
  visible: boolean;
  onShortcuts: () => void;
  /**
   * What only a writer may do from the bar: undo, redo, save, check the spelling (when
   * the server can) and paste from Word. Absent when reading only.
   */
  edit?: {
    canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void; onSave: () => void;
    onSpellcheck?: () => void;
    /** The texts typed on the paper itself. */
    onPaper: PaperEdit;
    /** The open question's tools, held over it on the paper; null with no question open. */
    tools: ReactNode;
  };
};

/**
 * An icon button on the bar: white on its primary colour, light grey on its dark card. On a
 * phone's bottom bar (`dock`) it is a full-size touch target in the card's own colours.
 */
function BarButton({ label, shortcut, disabled, onClick, dock = false, children }: {
  label: string; shortcut?: string; disabled?: boolean; onClick?: () => void; dock?: boolean; children: ReactNode;
}) {
  return (
    <SimpleTooltip content={shortcut ? `${label} (${shortcut})` : label}>
      <button type="button" aria-label={label}
        className={cn('disabled:opacity-40', dock
          ? 'flex size-10 items-center justify-center rounded-full text-foreground hover:bg-background active:bg-background'
          : 'rounded p-1 hover:bg-primary-foreground/15')}
        aria-keyshortcuts={shortcut?.replace(/ /g, '+')} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/** A group of tools on a phone's bottom bar: a soft rounded tray. */
const DOCK_GROUP = 'rounded-full border bg-muted/60 p-0.5';

/** The right panel: the pupil's paper, its answer key, zoom and print. */
export function PreviewPanel({
  paper, numbers, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onPrint, paperRef, logo, ministry, visible, onShortcuts, edit,
}: Props) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoomValue] = useState(DEFAULT_ZOOM);
  const [pageCount, setPageCount] = useState(1);
  // Once zoomed by hand, the paper keeps that zoom; until then a phone shows it at half size.
  const zoomedByHand = useRef(false);
  const setZoom = (next: (value: number) => number) => { zoomedByHand.current = true; setZoomValue(next); };
  // The question open in the editor is brought into view on the paper.
  useEffect(() => {
    if (!activeQuestionId || !visible || !scroller.current) return;
    const target = scroller.current.querySelector(`[data-question="${CSS.escape(activeQuestionId)}"]`);
    if (!target) return;
    const box = target.getBoundingClientRect(), view = scroller.current.getBoundingClientRect();
    if (box.top < view.top || box.bottom > view.bottom) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeQuestionId, visible]);

  // The page's width on the phone's screen, when it is asked for.
  const gutter = edit?.tools !== undefined ? GUTTER_PX.edit : GUTTER_PX.read;
  const fitZoom = () => {
    const width = scroller.current?.clientWidth ?? 0;
    return width > 0 ? clampZoom((width - 2 * gutter) / PAPER_WIDTH_PX) : DEFAULT_ZOOM;
  };
  const dock = !useMediaQuery('(min-width: 640px)');
  // A writer's panel narrower than the page and its margins starts smaller: the question tools beside the page stay in view.
  useEffect(() => {
    if (!zoomedByHand.current) setZoomValue(dock ? PHONE_ZOOM : Math.min(DEFAULT_ZOOM, fitZoom()));
    // fitZoom reads the panel's width when the builder opens, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dock]);

  const zoomLabel = `${Math.round(zoom * 100)}%`;
  // Whatever moves the open question on screen: the toolbar over it follows.
  const layout = useMemo(() => ({ paper, zoom, showKey, pageCount, visible }), [paper, zoom, showKey, pageCount, visible]);
  const shortcut = (keys: string) => <span className="ms-auto ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>;
  // On a phone the bar keeps the paper's name, pages, answer key, save, print and menu; undo, redo,
  // spelling and zoom go to a bottom bar, full size for a thumb.
  const icon = dock ? 'size-5' : 'size-3.5';

  const saveTool = edit && (
    <BarButton label={t('examPaper.actions.save')} shortcut="Ctrl S" onClick={edit.onSave}>
      <Save className={dock ? 'size-5' : 'size-3.5'} aria-hidden />
    </BarButton>
  );
  const editTools = edit && (
    <div className={cn('flex items-center gap-0.5', dock ? DOCK_GROUP : 'border-e border-primary-foreground/25 pe-2')} role="group" aria-label={t('examPaper.menu.editing')}>
      <BarButton dock={dock} label={t('examPaper.menu.undo')} shortcut="Ctrl Z" disabled={!edit.canUndo} onClick={edit.onUndo}>
        <Undo2 className={cn(icon, 'rtl:-scale-x-100')} aria-hidden />
      </BarButton>
      <BarButton dock={dock} label={t('examPaper.menu.redo')} shortcut="Ctrl Y" disabled={!edit.canRedo} onClick={edit.onRedo}>
        <Redo2 className={cn(icon, 'rtl:-scale-x-100')} aria-hidden />
      </BarButton>
      {edit.onSpellcheck && (
        <BarButton dock={dock} label={t('examPaper.spelling.open')} shortcut="F7" onClick={edit.onSpellcheck}>
          <SpellCheck2 className={icon} aria-hidden />
        </BarButton>
      )}
      {!dock && saveTool}
    </div>
  );
  const zoomTools = (
    <div className={cn('flex items-center gap-0.5', dock && DOCK_GROUP)} role="group" aria-label={t('examPaper.preview.zoom')}>
      <BarButton dock={dock} label={t('examPaper.preview.zoomOut')} disabled={zoom <= ZOOM.min} onClick={() => setZoom((value) => clampZoom(value - ZOOM.step))}>
        <Minus className={icon} aria-hidden />
      </BarButton>
      {dock ? (
        // On a phone the zoom is also the way back to the page's full width.
        <SimpleTooltip content={t('examPaper.preview.fit')}>
          <button type="button" onClick={() => setZoom(() => fitZoom())} aria-label={`${t('examPaper.preview.fit')} (${zoomLabel})`}
            className="h-10 min-w-14 rounded-full px-2 text-sm font-medium tabular-nums hover:bg-background active:bg-background">
            <span aria-live="polite">{zoomLabel}</span>
          </button>
        </SimpleTooltip>
      ) : (
        <span className="min-w-10 text-center text-xs tabular-nums" aria-live="polite">{zoomLabel}</span>
      )}
      <BarButton dock={dock} label={t('examPaper.preview.zoomIn')} disabled={zoom >= ZOOM.max} onClick={() => setZoom((value) => clampZoom(value + ZOOM.step))}>
        <Plus className={icon} aria-hidden />
      </BarButton>
    </div>
  );
  // The pupils' paper and its answer key, printed every time: one menu beside the button, whatever is shown.
  const printChoices = (
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuItem onSelect={() => onPrint('pupil')}><FileText className="size-4" aria-hidden />{t('examPaper.menu.print')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onPrint('key')}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
    </DropdownMenuContent>
  );
  const light = 'border-transparent bg-white text-primary hover:bg-white/90 hover:text-primary dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 dark:hover:text-primary-foreground';
  const printTool = dock ? (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={t('examPaper.preview.print')} className="rounded p-1 hover:bg-primary-foreground/15 data-[state=open]:bg-primary-foreground/15">
          <Printer className="size-5" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      {printChoices}
    </DropdownMenu>
  ) : (
    <div className="flex shrink-0 items-center" role="group">
      <NButton type="button" size="sm" variant="outline" autoLoading={false} className={cn('h-7 rounded-e-none px-2.5 text-xs', light)} onClick={() => onPrint('shown')}>
        <Printer className="size-3.5" aria-hidden />{t('examPaper.preview.print')}
      </NButton>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={t('examPaper.preview.printChoices')}
            className={cn('flex h-7 items-center rounded-e-md border-s border-primary/20 px-1', light)}>
            <ChevronDown className="size-3.5" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        {printChoices}
      </DropdownMenu>
    </div>
  );
  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.preview.title')}>
      {/* The brand colour in light mode; a quiet card with a red title in dark, where a red band glares. */}
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-primary px-3 py-1.5 text-primary-foreground dark:border-b dark:bg-card dark:text-foreground">
        <h2 className="truncate text-xs font-semibold uppercase tracking-wide dark:text-primary">{t(dock ? 'examPaper.view.preview' : 'examPaper.preview.title')}</h2>
        <span className="me-auto shrink-0 rounded-full bg-primary-foreground/15 px-2 py-0.5 text-[11px] font-medium tabular-nums">{t('examPaper.preview.pages', { count: pageCount })}</span>
        {!dock && editTools}
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-medium">
          <Checkbox
            checked={showKey}
            onCheckedChange={(checked) => onShowKeyChange(checked === true)}
            className="border-primary-foreground data-[state=checked]:bg-primary-foreground data-[state=checked]:text-primary"
          />
          {t('examPaper.preview.answerKey')}
        </label>
        {dock && saveTool}
        {!dock && zoomTools}
        {printTool}
        <DropdownMenu modal={false}>
          <SimpleTooltip content={t('examPaper.menu.settings')}>
            <DropdownMenuTrigger asChild>
              <button type="button" className="rounded p-1 hover:bg-primary-foreground/15 data-[state=open]:bg-primary-foreground/15" aria-label={t('examPaper.menu.settings')}>
                <Settings className={dock ? 'size-5' : 'size-4'} aria-hidden />
              </button>
            </DropdownMenuTrigger>
          </SimpleTooltip>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem onSelect={onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}{shortcut('?')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* With the key shown, the questions it has no answer for: an empty key is not a broken one. */}
      {showKey && keyCount.total > 0 && keyCount.keyed < keyCount.total && (
        <p role="status" className="flex shrink-0 items-center gap-2 border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Info className="size-3.5 shrink-0" aria-hidden />
          {t('examPaper.preview.keyMissing', { keyed: keyCount.keyed, total: keyCount.total })}
        </p>
      )}
      {/* The frame is measured for the zoom that fits and for what is in view; the scroll inside it has an overlay bar that takes no width, shown while the pointer is over the paper. */}
      <div ref={scroller} className="min-h-0 flex-1 bg-muted/70">
        <NajmScroll axis="both" autoHide="leave" className="h-full">
        <div className="py-4" style={{ paddingInline: gutter }}>
        <div ref={frame} className="relative mx-auto w-fit">
          <PaperPreview
            ref={paperRef}
            paper={paper}
            numbers={numbers}
            activeQuestionId={activeQuestionId}
            showKey={showKey}
            logo={logo}
            ministry={ministry}
            emptyText={t('examPaper.preview.empty')}
            onSelectQuestion={onSelectQuestion}
            edit={edit?.onPaper}
            onPageCount={setPageCount}
            style={{ zoom }}
          />
          {edit?.tools && (
            <FloatingTools frame={frame} questionId={activeQuestionId} side={paper.language === 'ar' ? 'left' : 'right'} layout={layout}>
              {edit.tools}
            </FloatingTools>
          )}
        </div>
        </div>
        </NajmScroll>
      </div>
      {dock && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t bg-card px-3 py-2">
          {editTools}
          {zoomTools}
        </div>
      )}
    </section>
  );
}
