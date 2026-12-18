import { describe, expect, it } from 'bun:test';
import { translations } from '@sms/contracts/locales';
import {
  buildRewardCharts, chartMonthLabel, chartPeriodLabel, chartPeriods, goalProgress, markTeachers, monthWeeks, sectionSize, suggestedGoal, parsePeriodKey, periodColumns,
  periodKey, recentWeeks, starsOfTheWeek, weekLabel, type ChartStudent,
} from '@/features/BehaviorRewards/config/rewardChart';
import {
  buildRewardChartDocument, buildStarOfTheWeekDocument, buildTeacherGuideDocument, cheerLines, compactGoal, DRAWN_STARS, fitSize, guideRewardTypes,
  starsCell, teacherLabel,
} from '@/features/BehaviorRewards/config/rewardChartDocument';
import { createRewardPrintSchema } from '@/features/BehaviorRewards/config/behaviorRewardSchemas';
import {
  buildPrintLanguageOptions, buildRewardPrintSheetOptions, buildRewardPrizeIdeaGroups, translateIn, buildRewardPrizeIdeas, prizeGroupsFor, prizeIdeaOf, REWARD_PRIZE_IDEAS,
} from '@/features/BehaviorRewards/config/behaviorRewardOptions';
import { createClassGoalSchema } from '@/features/BehaviorRewards/config/behaviorRewardSchemas';
import { CLASS_GOAL_MAX, CLASS_GOAL_PRIZE_IDEA_VALUES, LANGUAGE_VALUES, rewardTypePoints } from '@sms/contracts';
import {
  defaultGoalPeriod, goalFor, goalPeriods, goalPrizeText, goalSections, printedGoal, prizeToSave, type ClassGoal,
} from '@/features/BehaviorRewards/config/classGoals';

const echo = (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key);
const TZ = 'Africa/Casablanca';
const YEAR = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'];
const november = (yearMonths = YEAR) => periodColumns({ kind: 'month', month: '2026-11' }, yearMonths);

const pupil = (id: string, sectionId: string, overrides: Partial<ChartStudent> = {}): ChartStudent => ({
  id, name: `Pupil ${id}`, arabicName: `تلميذ ${id}`, status: 'active', classId: `class-${sectionId}`, sectionId,
  class: { name: sectionId === 's-1' ? '3AC' : '1AC' }, section: { name: sectionId === 's-1' ? '2' : '1' }, ...overrides,
});
const sheet = { t: echo, school: { name: 'École' }, assetOrigin: 'https://school.test', yearLabel: '2026-2027', printedOn: '' };

describe('monthWeeks', () => {
  it('cuts the month into Monday-to-Sunday weeks', () => {
    // November 2026 starts on a Sunday and ends on a Monday: both join their neighbouring week.
    expect(monthWeeks('2026-11')).toEqual([
      { from: '2026-11-01', to: '2026-11-08' },
      { from: '2026-11-09', to: '2026-11-15' },
      { from: '2026-11-16', to: '2026-11-22' },
      { from: '2026-11-23', to: '2026-11-30' },
    ]);
  });

  it('keeps a short first week that holds school days', () => {
    // October 2026 starts on a Thursday.
    expect(monthWeeks('2026-10')[0]).toEqual({ from: '2026-10-01', to: '2026-10-04' });
    expect(monthWeeks('2026-10').at(-1)).toEqual({ from: '2026-10-26', to: '2026-10-31' });
  });
});

describe('periods', () => {
  it('gives a semester or the year one column per month', () => {
    // Massar's semesters: September to January, then February to June.
    expect(periodColumns({ kind: 'semester', semester: 1 }, YEAR).map((column) => column.month))
      .toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
    expect(periodColumns({ kind: 'semester', semester: 2 }, YEAR)[0]).toEqual({ from: '2027-02-01', to: '2027-02-28', month: '2027-02' });
    expect(periodColumns({ kind: 'year' }, YEAR)).toHaveLength(10);
  });

  it('offers the months up to today, most recent first, then the semesters begun, then the year', () => {
    expect(chartPeriods(YEAR, '2026-11-28').map(periodKey))
      .toEqual(['month:2026-11', 'month:2026-10', 'month:2026-09', 'semester:1', 'year']);
    expect(chartPeriods(YEAR, '2027-03-02').map(periodKey)).toContain('semester:2');
    // Before the year starts, its first month.
    expect(chartPeriods(YEAR, '2026-08-15').map(periodKey)).toEqual(['month:2026-09', 'semester:1', 'year']);
  });

  it('reads back every key it writes and refuses others', () => {
    for (const period of chartPeriods(YEAR, '2027-06-30')) expect(parsePeriodKey(periodKey(period))).toEqual(period);
    expect(parsePeriodKey('semester:3')).toBeNull();
    expect(parsePeriodKey('month:nov')).toBeNull();
  });

  it('names each period from the catalog', () => {
    expect(chartMonthLabel('2026-11', echo)).toBe('common.monthsLong.november 2026');
    expect(chartPeriodLabel({ kind: 'semester', semester: 2 }, echo)).toBe('behaviorRewards.chart.semester2');
    expect(chartPeriodLabel({ kind: 'year' }, echo)).toBe('behaviorRewards.chart.wholeYear');
  });
});

