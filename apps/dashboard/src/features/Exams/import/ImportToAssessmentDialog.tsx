'use client';

import { useId, useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { NativeSelect, NButton, NLoadingState } from 'najm-kit';
import { localDateInput } from 'najm-kit/format';
import { useTranslation } from 'najm-i18n/react';
import { compareClassNames, defaultTotalMarks, passingMarksOf } from '@sms/contracts';
import { useAcademicYearOptions, useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { teachingDateWithinYear } from '@/features/AcademicYears/utils/viewingYear';
import AssessmentForm from '@/features/Assessments/components/AssessmentForm';
import { NEW_ASSESSMENT } from '@/features/Assessments/config/assessmentDefaults';
import { useAssessments } from '@/features/Assessments/hooks/useAssessments';
import { useSections } from '@/features/Sections/hooks/useSections';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { ImportDialogFrame, ImportNote } from './ImportToExamDialog';
import { titleFromFile } from './importTarget';
import { placeOf, saysPlace, teachersOf } from './paperHeading';
import { useImportTeachers, usePaperHeading } from './usePaperHeading';

/** The shortest title an assessment takes. */
const TITLE = 3;

/**
 * The assessment the files are the paper of: created here, since none is
 * planned. A paper that says its class or its subject is confirmed on one
 * card, which asks only what is missing; any other fills the whole form.
 */
export function ImportToAssessmentDialog({ files, initialClass, initialTeacher, onClose, onCreated }: {
  files: readonly File[]; initialClass?: string; initialTeacher?: string; onClose: () => void; onCreated: (assessmentId: string) => void;
}) {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();
  const { role } = useViewerRole();
  const ids = { class: useId(), subject: useId(), teacher: useId() };
  const { createAssessment, isCreating } = useAssessments({ enabled: false });
  const { isReading, heading, classes, subjects } = usePaperHeading(files);
  const { teachers, isLoading: isTeachingLoading } = useImportTeachers(initialTeacher);
  const { sections } = useSections();
  const { viewingYear } = useViewingAcademicYear();
  const { data: years } = useAcademicYearOptions();
  const calendar = years?.years.find((year) => year.label === viewingYear);
  const [asked, setAsked] = useState<{ classId?: string; subjectId?: string; teacherId?: string }>({});
  const [editing, setEditing] = useState(false);

  const read = saysPlace(heading) ? heading : null;
  const { first, place } = useMemo(() => {
    if (!read) return { first: null, place: null };
    const teaching = teachers.flatMap(({ assignments }) => assignments ?? []);
    return {
      // What was read, before anything is chosen here: it says which fields to ask, and they stay.
      first: placeOf(read, { classes, teaching, folder: initialClass }),
      place: placeOf(read, { classes, teaching, folder: asked.classId ?? initialClass, subjectId: asked.subjectId }),
    };
  }, [read, teachers, classes, initialClass, asked.classId, asked.subjectId]);

  const title = titleFromFile(files[0]?.name ?? '');
  const totalMarks = heading?.marks ?? defaultTotalMarks(classes.find(({ id }) => id === place?.classId)?.level);
  const date = calendar ? teachingDateWithinYear(localDateInput(), calendar) : undefined;
  const able = place?.classId && place.subjectId ? teachersOf(teachers, place.classId, place.subjectId) : [];
  const teacher = able.find(({ id }) => id === asked.teacherId) ?? (able.length === 1 ? able[0] : undefined);
  const isPending = isReading || (read !== null && isTeachingLoading);
  // A class other than the folder's or the teacher's is looked at in the form, never passed over.
  const card = !editing && first !== null && !first.otherLevels.length && (first.classId ? first.subjectIds : first.classIds).length > 0 && title.length >= TITLE && date !== undefined;

  const create = async (data: unknown) => {
    const response = await createAssessment(data);
    const id = response?.data?.id;
    if (id) onCreated(id);
  };
  const confirm = async () => {
    if (!place?.classId || !place.subjectId || !teacher) return;
    try {
      await create({
        title, description: '', instructions: '', ...NEW_ASSESSMENT, totalMarks, passingMarks: passingMarksOf(totalMarks), date,
        classId: place.classId, sectionIds: teacher.sectionIds, sectionId: teacher.sectionIds[0], subjectId: place.subjectId, teacherId: teacher.id,
      });
    } catch {
      // Said by `useAssessments` already; the card stays, to try again or to change it.
    }
  };

  const nameIn = (list: ReadonlyArray<{ id: string; name: string }>, id?: string) => list.find((item) => item.id === id)?.name ?? '';
  const optionsIn = (list: ReadonlyArray<{ id: string; name: string }>, some: string[], compare = (one: string, other: string) => one.localeCompare(other)) =>
    some.map((id) => ({ value: id, label: nameIn(list, id) })).sort((one, other) => compare(one.label, other.label));
  const ask = (id: string, label: string, value: string | undefined, options: Array<{ value: string; label: string }>, choose: (value: string) => void) => (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <NativeSelect id={id} value={value ?? ''} placeholder={value ? undefined : label} options={options} onChange={(event) => choose(event.target.value)} />
    </div>
  );

  const summary = () => {
    if (!first || !place) return null;
    const sectionNames = (teacher?.sectionIds ?? []).map((id) => sections?.find((section) => section.id === id)?.name).filter(Boolean).sort().join(', ');
    const known = [[nameIn(classes, place.classId), sectionNames].filter(Boolean).join(' '), nameIn(subjects, place.subjectId)].filter(Boolean);
    return (
      <div className="grid gap-4">
        <div className="grid gap-1 rounded-lg border bg-card p-4">
          {known.length > 0 && <p className="text-lg font-semibold">{known.map((part, at) => <span key={at}>{at > 0 && ' · '}<bdi>{part}</bdi></span>)}</p>}
          <p className="text-sm text-muted-foreground">
            {[t(`assessments.type.${NEW_ASSESSMENT.type}`), displayDateOnly(date), t('examPaper.folderImport.minutes', { count: NEW_ASSESSMENT.duration }), `/${totalMarks}`, role === 'teacher' ? null : teacher?.name]
              .filter(Boolean).map((part, at) => <span key={at}>{at > 0 && ' · '}<bdi>{part}</bdi></span>)}
          </p>
        </div>
        {(!first.classId || !first.subjectId || able.length > 1) && (
          <div className="grid gap-4 sm:grid-cols-2">
            {!first.classId && ask(ids.class, t('examPaper.folderImport.class'), place.classId, optionsIn(classes, first.classIds, compareClassNames), (classId) => setAsked({ classId }))}
            {!first.subjectId && place.classId && ask(ids.subject, t('examPaper.folderImport.subject'), place.subjectId, optionsIn(subjects, place.subjectIds), (subjectId) => setAsked(({ classId }) => ({ classId, subjectId })))}
            {able.length > 1 && ask(ids.teacher, t('assessments.form.teacher'), teacher?.id, able.map(({ id, name }) => ({ value: id, label: name })), (teacherId) => setAsked((now) => ({ ...now, teacherId })))}
          </div>
        )}
      </div>
    );
  };

  return (
    <ImportDialogFrame wide={!card && !isPending} files={files} hint={t(card ? 'examPaper.folderImport.readHint' : 'examPaper.folderImport.assessmentHint')} onClose={onClose} footer={(
      <>
        <NButton type="button" variant="outline" disabled={isCreating} onClick={onClose}>{t('common.cancel')}</NButton>
        {card && !isPending && <NButton type="button" variant="outline" disabled={isCreating} onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</NButton>}
        {card || isPending
          ? <NButton type="button" loading={isCreating} disabled={isPending || !teacher} onClick={() => void confirm()}>{t('examPaper.folderImport.submit')}</NButton>
          : <NButton type="submit" form="assessment-form" loading={isCreating}>{t('examPaper.folderImport.submit')}</NButton>}
      </>
    )}>
      {isPending ? <NLoadingState surface="panel" className="min-h-40" /> : card ? summary() : (
        <div className="grid gap-4">
          {first && first.otherLevels.length > 0 && <ImportNote>{t('examPaper.folderImport.otherClass', { level: first.otherLevels.join(' / ') })}</ImportNote>}
          <AssessmentForm onSubmit={create} embedded initialClass={place?.classId ?? initialClass} initialTeacher={teacher?.id ?? initialTeacher} initialTitle={title}
            initialPaper={{ subjectId: place?.subjectId, sectionIds: teacher?.sectionIds, totalMarks: heading?.marks }} />
        </div>
      )}
    </ImportDialogFrame>
  );
}
