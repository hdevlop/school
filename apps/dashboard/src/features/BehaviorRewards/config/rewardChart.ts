import { compareClassNames, examPlanningSemester } from '@sms/contracts';
import { todayInTimeZone } from '@/hooks/schoolDateFormat';
import { orderByCycle } from '@/features/Attendance/config/rosterPrint';

/** A pupil as the students list gives it: the class and section of their latest placement in the year. */
export type ChartStudent = {
  id: string;
  name?: string | null;
  arabicName?: string | null;
  status?: string | null;
  classId?: string | null;
  sectionId?: string | null;
  massarPosition?: number | null;
  class?: { id?: string | null; name?: string | null } | null;
  section?: { id?: string | null; name?: string | null } | null;
  /** The pupil's photo, which the star of the week's card shows. */
  image?: string | null;
};

/** A reward as the rewards list gives it: the section is where the pupil sat when it was given. */
export type ChartReward = {
  studentId: string;
  sectionId?: string | null;
  behaviorAt: string;
  points?: number | null;
  category?: string | null;
  awardedBy?: string | null;
  /** `isTeacher` false: an administrator gave it, and the sheet does not name them (see `markTeachers`). */
  awardedByUser?: { id?: string | null; name?: string | null; isTeacher?: boolean | null } | null;
};

/**
 * One column of the chart, both days included: a school week when the chart
 * covers a month, a month (`month` set) when it covers a semester or the year.
 */
export type ChartColumn = { from: string; to: string; month?: string };

/** What a chart covers: a month by weeks, or a semester or the year by months. */
export type ChartPeriod =
  | { kind: 'month'; month: string }
  | { kind: 'semester'; semester: 1 | 2 }
  | { kind: 'year' };

export type ChartPupil = {
  id: string;
  name: string;
  arabicName: string;
  /** Rewards received in each column, in the columns' order. */
  stars: number[];
  total: number;
  points: number;
};

export type RewardChartSection = {
  id: string;
  className: string;
  sectionName: string;
  columns: ChartColumn[];
  pupils: ChartPupil[];
  total: number;
  /** Who gave the rewards on the chart, by name: the sheet names the teacher when there is one. */
  awardedBy: string[];
};

type Translate = (key: string, params?: Record<string, unknown>) => string;

const MONTH_KEYS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthIndex = (date: string) => Number(date.slice(5, 7)) - 1;

/** "Novembre 2026", from the catalog so Arabic reads the Moroccan month names the app uses. */
export function chartMonthLabel(month: string, t: Translate) {
  const key = MONTH_KEYS[monthIndex(month)];
  return `${key ? t(`common.monthsLong.${key}`) : month} ${month.slice(0, 4)}`;
}

/** The period as the print dialog and the title name it. */
export function chartPeriodLabel(period: ChartPeriod, t: Translate) {
  if (period.kind === 'month') return chartMonthLabel(period.month, t);
  return period.kind === 'semester'
    ? t(`behaviorRewards.chart.semester${period.semester}`)
    : t('behaviorRewards.chart.wholeYear');
}

/** "du 23 au 29 Novembre 2026", the first day's month named only when it differs. */
export function weekLabel(week: ChartColumn, t: Translate) {
  const day = (date: string) => String(Number(date.slice(8, 10)));
  const month = (date: string) => t(`common.monthsLong.${MONTH_KEYS[monthIndex(date)]}`);
  const sameMonth = week.from.slice(0, 7) === week.to.slice(0, 7);
  return t('behaviorRewards.star.weekRange', {
    from: sameMonth ? day(week.from) : `${day(week.from)} ${month(week.from)}`,
    to: `${day(week.to)} ${month(week.to)} ${week.to.slice(0, 4)}`,
  });
}

const iso = (date: Date) => date.toISOString().slice(0, 10);
const isSchoolDay = (date: Date) => date.getUTCDay() >= 1 && date.getUTCDay() <= 5;
const lastDayOf = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/**
 * The month's weeks, Monday to Sunday, cut at the month's first and last day.
 * A piece with fewer than two weekdays at either end (a month starting on a
 * Sunday, or ending on a Monday) joins its neighbour, so no column covers a
 * single day or only a weekend.
 */
export function monthWeeks(month: string): ChartColumn[] {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1;
  const pieces: Date[][] = [];
  for (let day = 1; day <= lastDayOf(month); day += 1) {
    const date = new Date(Date.UTC(year, index, day));
    if (!pieces.length || date.getUTCDay() === 1) pieces.push([]);
    pieces[pieces.length - 1].push(date);
  }
  const short = (piece: Date[]) => piece.filter(isSchoolDay).length < 2;
  if (pieces.length > 1 && short(pieces[0])) pieces.splice(0, 2, [...pieces[0], ...pieces[1]]);
  if (pieces.length > 1 && short(pieces[pieces.length - 1])) pieces.splice(-2, 2, [...pieces[pieces.length - 2], ...pieces[pieces.length - 1]]);
  return pieces.map((piece) => ({ from: iso(piece[0]), to: iso(piece[piece.length - 1]) }));
}

