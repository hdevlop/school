// The reads each warmed page opens with, built from the definitions its own
// hooks use, so a warmed answer lands under the key the page reads. Loaded
// only when a warm-up starts, after the page on screen has finished loading.

import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { yearScopedQueryOptions, type YearScopedRead } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import type { YearScope } from '@/features/AcademicYears/utils/yearScope';
import { alertListRead } from '@/features/Alerts/hooks/useAlerts';
import { announcementListRead } from '@/features/Announcements/hooks/useAnnouncements';
import { assessmentListRead } from '@/features/Assessments/hooks/useAssessments';
import { staffAttendanceRead, studentAttendanceListRead } from '@/features/Attendance/hooks/useAttendance';
import { behaviorRewardListRead } from '@/features/BehaviorRewards/hooks/useBehaviorRewards';
import { classListRead } from '@/features/Classes/hooks/useClasses';
import {
  openingRoutine, routineClassSectionsQuery, routineListQuery, routineQuery, teacherRoutineQuery,
} from '@/features/ClassRoutines/hooks/useClassRoutines';
import { readRoutineClassFilter, routineClassFilterKey, routineFilterStorage } from '@/features/ClassRoutines/store/routineClassFilter';
import type { RoutineClassSections, RoutineScheduleSummary } from '@/features/ClassRoutines/types';
import { competencyMonths, defaultMonth, rosterDay } from '@/features/Competencies/config/competencyLevels';
import {
  competencyAssignmentsRead, competencyCatalogRead, competencyEvaluationsRead, competencySheetRead, openingCompetencyAssignment,
} from '@/features/Competencies/hooks/useCompetencies';
import { teacherOverviewQuery } from '@/features/Dashboard/hooks/useTeacherDashboard';
import { disciplineListRead } from '@/features/Discipline/hooks/useDiscipline';
import { eventListRead } from '@/features/Events/hooks/useEvents';
import { examListRead } from '@/features/Exams/hooks/useExams';
import { expenseListRead } from '@/features/Financial/Expenses/hooks/useExpenses';
import { feeListRead, feeSummaryRead } from '@/features/Financial/Fees/hooks/useFees';
import { pendingChecksQuery } from '@/features/Financial/Operations/hooks/pendingChecksQuery';
import { payrollPeriodRead, payrollRosterRead } from '@/features/Financial/Payroll/hooks/usePayroll';
import { resolveFeeRosterSelection } from '@/features/Financial/Fees/utils/feeRosterSelection';
import type { CompetencyAssignment, MassarRound, MassarSheetRow } from '@sms/contracts';
import { localDateInput } from 'najm-kit/format';
import { massarRead } from '@/features/Massar/hooks/useMassar';
import { classOrder } from '@/features/Massar/config/massarModel';
import { homeworkListRead } from '@/features/Homework/hooks/useHomework';
import { parentListRead } from '@/features/Parents/hooks/useParents';
import { sectionListRead } from '@/features/Sections/hooks/useSections';
import { studentListRead, studentsOnDateRead } from '@/features/Students/hooks/useStudents';
import { teacherListRead } from '@/features/Teachers/hooks/useTeachers';
import { getFeeTypesApi } from '@/services/feeTypeApi';
import { getStaffAttendanceRosterApi } from '@/services/staffApi';
import { getActiveStaffRolesApi } from '@/services/staffRolesApi';
import { getSubjectsApi } from '@/services/subjectApi';

export type WarmupContext = {
  client: QueryClient;
  scope: YearScope;
  /** The day a register opens on: today, kept inside the viewed year. */
  registerDate: string;
  /** That day when the viewed year's calendar holds it: the student register then lists who was placed on it. */
  rosterDay: string | undefined;
  /** The students page reads fee types only for someone who can add a student. */
  canCreateStudents: boolean;
  /** The Massar page reads the year's setup only for someone who manages Massar. */
  canManageMassar: boolean;
  /** A parent or student: the competencies page opens on a child's sheet, not a class. */
  isFamily: boolean;
  /** The signed-in account and its role: the timetable's class list is cached per reader. */
  userId: string | undefined;
  role: string | undefined;
  /** The month the payroll page opens on, or none before the year's calendar is known. */
  payrollPeriod: string | undefined;
  /** A slow connection: each page's main reads only, not the extra ones it may open next. */
  light?: boolean;
};

// An answer this recent is not asked for again: the page on screen, or an
// earlier warmed page, has just read it.
const FRESH_MS = 30_000;

type Warm = (context: WarmupContext) => Promise<unknown>[];

