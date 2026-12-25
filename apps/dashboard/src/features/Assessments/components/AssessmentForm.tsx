'use client'

import { NErrorState, NForm, NLoadingState } from 'najm-kit'
import { FormInput } from 'najm-kit';
import { NFormSectionHeader as FormSectionHeader } from 'najm-kit';
import React, { useEffect, useRef, useMemo } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import {
  ClipboardList, FileText, Tag, Building, DoorOpen, BookOpen, User,
  Calendar, Clock, Award, Activity,
} from 'lucide-react'
import { useDialog } from '@/shared/useDialog'
import { createAssessmentSchema } from '../config/assessmentSchemas'
import { NEW_ASSESSMENT } from '../config/assessmentDefaults'
import { useTranslation } from 'najm-i18n/react'
import { buildAssessmentStatusOptions, buildAssessmentTypeOptions } from '../config/assessmentOptions'
import { useClasses } from '@/features/Classes/hooks/useClasses'
import { useSections } from '@/features/Sections/hooks/useSections'
import { useSubjects } from '@/features/Subjects/hooks/useSubjects'
import { useTeachers } from '@/features/Teachers/hooks/useTeachers'
import { localDateInput } from 'najm-kit/format'
import { useAcademicYearOptions, useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear'
import { teachingDateWithinYear } from '@/features/AcademicYears/utils/viewingYear'
import { eligibleAssessmentTeachers } from '../config/assessmentTeachers'
import { TestPartsField } from '@/features/Exams/components/TestPartsField'
import { ClassMarks } from '@/features/Exams/components/ClassMarks'
import { FormAutoSave } from '@/features/Exams/components/FormAutoSave'
import { PlanningTitleField } from '@/features/Exams/components/ExamForm'
import { usePlanningSubjects } from '@/features/Exams/planning/PlanningSubjects'
import { useViewerRole } from '@/features/Users/hooks/useViewerRole'
import { useOwnTeaching, type OwnTeaching } from '@/features/Homework/hooks/useOwnTeaching'
import { taughtClassIds, taughtSectionIds, taughtSubjectIds } from '@/features/Homework/config/homeworkTeaching'
import { defaultTotalMarks, passingMarksOf, type AssessmentPlanning } from '@sms/contracts';

type Option = { value: string; label: string };
/**
 * While its list loads, a select names the record's own value from the
 * record, never by its id (« nOfIL »): the option it lacks is added for that time.
 */
const withKnown = (options: Option[], value: string | undefined, label: string | undefined): Option[] =>
  value && label && !options.some((option) => option.value === value) ? [...options, { value, label }] : options;

const AssessmentTeacherSelect = ({ known, preferred }: { known?: string; /** Chosen as soon as they teach what is chosen above. */ preferred?: string }) => {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const { teachers, isTeachersLoading } = useTeachers();
  const [classId, sectionIds, subjectId, teacherId] = useWatch({
    name: ['classId', 'sectionIds', 'subjectId', 'teacherId'],
  });
  const teacherOptions = useMemo(() => eligibleAssessmentTeachers(
    teachers || [], classId, sectionIds || [], subjectId,
  ).map((teacher: any) => ({ value: teacher.id, label: teacher.name || teacher.email || teacher.id })),
  [teachers, classId, sectionIds, subjectId]);

  useEffect(() => {
    if (!isTeachersLoading && teachers && teacherId
      && !teacherOptions.some((option) => option.value === teacherId)) {
      setValue('teacherId', '', { shouldValidate: true, shouldDirty: true });
    }
  }, [teachers, isTeachersLoading, teacherId, teacherOptions, setValue]);
  useEffect(() => {
    if (!teacherId && preferred && teacherOptions.some((option) => option.value === preferred)) {
      setValue('teacherId', preferred, { shouldValidate: true });
    }
  }, [teacherId, preferred, teacherOptions, setValue]);

  return <FormInput
    name="teacherId"
    type="select"
    formLabel={t('assessments.form.teacher')}
    placeholder={t('assessments.form.teacherPlaceholder')}
    icon={User}
    items={isTeachersLoading ? withKnown(teacherOptions, teacherId, known) : teacherOptions}
    required
    disabled={isTeachersLoading || !classId || !sectionIds?.length || !subjectId}
  />;
};

const AssessmentGradingValidation = () => {
  const { trigger } = useFormContext();
  const [totalMarks, passingMarks] = useWatch({ name: ['totalMarks', 'passingMarks'] });
  useEffect(() => {
    void trigger('passingMarks');
  }, [totalMarks, passingMarks, trigger]);
  return null;
};

const SectionsMultiselect = ({ initialClassId, own }: { initialClassId: string; own: OwnTeaching }) => {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const { sections, isSectionsLoading } = useSections();

  const classId = useWatch({ name: 'classId' });
  const taught = useMemo(() => taughtSectionIds(own.assignments, classId), [own.assignments, classId]);

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    if (classId !== initialClassId) {
      setValue('sectionIds', []);
      setValue('sectionId', '');
    }
  }, [classId, initialClassId, setValue]);

  const sectionOptions = (sections || [])
    .filter((s) => !classId || s.classId === classId)
    .filter((s) => !taught || taught.has(s.id))
    .map((s) => ({ value: s.id, label: s.name }));

  return (
    <FormInput
      name='sectionIds'
      type='multiselect'
      formLabel={t('assessments.form.section')}
      placeholder={t('assessments.form.sectionPlaceholder')}
      icon={DoorOpen}
      items={sectionOptions}
      searchPlaceholder={t('assessments.form.searchSections')}
      emptyMessage={t('assessments.form.noSections')}
      maxDisplay={3}
      required={true}
      disabled={isSectionsLoading || !classId}
    />
  );
};

