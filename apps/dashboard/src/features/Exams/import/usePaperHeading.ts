'use client';

import { useEffect, useMemo, useState } from 'react';
import { useClasses } from '@/features/Classes/hooks/useClasses';
import { useOwnTeaching } from '@/features/Homework/hooks/useOwnTeaching';
import { useSubjects } from '@/features/Subjects/hooks/useSubjects';
import { useTeachers } from '@/features/Teachers/hooks/useTeachers';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { readHeading, type HeadingSubject, type ImportTeacher, type PaperHeading } from './paperHeading';
import { paperTopText } from './paperHeadingText';

type NamedClass = { id: string; name: string; level?: string | null };
const NONE: never[] = [];

/** What the chosen files say at their top; null for photos, and for a paper without words to read. */
export function usePaperHeading(files: readonly File[]): {
  isReading: boolean; text: string; heading: PaperHeading | null; classes: NamedClass[]; subjects: HeadingSubject[];
} {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let shown = true;
    void paperTopText(files).then((read) => { if (shown) setText(read); });
    return () => { shown = false; };
  }, [files]);
  const { classes: allClasses, isClassesLoading } = useClasses();
  const { subjects: allSubjects, isSubjectsLoading } = useSubjects();
  const classes = (allClasses ?? NONE) as NamedClass[], subjects = (allSubjects ?? NONE) as HeadingSubject[];
  const heading = useMemo(() => (text ? readHeading(text, { classes, subjects }) : null), [text, classes, subjects]);
  return { isReading: text === null || (text !== '' && (isClassesLoading || isSubjectsLoading)), text: text ?? '', heading, classes, subjects };
}

/** Who the paper may be of: a teacher themself, the teacher whose folder it is, or anyone. */
export function useImportTeachers(teacherId?: string): { teachers: ImportTeacher[]; isLoading: boolean } {
  const { role } = useViewerRole();
  const isTeacher = role === 'teacher';
  const own = useOwnTeaching(isTeacher);
  const { teachers, isTeachersLoading } = useTeachers({ enabled: !isTeacher });
  return useMemo(() => {
    if (isTeacher) return { teachers: own.teacherId ? [{ id: own.teacherId, assignments: own.assignments }] : NONE, isLoading: own.isLoading };
    const all = (teachers ?? NONE) as ImportTeacher[];
    return { teachers: teacherId ? all.filter(({ id }) => id === teacherId) : all, isLoading: isTeachersLoading };
  }, [isTeacher, own, teachers, isTeachersLoading, teacherId]);
}