const year = (read: YearScopedRead): Warm => ({ client, scope }) =>
  [client.fetchQuery({ ...yearScopedQueryOptions(read, scope), staleTime: FRESH_MS })];

// A read that is not year-scoped, under the key its page's hook uses.
const plain = (options: { queryKey: QueryKey; queryFn: () => Promise<unknown> }): Warm => ({ client }) =>
  [client.fetchQuery({ ...options, staleTime: FRESH_MS })];

// The key `useEntityCRUD(entity).useGetAll()` caches its list under.
const entityList = (entity: string, fetch: () => Promise<unknown>): Warm => ({ client }) =>
  [client.fetchQuery({ queryKey: [entity], queryFn: fetch, staleTime: FRESH_MS })];

const reads = (...warms: Warm[]): Warm => (context) => warms.flatMap((warm) => warm(context));

const classesAndSections = reads(year(classListRead), year(sectionListRead));
const feeTypes = entityList('feeTypes', getFeeTypesApi);
const subjects = entityList('subjects', getSubjectsApi);

// The fees page opens on its default class and section, chosen from the lists.
// "All classes" is warmed too: the whole school's list is the one people
// switch to, and it is the slowest the server builds.
const feesPage: Warm = (context) => {
  const [classes, sections] = classesAndSections(context);
  const list = Promise.all([classes, sections]).then(([classList, sectionList]: any[]) => {
    const { classId, sectionId } = resolveFeeRosterSelection(classList?.data ?? [], sectionList?.data ?? [], null);
    if (!classId || classId === 'all') return undefined;
    return year(feeListRead({ classId, sectionId: sectionId || undefined }))(context)[0];
  });
  // Asked after the opening list, so the page's own first answer comes first.
  const allClasses = context.light ? undefined : list.catch(() => undefined).then(() => year(feeListRead())(context)[0]);
  return [classes, sections, list, ...(allClasses ? [allClasses] : []), ...feeTypes(context), ...year(feeSummaryRead())(context)];
};

// The Massar page opens on the latest Contrôle, its first class and that class's first subject:
// the same choice is made here, so the sheet on screen when it opens is already read.
const massarPage: Warm = (context) => {
  const rounds = year(massarRead('/rounds'))(context)[0];
  const opening = rounds.then(async (answer) => {
    const list = ((answer as { data?: MassarRound[] } | undefined)?.data ?? []);
    const latest = [...list].sort((a, b) => a.term - b.term || a.exam - b.exam).at(-1);
    if (!latest) return undefined;
    const answered = await year(massarRead(`/sheets?roundId=${encodeURIComponent(latest.id)}`))(context)[0] as { data?: MassarSheetRow[] } | undefined;
    const sheets = answered?.data ?? [], firstClass = [...new Set(sheets.map((sheet) => sheet.className))].sort(classOrder)[0];
    const first = sheets.find((sheet) => sheet.className === firstClass);
    return first ? year(massarRead(`/sheets/${encodeURIComponent(first.id)}`))(context)[0] : undefined;
  });
  if (context.light) return [rounds, opening];
  return [rounds, opening, ...year(massarRead('/availability'))(context), ...(context.canManageMassar ? year(massarRead('/setup'))(context) : [])];
};

// The competencies page opens on this month (kept inside the year) and, for
// staff, on its first class and subject; a family opens on its first child's
// sheet. The same choices are made here, from the page's own helpers.
const competenciesPage: Warm = (context) => {
  const today = localDateInput(new Date());
  const month = defaultMonth(competencyMonths(context.scope.academicYear), today);
  if (context.isFamily) {
    const children = year(studentListRead)(context)[0];
    const sheet = children.then((answer) => {
      const first = ((answer as { data?: Array<{ id: string }> } | undefined)?.data ?? [])[0];
      return first ? year(competencySheetRead(first.id, month))(context)[0] : undefined;
    });
    return [children, sheet];
  }
  const assignments = year(competencyAssignmentsRead)(context)[0];
  const opening = assignments.then((answer) => {
    const assignment = openingCompetencyAssignment((answer as { data?: CompetencyAssignment[] } | undefined)?.data ?? []);
    if (!assignment) return undefined;
    const id = assignment.teacherAssignmentId;
    return Promise.all([...year(competencyCatalogRead(id))(context), ...year(competencyEvaluationsRead(id, month))(context)]);
  });
  return [assignments, opening, ...year(studentsOnDateRead(rosterDay(month, today)))(context)];
};

