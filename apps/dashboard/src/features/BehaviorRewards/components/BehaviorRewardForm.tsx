'use client';

import { useEffect, useMemo } from 'react';
import { BookOpen, CalendarClock, FileBadge, FileText, Gift, Star, UserRound } from 'lucide-react';
import { useFormContext, useWatch } from 'react-hook-form';
import { FormInput, NForm, NFormSectionHeader } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { useTranslation } from 'najm-i18n/react';
import { createBehaviorRewardSchema } from '../config/behaviorRewardSchemas';
import { useStudents } from '@/features/Students/hooks/useStudents';
import { FormStudentCombobox } from '@/features/Students/components/StudentCombobox';
import { toLocalDateTimeInput } from '../behaviorRewardConstants';
import { useViewingYearCalendar } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { teachingDateWithinYear } from '@/features/AcademicYears/utils/viewingYear';
import {
  buildBehaviorRewardCategoryOptions,
  buildBehaviorRewardCertificatePlaceOptions,
  buildBehaviorRewardTypeOptions,
  buildRewardSubjectOptions,
  NO_REWARD_SUBJECT,
} from '../config/behaviorRewardOptions';
import { RewardTypePointsField } from './RewardTypePointsField';
import { RewardTemplateGenerateButton } from '@/features/RewardTemplates/components/RewardTemplateGenerateButton';
import { useSubjects } from '@/features/Subjects/hooks/useSubjects';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useOwnTeaching } from '@/features/Homework/hooks/useOwnTeaching';
import { taughtSubjectIds } from '@/features/Homework/config/homeworkTeaching';

type PlacedStudent = { id: string; classId?: string | null; sectionId?: string | null };

/**
 * The subject the behavior was in, optional. A teacher is offered only the
 * subjects they teach the pupil's section (all of theirs before a pupil is
 * chosen, or when none is taught there); with one, the field is not shown and
 * a new reward takes that subject. Other roles choose among every subject.
 */
function RewardSubjectField({ students, isNew, storedSubjectId }: {
  students: readonly PlacedStudent[]; isNew: boolean; storedSubjectId: string | null;
}) {
  const { t } = useTranslation();
  const { role } = useViewerRole();
  const isTeacher = role === 'teacher';
  const own = useOwnTeaching(isTeacher);
  const { subjects, isSubjectsLoading } = useSubjects();
  const { getValues, setValue } = useFormContext();
  const studentId = useWatch({ name: 'studentId' });
  const student = students.find((item) => item.id === studentId);
  const taught = useMemo(() => {
    if (!own.assignments) return null;
    const all = taughtSubjectIds(own.assignments, '', []);
    if (!student?.classId) return all;
    const here = taughtSubjectIds(own.assignments, student.classId, student.sectionId ? [student.sectionId] : []);
    return here && here.size > 0 ? here : all;
  }, [own.assignments, student?.classId, student?.sectionId]);
  const items = useMemo(() => buildRewardSubjectOptions(subjects || [], taught, t, storedSubjectId), [subjects, taught, t, storedSubjectId]);
  const only = taught?.size === 1 ? [...taught][0] : null;
  // An edited reward naming another subject keeps the field, to show what it names.
  const hidden = !!only && (isNew || !storedSubjectId || storedSubjectId === only);
  useEffect(() => {
    if (!isNew || !taught) return;
    const current = getValues('subjectId');
    if (only) {
      if (current !== only) setValue('subjectId', only);
    } else if (current && current !== NO_REWARD_SUBJECT && !taught.has(current)) {
      // Another pupil's section: a subject the teacher does not teach there is dropped.
      setValue('subjectId', NO_REWARD_SUBJECT);
    }
  }, [isNew, taught, only, getValues, setValue]);

  // A teacher's field waits for their subjects, so it never shows the whole list first.
  if (hidden || (isTeacher && own.isLoading)) return null;
  return (
    <FormInput
      name="subjectId"
      type="combobox"
      icon={BookOpen}
      formLabel={t('behaviorRewards.form.subject')}
      placeholder={t('behaviorRewards.form.subjectPlaceholder')}
      items={items}
      disabled={isSubjectsLoading || own.isLoading}
    />
  );
}

/** A certificate names its place, printed on it; the field shows only while the reward is a certificate. */
function CertificatePlaceField() {
  const { t } = useTranslation();
  if (useWatch({ name: 'rewardType' }) !== 'certificate') return null;
  return (
    <FormInput
      name="certificatePlace"
      type="select"
      icon={FileBadge}
      formLabel={t('behaviorRewards.form.certificatePlace')}
      placeholder={t('behaviorRewards.form.certificatePlacePlaceholder')}
      items={buildBehaviorRewardCertificatePlaceOptions(t)}
      required
    />
  );
}

