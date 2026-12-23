'use client';

import { useMemo } from 'react';
import { FileText } from 'lucide-react';
import { FormInput, NForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { TeacherFile } from '@sms/contracts';
import { useDialog } from '@/shared/useDialog';
import { createTeacherFileNameSchema } from '../config/teacherFileSchemas';

export function RenameFileForm({ file }: { file: TeacherFile }) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createTeacherFileNameSchema(t), [t]);
  return (
    <NForm id="teacher-file-form" schema={schema} defaultValues={{ name: file.name }} onSubmit={(values) => pop(values)}>
      <FormInput name="name" type="text" formLabel={t('teacherFiles.name')} icon={FileText} required />
    </NForm>
  );
}