const monthColumn = (month: string): ChartColumn => ({ from: `${month}-01`, to: `${month}-${String(lastDayOf(month)).padStart(2, '0')}`, month });

/**
 * The chart's columns: a month's weeks, or a month per column for a semester
 * (Massar's: September to January, then February to June) or the whole year.
 * `yearMonths` are the school year's teaching months.
 */
export function periodColumns(period: ChartPeriod, yearMonths: readonly string[]): ChartColumn[] {
  if (period.kind === 'month') return monthWeeks(period.month);
  const months = period.kind === 'semester'
    ? yearMonths.filter((month) => examPlanningSemester(month) === period.semester)
    : yearMonths;
  return months.map(monthColumn);
}

/** A period as a select value: `month:2026-11`, `semester:1`, `year`. */
export function periodKey(period: ChartPeriod) {
  return period.kind === 'month' ? `month:${period.month}` : period.kind === 'semester' ? `semester:${period.semester}` : 'year';
}

export function parsePeriodKey(key: string): ChartPeriod | null {
  if (key === 'year') return { kind: 'year' };
  const [kind, value] = key.split(':');
  if (kind === 'month' && /^\d{4}-\d{2}$/.test(value ?? '')) return { kind: 'month', month: value };
  if (kind === 'semester' && (value === '1' || value === '2')) return { kind: 'semester', semester: Number(value) as 1 | 2 };
  return null;
}

/**
 * What the print dialog offers, the current month first: the year's months up
 * to today, most recent first, then each semester that has begun, then the year.
 */
export function chartPeriods(yearMonths: readonly string[], today: string): ChartPeriod[] {
  const current = today.slice(0, 7);
  const begun = yearMonths.filter((month) => month <= current);
  const months = (begun.length ? begun : yearMonths.slice(0, 1)).slice().reverse();
  const semesters = ([1, 2] as const).filter((semester) => months.some((month) => examPlanningSemester(month) === semester));
  return [
    ...months.map((month) => ({ kind: 'month', month }) as const),
    ...semesters.map((semester) => ({ kind: 'semester', semester }) as const),
    { kind: 'year' },
  ];
}

/** The school day a reward was given on, in the school's time zone. */
export function rewardDay(behaviorAt: string, timeZone: string) {
  const date = new Date(behaviorAt);
  return Number.isNaN(date.getTime()) ? '' : todayInTimeZone(timeZone, date);
}

type ChartOptions = {
  columns: readonly ChartColumn[];
  timeZone: string;
  /** The rewards table's class and section filters; neither prints every section. */
  classId?: string;
  sectionId?: string;
};

/**
 * Marks whether each reward's giver is a teacher, from the user ids of the
 * school's teachers. A null list (the reader may not list teachers) marks
 * nothing, and every giver is named.
 */
export function markTeachers<Reward extends ChartReward>(rewards: readonly Reward[], teacherUserIds: ReadonlySet<string> | null): Reward[] {
  if (!teacherUserIds) return [...rewards];
  return rewards.map((reward) => {
    const giver = reward.awardedByUser?.id ?? reward.awardedBy;
    if (!giver || !reward.awardedByUser) return reward;
    return { ...reward, awardedByUser: { ...reward.awardedByUser, isTeacher: teacherUserIds.has(giver) } };
  });
}

/**
 * The teacher a sheet names for a reward. A reward an administrator gave still
 * counts its star, but its giver is not printed as the class's teacher.
 */
const teacherOf = (reward: ChartReward) =>
  (reward.awardedByUser?.isTeacher === false ? '' : reward.awardedByUser?.name?.trim()) || '';

/**
 * One chart per section: the active pupils placed in it who received a
 * reward there over the columns, in Massar's order, their rewards counted by
 * column. A pupil with no star is left off, and so is a section where nobody
 * was rewarded. A reward given in another section (before a transfer) stays
 * on that section's chart. `rewards` is what the table shows, its filters applied.
 */
export function buildRewardCharts(
  students: readonly ChartStudent[],
  rewards: readonly ChartReward[],
  { columns, timeZone, classId, sectionId }: ChartOptions,
): RewardChartSection[] {
  const columnOf = (day: string) => columns.findIndex((column) => day >= column.from && day <= column.to);
  const placed = orderByCycle(students.filter((student) => student.status === 'active'
    && student.sectionId
    && (!sectionId || student.sectionId === sectionId)
    && (!classId || student.classId === classId)));

  const sections = new Map<string, RewardChartSection>();
  const pupils = new Map<string, ChartPupil>();
  placed.forEach((student) => {
    const id = student.sectionId!;
    let section = sections.get(id);
    if (!section) {
      section = { id, className: student.class?.name ?? '', sectionName: student.section?.name ?? '', columns: [...columns], pupils: [], total: 0, awardedBy: [] };
      sections.set(id, section);
    }
    const pupil: ChartPupil = {
      id: student.id,
      name: student.name?.trim() ?? '',
      arabicName: student.arabicName?.trim() ?? '',
      stars: columns.map(() => 0),
      total: 0,
      points: 0,
    };
    section.pupils.push(pupil);
    pupils.set(`${id}:${student.id}`, pupil);
  });

  rewards.forEach((reward) => {
    const section = reward.sectionId ? sections.get(reward.sectionId) : undefined;
    const pupil = section && pupils.get(`${section.id}:${reward.studentId}`);
    if (!section || !pupil) return;
    const column = columnOf(rewardDay(reward.behaviorAt, timeZone));
    if (column < 0) return;
    pupil.stars[column] += 1;
    pupil.total += 1;
    pupil.points += reward.points ?? 0;
    section.total += 1;
    const teacher = teacherOf(reward);
    if (teacher && !section.awardedBy.includes(teacher)) section.awardedBy.push(teacher);
  });

  return [...sections.values()]
    .filter((section) => section.total > 0)
    .map((section) => ({ ...section, pupils: section.pupils.filter((pupil) => pupil.total > 0) }))
    .sort((a, b) => compareClassNames(a.className, b.className)
      || a.sectionName.localeCompare(b.sectionName, 'fr', { numeric: true }));
}

