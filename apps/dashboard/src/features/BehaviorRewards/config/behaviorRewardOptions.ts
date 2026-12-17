import {
  BEHAVIOR_REWARD_CATEGORY_VALUES,
  BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES,
  BEHAVIOR_REWARD_TYPE_VALUES,
  CLASS_GOAL_PRIZE_IDEA_VALUES,
  LANGUAGE_VALUES,
} from '@sms/contracts';
import { schoolI18n, type SchoolTranslationKey } from '@sms/contracts/locales';
import type {
  ClassGoalPrizeIdea,
  Language,
  BehaviorRewardCategory,
  BehaviorRewardCertificatePlace,
  BehaviorRewardType,
} from '@sms/contracts';
import { chartPeriodLabel, periodKey, weekLabel, type ChartColumn, type ChartPeriod } from './rewardChart';
import type { RewardPrintSheet } from './behaviorRewardSchemas';

type Translate = (key: string, ...args: any[]) => string;

type EnumOption<Value extends string = string> = {
  readonly value: Value;
  readonly label: string;
};

const optionsFromValues = <Value extends string>(
  values: readonly Value[],
  t: Translate,
  translationPrefix: string,
): readonly EnumOption<Value>[] =>
  values.map((value) => ({ value, label: t(`${translationPrefix}.${value}`) }));

/**
 * The two selects on the reward form, and the two matching table filters.
 *
 * Both used to build the same `.map(value => ({ value, label: t(...) }))` by
 * hand, which is how a filter list drifts from the form that writes it. One
 * builder each, used by both.
 */

export const BEHAVIOR_REWARD_CATEGORY_TRANSLATION_PREFIX = 'behaviorRewards.categories';
export const BEHAVIOR_REWARD_TYPE_TRANSLATION_PREFIX = 'behaviorRewards.rewardTypes';

export const buildBehaviorRewardCategoryOptions = (
  t: Translate,
): readonly EnumOption<BehaviorRewardCategory>[] =>
  optionsFromValues(
    BEHAVIOR_REWARD_CATEGORY_VALUES,
    t,
    BEHAVIOR_REWARD_CATEGORY_TRANSLATION_PREFIX,
  );

export const buildBehaviorRewardTypeOptions = (
  t: Translate,
): readonly EnumOption<BehaviorRewardType>[] =>
  optionsFromValues(BEHAVIOR_REWARD_TYPE_VALUES, t, BEHAVIOR_REWARD_TYPE_TRANSLATION_PREFIX);

/** The place a certificate reward prints with, shown only when the reward type is `certificate`. */
export const buildBehaviorRewardCertificatePlaceOptions = (
  t: Translate,
): readonly EnumOption<BehaviorRewardCertificatePlace>[] =>
  optionsFromValues(BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES, t, 'behaviorRewards.certificates');

/** "No subject": a reward for a behavior outside a lesson, in the form and the subject filter. */
export const NO_REWARD_SUBJECT = '__none__';

type RewardSubject = { id: string; name: string; code?: string | null };

/**
 * The form's subjects, "none" first. A teacher is offered only the subjects
 * they teach (`taught`), plus the one an edited reward already names so
 * editing never rewrites it; `taught` is null for a role that teaches no
 * class, which is offered every subject.
 */
export function buildRewardSubjectOptions(
  subjects: readonly RewardSubject[],
  taught: ReadonlySet<string> | null,
  t: Translate,
  storedSubjectId?: string | null,
) {
  const offered = taught
    ? subjects.filter((subject) => taught.has(subject.id) || subject.id === storedSubjectId)
    : subjects;
  return [
    { value: NO_REWARD_SUBJECT, label: t('behaviorRewards.form.subjectPlaceholder') },
    ...offered.map((subject) => ({ value: subject.id, label: subject.code ? `${subject.name} (${subject.code})` : subject.name })),
  ];
}

export type RewardWithSubject = { subject?: { id?: string | null; name?: string | null } | null };
export type RewardWithAwarder = { awardedByUser?: { id?: string | null; name?: string | null } | null };

/** What the subject filter matches a reward on: its subject, or "none". */
export const rewardSubjectValue = (reward: RewardWithSubject) => reward.subject?.id || NO_REWARD_SUBJECT;

/**
 * The subject filter offers the subjects the list's rewards name, by name, and
 * "no subject" last when some name none: a reward given before subjects were
 * recorded is found there.
 */
export function buildRewardSubjectFilterOptions(rewards: readonly RewardWithSubject[], t: Translate, language?: string) {
  const names = new Map<string, string>();
  let hasNone = false;
  for (const reward of rewards) {
    if (reward.subject?.id) names.set(reward.subject.id, reward.subject.name || reward.subject.id);
    else hasNone = true;
  }
  return [
    ...Array.from(names, ([value, label]) => ({ value, label })).sort((left, right) => left.label.localeCompare(right.label, language)),
    ...(hasNone ? [{ value: NO_REWARD_SUBJECT, label: t('behaviorRewards.filters.noSubject') }] : []),
  ];
}

/**
 * The "awarded by" filter offers the people who gave the list's rewards, by
 * name: the teachers, and any other staff member who gave one.
 */
