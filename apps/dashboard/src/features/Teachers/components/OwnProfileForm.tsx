'use client';

import { useMemo, useState } from 'react';
import { IdCard, Languages, MapPin, Phone, User, UserPlus } from 'lucide-react';
import { FormInput, NAlert, NButton, NErrorState, NForm, NLoadingState } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';
import { useDialog } from '@/shared/useDialog';
import type { OwnTeacherProfile } from '@/services/teacherApi';
import { createOwnProfileSchema, ownProfileChanges, ownProfileDefaults, type OwnProfileFormValues } from '../config/ownProfile';
import { AcademicDegreesField } from './AcademicDegreesField';
import { useOwnTeacherProfile, useUpdateOwnTeacherProfile } from '../hooks/useOwnTeacherProfile';

const FORM_ID = 'own-teacher-profile';

const errorMessage = (error: any, fallback: string): string => error?.response?.data?.message || error?.message || fallback;

function OwnProfileFields({ profile }: { profile: OwnTeacherProfile }) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => createOwnProfileSchema(t), [t]);
  // The record the form opened with: a refetch behind it must not change what counts as an edit.
  const [opened] = useState(profile);
  const { mutateAsync, isPending } = useUpdateOwnTeacherProfile();
  const [failure, setFailure] = useState<string | null>(null);

  const handleSubmit = async (values: OwnProfileFormValues) => {
    setFailure(null);
    const changes = ownProfileChanges(opened, values);
    try {
      if (Object.keys(changes).length > 0) {
        await mutateAsync(changes);
        toast.success(t('teachers.success.ownProfileUpdated'));
      }
      pop();
    } catch (error) {
      setFailure(errorMessage(error, t('teachers.ownProfile.saveFailed')));
    }
  };

  return (
    <div className="flex w-full flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t('teachers.ownProfile.description')}</p>
      <NForm id={FORM_ID} schema={schema} defaultValues={ownProfileDefaults(opened)} onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <FormInput name="name" type="text" formLabel={t('teachers.ownProfile.name')} placeholder={t('teachers.form.fullNamePlaceholder')} icon={User} required />
          <FormInput name="nameAr" type="text" dir="rtl" lang="ar" formLabel={t('teachers.form.nameAr')} placeholder={t('teachers.form.nameArPlaceholder')} icon={Languages} />
          <FormInput name="cin" type="text" formLabel={t('teachers.form.cin')} placeholder={t('teachers.form.cinPlaceholder')} icon={IdCard} required />
          <div className="flex flex-col gap-1">
            <FormInput name="phone" type="phone" formLabel={t('teachers.form.phone')} placeholder={t('teachers.form.phonePlaceholder')} icon={Phone} required disabled={opened.phoneIsLogin} />
            {opened.phoneIsLogin && <p className="text-xs text-muted-foreground">{t('teachers.ownProfile.phoneIsLogin')}</p>}
          </div>
          <div className="md:col-span-2">
            <AcademicDegreesField yearRequired />
          </div>
          <div className="md:col-span-2">
            <FormInput name="address" type="textarea" formLabel={t('teachers.form.address')} placeholder={t('teachers.form.addressPlaceholder')} icon={MapPin} required />
          </div>
          <FormInput name="emergencyContact" type="text" formLabel={t('teachers.form.emergencyContactName')} placeholder={t('teachers.form.emergencyContactNamePlaceholder')} icon={UserPlus} />
          <FormInput name="emergencyPhone" type="phone" formLabel={t('teachers.form.emergencyPhone')} placeholder={t('teachers.form.emergencyPhonePlaceholder')} icon={Phone} />
        </div>
      </NForm>

      {failure && <NAlert tone="error" look="soft" description={failure} />}

      <div className="flex flex-wrap justify-end gap-2">
        <NButton type="button" variant="outline" onClick={() => pop()} disabled={isPending}>{t('common.cancel')}</NButton>
        <NButton type="submit" form={FORM_ID} loading={isPending} disabled={isPending}>{t('common.save')}</NButton>
      </div>
    </div>
  );
}

/** A teacher's own name, CIN, contacts and diplomas. Everything else on their record is the school's. */
export default function OwnProfileForm() {
  const { t } = useTranslation();
  const { data: profile, isLoading, refetch } = useOwnTeacherProfile();
  if (isLoading) return <NLoadingState surface="panel" label={t('common.loading')} className="min-h-60" />;
  // An empty form over a record that failed to load would read as having no details.
  if (!profile) return <NErrorState surface="panel" title={t('teachers.ownProfile.loadFailed')} onRetry={() => void refetch()} className="min-h-60" />;
  return <OwnProfileFields profile={profile} />;
}
