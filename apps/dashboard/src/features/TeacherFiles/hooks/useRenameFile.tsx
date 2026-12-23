'use client';

import { useTranslation } from 'najm-i18n/react';
import type { TeacherFile } from '@sms/contracts';
import { useDialog } from '@/shared/useDialog';
import { RenameFileForm } from '../components/RenameFileForm';
import { useTeacherFiles } from './useTeacherFiles';

/** Asks for a file's new name, from its folder or from the lesson's own page. */
export function useRenameFile() {
  const { t } = useTranslation();
  const { openDialog } = useDialog();
  const { rename } = useTeacherFiles(false);
  return (file: TeacherFile, onRenamed?: (name: string) => void) => openDialog({
    title: t('teacherFiles.rename'),
    children: <RenameFileForm file={file} />,
    primaryButton: {
      form: 'teacher-file-form',
      text: t('teacherFiles.rename'),
      onClick: async ({ name }) => { onRenamed?.((await rename.mutateAsync({ id: file.id, name })).name); },
    },
  });
}