export function buildRewardAwarderFilterOptions(rewards: readonly RewardWithAwarder[], language?: string) {
  const names = new Map<string, string>();
  for (const reward of rewards) {
    const giver = reward.awardedByUser;
    if (giver?.id) names.set(giver.id, giver.name || giver.id);
  }
  return Array.from(names, ([value, label]) => ({ value, label })).sort((left, right) => left.label.localeCompare(right.label, language));
}

/**
 * The languages a classroom sheet prints in, each named in its own language
 * (as the interface's language menu names them), so the list reads the same
 * whatever the page's language.
 */
export const PRINT_LANGUAGE_NAMES = { fr: 'Français', ar: 'العربية', en: 'English', es: 'Español' } as const satisfies Record<Language, string>;
export const buildPrintLanguageOptions = (): readonly EnumOption<Language>[] =>
  (Object.keys(PRINT_LANGUAGE_NAMES) as Language[]).map((value) => ({ value, label: PRINT_LANGUAGE_NAMES[value] }));

/** A sheet's words come from the catalog in the language chosen in the dialog, not the interface's. */
export const translateIn = (lang: Language) => (key: string, params?: Record<string, unknown>) =>
  schoolI18n.translate(lang, key as SchoolTranslationKey, params as Parameters<typeof schoolI18n.translate>[2]);

/**
 * Class prizes a teacher can pick for the chart's goal instead of typing one,
 * grouped by the goal they suit: a week's (30–60 stars), a month's (80–150),
 * a semester's or the year's (300+). They are free or nearly so; the prize
 * field still takes any text.
 */
export const REWARD_PRIZE_IDEA_GROUPS = {
  week: ['freePlay', 'music', 'recessGame', 'story', 'freeDrawing'],
  month: ['film', 'boardGames', 'outdoor', 'craft', 'swapSeats', 'noHomework'],
  semester: ['party', 'outing', 'talentShow', 'sportsDay', 'breakfast'],
} as const satisfies Record<string, readonly ClassGoalPrizeIdea[]>;
export type RewardPrizeGroup = keyof typeof REWARD_PRIZE_IDEA_GROUPS;
export type RewardPrizeIdea = ClassGoalPrizeIdea;
// The ideas the API accepts (CLASS_GOAL_PRIZE_IDEA_VALUES); the groups above sort every one of them by goal size.
export const REWARD_PRIZE_IDEAS: readonly RewardPrizeIdea[] = CLASS_GOAL_PRIZE_IDEA_VALUES;

/** The prize ideas in the sheet's language, since the chosen text is printed as is. */
export const buildRewardPrizeIdeas = (lang: Language): readonly EnumOption<RewardPrizeIdea>[] =>
  optionsFromValues(REWARD_PRIZE_IDEAS, translateIn(lang), 'behaviorRewards.chart.prizeIdea');

/**
 * The groups that suit a chart's period, so a teacher picks among a few: a
 * month offers the week's and the month's ideas, a semester or the year the
 * big ones. No period offers them all.
 */
export const prizeGroupsFor = (kind?: ChartPeriod['kind'] | null): readonly RewardPrizeGroup[] =>
  kind === 'month' ? ['week', 'month'] : kind ? ['semester'] : ['week', 'month', 'semester'];

/** The ideas by goal size: each group named in the interface's language, its ideas in the sheet's. */
export const buildRewardPrizeIdeaGroups = (lang: Language, t: Translate, kind?: ChartPeriod['kind'] | null) =>
  prizeGroupsFor(kind).map((group) => ({
    group,
    label: t(`behaviorRewards.chart.prizeGroup.${group}`),
    ideas: optionsFromValues(REWARD_PRIZE_IDEA_GROUPS[group], translateIn(lang), 'behaviorRewards.chart.prizeIdea'),
  }));

/** The idea a prize text is, in any language, so changing the sheet's language can translate it. */
export const prizeIdeaOf = (prize: string): RewardPrizeIdea | null => {
  const text = prize.trim();
  if (!text) return null;
  for (const lang of LANGUAGE_VALUES) {
    const match = buildRewardPrizeIdeas(lang).find((idea) => idea.label === text);
    if (match) return match.value;
  }
  return null;
};

/** The print dialog's sheets: the star chart, the star of the week, the certificates, the teacher's guide. */
export const buildRewardPrintSheetOptions = (t: Translate): readonly EnumOption<RewardPrintSheet>[] => [
  { value: 'chart', label: t('behaviorRewards.chart.sheetChart') },
  { value: 'star', label: t('behaviorRewards.chart.sheetStar') },
  { value: 'certificates', label: t('behaviorRewards.certificates.menuLabel') },
  { value: 'guide', label: t('behaviorRewards.chart.sheetGuide') },
];

/** The chart's periods, the current month first, labelled as the printed title reads. */
export const buildChartPeriodOptions = (periods: readonly ChartPeriod[], t: Translate): readonly EnumOption[] =>
  periods.map((period) => ({ value: periodKey(period), label: chartPeriodLabel(period, t) }));

/** The star of the week's weeks, the current one first, keyed by their Monday. */
export const buildStarWeekOptions = (weeks: readonly ChartColumn[], t: Translate): readonly EnumOption[] =>
  weeks.map((week) => ({ value: week.from, label: weekLabel(week, t) }));
