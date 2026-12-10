'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ClipboardPaste, FileCheck2, Keyboard, Minus, Plus, Printer, Redo2, Save, Settings, SpellCheck2, Undo2 } from 'lucide-react';
import {
  Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, NajmScroll, NButton, SimpleTooltip,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { PaperPreview } from './PaperPreview';

const ZOOM = { min: 0.4, max: 2, step: 0.1 } as const;
/** The paper's zoom when the builder opens, whatever the panel's width: a narrower panel scrolls sideways. */
const DEFAULT_ZOOM = 0.7;
const clampZoom = (value: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(value * 100) / 100));

type Props = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  activeQuestionId: string | null;
  showKey: boolean;
  onShowKeyChange: (show: boolean) => void;
  onSelectQuestion: (questionId: string) => void;
  onPrint: () => void;
  paperRef: RefObject<HTMLDivElement | null>;
  logo?: string | null;
  ministry?: string | null;
  /** Hidden below 1180 px while the editor is shown. */
  visible: boolean;
  onPrintKey: () => void;
  onShortcuts: () => void;
  /**
   * What only a writer may do from the bar: undo, redo, save, check the spelling (when
   * the server can) and paste from Word. Absent when reading only.
   */
  edit?: {
    canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void; onSave: () => void; onPaste: () => void;
    onSpellcheck?: () => void;
  };
};

/** An icon button on the bar: white on its primary colour, light grey on its dark card. */
function BarButton({ label, shortcut, disabled, onClick, children }: {
  label: string; shortcut?: string; disabled?: boolean; onClick?: () => void; children: ReactNode;
}) {
  return (
    <SimpleTooltip content={shortcut ? `${label} (${shortcut})` : label}>
      <button type="button" className="rounded p-1 hover:bg-primary-foreground/15 disabled:opacity-40" aria-label={label}
        aria-keyshortcuts={shortcut?.replace(/ /g, '+')} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/** The right panel: the pupil's paper, its answer key, zoom and print. */
export function PreviewPanel({
  paper, numbers, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onPrint, paperRef, logo, ministry, visible, onPrintKey, onShortcuts, edit,
}: Props) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [pageCount, setPageCount] = useState(1);
  // The question open in the editor is brought into view on the paper.
  useEffect(() => {
    if (!activeQuestionId || !visible || !scroller.current) return;
    const target = scroller.current.querySelector(`[data-question="${CSS.escape(activeQuestionId)}"]`);
    if (!target) return;
    const box = target.getBoundingClientRect(), view = scroller.current.getBoundingClientRect();
    if (box.top < view.top || box.bottom > view.bottom) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeQuestionId, visible]);

  const zoomLabel = `${Math.round(zoom * 100)}%`;
  const shortcut = (keys: string) => <span className="ms-auto ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.preview.title')}>
      {/* The brand colour in light mode; a quiet card with a red title in dark, where a red band glares. */}
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-primary px-3 py-1.5 text-primary-foreground dark:border-b dark:bg-card dark:text-foreground">
        <h2 className="text-xs font-semibold uppercase tracking-wide dark:text-primary">{t('examPaper.preview.title')}</h2>
        <span className="me-auto rounded-full bg-primary-foreground/15 px-2 py-0.5 text-[11px] font-medium tabular-nums">{t('examPaper.preview.pages', { count: pageCount })}</span>
        {edit && (
          <div className="flex items-center gap-0.5 border-e border-primary-foreground/25 pe-2" role="group" aria-label={t('examPaper.menu.editing')}>
            <BarButton label={t('examPaper.menu.undo')} shortcut="Ctrl Z" disabled={!edit.canUndo} onClick={edit.onUndo}>
              <Undo2 className="size-3.5 rtl:-scale-x-100" aria-hidden />
            </BarButton>
            <BarButton label={t('examPaper.menu.redo')} shortcut="Ctrl Y" disabled={!edit.canRedo} onClick={edit.onRedo}>
              <Redo2 className="size-3.5 rtl:-scale-x-100" aria-hidden />
            </BarButton>
            {edit.onSpellcheck && (
              <BarButton label={t('examPaper.spelling.open')} shortcut="F7" onClick={edit.onSpellcheck}>
                <SpellCheck2 className="size-3.5" aria-hidden />
              </BarButton>
            )}
            <BarButton label={t('examPaper.actions.save')} shortcut="Ctrl S" onClick={edit.onSave}>
              <Save className="size-3.5" aria-hidden />
            </BarButton>
          </div>
        )}
        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
          <Checkbox
            checked={showKey}
            onCheckedChange={(checked) => onShowKeyChange(checked === true)}
            className="border-primary-foreground data-[state=checked]:bg-primary-foreground data-[state=checked]:text-primary"
          />
          {t('examPaper.preview.answerKey')}
        </label>
        <div className="flex items-center gap-0.5" role="group" aria-label={t('examPaper.preview.zoom')}>
          <BarButton label={t('examPaper.preview.zoomOut')} disabled={zoom <= ZOOM.min} onClick={() => setZoom((value) => clampZoom(value - ZOOM.step))}>
            <Minus className="size-3.5" aria-hidden />
          </BarButton>
          <span className="min-w-10 text-center text-xs tabular-nums" aria-live="polite">{zoomLabel}</span>
          <BarButton label={t('examPaper.preview.zoomIn')} disabled={zoom >= ZOOM.max} onClick={() => setZoom((value) => clampZoom(value + ZOOM.step))}>
            <Plus className="size-3.5" aria-hidden />
          </BarButton>
        </div>
        <NButton type="button" size="sm" variant="outline" autoLoading={false}
          className="h-7 border-transparent bg-white px-2.5 text-xs text-primary hover:bg-white/90 hover:text-primary dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 dark:hover:text-primary-foreground"
          onClick={onPrint}>
          <Printer className="size-3.5" aria-hidden />{t('examPaper.preview.print')}
        </NButton>
        <DropdownMenu modal={false}>
          <SimpleTooltip content={t('examPaper.menu.settings')}>
            <DropdownMenuTrigger asChild>
              <button type="button" className="rounded p-1 hover:bg-primary-foreground/15 data-[state=open]:bg-primary-foreground/15" aria-label={t('examPaper.menu.settings')}>
                <Settings className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
          </SimpleTooltip>
          <DropdownMenuContent align="end" className="w-64">
            {edit && (
              <>
                <DropdownMenuItem onSelect={edit.onPaste}><ClipboardPaste className="size-4" aria-hidden />{t('examPaper.paste.open')}</DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onSelect={onPrintKey}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}{shortcut('?')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* The frame is measured for the zoom that fits and for what is in view; the scroll inside it has an overlay bar that takes no width. */}
      <div ref={scroller} className="min-h-0 flex-1 bg-muted/70">
        <NajmScroll axis="both" autoHide="scroll" className="h-full">
        <div className="p-4">
        <div className="relative mx-auto w-fit">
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
            onPageCount={setPageCount}
            style={{ zoom }}
          />
        </div>
        </div>
        </NajmScroll>
      </div>
    </section>
  );
}
