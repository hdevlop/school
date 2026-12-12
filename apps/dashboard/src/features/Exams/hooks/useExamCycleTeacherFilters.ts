import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { useClasses } from '@/features/Classes/hooks/useClasses';
import { useCycles } from '@/features/Cycles/hooks/useCycles';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { SCOPE_ALL_OPTION } from '@/features/Classes/hooks/useClassSectionTableScope';
import type { ExamRow } from './useExamsTableColumns';

type Row = ExamRow & { members?: ExamRow[] };

/** A controlled filter's change: its "All" entry clears the choice. */
const choose = (set: (value: string) => void) => (value: string) => set(value === SCOPE_ALL_OPTION ? '' : value);

/** The teachers a list row stands for: a Planning row's sections can have different teachers. */
const rowTeachers = (row: Row) => (row.members ?? [row]).map((member) => member.teacher).filter((teacher) => teacher?.id);

/**
 * The Exams list's cycle and teacher filters. A cycle is its class's, read from the classes the
 * viewer already has, so the exam rows need no new field. Each filter appears only when it can
 * tell rows apart: two cycles or more (and the viewer may read cycles), two teachers or more.
 */
export function useExamCycleTeacherFilters(rows: Row[]) {
  const { t, language } = useTranslation();
  const viewer = useViewerRole();
  const canReadCycles = !viewer.isFamily && viewer.can('read:cycles');
  const { classes } = useClasses({ enabled: canReadCycles });
  const { cycles } = useCycles({ enabled: canReadCycles });
  const [chosenCycleId, setCycleId] = useState('');
  const [chosenTeacherId, setTeacherId] = useState('');

  const cycleOfClass = useMemo(() => new Map<string, string>(
    (classes ?? []).filter((item) => item.cycleId).map((item) => [item.id, item.cycleId]),
  ), [classes]);

  const cycleOptions = useMemo(() => {
    const used = new Set(rows.map((row) => cycleOfClass.get(row.class?.id ?? '')).filter(Boolean));
    return [...(cycles ?? [])]
      .filter((cycle) => used.has(cycle.id))
      .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0) || left.name.localeCompare(right.name))
      .map((cycle) => ({ value: cycle.id, label: cycle.labels?.[language] || cycle.name }));
  }, [rows, cycles, cycleOfClass, language]);

  const teacherOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const row of rows) for (const teacher of rowTeachers(row)) byId.set(teacher!.id!, teacher!.name || teacher!.id!);
    return [...byId].map(([value, label]) => ({ value, label })).sort((left, right) => left.label.localeCompare(right.label));
  }, [rows]);

  // A choice no longer listed (another year, a deleted exam) filters nothing.
  const cycleId = cycleOptions.some((option) => option.value === chosenCycleId) ? chosenCycleId : '';
  const teacherId = teacherOptions.some((option) => option.value === chosenTeacherId) ? chosenTeacherId : '';
  const showCycle = canReadCycles && cycleOptions.length > 1;
  const showTeacher = teacherOptions.length > 1;

  const all = useMemo(() => ({ value: SCOPE_ALL_OPTION, label: t('common.all') }), [t]);
  // Returned apart: the list puts the cycle before the class and the teacher after the section.
  const cycleFilters = useMemo(() => showCycle ? [{
    name: 'cycleScope',
    type: 'select',
    showIcon: false,
    placeholder: t('exams.filters.filterByCycle'),
    value: cycleId,
    onChange: choose(setCycleId),
    options: [all, ...cycleOptions],
    className: 'w-full sm:w-36 xl:w-36',
  }] : [], [t, all, showCycle, cycleId, cycleOptions]);
  const teacherFilters = useMemo(() => showTeacher ? [{
    name: 'teacherScope',
    type: 'combobox',
    showIcon: false,
    placeholder: t('exams.filters.filterByTeacher'),
    value: teacherId,
    onChange: choose(setTeacherId),
    options: [all, ...teacherOptions],
    className: 'w-full sm:w-44 xl:w-44',
  }] : [], [t, all, showTeacher, teacherId, teacherOptions]);

  const matches = useCallback((row: Row) =>
    (!cycleId || cycleOfClass.get(row.class?.id ?? '') === cycleId)
    && (!teacherId || rowTeachers(row).some((teacher) => teacher!.id === teacherId)),
  [cycleId, teacherId, cycleOfClass]);

  return { cycleFilters, teacherFilters, matches, hasSelection: Boolean(cycleId || teacherId) };
}
