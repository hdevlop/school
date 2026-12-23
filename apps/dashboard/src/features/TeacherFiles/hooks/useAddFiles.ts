'use client';

import { useState } from 'react';
import { toast } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { TEACHER_FILE_LIMITS } from '@sms/contracts';
import { fileRefusal } from '../config/teacherFolders';
import { useTeacherFiles } from './useTeacherFiles';

/** Adds files one after another, says which one is on its way, and names each one refused. */
export function useAddFiles() {
  const { t } = useTranslation();
  const { add } = useTeacherFiles(false);
  const [progress, setProgress] = useState<{ number: number; count: number } | null>(null);

  const addFiles = async (files: readonly File[], staffId?: string) => {
    if (progress || !files.length) return 0;
    let added = 0;
    for (const [index, file] of files.entries()) {
      setProgress({ number: index + 1, count: files.length });
      const refusal = fileRefusal(file);
      try {
        if (refusal) throw new Error(t(`teacherFiles.errors.${refusal}`).replace('{max}', String(TEACHER_FILE_LIMITS.fileBytes / 1024 / 1024)));
        await add.mutateAsync({ file, staffId });
        added += 1;
      } catch (error) {
        const reason = error instanceof Error && error.message ? error.message : t('teacherFiles.addFailed');
        toast.error(t('teacherFiles.refused', { name: file.name, reason }));
      }
    }
    setProgress(null);
    if (added) toast.success(t('teacherFiles.added', { count: added }));
    return added;
  };

  return { addFiles, progress };
}
