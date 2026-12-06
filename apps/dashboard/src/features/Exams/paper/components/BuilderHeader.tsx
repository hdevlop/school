'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, Calculator, Check, ChevronRight, ClipboardPaste, Clock, Eye, FileCheck2, FileText, Keyboard, Languages, Menu, MoreHorizontal, PenLine, Printer, Save, Send, Sparkles, Undo2,
} from 'lucide-react';
import {
  cn, DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
  NBadge, NButton, SimpleTooltip, useNSidebar,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LANGUAGE_VALUES, type ExamPaperLanguage, type ExamPaperStatus } from '@sms/contracts';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { CLASS_TEST_TEMPLATES, classTestTitle, type ExamPaperTemplate } from '../config/examPaperTemplates';
import type { SaveStatus } from '../hooks/useExamPaperEditor';

export type BuilderView = 'edit' | 'preview';

type Props = {
  title: string;
  suggestedTitle: string;
  onTitle: (title: string) => void;
  status: ExamPaperStatus;
  classLabel: string;
  subjectLabel: string;
  language: ExamPaperLanguage;
  onLanguage: (language: ExamPaperLanguage) => void;
  duration: string;
  count: number;
  points: number;
  total: number;
  /** A class test without points shows its question count alone. */
  showPoints: boolean;
  save: { status: SaveStatus; at: Date | null; retry: () => void };
  view: BuilderView;
  onView: (view: BuilderView) => void;
  canEdit: boolean;
  canPublish: boolean;
  canUndo: boolean;
  onTemplate: (template: ExamPaperTemplate) => void;
  onPaste: () => void;
  onUndo: () => void;
  onPrint: () => void;
  onPrintKey: () => void;
  onShortcuts: () => void;
  onSave: () => void;
  onPublish: () => void;
};

const STATUS_COLOR = { none: 'neutral', draft: 'neutral', published: 'success', modified: 'neutral' } as const;

/** "Saving…", "Saved just now", "Saved at 21:32", re-read every 20 seconds. */
function SaveState({ status, at, retry }: Props['save']) {
  const { t, language } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'saved') return;
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, [status]);
  if (status === 'saving') return <span className="text-muted-foreground">{t('examPaper.save.saving')}</span>;
  if (status === 'failed') {
    return (
      <button type="button" onClick={retry} className="flex items-center gap-1 font-medium text-destructive hover:underline">
        <AlertTriangle className="size-3" aria-hidden />{t('examPaper.save.failed')}
      </button>
    );
  }
  if (status !== 'saved' || !at) return null;
  const recent = now - at.getTime() < 60_000;
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(at);
  return (
    <span className="flex items-center gap-1 text-green-700 dark:text-green-400">
      <Check className="size-3" aria-hidden />{recent ? t('examPaper.save.savedNow') : t('examPaper.save.savedAt', { time })}
    </span>
  );
}

function Chip({ children, title }: { children: React.ReactNode; title?: string }) {
  return <span title={title} className="max-w-48 truncate rounded-full border bg-background px-2 py-0.5 text-xs font-medium" dir="auto">{children}</span>;
}

