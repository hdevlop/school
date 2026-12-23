'use client';

import { formatAcademicDegree } from '@sms/contracts';
import { GraduationCap, IdCard, Languages, MapPin, Pencil, UserPlus } from 'lucide-react';
import { NButton, NSkeleton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useEditOwnProfile, useOwnTeacherProfile } from '@/features/Teachers/hooks/useOwnTeacherProfile';
import { ProfileRow, ProfileSection } from './ProfileRow';

/** What a teacher keeps up to date on their own record, with the form to change it. */
export function ProfileOwnDetails({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  const { data: profile, isLoading } = useOwnTeacherProfile(enabled);
  const editOwnProfile = useEditOwnProfile();

  if (isLoading) return <NSkeleton className="h-36 w-full rounded-2xl" />;
  if (!profile) return <p role="alert" className="text-sm text-destructive">{t('teachers.ownProfile.loadFailed')}</p>;

  const empty = t('common.notSpecified');
  const emergency = [profile.emergencyContact, profile.emergencyPhone].filter(Boolean) as string[];
  return (
    <div className="flex flex-col gap-2">
      <ProfileSection title={t('teachers.ownProfile.title')}>
        <ProfileRow icon={Languages} label={t('teachers.form.nameAr')} value={profile.nameAr ? <bdi lang="ar">{profile.nameAr}</bdi> : empty} />
        <ProfileRow icon={IdCard} label={t('teachers.form.cin')} value={profile.cin ? <bdi dir="ltr">{profile.cin}</bdi> : empty} />
        <ProfileRow icon={GraduationCap} label={t('teachers.form.academicDegrees')} value={profile.academicDegrees.length
          ? profile.academicDegrees.map((degree, index) => <span key={index} className="block wrap-break-word"><bdi>{formatAcademicDegree(degree)}</bdi></span>)
          : empty} />
        <ProfileRow icon={MapPin} label={t('teachers.form.address')} value={<span className="wrap-break-word">{profile.address || empty}</span>} />
        <ProfileRow
          icon={UserPlus}
          label={t('teachers.form.emergencyContactName')}
          value={emergency.length ? emergency.map((part) => <span key={part} className="block"><bdi>{part}</bdi></span>) : empty}
        />
      </ProfileSection>
      <NButton type="button" variant="outline" className="w-full gap-2 rounded-xl" onClick={editOwnProfile}>
        <Pencil className="size-4" aria-hidden="true" />
        {t('teachers.ownProfile.edit')}
      </NButton>
    </div>
  );
}
