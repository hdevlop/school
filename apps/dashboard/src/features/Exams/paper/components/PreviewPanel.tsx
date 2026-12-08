'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Minus, Plus, Printer } from 'lucide-react';
import { Checkbox, NajmScroll, NButton, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { PaperPreview } from './PaperPreview';

/** An A4 sheet is 210 mm wide: 794 CSS pixels. */
const PAPER_WIDTH_PX = 794;
const ZOOM = { min: 0.4, max: 2, step: 0.1 } as const;
/** The paper's zoom when the builder opens: the whole width of a page beside the editor. */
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
  /** Hidden below 1180 px while the editor is shown; its zoom fits once it appears. */
  visible: boolean;
};

/** The right panel: the pupil's paper, its answer key, zoom and print. */
export function PreviewPanel({ paper, numbers, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onPrint, paperRef, logo, ministry, visible }: Props) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const fitted = useRef(false);

  // Opens at 70%, or smaller the first time the panel is too narrow for it.
  useLayoutEffect(() => {
    if (fitted.current || !visible || !scroller.current) return;
    const width = scroller.current.clientWidth;
    if (!width) return;
    fitted.current = true;
    setZoom(clampZoom(Math.min(DEFAULT_ZOOM, (width - 32) / PAPER_WIDTH_PX)));
  }, [visible]);

  // The question open in the editor is brought into view on the paper.
  useEffect(() => {
    if (!activeQuestionId || !visible || !scroller.current) return;
    const target = scroller.current.querySelector(`[data-question="${CSS.escape(activeQuestionId)}"]`);
    if (!target) return;
    const box = target.getBoundingClientRect(), view = scroller.current.getBoundingClientRect();
    if (box.top < view.top || box.bottom > view.bottom) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeQuestionId, visible]);

  const zoomLabel = `${Math.round(zoom * 100)}%`;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.preview.title')}>
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-primary px-3 py-1.5 text-primary-foreground">
        <h2 className="me-auto text-xs font-semibold uppercase tracking-wide">{t('examPaper.preview.title')}</h2>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
          <Checkbox
            checked={showKey}
            onCheckedChange={(checked) => onShowKeyChange(checked === true)}
            className="border-primary-foreground data-[state=checked]:bg-primary-foreground data-[state=checked]:text-primary"
          />
          {t('examPaper.preview.answerKey')}
        </label>
        <div className="flex items-center gap-0.5" role="group" aria-label={t('examPaper.preview.zoom')}>
          <SimpleTooltip content={t('examPaper.preview.zoomOut')}>
            <button type="button" className="rounded p-1 hover:bg-primary-foreground/15 disabled:opacity-40" aria-label={t('examPaper.preview.zoomOut')}
              disabled={zoom <= ZOOM.min} onClick={() => setZoom((value) => clampZoom(value - ZOOM.step))}>
              <Minus className="size-3.5" aria-hidden />
            </button>
          </SimpleTooltip>
          <span className="min-w-10 text-center text-xs tabular-nums" aria-live="polite">{zoomLabel}</span>
          <SimpleTooltip content={t('examPaper.preview.zoomIn')}>
            <button type="button" className="rounded p-1 hover:bg-primary-foreground/15 disabled:opacity-40" aria-label={t('examPaper.preview.zoomIn')}
              disabled={zoom >= ZOOM.max} onClick={() => setZoom((value) => clampZoom(value + ZOOM.step))}>
              <Plus className="size-3.5" aria-hidden />
            </button>
          </SimpleTooltip>
        </div>
        <NButton type="button" size="sm" variant="outline" autoLoading={false}
          className="h-7 border-transparent bg-white px-2.5 text-xs text-primary hover:bg-white/90 hover:text-primary"
          onClick={onPrint}>
          <Printer className="size-3.5" aria-hidden />{t('examPaper.preview.print')}
        </NButton>
      </div>
      {/* The frame is measured for the zoom that fits and for what is in view; the scroll inside it has an overlay bar that takes no width. */}
      <div ref={scroller} className="min-h-0 flex-1 bg-muted/70">
        <NajmScroll axis="both" autoHide="scroll" className="h-full">
        <div className="p-4">
        <div className="mx-auto w-fit shadow-[0_2px_12px_rgba(0,0,0,0.18)]">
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
            style={{ zoom }}
          />
        </div>
        </div>
        </NajmScroll>
      </div>
    </section>
  );
}