/** The stars a pupil can earn in a month: what the suggested class goal counts on. */
export const STARS_PER_PUPIL_MONTH = 4;

/**
 * The pupils of a section in the table's class and section filters: the
 * active ones on its roll, averaged over the sections when several print.
 * Null when none is found, so no goal is suggested.
 */
export function sectionSize(students: readonly ChartStudent[], { classId, sectionId }: { classId?: string; sectionId?: string }) {
  const counts = new Map<string, number>();
  for (const student of students) {
    if (student.status !== 'active' || !student.sectionId) continue;
    if (classId && student.classId !== classId) continue;
    if (sectionId && student.sectionId !== sectionId) continue;
    counts.set(student.sectionId, (counts.get(student.sectionId) ?? 0) + 1);
  }
  if (!counts.size) return null;
  return Math.round([...counts.values()].reduce((sum, count) => sum + count, 0) / counts.size);
}

/**
 * A goal a class reaches in time: about four stars a pupil a month over the
 * period's months, to the nearest ten. 25 pupils for a month: 100.
 */
export function suggestedGoal(pupils: number, period: ChartPeriod, yearMonths: readonly string[]) {
  const months = period.kind === 'month' ? 1 : Math.max(periodColumns(period, yearMonths).length, 1);
  return Math.min(9999, Math.max(10, Math.round((pupils * STARS_PER_PUPIL_MONTH * months) / 10) * 10));
}

/** How far a section's stars have gone toward the class goal, from 0 to 1. */
export function goalProgress(total: number, goal: number) {
  return goal > 0 ? Math.min(1, total / goal) : 0;
}

/**
 * The school weeks, Monday to Sunday, that have begun inside the year's
 * teaching days, the current one first: what the star of the week offers.
 */
export function recentWeeks(today: string, startsOn: string, endsOn: string, count = 8): ChartColumn[] {
  const day = new Date(`${(today < endsOn ? today : endsOn)}T00:00:00Z`);
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const weeks: ChartColumn[] = [];
  while (weeks.length < count) {
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    if (iso(sunday) < startsOn) break;
    weeks.push({ from: iso(monday), to: iso(sunday) });
    monday.setUTCDate(monday.getUTCDate() - 7);
  }
  return weeks;
}

export type StarOfTheWeek = {
  sectionId: string;
  className: string;
  sectionName: string;
  week: ChartColumn;
  pupil: Pick<ChartPupil, 'id' | 'name' | 'arabicName'>;
  /** Rewards that week, and their points. */
  count: number;
  points: number;
  /** What the rewards were for, most frequent first. */
  categories: string[];
  awardedBy: string[];
};

/**
 * Each section's star of the week: the pupil with the most rewards there that
 * week, then the most points, then first in Massar's order. The table's
 * filters apply, so a teacher who searches one pupil names that pupil.
 */
export function starsOfTheWeek(
  students: readonly ChartStudent[],
  rewards: readonly ChartReward[],
  { week, timeZone, classId, sectionId }: { week: ChartColumn; timeZone: string; classId?: string; sectionId?: string },
): StarOfTheWeek[] {
  const charts = buildRewardCharts(students, rewards, { columns: [week], timeZone, classId, sectionId });
  return charts.map((chart) => {
    const star = chart.pupils.reduce((best, pupil) => (pupil.total > best.total
      || (pupil.total === best.total && pupil.points > best.points) ? pupil : best));
    const theirs = rewards.filter((reward) => reward.studentId === star.id && reward.sectionId === chart.id
      && (() => { const day = rewardDay(reward.behaviorAt, timeZone); return day >= week.from && day <= week.to; })());
    const counts = new Map<string, number>();
    theirs.forEach((reward) => { if (reward.category) counts.set(reward.category, (counts.get(reward.category) ?? 0) + 1); });
    const awardedBy = [...new Set(theirs.map(teacherOf).filter((name): name is string => Boolean(name)))];
    return {
      sectionId: chart.id,
      className: chart.className,
      sectionName: chart.sectionName,
      week,
      pupil: { id: star.id, name: star.name, arabicName: star.arabicName },
      count: star.total,
      points: star.points,
      categories: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([category]) => category),
      awardedBy,
    };
  });
}