/**
 * The subject. A teacher is offered only what they teach in every chosen
 * section, as the server requires; when that is one subject it is chosen for
 * them and the field is not shown.
 */
const AssessmentSubjectSelect = ({ own, known }: { own: OwnTeaching; known?: string }) => {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const { subjects, isSubjectsLoading } = useSubjects();
  const [classId, sectionIds, subjectId] = useWatch({ name: ['classId', 'sectionIds', 'subjectId'] });
  const taught = useMemo(() => taughtSubjectIds(own.assignments, classId, sectionIds || []), [own.assignments, classId, sectionIds]);
  const options = useMemo(() => (subjects || [])
    .filter((subject: any) => !taught || taught.has(subject.id))
    .map((subject: any) => ({ value: subject.id, label: subject.code ? `${subject.name} (${subject.code})` : subject.name })),
  [subjects, taught]);
  const only = taught && !isSubjectsLoading && options.length === 1 ? options[0].value : null;
  useEffect(() => {
    if (!taught) return;
    if (only && subjectId !== only) setValue('subjectId', only, { shouldValidate: true });
    else if (!only && subjectId && !taught.has(subjectId)) setValue('subjectId', '', { shouldValidate: true, shouldDirty: true });
  }, [taught, only, subjectId, setValue]);

  if (only) return null;
  return (
    <FormInput
      name='subjectId'
      type='select'
      formLabel={t('assessments.form.subject')}
      placeholder={t('assessments.form.subjectPlaceholder')}
      icon={BookOpen}
      items={isSubjectsLoading ? withKnown(options, subjectId, known) : options}
      required={true}
      disabled={isSubjectsLoading}
    />
  );
};

const mergeDescriptionAndInstructions = (description?: string, instructions?: string) =>
  [description, instructions].filter(Boolean).join('\n\n');

/**
 * The assessment's form. In a dialog it hands its values back to the dialog.
 * In the exam builder (`embedded`) it is the first tab, for creating the
 * assessment and for changing it: no questions of the test, which the
 * paper's parts give on publishing, and the paper's own fields beside its
 * name and its status.
 */
