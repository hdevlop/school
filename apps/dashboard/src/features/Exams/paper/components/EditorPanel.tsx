'use client';

import { Calculator, Check, ChevronsDownUp, ChevronsUpDown, ClipboardList, ClipboardPaste, FileText, Languages, Sparkles } from 'lucide-react';
import { Checkbox, cn, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_KIND_VALUES, type ExamPaper, type ExamPaperHeader, type ExamPaperKind } from '@sms/contracts';
import { ADVISED_WORDS, wordCount, type EditorTab, type QuestionIssue } from '../config/examPaperModel';
import { CLASS_TEST_TEMPLATES, classTestComponent, type ExamPaperTemplate } from '../config/examPaperTemplates';
import { AreaField, Field, SelectField, TextField } from './paperFields';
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
  onTemplate: (template: ExamPaperTemplate) => void;
  onHeader: (patch: Partial<ExamPaperHeader>) => void;
  onText: (patch: Partial<ExamPaper['text']>) => void;
  actions: QuestionsTabActions;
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

function TemplateCard({ icon: Icon, title, description, lang, onClick }: { icon: typeof FileText; title: string; description: string; lang?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="grid content-start gap-1 rounded-xl border p-3 text-start transition-colors hover:border-primary hover:bg-primary/5">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" aria-hidden /></span>
        <span lang={lang} dir="auto">{title}</span>
      </span>
      <span className="text-xs text-muted-foreground">{description}</span>
    </button>
  );
}

function InfosTab({ paper, onTemplate, onHeader }: Pick<Props, 'paper' | 'onTemplate' | 'onHeader'>) {
  const { t } = useTranslation();
  const { header } = paper;
  const classTest = header.kind === 'continuous';
  const kindOptions = EXAM_PAPER_KIND_VALUES.map((kind) => ({ value: kind, label: t(`examPaper.kinds.${kind}`) }));
  const text = (key: keyof Pick<ExamPaperHeader, 'subject' | 'component' | 'level' | 'session' | 'duration' | 'direction' | 'school'>, label?: string, placeholder?: string) => (
    <Field label={label ?? t(`examPaper.header.${key}`)}>
      {(id) => <TextField id={id} value={header[key]} placeholder={placeholder} onChange={(event) => onHeader({ [key]: event.target.value })} />}
    </Field>
  );
  return (
    <div className="grid gap-5">
      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">{t('examPaper.templates.title')}</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <TemplateCard icon={Sparkles} title={t('examPaper.templates.ce6Fr')} description={t('examPaper.templates.ce6FrDescription')} onClick={() => onTemplate('ce6-fr')} />
          <TemplateCard icon={Languages} title={t('examPaper.templates.ce6Ar')} description={t('examPaper.templates.ce6ArDescription')} lang="ar" onClick={() => onTemplate('ce6-ar')} />
          <TemplateCard icon={Calculator} title={t('examPaper.templates.ce6MathAr')} description={t('examPaper.templates.ce6MathDescription')} lang="ar" onClick={() => onTemplate('ce6-math-ar')} />
          <TemplateCard icon={Calculator} title={t('examPaper.templates.ce6MathFr')} description={t('examPaper.templates.ce6MathDescription')} onClick={() => onTemplate('ce6-math-fr')} />
          <TemplateCard icon={FileText} title={t('examPaper.templates.blank')} description={t('examPaper.templates.blankDescription')} onClick={() => onTemplate('blank')} />
        </div>
        <h4 className="pt-1 text-xs font-semibold text-muted-foreground">{t('examPaper.templates.classTests')}</h4>
        <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
          {CLASS_TEST_TEMPLATES.map((template) => (
            <TemplateCard key={template} icon={ClipboardList} title={classTestComponent(template)} lang="ar"
              description={t(`examPaper.templates.descriptions.${template}`)} onClick={() => onTemplate(template)} />
          ))}
        </div>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">{t('examPaper.header.title')}</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Field label={t('examPaper.header.kind')}>
            {(id) => <SelectField id={id} value={header.kind} options={kindOptions} onValue={(kind: ExamPaperKind) => onHeader({ kind })} />}
          </Field>
          {text('subject')}
          {classTest && text('component', undefined, t('examPaper.header.componentPlaceholder'))}
          {text('level')}
          {classTest
            ? text('session', t('examPaper.header.control'), t('examPaper.header.controlPlaceholder'))
            : text('session')}
          {!classTest && text('duration')}
          {!classTest && text('direction')}
          {text('school')}
        </div>
        {/* The scale is the exam's own: changed on the exam, not on its paper. */}
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          {t('examPaper.header.markScale', { total: header.totalPoints })}
        </p>
        {classTest && (
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={header.showPoints} onCheckedChange={(checked) => onHeader({ showPoints: checked === true })} />
            {t('examPaper.header.showPoints')}
          </label>
        )}
      </section>
    </div>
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
          <Field label={t('examPaper.text.title')}>
            {(id) => <TextField id={id} value={text.title} onChange={(event) => onText({ title: event.target.value })} />}
          </Field>
          <Field
            label={t('examPaper.text.body')}
            hint={language === 'fr' ? (
              <p className={cn('text-xs font-medium tabular-nums', advised ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-300')}>
                {t('examPaper.text.words', { count: words })} · {t('examPaper.text.advised', { min: ADVISED_WORDS.min, max: ADVISED_WORDS.max })}
              </p>
            ) : <p className="text-xs tabular-nums text-muted-foreground">{t('examPaper.text.words', { count: words })}</p>}
          >
            {(id) => <AreaField id={id} value={text.body} rows={14} className="min-h-72 leading-relaxed" onChange={(event) => onText({ body: event.target.value })} />}
          </Field>
          <Field label={t('examPaper.text.source')}>
            {(id) => <TextField id={id} value={text.source ?? ''} placeholder={t('examPaper.text.sourcePlaceholder')} onChange={(event) => onText({ source: event.target.value })} />}
          </Field>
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
      <div className="flex shrink-0 items-end gap-1 border-b px-2" role="tablist" aria-label={t('examPaper.editor')}>
        {TABS.map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => onTab(key)}
            className={cn(
              '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              tab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}>
            {t(`examPaper.tabs.${key}`)}<TabStatus count={counts[key]} />
          </button>
        ))}
        {tab === 'questions' && (
          <div className="ms-auto flex items-center gap-0.5 pb-1.5">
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
      <div className="min-h-0 flex-1 overflow-y-auto p-3" role="tabpanel" data-editor-scroll>
        {tab === 'infos' && <InfosTab paper={props.paper} onTemplate={props.onTemplate} onHeader={props.onHeader} />}
        {tab === 'text' && <TextTab paper={props.paper} onText={props.onText} />}
        {tab === 'questions' && (
          <QuestionsTab paper={props.paper} numbers={props.numbers} issues={props.issues} openQuestionId={props.openQuestionId}
            focusQuestionId={props.focusQuestionId} folded={props.folded} actions={props.actions} />
        )}
      </div>
    </section>
  );
}
