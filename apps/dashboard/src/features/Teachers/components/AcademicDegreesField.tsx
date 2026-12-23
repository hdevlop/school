'use client';

import { CalendarDays, GraduationCap } from 'lucide-react';
import { DynamicArray, FormInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

/** A teacher's diplomas, each with the year it was obtained. */
export function AcademicDegreesField({ yearRequired = false }: { yearRequired?: boolean }) {
  const { t } = useTranslation();
  return (
    <DynamicArray
      name="academicDegrees"
      title={t('teachers.form.degree')}
      addLabel={t('teachers.form.addDegree')}
      emptyLabel={t('teachers.form.noDegrees')}
      onAdd={(append) => append({ title: '', year: null })}
    >
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <FormInput name="title" type="text" formLabel={t('teachers.form.degree')} placeholder={t('teachers.form.degreePlaceholder')} icon={GraduationCap} required />
        <FormInput name="year" type="number" formLabel={t('teachers.form.degreeYear')} placeholder="2015" icon={CalendarDays} required={yearRequired} />
      </div>
    </DynamicArray>
  );
}
