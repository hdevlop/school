'use client'

import { NErrorState, NForm, NLoadingState, toast } from 'najm-kit'
import { FormInput } from 'najm-kit';
import { NFormSectionHeader as FormSectionHeader } from 'najm-kit';
import React, { useEffect, useRef, useMemo } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import {
  GraduationCap, FileText, Tag, Building, DoorOpen, BookOpen, User,
  Calendar, Clock, Award, Activity, Hash, ClipboardCheck,
} from 'lucide-react'
import { z } from 'zod'
import { classControlNumber, controlLabel, controlTests, examStatusOn, subjectPaperLanguage, subjectsForLevel, type ExamControl } from '@sms/contracts'
import { usePlanningSubjects } from '../planning/PlanningSubjects'
import { useExamControls } from '../planning/useExamControls'
import { useDialog } from '@/shared/useDialog'
import { createExamSchema } from '../config/examSchemas'
import { TestPartsField } from './TestPartsField'
import { ExamTitleField } from './ExamTitleField'
import { examTitleGroups } from '../config/examTitleOptions'
import { useTranslation } from 'najm-i18n/react'
import { buildExamStatusOptions, buildExamTypeOptions, EXAM_STATUS_TRANSLATION_PREFIX } from '../config/examOptions'
import { useSchoolFormat } from '@/hooks/useSchoolFormat'
import { useClasses } from '@/features/Classes/hooks/useClasses'
import { useSections } from '@/features/Sections/hooks/useSections'
import { useSubjects } from '@/features/Subjects/hooks/useSubjects'
import { useTeachers } from '@/features/Teachers/hooks/useTeachers'
import { useViewerRole } from '@/features/Users/hooks/useViewerRole'
import { localDateInput } from 'najm-kit/format'
import { useAcademicYearOptions, useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear'
import { teachingDateWithinYear } from '@/features/AcademicYears/utils/viewingYear'
import { LockedField } from './LockedField'

const SectionsMultiselect = ({ initialClassId, locked = false }: { initialClassId: string; locked?: boolean }) => {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const { sections, isSectionsLoading } = useSections();

  const classId = useWatch({ name: 'classId' });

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
    .map((s) => ({ value: s.id, label: s.name }));

  return (
    <FormInput
      name='sectionIds'
      type='multiselect'
      formLabel={t('exams.form.section')}
      placeholder={t('exams.form.sectionPlaceholder')}
      icon={DoorOpen}
      items={sectionOptions}
      searchPlaceholder={t('exams.form.searchSections')}
      emptyMessage={t('exams.form.noSections')}
      maxDisplay={3}
      required={true}
      disabled={locked || isSectionsLoading || !classId}
    />
  );
};

/** How long typing rests before an embedded form saves itself. */
const AUTO_SAVE_DELAY_MS = 800;

/**
 * Saves the form by itself once typing rests, when it is valid: the exam
 * builder's first tab has no save button, like the rest of the paper. A change
 * still waiting is saved when the form closes (another tab, another page) and
 * the page asks before a reload drops it. A form that cannot be saved says
 * why, once per reason, instead of keeping the change on screen only.
 */
const AutoSave = ({ onSave, schema }: { onSave: (data: any) => Promise<void>; schema: z.ZodType }) => {
  const { t } = useTranslation();
  const { trigger, getValues } = useFormContext();
  const values = useWatch();
  const latest = useRef(onSave);
  const pending = useRef(false);
  const told = useRef('');
  useEffect(() => { latest.current = onSave; }, [onSave]);

  const serialized = JSON.stringify(values);
  // The values as opened, then as last sent: only a difference from them is saved.
  const sent = useRef(serialized);

  const run = useRef(async () => {});
  run.current = async () => {
    pending.current = false;
    if (await trigger()) {
      told.current = '';
      const data = getValues();
      sent.current = JSON.stringify(data);
      await latest.current(data);
      return;
    }
    const reason = schema.safeParse(getValues()).error?.issues[0]?.message ?? '';
    if (reason === told.current) return;
    told.current = reason;
    toast.error(t('exams.form.notSaved'), { description: reason || undefined });
  };

  // Compared, not counted: an effect run twice (React's strict mode) or a value put back is no change.
  useEffect(() => {
    if (serialized === sent.current) { pending.current = false; return; }
    pending.current = true;
    const timer = setTimeout(() => { void run.current(); }, AUTO_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [serialized]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!pending.current) return;
      void run.current();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (pending.current) void run.current();
    };
  }, []);
  return null;
};

