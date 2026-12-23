'use client';

import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import AssessmentForm from '@/features/Assessments/components/AssessmentForm';
import { useAssessments } from '@/features/Assessments/hooks/useAssessments';
import { ImportDialogFrame } from './ImportToExamDialog';
import { titleFromFile } from './importTarget';

/** The assessment the files are the paper of: created here, since none is planned. */
export function ImportToAssessmentDialog({ files, initialClass, initialTeacher, onClose, onCreated }: {
  files: readonly File[]; initialClass?: string; initialTeacher?: string; onClose: () => void; onCreated: (assessmentId: string) => void;
}) {
  const { t } = useTranslation();
  const { createAssessment, isCreating } = useAssessments({ enabled: false });
  const create = async (data: unknown) => {
    const response = await createAssessment(data);
    const id = response?.data?.id;
    if (id) onCreated(id);
  };
  return (
    <ImportDialogFrame wide files={files} hint={t('examPaper.folderImport.assessmentHint')} onClose={onClose} footer={(
      <>
        <NButton type="button" variant="outline" disabled={isCreating} onClick={onClose}>{t('common.cancel')}</NButton>
        <NButton type="submit" form="assessment-form" loading={isCreating}>{t('examPaper.folderImport.submit')}</NButton>
      </>
    )}>
      <AssessmentForm onSubmit={create} embedded initialClass={initialClass} initialTeacher={initialTeacher} initialTitle={titleFromFile(files[0]?.name ?? '')} />
    </ImportDialogFrame>
  );
}