const AssessmentForm = ({ assessment = null, defaultPlanning, onSubmit = null, embedded = false, autoSave = false, titleAside = null, statusAside = null, initialClass = '', initialTeacher = '', initialTitle, initialPaper }: {
  assessment?: any;
  /** A new assessment's class, already chosen: the Files folder it is created from. */
  initialClass?: string;
  /** A new assessment's teacher, already chosen: whose documents it is imported into. */
  initialTeacher?: string;
  /** A new assessment's name, already given: the file it is imported from. It is then typed, not chosen from the subjects. */
  initialTitle?: string;
  /** What the paper it is imported from says of itself. */
  initialPaper?: { subjectId?: string; sectionIds?: string[]; totalMarks?: number | null };
  defaultPlanning?: AssessmentPlanning;
  onSubmit?: ((data: any) => unknown) | null;
  embedded?: boolean;
  /** Saves itself once typing rests, instead of a button. */
  autoSave?: boolean;
  titleAside?: React.ReactNode;
  statusAside?: React.ReactNode;
}) => {
  const { t } = useTranslation();
  const assessmentSchema = useMemo(() => createAssessmentSchema(t), [t]);
  const { pop } = useDialog();
  const { viewingYear, isResolving } = useViewingAcademicYear();
  const { data: registeredYears, isPending: isYearsPending } = useAcademicYearOptions();
  const calendar = registeredYears?.years.find((year) => year.label === viewingYear);

  // A teacher sets up their own assessments: they name no teacher and see only where they teach.
  const { role } = useViewerRole();
  const isTeacher = role === 'teacher';
  const own = useOwnTeaching(isTeacher);

  const { classes, isClassesLoading } = useClasses();
  // In the builder an assessment is named as an exam is: its subject or one of the parts its class's
  // level is taught (Dictée, Expression orale). Without that catalog (not readable here), by hand.
  const named = embedded && initialTitle === undefined;
  const planningSubjects = usePlanningSubjects(named);
  const catalog = named && !planningSubjects.error ? planningSubjects.data : null;

  const typeOptions = buildAssessmentTypeOptions(t);
  const titleField = catalog ? (
    <PlanningTitleField catalog={catalog} classes={classes ?? []} locked={false} label={t('assessments.form.title')} />
  ) : (
    <FormInput
      name='title'
      type='text'
      formLabel={t('assessments.form.title')}
      placeholder={t('assessments.form.titlePlaceholder')}
      icon={ClipboardList}
      required={true}
    />
  );
  const statusOptions = buildAssessmentStatusOptions(t);

  const initialClassId = assessment?.classId || assessment?.class?.id || initialClass;
  const initialSectionId = assessment?.sectionId || assessment?.section?.id || '';
  const initialSectionIds = Array.isArray(assessment?.sectionIds) && assessment.sectionIds.length > 0
    ? assessment.sectionIds
    : initialSectionId
      ? [initialSectionId]
      : initialPaper?.sectionIds ?? [];
  const initialSubjectId = assessment?.subjectId || assessment?.subject?.id || initialPaper?.subjectId || '';
  const initialTeacherId = assessment?.teacherId || assessment?.teacher?.id || (isTeacher ? own.teacherId ?? '' : '');

  const initialMarks = initialPaper?.totalMarks ?? defaultTotalMarks(classes?.find(({ id }) => id === initialClassId)?.level);

  const defaultValues = {
    ...(assessment?.id && { id: assessment.id }),
    title: assessment?.title || initialTitle || '',
    description: mergeDescriptionAndInstructions(assessment?.description, assessment?.instructions),
    type: assessment?.type || NEW_ASSESSMENT.type,
    classId: initialClassId,
    sectionId: initialSectionIds[0] || '',
    sectionIds: initialSectionIds,
    subjectId: initialSubjectId,
    teacherId: initialTeacherId,
    date: assessment?.date || (calendar ? teachingDateWithinYear(localDateInput(), calendar) : undefined),
    duration: assessment?.duration ?? NEW_ASSESSMENT.duration,
    totalMarks: assessment?.totalMarks ?? initialMarks,
    passingMarks: assessment?.passingMarks ?? passingMarksOf(initialMarks),
    status: assessment?.status || NEW_ASSESSMENT.status,
    parts: assessment?.parts ?? [],
  };

  const taughtClasses = taughtClassIds(own.assignments);
  const classOptions = classes?.filter((cls) => !taughtClasses || taughtClasses.has(cls.id)).map((cls) => ({
    value: cls.id,
    // The form lists the selected year's classes only: the name alone, as everywhere else.
    label: cls.name,
  })) || [];

  const handleSubmit = async (formData) => {
    const sectionIds = [...new Set((formData.sectionIds || []).filter(Boolean))];
    // In the builder the test's questions are the paper's to set on publishing: the form never sends its own copy back.
    const { parts: _parts, ...values } = formData;
    await (onSubmit ?? pop)({
      ...(embedded ? values : formData),
      ...(isTeacher && own.teacherId ? { teacherId: own.teacherId } : {}),
      ...(!assessment?.id && defaultPlanning ? { planning: defaultPlanning } : {}),
      instructions: '',
      sectionIds,
      sectionId: sectionIds[0] || undefined,
    });
  };

  if (isResolving || isYearsPending || own.isLoading) {
    return <NLoadingState surface="panel" label={t('common.loading')} className="min-h-64" />;
  }
  if (!calendar) {
    return <NErrorState surface="panel" />;
  }

  return (
    <div className='flex flex-col justify-center items-center w-full'>
      <div className='flex flex-col h-full w-full gap-4'>
        <NForm
          key={viewingYear}
          id='assessment-form'
          schema={assessmentSchema}
          defaultValues={defaultValues}
          onSubmit={handleSubmit}
        >
          <AssessmentGradingValidation />
          {/* The marks printed on an imported paper are its own. */}
          {!assessment && !initialPaper?.totalMarks && <ClassMarks classes={classes ?? []} />}
          <div className='flex flex-col gap-4'>

            <FormSectionHeader
              icon={ClipboardList}
              title={t('assessments.form.assessmentDetails')}
            />

            {/* With the paper's heading beside the type it defaults to, the title takes its own row. */}
            {titleAside ? titleField : null}
            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              {titleAside ? null : titleField}
              <FormInput
                name='type'
                type='select'
                formLabel={t('assessments.form.type')}
                placeholder={t('assessments.form.typePlaceholder')}
                icon={Tag}
                items={typeOptions}
                required={true}
              />
              {titleAside}
            </div>

            <div className='grid grid-cols-1'>
              <FormInput
                name='description'
                type='textarea'
                formLabel={t('assessments.form.description')}
                placeholder={t('assessments.form.descriptionPlaceholder')}
                icon={FileText}
              />
            </div>

            <FormSectionHeader
              icon={BookOpen}
              title={t('assessments.form.academicContext')}
            />

            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              <FormInput
                name='classId'
                type='select'
                formLabel={t('assessments.form.class')}
                placeholder={t('assessments.form.classPlaceholder')}
                icon={Building}
                items={isClassesLoading ? withKnown(classOptions, initialClassId, assessment?.class?.name) : classOptions}
                required={true}
                disabled={isClassesLoading}
              />

              <SectionsMultiselect
                initialClassId={initialClassId}
                own={own}
              />

              <AssessmentSubjectSelect own={own}
                known={assessment?.subject?.name && (assessment.subject.code ? `${assessment.subject.name} (${assessment.subject.code})` : assessment.subject.name)} />

              {!isTeacher && <AssessmentTeacherSelect preferred={initialTeacher} known={assessment?.teacher?.name} />}
            </div>

            <FormSectionHeader
              icon={Calendar}
              title={t('assessments.form.scheduleAndGrading')}
            />

            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              <FormInput
                name='date'
                type='date'
                formLabel={t('assessments.form.date')}
                placeholder={t('assessments.form.datePlaceholder')}
                icon={Calendar}
                required={true}
              />

              <FormInput
                name='duration'
                type='number'
                formLabel={t('assessments.form.duration')}
                placeholder={t('assessments.form.durationPlaceholder')}
                icon={Clock}
                required={true}
              />

              <FormInput
                name='totalMarks'
                type='number'
                formLabel={t('assessments.form.totalMarks')}
                placeholder={t('assessments.form.totalMarksPlaceholder')}
                icon={Award}
                required={true}
              />

              <FormInput
                name='passingMarks'
                type='number'
                formLabel={t('assessments.form.passingMarks')}
                placeholder={t('assessments.form.passingMarksPlaceholder')}
                icon={Award}
                required={true}
              />

              {/* A teacher's new assessment starts scheduled: its status is set later. */}
              {!(isTeacher && !assessment?.id) && (
                <FormInput
                  name='status'
                  type='select'
                  formLabel={t('assessments.form.status')}
                  placeholder={t('assessments.form.statusPlaceholder')}
                  icon={Activity}
                  items={statusOptions}
                  required={true}
                />
              )}

              {statusAside}
            </div>

            {!embedded && <TestPartsField />}
            {autoSave && <FormAutoSave onSave={handleSubmit} schema={assessmentSchema} notSavedKey='assessments.form.notSaved' />}

          </div>
        </NForm>
      </div>
    </div>
  );
};

export default AssessmentForm;