/**
 * The Contrôle a new exam is sat in, among the year's Contrôles (once its
 * class is chosen, those its class sits in its subject, numbered for that
 * class as Planning numbers them).
 * Choosing one gives the exam that Contrôle's first day: its paper then
 * prints that Contrôle, as it does a Planning exam's.
 */
const ControlField = ({ controls, subjects }: { controls: readonly ExamControl[]; subjects: ReadonlyArray<{ id: string; name: string }> }) => {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  const { setValue, getValues, getFieldState } = useFormContext();
  const [classId, subjectId, controlId, title] = useWatch({ name: ['classId', 'subjectId', 'controlId', 'title'] }) as [string, string, string, string];
  // Written as the paper will print it: in Arabic for an Arabic subject or part (« الإملاء »).
  const subjectName = subjects.find((subject) => subject.id === subjectId)?.name;
  const language = subjectPaperLanguage(subjectName) === 'ar' || subjectPaperLanguage(title) === 'ar' ? 'ar' : 'fr';
  // Before the class is chosen, every Contrôle of the year, numbered in its semester; then the class's own, numbered for it.
  const items = useMemo(() => controls
    .filter((control) => !classId || ((control.derived || control.classIds.includes(classId)) && controlTests(control, subjectId || null)))
    .map((control) => ({
      control,
      number: classId
        ? classControlNumber(controls, control, classId, subjectId || null)
        : controls.filter((other) => other.term === control.term).findIndex((other) => other.id === control.id) + 1,
    }))
    .filter(({ number }) => number > 0)
    .map(({ control, number }) => ({ value: control.id, label: controlLabel({ term: control.term, number }, language), from: control.dateFrom })), [controls, classId, subjectId, language]);
  // What the Contrôle fills in is said, not done silently: its day, and the status that day gives (DatedStatus).
  const told = useRef('');
  useEffect(() => {
    if (!controlId) return;
    const chosen = items.find((item) => item.value === controlId);
    if (!chosen) { setValue('controlId', ''); return; }
    if (getValues('date') === chosen.from) return;
    setValue('date', chosen.from, { shouldValidate: true });
    if (told.current === `${controlId}:${chosen.from}`) return;
    told.current = `${controlId}:${chosen.from}`;
    const filled = [t('exams.form.filledDate', { date: displayDateOnly(chosen.from) })];
    if (!getFieldState('status').isDirty) {
      filled.push(t('exams.form.filledStatus', { status: t(`${EXAM_STATUS_TRANSLATION_PREFIX}.${examStatusOn('scheduled', chosen.from, localDateInput())}`) }));
    }
    toast.info(t('exams.form.filledFromControl', { fields: filled.join(' · ') }));
  }, [controlId, items, setValue, getValues, getFieldState, displayDateOnly, t]);
  return (
    <FormInput
      name='controlId'
      type='select'
      formLabel={t('examPaper.header.control')}
      placeholder={t('examPaper.header.controlPlaceholder')}
      icon={ClipboardCheck}
      items={items.map(({ value, label }) => ({ value, label }))}
      required={true}
    />
  );
};

type PlanningCatalog = NonNullable<ReturnType<typeof usePlanningSubjects>['data']>;

/**
 * The exam's name, chosen as Planning names its exams: the chosen subject, or
 * one of its parts as the class's level is taught it (Dictée, Expression
 * orale), among the subjects this account may plan in that class. Before the
 * subject is chosen, every name is offered, and choosing one sets the subject.
 * A name the exam already has that the lists lack stays offered as it is.
 */
const TitleField = ({ catalog, classes, locked }: { catalog: PlanningCatalog; classes: ReadonlyArray<{ id: string; name: string }>; locked: boolean }) => {
  const { setValue, getValues } = useFormContext();
  const [classId, subjectId, title] = useWatch({ name: ['classId', 'subjectId', 'title'] }) as [string, string, string];
  const level = classes.find((cls) => cls.id === classId)?.name;
  const subjects = useMemo(() => {
    const allowed = classId && catalog.plannable ? new Set(catalog.plannable[classId] ?? []) : null;
    return (level ? subjectsForLevel(catalog.subjects, catalog.levels ?? [], level) : catalog.subjects)
      .filter((subject) => !allowed || allowed.has(subject.id))
      .filter((subject) => !subjectId || subject.id === subjectId);
  }, [catalog, classId, level, subjectId]);
  const choices = useMemo(
    () => subjects.flatMap((subject) => [subject.name, ...subject.subSubjects.map((part) => part.name)].map((name) => ({ name, subjectId: subject.id }))),
    [subjects],
  );
  const groups = useMemo(() => examTitleGroups(subjects, title), [subjects, title]);
  // A name of one subject only, chosen before the subject: the subject follows.
  useEffect(() => {
    if (!title || getValues('subjectId')) return;
    const owners = [...new Set(choices.filter((choice) => choice.name === title).map((choice) => choice.subjectId))];
    if (owners.length === 1) setValue('subjectId', owners[0], { shouldValidate: true });
  }, [title, choices, getValues, setValue]);
  // Another subject chosen: a name it does not have is cleared (never on opening, so an exam keeps its own).
  const lastSubject = useRef(subjectId);
  useEffect(() => {
    if (lastSubject.current === subjectId) return;
    lastSubject.current = subjectId;
    const current = getValues('title');
    if (subjectId && current && !choices.some((choice) => choice.name === current)) setValue('title', '');
  }, [subjectId, choices, getValues, setValue]);
  // Chosen under a subject, the name brings it when none is chosen yet.
  const onSubject = (id: string) => {
    if (!getValues('subjectId')) setValue('subjectId', id, { shouldValidate: true });
  };
  return <ExamTitleField groups={groups} disabled={locked} onSubject={onSubject} />;
};

