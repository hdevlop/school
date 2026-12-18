import { compareClassNames, examPlanningSemester, type ClassGoalPrizeIdea, type Language } from '@sms/contracts';
import { prizeIdeaOf, translateIn } from './behaviorRewardOptions';
import { periodKey, suggestedGoal, type ChartPeriod, type ChartStudent } from './rewardChart';

/** A section's goal for one period, as the server returns it. */
export type ClassGoal = {
  id: string;
  sectionId: string;
  period: string;
  goal: number;
  prize: string | null;
  prizeIdea: ClassGoalPrizeIdea | null;
  setByUser?: { id?: string | null; name?: string | null } | null;
  updatedAt?: string | null;
};

/** A section a goal can be set for, with its active pupils (the suggested goal counts them). */
export type GoalSection = { id: string; classId: string; className: string; sectionName: string; pupils: number };

/**
 * The sections of the pupils the reader sees, in the table's class and
 * section filters, in class order. A teacher's student list holds only the
 * sections they teach, so they get only those.
 */
export function goalSections(students: readonly ChartStudent[], { classId, sectionId }: { classId?: string; sectionId?: string }) {
  const sections = new Map<string, GoalSection>();
  for (const student of students) {
    if (student.status !== 'active' || !student.sectionId || !student.classId) continue;
    if (classId && student.classId !== classId) continue;
    if (sectionId && student.sectionId !== sectionId) continue;
    const section = sections.get(student.sectionId) ?? {
      id: student.sectionId, classId: student.classId,
      className: student.class?.name ?? '', sectionName: student.section?.name ?? '', pupils: 0,
    };
    section.pupils += 1;
    sections.set(student.sectionId, section);
  }
  return [...sections.values()].sort((a, b) => compareClassNames(a.className, b.className)
    || a.sectionName.localeCompare(b.sectionName, 'fr', { numeric: true }));
}

/** The section's goal for the period (a `periodKey`), or null. */
export const goalFor = (goals: readonly ClassGoal[], sectionId: string, period: string) =>
  goals.find((goal) => goal.sectionId === sectionId && goal.period === period) ?? null;

/** The prize as a sheet prints it: an idea in the sheet's language, or the words typed. */
export const goalPrizeText = (goal: Pick<ClassGoal, 'prize' | 'prizeIdea'>, lang: Language) =>
  (goal.prizeIdea ? translateIn(lang)(`behaviorRewards.chart.prizeIdea.${goal.prizeIdea}`) : goal.prize?.trim()) || null;

/** The prize a class works for when its teacher names none: watching a film. */
export const DEFAULT_PRIZE_IDEA: ClassGoalPrizeIdea = 'film';

/** The default prize in the sheet's language. */
export const defaultPrizeText = (lang: Language) => translateIn(lang)(`behaviorRewards.chart.prizeIdea.${DEFAULT_PRIZE_IDEA}`);

/** The prize a goal prints: the one its teacher named, else the default prize. */
export const goalPrizeOrDefault = (goal: Pick<ClassGoal, 'prize' | 'prizeIdea'> | null, lang: Language) =>
  (goal && goalPrizeText(goal, lang)) || defaultPrizeText(lang);

/**
 * The goal a section's chart prints: the one its teacher set for the period,
 * else the suggested goal for its pupils (about four stars each a month). The
 * prize is the one the teacher named, else the default prize. Every chart thus
 * carries a goal and a prize, set or not.
 */
export function printedGoal(
  goals: readonly ClassGoal[], section: { id: string; pupils: number } | undefined,
  period: ChartPeriod, yearMonths: readonly string[], lang: Language,
) {
  if (!section) return null;
  const set = goalFor(goals, section.id, periodKey(period));
  if (set) return { goal: set.goal, prize: goalPrizeOrDefault(set, lang) };
  return section.pupils > 0 ? { goal: suggestedGoal(section.pupils, period, yearMonths), prize: defaultPrizeText(lang) } : null;
}

/** The prize as saved: the idea by name when the words are one (in any language), else the words. */
export function prizeToSave(text: string | null | undefined) {
  const idea = prizeIdeaOf(text ?? '');
  return idea ? { prizeIdea: idea, prize: null } : { prizeIdea: null, prize: text?.trim() || null };
}

/**
 * The periods a goal is set for: every month of the year, then each semester,
 * then the whole year. A teacher can set next month's goal ahead.
 */
export function goalPeriods(yearMonths: readonly string[]): ChartPeriod[] {
  return [
    ...yearMonths.map((month) => ({ kind: 'month', month }) as const),
    ...([1, 2] as const).filter((semester) => yearMonths.some((month) => examPlanningSemester(month) === semester))
      .map((semester) => ({ kind: 'semester', semester }) as const),
    { kind: 'year' },
  ];
}

/** The period the panel opens on: this month while the year is on, else its first month. */
export const defaultGoalPeriod = (yearMonths: readonly string[], today: string): ChartPeriod | null => {
  const month = today.slice(0, 7);
  if (yearMonths.includes(month)) return { kind: 'month', month };
  return yearMonths[0] ? { kind: 'month', month: yearMonths[0] } : null;
};
