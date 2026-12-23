'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, Plus } from 'lucide-react';
import { cn, NButton, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import ExamForm from '../../components/ExamForm';
import { useExams } from '../../hooks/useExams';
import AssessmentForm from '@/features/Assessments/components/AssessmentForm';
import { useAssessments } from '@/features/Assessments/hooks/useAssessments';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';
import { assessmentKind } from '../config/paperLabels';
import { emptyPaper, type EditorTab } from '../config/examPaperModel';
import { MINISTRY_EMBLEM } from '../config/paperDocument';
import { PaperPreview } from './PaperPreview';
import { useNewPaperFields } from './PaperHeaderForm';

const TABS: readonly EditorTab[] = ['infos', 'questions'];

/**
 * Évaluations › Examens › Créer: the exam builder before its exam exists. Its
 * first tab is the exam's form; creating the exam opens the builder on it, where
 * the paper is written (Texte support, Questions) and a template chosen. An
 * assessment is created the same way, its own form in the first tab.
 */
export default function NewExamEditor({ owner = 'exams', initialClass }: {
  owner?: PaperOwner;
  /** The class an exam or assessment created from a Files folder starts with. */
  initialClass?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { createExam, isCreating: isCreatingExam } = useExams({ enabled: false });
  const { createAssessment, isCreating: isCreatingAssessment } = useAssessments({ enabled: false });
  const isCreating = owner === 'exams' ? isCreatingExam : isCreatingAssessment;
  const { school } = useSchoolPrintBranding('fr');
  const config = PAPER_OWNERS[owner];
  const PageIcon = FEATURE_ICONS[config.icon];
  // The words of the page name what is created: an exam, or an assessment.
  const copy = owner === 'exams' ? 'examPaper.new' : 'examPaper.newAssessment';
  const formId = owner === 'exams' ? 'exam-form' : 'assessment-form';

  const { statusAside, showPoints } = useNewPaperFields();

  // Whether to print points, chosen here, is the first paper's; its Contrôle follows the exam's day.
  const create = async (data) => {
    const response = owner === 'exams' ? await createExam(data) : await createAssessment(data);
    const id = response?.data?.id;
    if (!id) return;
    router.replace(`${config.paperPath(id)}?points=${showPoints ? 1 : 0}`);
  };

  const blank = useMemo(() => ({
    // A new assessment heads with the form's default type (« Arrêt bilan »), not « Contrôle continu ».
    ...emptyPaper({ header: { school: school.name, kind: 'continuous', showPoints, ...(owner === 'assessments' ? { session: assessmentKind('mock', 'fr') } : {}) } }),
    parts: [],
  }), [school.name, showPoints, owner]);
  const createButton = (
    <NButton type="submit" form={formId} size="sm" loading={isCreating}>
      <Plus className="size-4" aria-hidden />{t(`${copy}.create`)}
    </NButton>
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border bg-card px-2 py-1.5 lg:px-3">
        <div className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 sm:flex">
          <PageIcon className="size-4 text-primary" aria-hidden />
        </div>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <nav aria-label={t('examPaper.breadcrumb')} className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              <Link href={config.list} className="hover:text-foreground hover:underline">{t(config.navigation)}</Link>
              <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
            </nav>
            <h1 className="truncate px-1 py-0.5 text-base font-bold leading-tight">{t(`${copy}.title`)}</h1>
          </div>
          <p className="px-1 text-xs text-muted-foreground">{t(`${copy}.hint`)}</p>
        </div>
        {createButton}
      </header>

      <div className="grid min-h-0 flex-1 gap-2 min-[1180px]:grid-cols-2">
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card" aria-label={t('examPaper.editor')}>
          <div className="flex shrink-0 items-end gap-1 border-b px-2" role="tablist" aria-label={t('examPaper.editor')}>
            {TABS.map((key) => {
              const tab = (
                <button key={key} type="button" role="tab" aria-selected={key === 'infos'} disabled={key !== 'infos'}
                  className={cn(
                    '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium',
                    key === 'infos' ? 'border-primary text-primary' : 'cursor-not-allowed border-transparent text-muted-foreground/60',
                  )}>
                  {t(`examPaper.tabs.${key}`)}
                </button>
              );
              // The paper is written once its exam exists.
              return key === 'infos' ? tab : <SimpleTooltip key={key} content={t(`${copy}.createFirst`)}><span>{tab}</span></SimpleTooltip>;
            })}
          </div>
          <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto p-4">
            {owner === 'exams'
              ? <ExamForm onSubmit={create} embedded statusAside={statusAside} initialClass={initialClass} />
              : <AssessmentForm onSubmit={create} embedded statusAside={statusAside} initialClass={initialClass} />}
            <div className="justify-self-end">{createButton}</div>
          </div>
        </section>

        <section className="hidden min-h-0 flex-col overflow-hidden rounded-xl border bg-card min-[1180px]:flex" aria-label={t('examPaper.preview.title')}>
          <div className="flex min-h-11 shrink-0 items-center bg-primary px-3 py-1.5 text-primary-foreground">
            <h2 className="text-xs font-semibold uppercase tracking-wide">{t('examPaper.preview.title')}</h2>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-muted/70 p-4">
            <div className="relative mx-auto w-fit">
              <PaperPreview paper={blank} numbers={new Map()} activeQuestionId={null} showKey={false}
                // Shown, not printed: the page's own paths, the same on the server and in the browser.
                logo={school.logo || null} ministry={MINISTRY_EMBLEM}
                emptyText={t(`${copy}.previewHint`)} style={{ zoom: 0.72 }} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
