'use client';

import { useRef, type ReactNode } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { cn, NajmScroll, NButton, Sheet, SheetContent, SheetTitle, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperHeader } from '@sms/contracts';
import { PageSetupChoices, type OnPage } from './PageSetup';
import { PaperLayoutChoices } from './PaperFormat';
import { PartLanguage, usePartTranslation, type PartLanguageCode } from './partLanguage';

/**
 * What opens beside the paper (in a sheet on a phone): the open question's
 * form, the format of what is chosen, the exam's details, or the paper's plan.
 */
export type BuilderPanelKind = 'question' | 'format' | 'details' | 'plan' | 'text' | 'image' | 'shape';

/** One view of the panel: its title, its tabs if it has some, and what it holds. */
export type PanelView = {
  title: string;
  /** Before the title: the question's number. */
  lead?: ReactNode;
  tabs?: ReactNode;
  body: ReactNode;
  footer?: ReactNode;
  /** What the panel's subject offers beside its title: the question's Save to bank. */
  actions?: ReactNode;
  /** The exam's form takes two columns: the panel is wider for it. */
  wide?: boolean;
};

/**
 * The panel's frame: on a wide screen a sheet sliding over the paper's edge
 * (PreviewPanel places it), the paper keeping its size and place and
 * answering clicks and typing while it is open; on a narrower one a sheet from
 * the bottom, closed with Done. Kept on screen while a sheet slides away.
 */
export function BuilderPanel({ docked, view, onClose }: { docked: boolean; view: PanelView | null; onClose: () => void }) {
  const { t } = useTranslation();
  const last = useRef<PanelView | null>(null);
  if (view) last.current = view;
  const shown = view ?? last.current;

  const head = (title: ReactNode) => shown && (
    <div className="flex shrink-0 items-center gap-2 px-3 pt-2.5">
      {shown.lead}
      {title}
      {shown.actions}
      {docked && (
        <SimpleTooltip content={t('examPaper.panel.close')}>
          <button type="button" onClick={onClose} aria-label={t('examPaper.panel.close')}
            className="ms-auto flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
      )}
    </div>
  );
  const titleClass = 'min-w-0 flex-1 truncate text-sm font-semibold';
  const body = shown && (
    <>
      {shown.tabs && <div className="shrink-0 px-3 pt-2">{shown.tabs}</div>}
      <NajmScroll axis="y" autoHide="leave" className="min-h-0 flex-1">
        <div className="p-3">{shown.body}</div>
      </NajmScroll>
      {shown.footer}
    </>
  );

  if (docked) {
    if (!view) return null;
    return (
      <aside aria-label={view.title}
        className="flex h-full min-h-0 w-full flex-col overflow-hidden border-s bg-card shadow-2xl duration-200 animate-in slide-in-from-right rtl:slide-in-from-left">
        {head(<h2 className={titleClass}>{view.title}</h2>)}
        {body}
      </aside>
    );
  }
  return (
    <Sheet open={view !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="bottom" showClose={false} aria-describedby={undefined}
        className="flex h-[88dvh] flex-col gap-0 rounded-t-2xl p-0">
        {/* The sheet's handle, as a phone's sheets show one. */}
        <span className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30" aria-hidden />
        {head(<SheetTitle className={titleClass}>{shown?.title}</SheetTitle>)}
        {body}
        <div className="shrink-0 border-t px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          <NButton type="button" className="w-full" autoLoading={false} onClick={onClose}>{t('examPaper.panel.done')}</NButton>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Tabs of the panel, as a segmented control: a full share of the row each. */
export function PanelTabs<T extends string>({ value, options, onValue }: {
  value: T; options: readonly { value: T; label: string }[]; onValue: (value: T) => void;
}) {
  return (
    <div role="tablist" className="flex rounded-lg bg-muted p-0.5">
      {options.map((option) => (
        <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onValue(option.value)}
          className={cn('h-8 flex-1 rounded-md text-sm font-medium transition-colors',
            value === option.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** What is inside reads in the part's language and direction: a French part's form in an Arabic interface. */
function InPart({ children }: { children: ReactNode }) {
  const { words } = usePartTranslation();
  return <div {...words} className="min-w-0">{children}</div>;
}

export function InPartLanguage({ language, children }: { language: PartLanguageCode; children: ReactNode }) {
  return <PartLanguage language={language}><InPart>{children}</InPart></PartLanguage>;
}

/** Size, room and page, the whole paper's, as a phone's Format sheet shows them: a format is the paper's, never one question's. */
export function FormatChoices({ header, onPaper }: { header: ExamPaperHeader; onPaper: OnPage }) {
  const { t } = useTranslation();
  const heading = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';
  return (
    <div className="grid gap-5">
      <section className="grid gap-3">
        <h3 className={heading}>{t('examPaper.panel.wholePaper')}</h3>
        <PaperLayoutChoices header={header} onLayout={onPaper} />
      </section>
      <section className="grid gap-3">
        <h3 className={heading}>{t('examPaper.page.label')}</h3>
        <PageSetupChoices header={header} onLayout={onPaper} />
      </section>
    </div>
  );
}

/** Under the question's form: where else it is changed. */
export function PanelTip() {
  const { t } = useTranslation();
  return (
    <p className="flex shrink-0 items-start gap-2 border-t bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <Lightbulb className="mt-px size-3.5 shrink-0 text-amber-500" aria-hidden />{t('examPaper.panel.tip')}
    </p>
  );
}