const BehaviorRewardForm = ({ behaviorReward = null }: { behaviorReward?: any }) => {
  const { t } = useTranslation();
  const behaviorRewardSchema = useMemo(() => createBehaviorRewardSchema(t), [t]);
  const { pop } = useDialog();
  const { students, isStudentsLoading } = useStudents();

  const activeStudents = useMemo(() => (students || []).filter((student) => student.status === 'active'), [students]);

  const yearCalendar = useViewingYearCalendar();
  const storedDate = toLocalDateTimeInput(behaviorReward?.behaviorAt).slice(0, 10);
  const defaultValues = {
    studentId: behaviorReward?.studentId || '',
    // A new record starts on today's date inside the viewed year.
    behaviorDate: behaviorReward?.behaviorAt ? storedDate : teachingDateWithinYear(storedDate, yearCalendar),
    behaviorTime: toLocalDateTimeInput(behaviorReward?.behaviorAt).slice(11, 16),
    category: behaviorReward?.category || 'academic_effort',
    description: behaviorReward?.description || '',
    rewardType: behaviorReward?.rewardType || 'verbal_praise',
    certificatePlace: behaviorReward?.certificatePlace ?? null,
    subjectId: behaviorReward?.subject?.id || behaviorReward?.subjectId || NO_REWARD_SUBJECT,
  };

  const handleSubmit = async (formData) => {
    const { behaviorDate, behaviorTime, ...payload } = formData;
    pop({
      ...payload,
      behaviorAt: new Date(`${behaviorDate}T${behaviorTime}`).toISOString(),
      certificatePlace: payload.rewardType === 'certificate' ? payload.certificatePlace : null,
      subjectId: payload.subjectId && payload.subjectId !== NO_REWARD_SUBJECT ? payload.subjectId : null,
    });
  };

  return (
    <NForm
      id="behavior-reward-form"
      schema={behaviorRewardSchema}
      defaultValues={defaultValues}
      onSubmit={handleSubmit}
    >
      <div className="space-y-5">
        <NFormSectionHeader icon={Star} title={t('behaviorRewards.form.behaviorSection')} />

        <FormStudentCombobox
          icon={UserRound}
          formLabel={t('behaviorRewards.form.student')}
          placeholder={t('behaviorRewards.form.studentPlaceholder')}
          searchPlaceholder={t('behaviorRewards.form.studentSearch')}
          emptyMessage={t('behaviorRewards.form.noStudents')}
          students={activeStudents}
          required
          disabled={isStudentsLoading}
        />

        {/* One row, even on a phone: the short labels keep the fields aligned, and the date gets the wider column. */}
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 md:grid-cols-2 md:gap-4 [&>*]:min-w-0">
          <FormInput
            name="behaviorDate"
            type="date"
            icon={CalendarClock}
            formLabel={t('behaviorRewards.form.date')}
            required
          />
          <FormInput
            name="behaviorTime"
            type="time"
            icon={CalendarClock}
            formLabel={t('behaviorRewards.form.time')}
            required
          />
        </div>

        <RewardSubjectField
          students={activeStudents} isNew={!behaviorReward?.id}
          storedSubjectId={behaviorReward?.subject?.id || behaviorReward?.subjectId || null}
        />

        <FormInput
          name="category"
          type="select"
          icon={Star}
          formLabel={t('behaviorRewards.form.category')}
          placeholder={t('behaviorRewards.form.categoryPlaceholder')}
          items={buildBehaviorRewardCategoryOptions(t)}
          required
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormInput
            name="rewardType"
            type="select"
            icon={Gift}
            formLabel={t('behaviorRewards.form.rewardType')}
            placeholder={t('behaviorRewards.form.rewardTypePlaceholder')}
            items={buildBehaviorRewardTypeOptions(t)}
            required
          />
          <RewardTypePointsField stored={behaviorReward?.id ? { rewardType: behaviorReward.rewardType, points: behaviorReward.points } : null} />
        </div>

        <CertificatePlaceField />

        {/* FormInput's label takes text only, so the bank's button sits over the end of its row. */}
        <div className="relative">
          <FormInput
            name="description"
            type="textarea"
            icon={FileText}
            formLabel={t('behaviorRewards.form.description')}
            placeholder={t('behaviorRewards.form.descriptionPlaceholder')}
          />
          <RewardTemplateGenerateButton className="absolute end-0 top-0" />
        </div>
      </div>
    </NForm>
  );
};

export default BehaviorRewardForm;