/** The builder's one-row header: the exam's name and status, what it is, and its actions. */
export function BuilderHeader(props: Props) {
  const { t } = useTranslation();
  const sidebar = useNSidebar();
  const PageIcon = FEATURE_ICONS.exams;
  const wrongTotal = props.showPoints && props.count > 0 && props.points !== props.total;
  const statusLabel = props.status === 'none' ? t('examPaper.status.draft') : t(`examPaper.status.${props.status}`);
  const shortcut = (keys: string) => <span className="ms-auto ps-4 text-xs tracking-wide text-muted-foreground">{keys}</span>;
  const iconLabel = 'hidden min-[1300px]:inline';

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border bg-card px-2 py-1.5 lg:px-3">
      {sidebar?.openMobile && (
        <NButton type="button" variant="ghost" size="icon" autoLoading={false} className="shrink-0 md:hidden" onClick={sidebar.openMobile}
          aria-label={t('examPaper.openMenu')}>
          <Menu className="size-5" aria-hidden />
        </NButton>
      )}
      <div className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 sm:flex">
        <PageIcon className="size-4 text-primary" aria-hidden />
      </div>

      <div className="grid min-w-0 flex-1 gap-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <nav aria-label={t('examPaper.breadcrumb')} className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground min-[1300px]:flex">
            <Link href="/exams" className="hover:text-foreground hover:underline">{t('navigation.exams')}</Link>
            <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
          </nav>
          {/* As wide as its text, so a name in Arabic stays beside its badge instead of across the row. */}
          <input dir="auto" value={props.title} readOnly={!props.canEdit} onChange={(event) => props.onTitle(event.target.value)}
            placeholder={props.suggestedTitle} aria-label={t('examPaper.name')}
            title={props.canEdit ? t('examPaper.rename') : undefined}
            className="min-w-24 max-w-full truncate rounded-md border border-transparent bg-transparent px-1 py-0.5 text-base font-bold leading-tight outline-none [field-sizing:content] placeholder:text-muted-foreground/70 hover:border-input focus:border-primary focus:bg-background read-only:hover:border-transparent" />
          <NBadge color={STATUS_COLOR[props.status]} look="soft" label={props.status === 'published' ? `${statusLabel} ✓` : statusLabel} />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted-foreground">
          {props.classLabel && <Chip title={t('examPaper.meta.class')}>{props.classLabel}</Chip>}
          {props.subjectLabel && <Chip title={t('examPaper.meta.subject')}>{props.subjectLabel}</Chip>}
          <label className="flex items-center gap-1" title={t('examPaper.meta.language')}>
            <Languages className="size-3" aria-hidden />
            <span className="sr-only">{t('examPaper.meta.language')}</span>
            <select value={props.language} disabled={!props.canEdit} onChange={(event) => props.onLanguage(event.target.value as ExamPaperLanguage)}
              className="rounded-full border bg-background px-2 py-0.5 text-xs font-medium text-foreground outline-none focus-visible:border-primary">
              {EXAM_PAPER_LANGUAGE_VALUES.map((language) => (
                <option key={language} value={language}>{language === 'ar' ? 'العربية' : 'Français'}</option>
              ))}
            </select>
          </label>
          {props.duration && <span className="flex items-center gap-1"><Clock className="size-3" aria-hidden />{props.duration}</span>}
          <span className={cn('flex items-center gap-1 tabular-nums', wrongTotal && 'font-semibold text-amber-700 dark:text-amber-300')}>
            {wrongTotal && <AlertTriangle className="size-3" aria-hidden />}
            {props.showPoints
              ? t('examPaper.meta.summary', { count: props.count, points: props.points, total: props.total })
              : t('examPaper.meta.count', { count: props.count })}
          </span>
          <SaveState {...props.save} />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 max-[860px]:w-full max-[860px]:justify-end">
        <div className="flex overflow-hidden rounded-lg border min-[1180px]:hidden" role="group" aria-label={t('examPaper.view.label')}>
          {(['edit', 'preview'] as const).map((view) => (
            <button key={view} type="button" aria-pressed={props.view === view} onClick={() => props.onView(view)}
              className={cn('flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium', props.view === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
              {view === 'edit' ? <PenLine className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
              {t(`examPaper.view.${view}`)}
            </button>
          ))}
        </div>

        <DropdownMenu>
          <SimpleTooltip content={t('examPaper.menu.more')}>
            <DropdownMenuTrigger asChild>
              <NButton type="button" variant="outline" size="sm" autoLoading={false} aria-label={t('examPaper.menu.more')}>
                <MoreHorizontal className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.menu.more')}</span>
              </NButton>
            </DropdownMenuTrigger>
          </SimpleTooltip>
          <DropdownMenuContent align="end" className="max-h-[80dvh] w-72 overflow-y-auto">
            {props.canEdit && (
              <>
                <DropdownMenuLabel>{t('examPaper.menu.quickStart')}</DropdownMenuLabel>
                <DropdownMenuGroup>
                  <DropdownMenuItem onSelect={() => props.onTemplate('ce6-fr')}><Sparkles className="size-4" aria-hidden />{t('examPaper.templates.ce6Fr')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => props.onTemplate('ce6-ar')}><Languages className="size-4" aria-hidden /><span lang="ar">{t('examPaper.templates.ce6Ar')}</span></DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => props.onTemplate('ce6-math-ar')}><Calculator className="size-4" aria-hidden /><span lang="ar">{t('examPaper.templates.ce6MathAr')}</span></DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => props.onTemplate('ce6-math-fr')}><Calculator className="size-4" aria-hidden />{t('examPaper.templates.ce6MathFr')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={props.onPaste}><ClipboardPaste className="size-4" aria-hidden />{t('examPaper.paste.open')}</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>{t('examPaper.templates.classTests')}</DropdownMenuLabel>
                <DropdownMenuGroup>
                  {CLASS_TEST_TEMPLATES.map((template) => (
                    <DropdownMenuItem key={template} onSelect={() => props.onTemplate(template)}>
                      <FileText className="size-4" aria-hidden /><span lang="ar">{classTestTitle(template)}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!props.canUndo} onSelect={props.onUndo}><Undo2 className="size-4" aria-hidden />{t('examPaper.menu.undo')}{shortcut('Ctrl Z')}</DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onSelect={props.onPrint}><Printer className="size-4" aria-hidden />{t('examPaper.menu.print')}{shortcut('Ctrl P')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={props.onPrintKey}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={props.onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}{shortcut('?')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {props.canEdit && (
          <SimpleTooltip content={t('examPaper.actions.save')}>
            <NButton type="button" variant="outline" size="sm" autoLoading={false} onClick={props.onSave} aria-label={t('examPaper.actions.save')}>
              <Save className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.actions.save')}</span>
            </NButton>
          </SimpleTooltip>
        )}
        {props.canPublish && (
          <SimpleTooltip content={t('examPaper.actions.publish')}>
            <NButton type="button" size="sm" autoLoading={false} onClick={props.onPublish} aria-label={t('examPaper.actions.publish')}>
              <Send className="size-4" aria-hidden /><span className={iconLabel}>{t('examPaper.actions.publish')}</span>
            </NButton>
          </SimpleTooltip>
        )}
      </div>
    </header>
  );
}
