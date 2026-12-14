'use client';

import type { ReactNode } from 'react';
import { Check, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { cn, NajmScroll, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import type { EditorTab, QuestionIssue } from '../config/examPaperModel';
import { QuestionsTab, type QuestionsTabActions } from './QuestionsTab';

type Props = {
  paper: ExamPaper;
  tab: EditorTab;
  onTab: (tab: EditorTab) => void;
  counts: Record<EditorTab, number>;
  numbers: Map<string, number>;
  issues: Map<string, QuestionIssue[]>;
  openQuestionId: string | null;
  focusQuestionId: string | null;
  folded: ReadonlySet<string>;
  allFolded: boolean;
  onFoldAll: (folded: boolean) => void;
  /** The exam's own form with the paper's header fields in it: the Infos tab. */
  examForm: ReactNode;
  onText: (patch: Partial<ExamPaper['text']>) => void;
  actions: QuestionsTabActions;
  /** The paper at a glance (duration, questions, points), at the end of the tab bar. */
  summary: ReactNode;
};

const TABS: readonly EditorTab[] = ['infos', 'questions'];

function TabStatus({ count }: { count: number }) {
  const { t } = useTranslation();
  if (!count) {
    return (
      <span className="flex size-4 items-center justify-center rounded-full bg-green-600 text-white" aria-label={t('examPaper.tabs.complete')}>
        <Check className="size-2.5" strokeWidth={3} aria-hidden />
      </span>
    );
  }
  return (
    <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white"
      aria-label={t('examPaper.tabs.toFix', { count })} title={t('examPaper.tabs.toFix', { count })}>{count}</span>
  );
}

/** The left panel: the paper's settings, then its reading text and questions. */
export function EditorPanel(props: Props) {
  const { t } = useTranslation();
  const { tab, onTab, counts, allFolded, onFoldAll } = props;

  return (
    // On a phone the panel's own frame is the only one: the questions inside keep no side frame, so every pixel goes to the question.
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.editor')}>
      {/* One row: the tabs scroll if they must, the paper's summary and tools stay at the end. */}
      <div className="flex shrink-0 items-end gap-x-1 border-b px-2 max-sm:px-1">
        <div className="-mb-px flex min-w-0 flex-1 items-end gap-1 overflow-x-auto [scrollbar-width:none] max-sm:gap-0" role="tablist" aria-label={t('examPaper.editor')}>
          {TABS.map((key) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => onTab(key)}
              className={cn(
                'flex shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2.5 text-sm font-medium transition-colors sm:gap-1.5 sm:px-3',
                tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}>
              {t(`examPaper.tabs.${key}`)}<TabStatus count={counts[key]} />
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-1 self-center sm:gap-2">
          {props.summary}
          {tab === 'questions' && (
          <div className="flex items-center gap-0.5">
            <SimpleTooltip content={allFolded ? t('examPaper.actions.unfoldAll') : t('examPaper.actions.foldAll')}>
              <button type="button" aria-label={allFolded ? t('examPaper.actions.unfoldAll') : t('examPaper.actions.foldAll')} onClick={() => onFoldAll(!allFolded)}
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                {allFolded ? <ChevronsUpDown className="size-4" aria-hidden /> : <ChevronsDownUp className="size-4" aria-hidden />}
              </button>
            </SimpleTooltip>
          </div>
          )}
        </div>
      </div>
      {/* The bar shows while the pointer is over the editor, so a long list shows it scrolls. */}
      <NajmScroll axis="y" autoHide="leave" className="min-h-0 flex-1" role="tabpanel">
        <div className={cn('p-3', tab === 'questions' && 'max-sm:px-0 max-sm:py-2')}>
        {tab === 'infos' && props.examForm}
        {tab === 'questions' && (
          <QuestionsTab paper={props.paper} numbers={props.numbers} issues={props.issues} openQuestionId={props.openQuestionId}
            focusQuestionId={props.focusQuestionId} folded={props.folded} actions={props.actions} onText={props.onText} />
        )}
        </div>
      </NajmScroll>
    </section>
  );
}