// A teacher's timetable is their own week. Anyone else opens on the first
// class with a week, its first section and that section's published week;
// with a saved class checklist, or as a monitor, they open on all classes,
// whose weeks are left for the page to read; on a slow connection, so is the one week.
const classRoutinesPage: Warm = (context) => {
  const { scope: { academicYear }, userId, role } = context;
  if (role === 'teacher') {
    const [overview] = plain(teacherOverviewQuery())(context);
    const week = overview.then((answer) => {
      const teacherId = (answer as { data?: { teacher?: { id?: string } } } | undefined)?.data?.teacher?.id;
      return teacherId ? plain(teacherRoutineQuery(teacherId, academicYear))(context)[0] : undefined;
    });
    return [overview, week];
  }
  if (!academicYear || !userId) return [];
  const [choices] = plain(routineClassSectionsQuery(academicYear, { id: userId, role }))(context);
  const [weeks] = plain(routineListQuery({ academicYear }))(context);
  const listsOnly = context.light || role === 'monitor'
    || readRoutineClassFilter(routineFilterStorage(), routineClassFilterKey(userId, academicYear)) !== undefined;
  const opening = listsOnly ? undefined : Promise.all([choices, weeks]).then(([choiceAnswer, weekAnswer]) => {
    const { classes = [], sections = [] } = (choiceAnswer as { data?: Partial<RoutineClassSections> } | undefined)?.data ?? {};
    const schedules = (weekAnswer as { data?: RoutineScheduleSummary[] } | undefined)?.data ?? [];
    const withWeeks = new Set(schedules.map((schedule) => schedule.sectionId));
    const firstClass = classes.find((item) => item.academicYear === academicYear && schedules.some((schedule) => schedule.classId === item.id));
    const section = sections.find((item) => item.classId === firstClass?.id && withWeeks.has(item.id));
    const week = section ? openingRoutine(schedules.filter((schedule) => schedule.sectionId === section.id)) : undefined;
    return week ? plain(routineQuery(week.id))(context)[0] : undefined;
  });
  return [choices, weeks, ...(opening ? [opening] : [])];
};

const PAGE_READS: Record<string, Warm> = {
  '/massar': massarPage,
  '/attendance/students': (context) => [
    ...classesAndSections(context),
    ...year(studentAttendanceListRead)(context),
    ...year(context.rosterDay ? studentsOnDateRead(context.rosterDay) : studentListRead)(context),
  ],
  '/students': (context) => [
    ...classesAndSections(context),
    ...year(studentListRead)(context),
    ...(context.canCreateStudents ? feeTypes(context) : []),
  ],
  '/fees': feesPage,
  // Grades are read per exam once one is picked; the pickers and the roster are what open.
  '/grades': (context) => [
    ...reads(subjects, classesAndSections, year(teacherListRead), year(examListRead), year(studentListRead))(context),
    // Notes reads Massar's parts behind its own permission, which opening the page already took.
    ...year(massarRead('/sources', '/massar-grades'))(context),
  ],
  '/competencies': competenciesPage,
  '/attendance/staff': (context) => [
    ...entityList(`staff-attendance-roster:${context.registerDate}`, () => getStaffAttendanceRosterApi(context.registerDate))(context),
    ...entityList('staff-roles-active', getActiveStaffRolesApi)(context),
    ...year(staffAttendanceRead(context.registerDate))(context),
  ],
  '/assessments': reads(classesAndSections, year(assessmentListRead)),
  '/announcements': reads(year(classListRead), year(announcementListRead)),
  '/alerts': reads(classesAndSections, year(alertListRead)),
  '/discipline': reads(classesAndSections, year(disciplineListRead)),
  '/behavior-rewards': reads(classesAndSections, year(behaviorRewardListRead)),
  '/parents': reads(classesAndSections, year(parentListRead)),
  '/teachers': reads(subjects, year(teacherListRead), year(classListRead)),
  '/expenses': year(expenseListRead),
  '/calendar': reads(year(eventListRead), year(announcementListRead)),
  '/homework': reads(classesAndSections, year(homeworkListRead)),
  '/class-routines': classRoutinesPage,
  '/financial-operations': plain(pendingChecksQuery),
  '/payroll': (context) => [
    ...year(payrollRosterRead)(context),
    ...(context.payrollPeriod ? year(payrollPeriodRead(context.payrollPeriod))(context) : []),
  ],
  '/fee-types': feeTypes,
};

/** Pages with opening reads; the warm-up's priority list names only these. */
export const WARMABLE_PAGES = Object.keys(PAGE_READS);

/**
 * Reads `href`'s opening data into the cache. Settles when every read has
 * answered; a refused or failed read is left for the page to ask again.
 */
export async function warmPageData(href: string, context: WarmupContext): Promise<void> {
  const warm = PAGE_READS[href];
  if (warm) await Promise.allSettled(warm(context));
}
