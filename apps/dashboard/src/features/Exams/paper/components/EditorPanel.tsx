'use client';

import type { ReactNode } from 'react';
import { Check, ChevronsDownUp, ChevronsUpDown, ClipboardPaste } from 'lucide-react';
import { Checkbox, cn, NajmScroll, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { ADVISED_WORDS, wordCount, type EditorTab, type QuestionIssue } from '../config/examPaperModel';
import { BoldTextArea } from './BoldTextArea';
import { Field } from './paperFields';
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
  onPaste: () => void;
  /** The exam's own form with the paper's header fields in it: the Infos tab. */
  examForm: ReactNode;
  onText: (patch: Partial<ExamPaper['text']>) => void;
  actions: QuestionsTabActions;
  /** The paper at a glance (duration, questions, points), at the end of the tab bar. */
  summary: ReactNode;
};

const TABS: readonly EditorTab[] = ['infos', 'text', 'questions'];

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
      aria-label={t('examPaper.tabs.toFix', { count })}>{count}</span>
  );
}

function TextTab({ paper, onText }: Pick<Props, 'paper' | 'onText'>) {
  const { t } = useTranslation();
  const { text, language } = paper;
  const words = wordCount(text.body);
  const advised = words >= ADVISED_WORDS.min && words <= ADVISED_WORDS.max;

  return (
    <div className="grid gap-4">
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={text.none} onCheckedChange={(checked) => onText({ none: checked === true })} />
        {t('examPaper.text.none')}
      </label>
      {!text.none && (
        <>
          <Field
            label={t('examPaper.text.body')}
            hint={language === 'fr' ? (
              <p className={cn('text-xs font-medium tabular-nums', advised ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-300')}>
                {t('examPaper.text.words', { count: words })} · {t('examPaper.text.advised', { min: ADVISED_WORDS.min, max: ADVISED_WORDS.max })}
              </p>
            ) : <p className="text-xs tabular-nums text-muted-foreground">{t('examPaper.text.words', { count: words })}</p>}
          >
            {(id) => (
              <BoldTextArea id={id} value={text.body} bold={text.bold} underline={text.underline} className="min-h-72 leading-relaxed"
                onValue={(body) => onText({ body })} onBold={(bold) => onText({ bold })} onUnderline={(underline) => onText({ underline })} />
            )}
          </Field>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={text.lineNumbers === true} onCheckedChange={(checked) => onText({ lineNumbers: checked === true })} />
            {t('examPaper.text.lineNumbers')}
          </label>
        </>
      )}
    </div>
  );
}

/** The left panel: the paper's settings, its reading text, and its questions. */
export function EditorPanel(props: Props) {
  const { t } = useTranslation();
  const { tab, onTab, counts, allFolded, onFoldAll, onPaste } = props;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.editor')}>
      {/* On a phone the paper's summary and tools take their own line above the tabs, which keep the border. */}
      <div className="flex shrink-0 flex-wrap items-end gap-x-1 border-b px-2">
        <div className="-mb-px flex min-w-0 items-end gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label={t('examPaper.editor')}>
          {TABS.map((key) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => onTab(key)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-medium transition-colors sm:px-3',
                tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}>
              {t(`examPaper.tabs.${key}`)}<TabStatus count={counts[key]} />
            </button>
          ))}
        </div>
        <div className="order-first flex w-full items-center justify-between gap-2 pt-1.5 sm:order-none sm:ms-auto sm:w-auto sm:justify-end sm:pb-1.5 sm:pt-0">
          {props.summary}
          {tab === 'questions' && (
          <div className="flex items-center gap-0.5">
            <SimpleTooltip content={allFolded ? t('examPaper.actions.unfoldAll') : t('examPaper.actions.foldAll')}>
              <button type="button" aria-label={allFolded ? t('examPaper.actions.unfoldAll') : t('examPaper.actions.foldAll')} onClick={() => onFoldAll(!allFolded)}
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                {allFolded ? <ChevronsUpDown className="size-4" aria-hidden /> : <ChevronsDownUp className="size-4" aria-hidden />}
              </button>
            </SimpleTooltip>
            <SimpleTooltip content={t('examPaper.paste.open')}>
              <button type="button" aria-label={t('examPaper.paste.open')} onClick={onPaste}
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                <ClipboardPaste className="size-4" aria-hidden />
              </button>
            </SimpleTooltip>
          </div>
          )}
        </div>
      </div>
      <NajmScroll axis="y" autoHide="scroll" className="min-h-0 flex-1" role="tabpanel">
        <div className="p-3">
        {tab === 'infos' && props.examForm}
        {tab === 'text' && <TextTab paper={props.paper} onText={props.onText} />}
        {tab === 'questions' && (
          <QuestionsTab paper={props.paper} numbers={props.numbers} issues={props.issues} openQuestionId={props.openQuestionId}
            focusQuestionId={props.focusQuestionId} folded={props.folded} actions={props.actions} />
        )}
        </div>
      </NajmScroll>
    </section>
  );
}