/**
 * A new exam's status follows its day until it is chosen by hand: a day
 * passed is done, today's under way, a later one planned (`examStatusOn`).
 */
const DatedStatus = () => {
  const { setValue, getFieldState } = useFormContext();
  const date = useWatch({ name: 'date' }) as string | undefined;
  useEffect(() => {
    if (!date || getFieldState('status').isDirty) return;
    setValue('status', examStatusOn('scheduled', date, localDateInput()));
  }, [date, getFieldState, setValue]);
  return null;
};

/** A teacher creating an exam sets it for themselves: the form takes their own record, not a choice. */
const OwnTeacher = ({ teacherId }: { teacherId: string | undefined }) => {
  const { setValue, getValues } = useFormContext();
  useEffect(() => {
    if (teacherId && getValues('teacherId') !== teacherId) setValue('teacherId', teacherId);
  }, [teacherId, getValues, setValue]);
  return null;
};

const mergeDescriptionAndInstructions = (description?: string, instructions?: string) =>
  [description, instructions].filter(Boolean).join('\n\n');

/**
 * The exam's form. In a dialog it hands its values back to the dialog. In the
 * exam builder (`embedded`) it is one form for creating the exam and for
 * changing it, the same fields in the same places: no type (a new exam is a
 * class test; a standardized paper comes from its template, and the exam's
 * type follows the paper's) and no description; what Planning owns shows
 * locked, and only a school-wide account creating an exam picks its teacher.
 */
