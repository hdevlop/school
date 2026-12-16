"use client";

import { useMemo } from 'react';
import { useWatch } from 'react-hook-form';
import { Briefcase, TriangleAlert } from 'lucide-react';
import { FormInput, NForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useDialog } from '@/shared/useDialog';
import { useStaffRoles } from '@/features/Staff/hooks/useStaffRoles';
import { jobTitleOptions, titlesWithoutAppAccess } from '@/features/Staff/config/staffOptions';
import { createJobTitleSchema, jobTitleDeletesLogin, type JobTitleFormValues } from '../config/teacherSchemas';

export const JOB_TITLE_FORM_ID = 'teacher-job-title';

/** Shown once the chosen title gives no app access: the login goes, and the admin says so. */
function LoginRemoval({ hasLogin, withoutAccess }: { hasLogin: boolean; withoutAccess: ReadonlySet<string> }) {
  const { t } = useTranslation();
  const role = useWatch({ name: 'role' }) as string | undefined;
  if (!jobTitleDeletesLogin(role, { hasLogin, withoutAccess })) return null;
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
      <p className="flex gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {t('teachers.jobTitle.noAccess')}
      </p>
      <FormInput name="removeLogin" type="checkbox" label={t('teachers.jobTitle.removeLogin')} variant="ghost" bordered={false} className="h-auto px-0" />
    </div>
  );
}

/**
 * The new job title for someone added as a teacher by mistake. The dialog's
 * primary button (form `JOB_TITLE_FORM_ID`) receives the values and saves.
 */
export default function ChangeJobTitleForm({ teacher }: { teacher: { name: string; userId?: string | null } }) {
  const { t, language } = useTranslation();
  const { pop } = useDialog();
  const { activeStaffRoles, isError } = useStaffRoles({ activeOnly: true });
  const items = useMemo(() => jobTitleOptions(activeStaffRoles, language), [activeStaffRoles, language]);
  const withoutAccess = useMemo(() => titlesWithoutAppAccess(activeStaffRoles), [activeStaffRoles]);
  const hasLogin = Boolean(teacher.userId);
  const schema = useMemo(() => createJobTitleSchema(t, { hasLogin, withoutAccess }), [t, hasLogin, withoutAccess]);
  const defaults: JobTitleFormValues = { role: '', removeLogin: false };

  return (
    <NForm id={JOB_TITLE_FORM_ID} schema={schema} defaultValues={defaults} onSubmit={(values) => { pop(values); }}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('teachers.jobTitle.description', { name: teacher.name })}</p>
        <FormInput
          name="role"
          type="combobox"
          formLabel={t('staff.table.role')}
          placeholder={t('staff.form.rolePlaceholder')}
          searchPlaceholder={t('staff.form.jobTitleSearchPlaceholder')}
          emptyMessage={t('staff.form.noJobTitlesFound')}
          items={items}
          icon={Briefcase}
          required
        />
        {isError && <p role="alert" className="text-sm text-destructive">{t('common.feedback.errorTitle')}</p>}
        <LoginRemoval hasLogin={hasLogin} withoutAccess={withoutAccess} />
      </div>
    </NForm>
  );
}
