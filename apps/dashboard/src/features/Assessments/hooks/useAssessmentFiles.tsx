import { useMemo } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { WordFileIcon } from '@/components/FileIcons';
import type { FileTile } from '@/components/TableFilesView';
import { EXAM_FOLDERS, isListedAsFile } from '@/features/Exams/hooks/useExamFiles';
import { examSubjectLine, examTitle, type ExamRow } from '@/features/Exams/hooks/useExamsTableColumns';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { assessmentSections } from '../components/AssessmentMobileCard';

/** An assessment as the list reads it: what an exam's row holds, without its Planning. */
export type AssessmentRow = ExamRow;

/** The Assessments list as files, filed as the exams are: a folder for each class, a file for each written paper. */
export function useAssessmentFiles(canReadPaper: boolean, isFamily = false) {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  return useMemo(() => ({
    levels: EXAM_FOLDERS,
    include: (assessment: AssessmentRow) => isListedAsFile(assessment, isFamily),
    file: (assessment: AssessmentRow): FileTile => {
      const title = examTitle(assessment);
      const day = assessment.date ? displayDateOnly(assessment.date) : undefined;
      const state = canReadPaper
        ? assessment.paperStatus && t(`examPaper.status.${assessment.paperStatus}`)
        : assessment.status && t(`assessments.status.${assessment.status}`);
      return {
        icon: <WordFileIcon />,
        title,
        distinction: day,
        location: assessment.class?.name ?? undefined,
        details: [title, examSubjectLine(assessment), [assessment.class?.name, assessmentSections(assessment)].filter(Boolean).join(' '), day, state].filter(Boolean).join('\n'),
      };
    },
  }), [t, displayDateOnly, canReadPaper, isFamily]);
}
