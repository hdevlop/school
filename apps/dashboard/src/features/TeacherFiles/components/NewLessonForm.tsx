'use client';

import { useMemo } from 'react';
import { FileText, Languages } from 'lucide-react';
import { FormInput, NForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useDialog } from '@/shared/useDialog';
import { LESSON_LANGUAGE_VALUES, createLessonSchema } from '../config/teacherFileSchemas';

export function NewLessonForm() {
  const { t, language } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createLessonSchema(t), [t]);
  const own = LESSON_LANGUAGE_VALUES.find((value) => value === language) ?? 'fr';
  return (
    <NForm id="lesson-form" schema={schema} defaultValues={{ name: '', language: own }} onSubmit={(values) => pop(values)}>
      <div className="grid gap-4">
        <FormInput name="name" type="text" formLabel={t('teacherFiles.lesson.title')} icon={FileText} required />
        <FormInput name="language" type="select" formLabel={t('teacherFiles.lesson.language')} icon={Languages} required
          items={LESSON_LANGUAGE_VALUES.map((value) => ({ value, label: t(`languages.${value}`) }))} />
      </div>
    </NForm>
  );
}