describe('buildRewardCharts', () => {
  const students = [
    pupil('b', 's-1', { massarPosition: 2 }),
    pupil('a', 's-1', { massarPosition: 1 }),
    pupil('c', 's-1', { status: 'inactive' }),
    pupil('d', 's-2'),
  ];

  it('lists the rewarded pupils in Massar order and counts each reward in its week', () => {
    const [chart] = buildRewardCharts(students, [
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-02T09:00:00Z', points: 2, awardedByUser: { name: 'Mme Alaoui' } },
      { studentId: 'b', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z', points: 1, awardedByUser: { name: 'Mme Alaoui' } },
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-03T09:00:00Z', points: 5 },
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-25T09:00:00Z', points: 0 },
      // Another month, another section, an unknown pupil: not on this chart.
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-10-30T09:00:00Z', points: 9 },
      { studentId: 'b', sectionId: 's-9', behaviorAt: '2026-11-04T09:00:00Z', points: 9 },
      { studentId: 'z', sectionId: 's-1', behaviorAt: '2026-11-04T09:00:00Z', points: 9 },
    ], { columns: november(), timeZone: TZ, sectionId: 's-1' });

    expect(chart.pupils.map((row) => row.id)).toEqual(['a', 'b']);
    expect(chart.pupils[0]).toMatchObject({ stars: [2, 0, 0, 1], total: 3, points: 7 });
    expect(chart.pupils[1]).toMatchObject({ stars: [0, 1, 0, 0], total: 1, points: 1 });
    expect(chart.total).toBe(4);
    expect(chart.awardedBy).toEqual(['Mme Alaoui']);
  });

  it('counts a semester by month', () => {
    const [chart] = buildRewardCharts(students, [
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-09-20T09:00:00Z' },
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-02T09:00:00Z' },
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2027-01-12T09:00:00Z' },
      // The second semester: not on the first's chart.
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2027-02-12T09:00:00Z' },
    ], { columns: periodColumns({ kind: 'semester', semester: 1 }, YEAR), timeZone: TZ });
    expect(chart.pupils[0]).toMatchObject({ stars: [1, 0, 1, 0, 1], total: 3 });
  });

  it('leaves off a pupil with no star', () => {
    const [chart] = buildRewardCharts(students, [
      { studentId: 'b', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z' },
    ], { columns: november(), timeZone: TZ, sectionId: 's-1' });
    expect(chart.pupils.map((row) => row.id)).toEqual(['b']);
  });

  it('reads the reward day in the school time zone', () => {
    // 23:30 UTC on 31 October is already 1 November in Casablanca (UTC+1).
    const charts = buildRewardCharts(students, [
      { studentId: 'd', sectionId: 's-2', behaviorAt: '2026-10-31T23:30:00Z' },
    ], { columns: november(), timeZone: TZ });
    expect(charts.map((chart) => chart.id)).toEqual(['s-2']);
  });

  it('leaves out sections where nobody was rewarded and orders the rest by class', () => {
    const charts = buildRewardCharts(students, [
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z' },
      { studentId: 'd', sectionId: 's-2', behaviorAt: '2026-11-10T09:00:00Z' },
    ], { columns: november(), timeZone: TZ });
    expect(charts.map((chart) => chart.className)).toEqual(['1AC', '3AC']);
    expect(buildRewardCharts(students, [], { columns: november(), timeZone: TZ })).toEqual([]);
  });
});

describe('class goal', () => {
  it('fills up to the goal and no further', () => {
    expect(goalProgress(87, 100)).toBe(0.87);
    expect(goalProgress(140, 100)).toBe(1);
    expect(goalProgress(10, 0)).toBe(0);
  });

  it('prints in any of the four languages, whatever the interface is in', () => {
    const schema = createRewardPrintSchema();
    for (const language of ['fr', 'ar', 'en', 'es']) {
      expect(schema.safeParse({ sheet: 'star', language, period: '', week: '2026-11-23' }).success).toBe(true);
    }
    expect(schema.safeParse({ sheet: 'star', language: 'de', period: '', week: '2026-11-23' }).success).toBe(false);
    expect(buildPrintLanguageOptions().map((option) => option.label)).toEqual(['Français', 'العربية', 'English', 'Español']);
  });

  it('asks a goal of 1 to 9999 stars when a teacher sets one; the print asks none', () => {
    const schema = createClassGoalSchema(echo);
    expect(schema.parse({ goal: '120', prize: 'Film' }).goal).toBe(120);
    for (const goal of ['', 0, 2.5, CLASS_GOAL_MAX + 1]) expect(schema.safeParse({ goal }).success).toBe(false);
    expect(createRewardPrintSchema().parse({ sheet: 'chart', language: 'fr', period: 'month:2026-11', week: '', goal: 100 })).not.toHaveProperty('goal');
  });
});

describe('star of the week', () => {
  const week = { from: '2026-11-23', to: '2026-11-29' };
  const students = [pupil('a', 's-1', { massarPosition: 1 }), pupil('b', 's-1', { massarPosition: 2 }), pupil('d', 's-2')];

  it('offers the weeks begun inside the year, the current one first', () => {
    expect(recentWeeks('2026-11-28', '2026-09-07', '2027-06-30', 3)).toEqual([
      { from: '2026-11-23', to: '2026-11-29' },
      { from: '2026-11-16', to: '2026-11-22' },
      { from: '2026-11-09', to: '2026-11-15' },
    ]);
    // Never a week that ends before the year begins.
    expect(recentWeeks('2026-09-08', '2026-09-07', '2027-06-30')).toEqual([{ from: '2026-09-07', to: '2026-09-13' }]);
  });

  it('names the pupil with the most rewards that week, then the most points, then Massar order', () => {
    const stars = starsOfTheWeek(students, [
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', points: 2, category: 'respect' },
      { studentId: 'b', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', points: 2, category: 'teamwork', awardedByUser: { name: 'M. Idrissi' } },
      { studentId: 'b', sectionId: 's-1', behaviorAt: '2026-11-25T09:00:00Z', points: 1, category: 'classwork', awardedByUser: { name: 'M. Idrissi' } },
      { studentId: 'b', sectionId: 's-1', behaviorAt: '2026-11-26T09:00:00Z', points: 1, category: 'teamwork', awardedByUser: { name: 'M. Idrissi' } },
      // The week before: not counted.
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-18T09:00:00Z', points: 9 },
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-19T09:00:00Z', points: 9 },
      { studentId: 'd', sectionId: 's-2', behaviorAt: '2026-11-27T09:00:00Z', points: 1 },
    ], { week, timeZone: TZ });

    expect(stars.map((star) => [star.className, star.pupil.id])).toEqual([['1AC', 'd'], ['3AC', 'b']]);
    expect(stars[1]).toMatchObject({ count: 3, points: 4, categories: ['teamwork', 'classwork'], awardedBy: ['M. Idrissi'] });

    // A tie on rewards and points goes to the first in Massar's order.
    const [tie] = starsOfTheWeek(students, [
      { studentId: 'b', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', points: 2 },
      { studentId: 'a', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', points: 2 },
    ], { week, timeZone: TZ });
    expect(tie.pupil.id).toBe('a');
  });

  it('names the week across two months', () => {
    expect(weekLabel({ from: '2026-11-30', to: '2026-12-06' }, echo)).toBe(
      'behaviorRewards.star.weekRange{"from":"30 common.monthsLong.november","to":"6 common.monthsLong.december 2026"}',
    );
  });
});

describe('the printed sheets', () => {
  it('draws a star per reward, then a count, and leaves an empty column blank', () => {
    expect(starsCell(0)).toBe('<td class="cell"></td>');
    expect(starsCell(3)).toContain('★★★<');
    expect(starsCell(DRAWN_STARS + 2)).toContain('×');
    // The year's narrow month columns hold the count alone.
    expect(starsCell(7, 0)).toBe('<td class="cell"><b class="n"><bdi dir="ltr">7</bdi></b></td>');
  });

  it('prints the Competencies header and escapes every name', () => {
    const [chart] = buildRewardCharts([pupil('x', 's-1', { name: '<b>Nadia</b>' })], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z', points: 4 },
    ], { columns: november(), timeZone: TZ });
    const html = buildRewardChartDocument([chart], {
      ...sheet, language: 'fr', school: { name: 'École', logo: '/logo.png' }, printedOn: '28/11/2026',
      periodLabel: 'Novembre 2026', caption: (key) => `ar:${key}`,
    });
    // A class that fits prints the approved design, its title and year on its own background.
    expect(html).toContain('class="sheet design-sheet"');
    expect(html).toContain('<span><bdi dir="ltr">2026 - 2027</bdi></span>');
    // No print date on the chart; the title and the cheer are written, not drawn.
    expect(html).not.toContain('28/11/2026');
    expect(html).toContain('<h1 class="chart-title">behaviorRewards.chart.title</h1>');
    expect(html).toContain('<p class="chart-footer"><span>behaviorRewards.chart.cheer</span></p>');
    // A week column names the week only, not its days.
    expect(html).toContain('<th class="col">behaviorRewards.chart.week{&quot;number&quot;:1}</th>');
    expect(html).not.toContain('1–8');
    expect(cheerLines('Bravo à tous, continuez vos efforts !')).toEqual(['Bravo à tous,', 'continuez vos efforts !']);
    expect(cheerLines('أحسنتم جميعاً، واصلوا مجهوداتكم!')).toEqual(['أحسنتم جميعاً،', 'واصلوا مجهوداتكم!']);
    expect(html).toContain('&lt;b&gt;Nadia&lt;/b&gt;');
    expect(html).not.toContain('<b>Nadia</b>');
    // No goal set: no goal panel.
    expect(html).not.toContain('class="goal');
    const arabic = buildRewardChartDocument([chart], { ...sheet, language: 'ar', periodLabel: 'نونبر 2026' });
    expect(arabic).toContain('تلميذ x');
    expect(arabic).toContain('dir="rtl"');
  });

  it('prints a class too big for the design on the framed sheet, under the Competencies header', () => {
    const big = Array.from({ length: 45 }, (_, index) => pupil(`p${index}`, 's-1'));
    const [chart] = buildRewardCharts(big, big.map((item) => ({ studentId: item.id, sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z' })),
      { columns: november(), timeZone: TZ });
    const html = buildRewardChartDocument([chart], {
      ...sheet, language: 'fr', school: { name: 'École', logo: '/logo.png' }, periodLabel: 'Nov', goal: 100, caption: (key) => `ar:${key}`,
    });
    expect(html).toContain('class="sheet chart-sheet"');
    expect(html).not.toContain('class="sheet design-sheet"');
    expect(html).toContain('https://school.test/images/massar/ministry.png');
    expect(html).toContain('https://school.test/logo.png');
    expect(html).toContain('ar:behaviorRewards.chart.title · ');
  });

  it('always names who gave the rewards', () => {
    expect(teacherLabel(['Mme Alaoui'])).toBe('Mme Alaoui');
    expect(teacherLabel(['Mme Alaoui', 'M. Idrissi'])).toBe('Mme Alaoui / M. Idrissi');
    expect(teacherLabel([])).toBe('–');
    const [chart] = buildRewardCharts([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z', awardedByUser: { name: 'Mme Alaoui' } },
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-11T09:00:00Z', awardedByUser: { name: 'M. Idrissi' } },
    ], { columns: november(), timeZone: TZ });
    const html = buildRewardChartDocument([chart], { ...sheet, language: 'fr', periodLabel: 'Nov' });
    expect(html).toContain('behaviorRewards.chart.teacher : <strong><bdi>Mme Alaoui / M. Idrissi</bdi></strong>');
  });

  it('never names an administrator who also gave stars, while still counting them', () => {
    const [chart] = buildRewardCharts([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z', awardedByUser: { name: 'System Administrator', isTeacher: false } },
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-11T09:00:00Z', awardedByUser: { name: 'Mouamil Imane', isTeacher: true } },
    ], { columns: november(), timeZone: TZ });
    expect(chart.awardedBy).toEqual(['Mouamil Imane']);
    expect(chart.total).toBe(2);
    const [onlyAdmin] = buildRewardCharts([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z', awardedByUser: { name: 'System Administrator', isTeacher: false } },
    ], { columns: november(), timeZone: TZ });
    expect(onlyAdmin.awardedBy).toEqual([]);
    expect(onlyAdmin.total).toBe(1);
  });

  it('marks a giver as a teacher from the teachers’ user ids, or leaves everyone named', () => {
    const rewards = [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z', awardedBy: 'u-admin', awardedByUser: { id: 'u-admin', name: 'System Administrator' } },
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-11T09:00:00Z', awardedBy: 'u-imane', awardedByUser: { id: 'u-imane', name: 'Mouamil Imane' } },
    ];
    const [chart] = buildRewardCharts([pupil('x', 's-1')], markTeachers(rewards, new Set(['u-imane'])), { columns: november(), timeZone: TZ });
    expect(chart.awardedBy).toEqual(['Mouamil Imane']);
    const [unknown] = buildRewardCharts([pupil('x', 's-1')], markTeachers(rewards, null), { columns: november(), timeZone: TZ });
    expect(unknown.awardedBy).toEqual(['System Administrator', 'Mouamil Imane']);
  });

  it('prints the class goal, its prize, and the congratulations once reached', () => {
    const [chart] = buildRewardCharts([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z' },
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-11T09:00:00Z' },
    ], { columns: november(), timeZone: TZ });
    const going = buildRewardChartDocument([chart], { ...sheet, language: 'fr', periodLabel: 'Nov', goal: 10, prize: '<script>' });
    expect(going).toContain('width:20.0%');
    // The prize prints bold, still escaped.
    expect(going).toContain('behaviorRewards.chart.goalLeftPrize{&quot;count&quot;:8,&quot;prize&quot;:&quot;<b>&lt;script&gt;</b>&quot;}');
    const reached = buildRewardChartDocument([chart], { ...sheet, language: 'fr', periodLabel: 'Nov', goal: 2 });
    expect(reached).toContain('goal-design reached');
    expect(reached).toContain('behaviorRewards.chart.goalReached');
  });

  it('prints the star of the week with both spellings and what it was for', () => {
    const [star] = starsOfTheWeek([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', category: 'respect', awardedByUser: { name: 'Mme Alaoui' } },
    ], { week: { from: '2026-11-23', to: '2026-11-29' }, timeZone: TZ });
    const html = buildStarOfTheWeekDocument([star], { ...sheet, language: 'fr', categoryLabel: (category) => `cat:${category}` });
    expect(html).toContain('Pupil x');
    expect(html).toContain('تلميذ x');
    expect(html).toContain('cat:respect');
    // One picture with empty places; the page writes the data into them.
    expect(html).toContain('https://school.test/images/behavior-rewards/star-card/card.png');
  });

  it('shows the pupil’s photo in the ring, or a gold star without one', () => {
    const [star] = starsOfTheWeek([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', category: 'respect' },
    ], { week: { from: '2026-11-23', to: '2026-11-29' }, timeZone: TZ });
    const options = { ...sheet, language: 'fr', categoryLabel: (category: string) => category };
    expect(buildStarOfTheWeekDocument([star], { ...options, photoOf: () => '/files/x.jpg' })).toContain('class="pic" src="https://school.test/files/x.jpg"');
    const without = buildStarOfTheWeekDocument([star], { ...options, photoOf: () => null });
    expect(without).not.toContain('class="pic"');
    expect(without).toContain('kids/star-sticker-soft.png" alt="">');
    expect(buildStarOfTheWeekDocument([star], { ...options, photoOf: () => 'javascript:alert(1)' })).not.toContain('javascript:');
  });

  it('shrinks a long name or translation to fit its place instead of cutting it', () => {
    expect(fitSize('Sara', 50, 5.6, 2.6, 0.57)).toBe(5.6);
    expect(fitSize('Mohammed Amine Benali El Idrissi', 50, 5.6, 2.6, 0.57)).toBeLessThan(3);
    expect(fitSize('x'.repeat(200), 50, 5.6, 2.6, 0.57)).toBe(2.6);
  });

  it('prints the children’s artwork, and a known category’s badge only', () => {
    const [chart] = buildRewardCharts([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z' },
    ], { columns: november(), timeZone: TZ });
    const html = buildRewardChartDocument([chart], { ...sheet, language: 'fr', periodLabel: 'Nov', goal: 5 });
    // The approved design: its background, corner art and goal panel, with the soft star sticker.
    for (const file of ['star-chart/background', 'star-chart/books-apple', 'star-chart/pencil-cup', 'star-chart/goal-panel', 'kids/star-sticker-soft']) {
      expect(html).toContain(`https://school.test/images/behavior-rewards/${file}.png`);
    }
    const [star] = starsOfTheWeek([pupil('x', 's-1')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-24T09:00:00Z', category: 'respect' },
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-25T09:00:00Z', category: '../../evil' },
    ], { week: { from: '2026-11-23', to: '2026-11-29' }, timeZone: TZ });
    const poster = buildStarOfTheWeekDocument([star], { ...sheet, language: 'fr', categoryLabel: (category) => category });
    expect(poster).toContain('kids/badge-respect.png');
    expect(poster).toContain('kids/badge-other.png');
    expect(poster).not.toContain('evil.png');
    expect(poster).toContain('star-card/card.png');
  });

  it('prints each star as a half-A4 card, two to an A4 landscape sheet', () => {
    const star = (sectionId: string) => ({
      sectionId, className: '1AC', sectionName: sectionId, week: { from: '2026-11-23', to: '2026-11-29' },
      pupil: { id: sectionId, name: 'Sara', arabicName: 'سارة' }, count: 3, points: 4, categories: ['respect'], awardedBy: ['Mme A'],
    });
    const html = buildStarOfTheWeekDocument(['1', '2', '3'].map(star), { ...sheet, language: 'fr', categoryLabel: (category) => category });
    expect(html).toContain('@page{size:A4 landscape;margin:0}');
    expect(html.match(/<div class="card-page">/g)).toHaveLength(2);
    expect(html.match(/<div class="card-slot">/g)).toHaveLength(3);
    expect(html.match(/<section class="star-card"/g)).toHaveLength(3);
  });

  it('puts a big class’s goal on one line so the chart stays one page', () => {
    expect(compactGoal(32)).toBe(false);
    expect(compactGoal(45)).toBe(true);
  });

  it('has every key in all four languages', () => {
    for (const block of ['chart', 'star'] as const) {
      const keys = Object.keys(translations.en.behaviorRewards[block]).sort();
      for (const language of ['fr', 'ar', 'es'] as const) {
        expect(Object.keys(translations[language].behaviorRewards[block]).sort()).toEqual(keys);
      }
    }
  });
});

describe('prize ideas', () => {
  it('offers every idea in each sheet language, short enough for the prize field', () => {
    for (const language of ['fr', 'ar', 'en', 'es'] as const) {
      const ideas = buildRewardPrizeIdeas(language);
      expect(ideas.map((idea) => idea.value)).toEqual([...REWARD_PRIZE_IDEAS]);
      for (const idea of ideas) {
        expect(idea.label).not.toContain('behaviorRewards.');
        expect(idea.label.length).toBeLessThanOrEqual(80);
      }
      expect(new Set(ideas.map((idea) => idea.label)).size).toBe(ideas.length);
    }
    expect([...REWARD_PRIZE_IDEAS]).toEqual([...CLASS_GOAL_PRIZE_IDEA_VALUES]);
  });

  it('groups the sixteen ideas by goal size: a week, a month, a semester or the year', () => {
    const groups = buildRewardPrizeIdeaGroups('ar', (key: string) => key);
    expect(groups.map((group) => [group.label, group.ideas.length])).toEqual([
      ['behaviorRewards.chart.prizeGroup.week', 5],
      ['behaviorRewards.chart.prizeGroup.month', 6],
      ['behaviorRewards.chart.prizeGroup.semester', 5],
    ]);
    expect(REWARD_PRIZE_IDEAS).toHaveLength(16);
    expect(groups[2].ideas[1].label).toBe(translations.ar.behaviorRewards.chart.prizeIdea.outing);
  });

  it('recognises a picked idea in any language, so it follows the sheet language', () => {
    const film = buildRewardPrizeIdeas('fr').find((idea) => idea.value === 'film')!.label;
    expect(prizeIdeaOf(film)).toBe('film');
    expect(prizeIdeaOf(` ${buildRewardPrizeIdeas('ar')[0].label} `)).toBe('freePlay');
    expect(prizeIdeaOf('regarder film')).toBeNull();
    expect(prizeIdeaOf('')).toBeNull();
  });
});

describe('suggested goal', () => {
  it('counts about four stars a pupil a month, to the nearest ten', () => {
    expect(suggestedGoal(25, { kind: 'month', month: '2026-11' }, YEAR)).toBe(100);
    expect(suggestedGoal(31, { kind: 'month', month: '2026-11' }, YEAR)).toBe(120);
    expect(suggestedGoal(25, { kind: 'semester', semester: 1 }, YEAR)).toBe(500);
    expect(suggestedGoal(25, { kind: 'year' }, YEAR)).toBe(25 * 4 * YEAR.length);
    expect(suggestedGoal(1, { kind: 'month', month: '2026-11' }, YEAR)).toBe(10);
  });

  it('takes a section’s active pupils in the table’s filters, averaged over the sections', () => {
    const roll = [
      ...Array.from({ length: 24 }, (_, i) => ({ ...pupil(`a${i}`, 's-1'), classId: 'c-1' })),
      ...Array.from({ length: 28 }, (_, i) => ({ ...pupil(`b${i}`, 's-2'), classId: 'c-1' })),
      { ...pupil('gone', 's-1'), classId: 'c-1', status: 'transferred' },
    ];
    expect(sectionSize(roll, { classId: 'c-1', sectionId: 's-1' })).toBe(24);
    expect(sectionSize(roll, { classId: 'c-1' })).toBe(26);
    expect(sectionSize(roll, { classId: 'c-9' })).toBeNull();
  });

  it('offers the prizes that suit the period', () => {
    expect(prizeGroupsFor('month')).toEqual(['week', 'month']);
    expect(prizeGroupsFor('semester')).toEqual(['semester']);
    expect(prizeGroupsFor('year')).toEqual(['semester']);
    expect(buildRewardPrizeIdeaGroups('fr', (key: string) => key, 'month').flatMap((group) => group.ideas)).toHaveLength(11);
  });
});

describe('class goals set by teachers', () => {
  const roll = [
    ...Array.from({ length: 3 }, (_, i) => ({ ...pupil(`a${i}`, 's-1'), classId: 'c-1' })),
    ...Array.from({ length: 2 }, (_, i) => ({ ...pupil(`b${i}`, 's-2'), classId: 'c-2' })),
    { ...pupil('gone', 's-1'), classId: 'c-1', status: 'transferred' },
  ];
  const goals: ClassGoal[] = [
    { id: 'g1', sectionId: 's-1', period: 'month:2026-11', goal: 90, prize: null, prizeIdea: 'craft' },
    { id: 'g2', sectionId: 's-2', period: 'month:2026-11', goal: 60, prize: 'Une sortie au parc', prizeIdea: null },
  ];

  it('lists the sections the reader sees, in the table’s filters, with their active pupils', () => {
    expect(goalSections(roll, {}).map((section) => [section.id, section.pupils])).toEqual([['s-2', 2], ['s-1', 3]]);
    expect(goalSections(roll, { classId: 'c-1' }).map((section) => section.id)).toEqual(['s-1']);
  });

  it('prints each section’s own goal, an idea in the sheet’s language, typed words as typed', () => {
    expect(goalFor(goals, 's-1', 'month:2026-11')?.goal).toBe(90);
    expect(goalFor(goals, 's-1', 'semester:1')).toBeNull();
    expect(goalPrizeText(goals[0], 'fr')).toBe(translations.fr.behaviorRewards.chart.prizeIdea.craft);
    expect(goalPrizeText(goals[0], 'ar')).toBe(translations.ar.behaviorRewards.chart.prizeIdea.craft);
    expect(goalPrizeText(goals[1], 'ar')).toBe('Une sortie au parc');
  });

  it('prints the goal a teacher set, else the suggested goal, with a film when no prize is named', () => {
    const film = translations.fr.behaviorRewards.chart.prizeIdea.film;
    const november2026 = { kind: 'month', month: '2026-11' } as const;
    expect(printedGoal(goals, { id: 's-1', pupils: 25 }, november2026, YEAR, 'fr'))
      .toEqual({ goal: 90, prize: translations.fr.behaviorRewards.chart.prizeIdea.craft });
    expect(printedGoal(goals, { id: 's-9', pupils: 25 }, november2026, YEAR, 'fr')).toEqual({ goal: 100, prize: film });
    expect(printedGoal(goals, { id: 's-9', pupils: 25 }, { kind: 'semester', semester: 1 }, YEAR, 'fr')).toEqual({ goal: 500, prize: film });
    expect(printedGoal([{ ...goals[0], prize: null, prizeIdea: null }], { id: 's-1', pupils: 25 }, november2026, YEAR, 'ar'))
      .toEqual({ goal: 90, prize: translations.ar.behaviorRewards.chart.prizeIdea.film });
    expect(printedGoal(goals, undefined, november2026, YEAR, 'fr')).toBeNull();
  });

  it('saves a picked idea by name, and other words as they are', () => {
    expect(prizeToSave(translations.ar.behaviorRewards.chart.prizeIdea.film)).toEqual({ prizeIdea: 'film', prize: null });
    expect(prizeToSave(' regarder film ')).toEqual({ prizeIdea: null, prize: 'regarder film' });
    expect(prizeToSave('')).toEqual({ prizeIdea: null, prize: null });
  });

  it('offers every month, both semesters and the year, opening on this month', () => {
    expect(goalPeriods(YEAR)).toHaveLength(YEAR.length + 3);
    expect(defaultGoalPeriod(YEAR, '2026-11-29')).toEqual({ kind: 'month', month: '2026-11' });
    expect(defaultGoalPeriod(YEAR, '2027-08-01')).toEqual({ kind: 'month', month: '2026-09' });
  });

  it('prints a goal panel only on the sections that have one', () => {
    const charts = buildRewardCharts([pupil('x', 's-1'), pupil('y', 's-2')], [
      { studentId: 'x', sectionId: 's-1', behaviorAt: '2026-11-10T09:00:00Z' },
      { studentId: 'y', sectionId: 's-2', behaviorAt: '2026-11-10T09:00:00Z' },
    ], { columns: november(), timeZone: TZ });
    const html = buildRewardChartDocument(charts, {
      ...sheet, language: 'fr', periodLabel: 'Nov',
      goalFor: (id) => (id === 's-1' ? { goal: 90, prize: 'Atelier' } : null),
    });
    expect(html.match(/class="goal-design/g)?.length ?? html.match(/class="goal[ "]/g)?.length).toBe(1);
    expect(html).toContain('Atelier');
  });
});

describe('teacher guide', () => {
  it('is one sheet of the page\'s single print dialog, asking nothing more than its language', () => {
    // One print button: the chart, the star, the checked rewards' certificates and the guide.
    expect(buildRewardPrintSheetOptions(echo).map((option) => option.value)).toEqual(['chart', 'star', 'certificates', 'guide']);
    expect(createRewardPrintSchema().safeParse({ sheet: 'certificates', language: 'fr', period: '', week: '' }).success).toBe(true);
    expect(createRewardPrintSchema().safeParse({ sheet: 'guide', language: 'ar', period: '', week: '' }).success).toBe(true);
  });

  it('lists every reward type from the fewest points to the most, other last', () => {
    const types = guideRewardTypes();
    expect(types.at(-1)).toBe('other');
    expect(types.slice(0, -1).map(rewardTypePoints)).toEqual(types.slice(0, -1).map(rewardTypePoints).sort((a, b) => a - b));
  });

  it('prints one A4 page in each language, every key translated, the points from the scale', () => {
    for (const language of LANGUAGE_VALUES) {
      const t = translateIn(language);
      const html = buildTeacherGuideDocument({ ...sheet, t, language });
      expect(html).not.toContain('behaviorRewards.');
      expect(html).not.toContain('{{');
      expect(html).toContain('size:A4 portrait');
      expect(html.match(/<section class="sheet/g)).toHaveLength(1);
      expect(html).toContain(`dir="${language === 'ar' ? 'rtl' : 'ltr'}"`);
      for (const type of guideRewardTypes()) expect(html).toContain(t(`behaviorRewards.rewardTypes.${type}`));
      // It teaches the rewards, not the app: no button to press.
      expect(html).not.toContain(t('behaviorRewards.goals.button'));
      expect(html).not.toContain(t('behaviorRewards.chart.dialogTitle'));
    }
    const fr = buildTeacherGuideDocument({ ...sheet, t: translateIn('fr'), language: 'fr' });
    expect(fr).toContain('<td class="label">Certificat</td><td class="n"><b><bdi dir="ltr">5</bdi></b></td>');
  });

  it('escapes the school name', () => {
    const html = buildTeacherGuideDocument({ ...sheet, t: translateIn('fr'), language: 'fr', school: { name: '<b>École</b>' } });
    expect(html).not.toContain('<b>École</b>');
  });
});