const ExamForm = ({ exam = null, onSubmit = null, embedded = false, autoSave = false, titleAside = null, statusAside = null }: {
  exam?: any;
  onSubmit?: ((data: any) => unknown) | null;
  /** In the exam builder: no Planning note, and no questions of the test, which the paper's parts give on publishing. */
  embedded?: boolean;
  /** Saves itself once typing rests, instead of a button. */
  autoSave?: boolean;
  /** In the builder, the paper's own fields placed in the form: beside the exam's name (its Contrôle) and its status (printing points). */
  titleAside?: React.ReactNode;
  statusAside?: React.ReactNode;
}) => {
  const { t } = useTranslation();
  const examSchema = useMemo(() => createExamSchema(t), [t]);
  // Planning owns a planned exam's title, lessons, date, class, subject and teacher; the rest is the exam's own.
  const planned = Boolean(exam?.planningEntryId);
  // A dialog leaves out what Planning owns; the builder shows it, locked, so creating and changing look alike.
  const hidden = planned && !embedded;
  const locked = planned && embedded;
  const plannedSchema = useMemo(() => examSchema.pick({ type: true, totalMarks: true, passingMarks: true, roomNumber: true, status: true, parts: true }), [examSchema]);
  // A new exam in the builder is sat in one of Planning's Contrôles, which gives it its day; with none in the year, it is dated by hand.
  const creating = embedded && !exam;
  const { isSchoolWide, userId } = useViewerRole();
  const { controls, isLoading: isControlsLoading } = useExamControls(creating);
  const byControl = creating && (controls?.length ?? 0) > 0;
  // Only a school-wide account creating an exam in the builder chooses its teacher.
  const choosesTeacher = !embedded || (!exam && isSchoolWide);
  // An exam changed in the builder checks only what the form shows and sends: a field it
  // neither shows nor sends (the test's questions, the description, a teacher it may not
  // choose) must not stop every other change from being saved.
  const schema = useMemo(
    () => (byControl ? examSchema.extend({ controlId: z.string().min(1, t('examPaper.new.controlRequired')) })
      : planned ? plannedSchema
        : embedded && exam ? examSchema.omit({ parts: true, description: true, instructions: true, ...(choosesTeacher ? {} : { teacherId: true as const }) })
          : examSchema),
    [byControl, choosesTeacher, embedded, exam, examSchema, planned, plannedSchema, t],
  );
  const { pop } = useDialog();
  const { viewingYear, isResolving } = useViewingAcademicYear();
  const { data: registeredYears, isPending: isYearsPending } = useAcademicYearOptions();
  const calendar = registeredYears?.years.find((year) => year.label === viewingYear);

  const { classes, isClassesLoading } = useClasses();
  // In the builder the exam is named as Planning names its exams; without that catalog (not readable here), by hand.
  const planningSubjects = usePlanningSubjects(embedded);
  const catalog = embedded && !planningSubjects.error ? planningSubjects.data : null;
  const { subjects, isSubjectsLoading } = useSubjects();
  const { teachers, isTeachersLoading } = useTeachers();

  const ownTeacherId = embedded && !exam && !isSchoolWide
    ? teachers?.find((teacher) => teacher.userId && teacher.userId === userId)?.id
    : undefined;

  const typeOptions = buildExamTypeOptions(t);
  const statusOptions = buildExamStatusOptions(t);

  const initialClassId = exam?.classId || exam?.class?.id || '';
  const initialSectionId = exam?.sectionId || exam?.section?.id || '';
  const initialSectionIds = Array.isArray(exam?.sectionIds) && exam.sectionIds.length > 0
    ? exam.sectionIds
    : initialSectionId
      ? [initialSectionId]
      : [];
  const initialSubjectId = exam?.subjectId || exam?.subject?.id || '';
  const initialTeacherId = exam?.teacherId || exam?.teacher?.id || '';

  const defaultValues = {
    ...(exam?.id && { id: exam.id }),
    ...(byControl && { controlId: '' }),
    title: exam?.title || '',
    description: mergeDescriptionAndInstructions(exam?.description, exam?.instructions),
    // A new exam in the builder is a class test until a template makes its paper a standardized one.
    type: exam?.type || (embedded ? 'test' : 'midterm'),
    classId: initialClassId,
    sectionId: initialSectionIds[0] || '',
    sectionIds: initialSectionIds,
    subjectId: initialSubjectId,
    teacherId: initialTeacherId,
    date: exam?.date || (calendar ? teachingDateWithinYear(localDateInput(), calendar) : undefined),
    startTime: exam?.startTime || '',
    endTime: exam?.endTime || '',
    duration: exam?.duration ?? 60,
    // The database returns "20.00": the form shows 20.
    totalMarks: Number(exam?.totalMarks ?? 20),
    passingMarks: Number(exam?.passingMarks ?? 10),
    roomNumber: exam?.roomNumber ?? undefined,
    status: exam?.status || 'scheduled',
    parts: exam?.parts ?? [],
  };

  const classOptions = classes?.map((cls) => ({
    value: cls.id,
    // The form lists the selected year's classes only: the name alone, as everywhere else.
    label: cls.name,
  })) || [];

  const subjectOptions = subjects?.map((s) => ({
    value: s.id,
    label: s.code ? `${s.name} (${s.code})` : s.name,
  })) || [];

  const teacherOptions = teachers?.map((t) => ({
    value: t.id,
    label: t.name || t.email || t.id,
  })) || [];

  const done = (data: any) => {
    const send = onSubmit ?? pop;
    if (!embedded) return send(data);
    // The test's questions are the paper's to set on publishing: the form never sends its own copy back.
    // Nor, once the exam exists, its type or description: the paper's type sets the one, Planning or the dialog the other.
    const { parts: _parts, type, description: _description, instructions: _instructions, teacherId, ...rest } = data;
    return send(exam ? (choosesTeacher ? { ...rest, teacherId } : rest) : { ...rest, teacherId, type });
  };
  const handleSubmit = async (formData) => {
    // The Contrôle has given the exam its day; the exam does not keep it.
    const { controlId: _controlId, ...values } = formData as Record<string, any>;
    // A planned exam sends only its own fields; Planning keeps the rest, shown locked here.
    if (planned) {
      await done(embedded ? Object.fromEntries(Object.entries(values).filter(([key]) => key in plannedSchema.shape)) : values);
      return;
    }
    const sectionIds = [...new Set((values.sectionIds || []).filter(Boolean))];
    await done({
      ...values,
      instructions: '',
      sectionIds,
      sectionId: sectionIds[0] || undefined,
      startTime: values.startTime || undefined,
      endTime: values.endTime || undefined,
    });
  };

  if (isResolving || isYearsPending || (creating && isControlsLoading) || (embedded && planningSubjects.isLoading && !planningSubjects.error)) {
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
          id='exam-form'
          schema={schema}
          defaultValues={defaultValues}
          onSubmit={handleSubmit}
        >
          <div className='flex flex-col gap-4'>

            <FormSectionHeader
              icon={GraduationCap}
              title={t('exams.form.examDetails')}
            />

            {hidden && <p className='text-sm text-muted-foreground'>{t('exams.fromPlanningHint')}</p>}

            <div className={embedded && !titleAside && !byControl ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
              {!hidden && <LockedField locked={locked}>{catalog ? <TitleField catalog={catalog} classes={classes ?? []} locked={locked} /> : <FormInput
                name='title'
                type='text'
                formLabel={t('exams.form.title')}
                placeholder={t('exams.form.titlePlaceholder')}
                icon={GraduationCap}
                required={true}
                disabled={locked}
              />}</LockedField>}

              {byControl ? <ControlField controls={controls} subjects={subjects ?? []} /> : titleAside}
              {!embedded && <FormInput
                name='type'
                type='select'
                formLabel={t('exams.form.type')}
                placeholder={t('exams.form.typePlaceholder')}
                icon={Tag}
                items={typeOptions}
                required={true}
              />}
            </div>

            {!hidden && !embedded && <div className='grid grid-cols-1'>
              <FormInput
                name='description'
                type='textarea'
                formLabel={t('exams.form.description')}
                placeholder={t('exams.form.descriptionPlaceholder')}
                icon={FileText}
              />
            </div>}

            {!hidden && <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              <LockedField locked={locked}><FormInput
                name='classId'
                type='select'
                formLabel={t('exams.form.class')}
                placeholder={t('exams.form.classPlaceholder')}
                icon={Building}
                items={classOptions}
                disabled={locked || isClassesLoading}
              /></LockedField>

              <LockedField locked={locked}><SectionsMultiselect initialClassId={initialClassId} locked={locked} /></LockedField>

              <LockedField locked={locked}><FormInput
                name='subjectId'
                type='select'
                formLabel={t('exams.form.subject')}
                placeholder={t('exams.form.subjectPlaceholder')}
                icon={BookOpen}
                items={subjectOptions}
                required={true}
                disabled={locked || isSubjectsLoading}
              /></LockedField>

              {choosesTeacher && <FormInput
                name='teacherId'
                type='select'
                formLabel={t('exams.form.teacher')}
                placeholder={t('exams.form.teacherPlaceholder')}
                icon={User}
                items={teacherOptions}
                required={true}
                disabled={isTeachersLoading}
              />}
            </div>}

            <FormSectionHeader
              icon={Calendar}
              title={t('exams.form.scheduleAndGrading')}
            />

            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              {/* A planned exam's day is Planning's, and a new one's its Contrôle's: both place it in that Contrôle. */}
              {!planned && !byControl && <FormInput
                name='date'
                type='date'
                formLabel={t('exams.form.date')}
                placeholder={t('exams.form.datePlaceholder')}
                icon={Calendar}
                required={true}
                disabled={locked}
              />}

              <FormInput
                name='roomNumber'
                type='number'
                formLabel={t('exams.form.roomNumber')}
                placeholder={t('exams.form.roomNumberPlaceholder')}
                icon={Hash}
              />

              {!hidden && <LockedField locked={locked}><FormInput
                name='duration'
                type='number'
                formLabel={t('exams.form.duration')}
                placeholder={t('exams.form.durationPlaceholder')}
                icon={Clock}
                required={true}
                disabled={locked}
              /></LockedField>}

              <FormInput
                name='totalMarks'
                type='number'
                formLabel={t('exams.form.totalMarks')}
                placeholder={t('exams.form.totalMarksPlaceholder')}
                icon={Award}
                required={true}
              />

              <FormInput
                name='passingMarks'
                type='number'
                formLabel={t('exams.form.passingMarks')}
                placeholder={t('exams.form.passingMarksPlaceholder')}
                icon={Award}
                required={true}
              />

              <FormInput
                name='status'
                type='select'
                formLabel={t('exams.form.status')}
                placeholder={t('exams.form.statusPlaceholder')}
                icon={Activity}
                items={statusOptions}
                required={true}
              />
              {statusAside}
            </div>

            {!embedded && <TestPartsField />}
            {ownTeacherId && <OwnTeacher teacherId={ownTeacherId} />}
            {!exam && <DatedStatus />}
            {autoSave && <AutoSave onSave={handleSubmit} schema={schema} />}

          </div>
        </NForm>
      </div>
    </div>
  );
};

export default ExamForm;
