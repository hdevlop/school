import { BEHAVIOR_REWARD_CATEGORY_VALUES, BEHAVIOR_REWARD_TYPE_VALUES, rewardTypePoints } from '@sms/contracts';
import { escapeHtml as e, massarFontFaces, safeUrl } from '@/features/Massar/config/massarDocument';
import { SHEET_STYLES } from '@/features/Competencies/config/classReportDocument';
import { num } from '@/features/Competencies/config/followUpDocument';
import {
  goalProgress, STARS_PER_PUPIL_MONTH, weekLabel, type ChartColumn, type ChartPupil, type RewardChartSection, type StarOfTheWeek,
} from './rewardChart';

type Translate = (key: string, params?: Record<string, unknown>) => string;

export type RewardSheetOptions = {
  t: Translate;
  language: string;
  school: { name: string; logo?: string | null };
  assetOrigin: string;
  /** The viewed school year, as its label reads ("2026-2027"). */
  yearLabel: string;
  /** The day it is printed, already formatted. */
  printedOn: string;
  /** The same text in the school's other language, under the title, as the Competencies reports print it. */
  caption?: ((key: string, params?: Record<string, unknown>) => string) | null;
};

export type RewardChartPrintOptions = RewardSheetOptions & {
  /** What the chart covers, as the title names it ("Novembre 2026", "1er semestre"). */
  periodLabel: string;
  /** Stars the class aims for over the period, and what it wins; no goal prints no goal panel. */
  goal?: number | null;
  prize?: string | null;
  /** Each section's own goal (its teacher sets it); a section with none prints no goal panel. */
  goalFor?: (sectionId: string) => { goal: number; prize: string | null } | null;
};

/**
 * The children's artwork in public/images/behavior-rewards/kids (its
 * manifest.json gives each frame's text-safe area). Every piece is an <img>,
 * which printSchoolDocument waits for, never a CSS background, which it does
 * not; a missing file leaves its place empty and the sheet still prints.
 */
const ART = '/images/behavior-rewards/kids/';
const ART_FILES = {
  chartFrame: 'chart-frame.png', banner: 'chart-title-banner.png', star: 'star-sticker-soft.png',
  jar: 'goal-jar.png', jarFull: 'goal-jar-full.png', trophy: 'goal-trophy.png', mascot: 'mascot-cheer.png',
} as const;
// The approved star-chart design (the tableau-des-etoiles HTML): its background
// carries the frame, the ribbon with the title, the year pill and the footer.
const DESIGN = '/images/behavior-rewards/star-chart/';
const DESIGN_FILES = {
  designBackground: 'background.png', designBooks: 'books-apple.png', designPencils: 'pencil-cup.png', designGoal: 'goal-panel.png',
} as const;
// The star of the week's card: one picture with empty places the page writes into.
const STAR_CARD = '/images/behavior-rewards/star-card/card.png';
type Art = Record<keyof typeof ART_FILES | keyof typeof DESIGN_FILES | 'logo' | 'ministry' | 'starCard', string> & { badge: (category: string) => string };

function artOf(options: RewardSheetOptions): Art {
  const url = (path: string) => safeUrl(path, options.assetOrigin);
  const files = Object.fromEntries([
    ...Object.entries(ART_FILES).map(([key, file]) => [key, url(`${ART}${file}`)]),
    ...Object.entries(DESIGN_FILES).map(([key, file]) => [key, url(`${DESIGN}${file}`)]),
  ]);
  const categories: readonly string[] = BEHAVIOR_REWARD_CATEGORY_VALUES;
  return {
    ...(files as Record<keyof typeof ART_FILES | keyof typeof DESIGN_FILES, string>),
    logo: url(options.school.logo ?? ''),
    ministry: url('/images/massar/ministry.png'),
    starCard: url(STAR_CARD),
    // Only a known category names a file: a stored value never builds a path.
    badge: (category) => url(`${ART}badge-${categories.includes(category) ? category : 'other'}.png`),
  };
}
const img = (src: string, className: string) => (src ? `<img class="${className}" src="${e(src)}" alt="">` : '');

const SHORT_MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthIndex = (date: string) => Number(date.slice(5, 7)) - 1;

/** One star: the sticker when there is one, the ★ character otherwise. */
const starMark = (sticker = '') => (sticker ? `<img class="st" src="${e(sticker)}" alt="★">` : '★');

/**
 * Stars drawn one by one up to `drawn`; more read "★ ×7" so the cell keeps its
 * width. With `drawn` 0 (the year's narrow month columns) the cell holds the
 * count alone. A blank cell is no reward, never 0.
 */
export function starsCell(count: number, drawn = DRAWN_STARS, sticker = '') {
  if (!count) return '<td class="cell"></td>';
  if (!drawn) return `<td class="cell"><b class="n">${num(count)}</b></td>`;
  const stars = count <= drawn ? starMark(sticker).repeat(count) : `${starMark(sticker)} <small>×${num(count)}</small>`;
  return `<td class="cell"><span class="stars">${stars}</span></td>`;
}
export const DRAWN_STARS = 4;
// A month's weeks and a semester's months fit four stars; the year's ten months only a number.
const drawnFor = (columns: number) => (columns <= 6 ? DRAWN_STARS : 0);

const pupilName = (pupil: Pick<ChartPupil, 'name' | 'arabicName'>, language: string) =>
  (language === 'ar' ? pupil.arabicName || pupil.name : pupil.name || pupil.arabicName) || '–';

// A column names its week ("Sem. 1") or its month, never the days it covers.
const columnHead = (column: ChartColumn, index: number, t: Translate) => (column.month
  ? `<th class="col">${e(t(`common.monthsShort.${SHORT_MONTH_KEYS[monthIndex(column.month)]}`))}</th>`
  : `<th class="col">${e(t('behaviorRewards.chart.week', { number: index + 1 }))}</th>`);

const sectionLabel = (className: string, sectionName: string) => [className, sectionName].filter(Boolean).join(' - ');
const info = (items: Array<[string, string] | null>) =>
  `<dl class="info">${items.filter((item): item is [string, string] => Boolean(item))
    .map(([name, value]) => `<div><dt>${e(name)}</dt><dd><bdi>${e(value)}</bdi></dd></div>`).join('')}</dl>`;

/**
 * The Competencies reports' header: the Ministry's emblem, the title with its
 * caption and the year, the school's logo. On the chart the title sits on the
 * gold ribbon.
 */
function header(titleHtml: string, captionKey: string, options: RewardSheetOptions, art: Art, banner: boolean) {
  const second = options.caption?.(captionKey);
  const title = banner && art.banner
    ? `<div class="ribbon">${img(art.banner, 'ribbon-art')}<h1>${titleHtml}</h1></div>`
    : `<h1>${titleHtml}</h1>`;
  return `<header class="head">
      <div class="emblem">${art.ministry ? `<img src="${e(art.ministry)}" alt="">` : ''}</div>
      <div class="title">${title}<p>${second ? `${e(second)} · ` : ''}${e(options.t('behaviorRewards.chart.year'))} ${num(options.yearLabel)}</p></div>
      <div class="emblem">${art.logo ? `<img src="${e(art.logo)}" alt="">` : `<b>${e(options.school.name)}</b>`}</div>
    </header>`;
}

// The prize stands in the sentence as a marker, so it prints bold once the rest is escaped.
const PRIZE = '[[prize]]';
const withPrize = (sentence: string, prize = '') => e(sentence).replace(PRIZE, `<b>${e(prize)}</b>`);

/** The class's progress toward its goal: the star jar, a bar of the stars earned, the trophy, and the prize or the congratulations. */
function goalPanel(total: number, options: RewardChartPrintOptions, art: Art, compact: boolean) {
  const { t } = options;
  const goal = options.goal ?? 0;
  if (goal <= 0) return '';
  const share = goalProgress(total, goal);
  const reached = total >= goal;
  const prize = options.prize?.trim();
  return `<div class="goal${reached ? ' reached' : ''}${compact ? ' compact' : ''}">
      ${compact ? '' : img(reached ? art.jarFull : art.jar, 'jar')}
      <div class="goal-body">
        <div class="goal-head"><b>${e(t('behaviorRewards.chart.goalTitle'))}</b><span class="count">${num(Math.min(total, goal))} / ${num(goal)} ${starMark(art.star)}</span></div>
        <div class="bar-row">
          <div class="bar" role="img" aria-label="${e(`${total} / ${goal}`)}"><span style="width:${(share * 100).toFixed(1)}%"></span></div>
          ${img(art.trophy, 'trophy')}
        </div>
        <p>${reached
    ? withPrize(prize ? t('behaviorRewards.chart.goalReachedPrize', { prize: PRIZE }) : t('behaviorRewards.chart.goalReached'), prize)
    : withPrize(prize ? t('behaviorRewards.chart.goalLeftPrize', { count: goal - total, prize: PRIZE }) : t('behaviorRewards.chart.goalLeft', { count: goal - total }), prize)}</p>
      </div>
    </div>`;
}

// The rows share the height left for them, so a small class gets big rows to
// read from the back of the room and a full one still fits on the page.
// On the framed sheet a class too big for the full goal panel (over about 40
// pupils) gets it on one line, without the jar.
const ROWS_HEIGHT = 190;
const GOAL_HEIGHT = 26;
const COMPACT_GOAL_HEIGHT = 12;
const MIN_ROW = 4.2;
const rowHeight = (pupils: number, room: number) => Math.min(11, Math.max(MIN_ROW, room / Math.max(pupils, 1)));
export const compactGoal = (pupils: number) => pupils * MIN_ROW > ROWS_HEIGHT - GOAL_HEIGHT;

/**
 * Who gave the chart's rewards: one teacher by name, several joined with " / "
 * (the box ends with … when they do not fit), "–" when none is named.
 */
export const teacherLabel = (names: readonly string[]) => names.join(' / ') || '–';

/** The parts both sheets share: the details, the table, the goal and the legend. */
function chartParts(section: RewardChartSection, options: RewardChartPrintOptions, art: Art, compact: boolean) {
  const { t, language } = options;
  const label = sectionLabel(section.className, section.sectionName);
  const drawn = drawnFor(section.columns.length);
  const rows = section.pupils.map((pupil, index) => `<tr>
      <td class="rank">${num(index + 1)}</td>
      <td class="name"><bdi>${e(pupilName(pupil, language))}</bdi></td>
      ${pupil.stars.map((count) => starsCell(count, drawn, art.star)).join('')}
      <td class="total">${num(pupil.total)} ${starMark(art.star)}</td>
      <td class="points">${pupil.points ? num(pupil.points) : ''}</td>
    </tr>`).join('');
  const teacher = teacherLabel(section.awardedBy);
  return {
    label,
    details: info([
      [t('behaviorRewards.chart.class'), label],
      [t('behaviorRewards.chart.teacher'), teacher],
      [t('behaviorRewards.chart.pupils'), String(section.pupils.length)],
      [t('behaviorRewards.chart.period'), options.periodLabel],
    ]),
    table: `<div class="table-box"><table class="chart">
      <colgroup><col class="c-rank"><col class="c-name">${section.columns.map(() => '<col>').join('')}<col class="c-total"><col class="c-points"></colgroup>
      <thead><tr>
        <th>#</th><th class="name">${e(t('behaviorRewards.chart.pupil'))}</th>
        ${section.columns.map((column, index) => columnHead(column, index, t)).join('')}
        <th>${e(t('behaviorRewards.chart.stars'))}</th><th>${e(t('behaviorRewards.chart.points'))}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`,
    goal: goalPanel(section.total, options, art, compact),
    legend: `${starMark(art.star)} ${e(t(!drawn ? 'behaviorRewards.chart.legendCount'
      : section.columns[0]?.month ? 'behaviorRewards.chart.legendMonth' : 'behaviorRewards.chart.legend'))}`,
  };
}

// The designed sheet (images/behavior-rewards/star-chart, from the approved
// tableau-des-etoiles HTML) holds the table and the goal between its header
// and its footer art: up to 34 pupils with a goal, 44 without, at rows from
// the design's 11.7mm down to MIN_ROW. A bigger class prints on the framed sheet.
const DESIGN_MAX_ROW = 11.7;
const DESIGN_ROWS_HEIGHT = 186;
const DESIGN_GOAL_HEIGHT = 44;
type Layout = { kind: 'design' | 'framed'; compact: boolean; room: number };
export function chartLayout(pupils: number, hasGoal: boolean): Layout {
  const designRoom = DESIGN_ROWS_HEIGHT - (hasGoal ? DESIGN_GOAL_HEIGHT : 0);
  if (pupils * MIN_ROW <= designRoom) return { kind: 'design', compact: false, room: designRoom };
  const compact = hasGoal && compactGoal(pupils);
  return { kind: 'framed', compact, room: ROWS_HEIGHT - (hasGoal ? (compact ? COMPACT_GOAL_HEIGHT : GOAL_HEIGHT) : 0) };
}

/** The design's goal panel: its own picture (jar, pill, trophy), with the count, the bar and the sentence on it. */
function designGoal(total: number, options: RewardChartPrintOptions, art: Art) {
  const { t } = options;
  const goal = options.goal ?? 0;
  if (goal <= 0) return '';
  const reached = total >= goal;
  const prize = options.prize?.trim();
  const note = reached
    ? withPrize(prize ? t('behaviorRewards.chart.goalReachedPrize', { prize: PRIZE }) : t('behaviorRewards.chart.goalReached'), prize)
    : withPrize(prize ? t('behaviorRewards.chart.goalLeftPrize', { count: goal - total, prize: PRIZE }) : t('behaviorRewards.chart.goalLeft', { count: goal - total }), prize);
  return `<section class="goal-design${reached ? ' reached' : ''}">
      ${img(art.designGoal, 'goal-art')}
      <h2>${e(t('behaviorRewards.chart.goalTitle'))}</h2>
      <div class="goal-total">${num(Math.min(total, goal))} / ${num(goal)}${starMark(art.star)}</div>
      <div class="goal-track" role="img" aria-label="${e(`${total} / ${goal}`)}"><div class="goal-fill" style="width:${(goalProgress(total, goal) * 100).toFixed(1)}%"></div></div>
      <p class="goal-note">${note}</p>
    </section>`;
}

/** The cheer on two lines, as the design sets it: broken after its first comma (Latin or Arabic). */
export function cheerLines(cheer: string) {
  const at = cheer.search(/[,،]/);
  return at < 0 ? [cheer] : [cheer.slice(0, at + 1).trim(), cheer.slice(at + 1).trim()].filter(Boolean);
}

// The design's details row: its five boxes keep their widths; a missing one drops its share.
const DETAIL_SHARES = { class: 1.01, teacher: 1.55, pupils: 1.18, period: 1.31 } as const;
// Each further teacher widens their box by about one name, up to three. The
// other boxes never shrink below their content, so only the teacher's ends
// with "…" when the names do not fit.
const detailColumn = (key: keyof typeof DETAIL_SHARES, teachers: number) => (key === 'teacher'
  ? `minmax(0,${DETAIL_SHARES.teacher + 1.05 * (Math.min(Math.max(teachers, 1), 3) - 1)}fr)`
  : `minmax(max-content,${DETAIL_SHARES[key]}fr)`);

// The details print at 11pt (1.85cqw) while they fit, about 100 characters on
// the row; a longer row (a long class name and several teachers) shrinks them
// to about 8pt rather than cut the teachers' names.
const DETAIL_FONT = 1.85;
const DETAIL_FIT = 100;
export const detailFontSize = (texts: readonly string[]) => {
  const length = texts.reduce((sum, text) => sum + text.length + 3, 0);
  return Math.max(1.4, Math.min(DETAIL_FONT, (DETAIL_FONT * DETAIL_FIT) / Math.max(length, 1)));
};

/**
 * The designed sheet, as the approved tableau-des-etoiles HTML lays it out:
 * its background (frame, ribbon, year pill, footer with the mascot), which
 * holds no words, so the title on the ribbon and the cheer in the footer are
 * written in the page's language; the books and the pencil pot in the top
 * corners, the year in the pill, the details row, the table in its rounded box
 * and the goal panel under it. Positions are the design's, in percent of the page.
 */
function designSheet(section: RewardChartSection, options: RewardChartPrintOptions, art: Art, layout: Layout) {
  const { t, language } = options;
  const label = sectionLabel(section.className, section.sectionName);
  const teacher = teacherLabel(section.awardedBy);
  const drawn = section.columns.length <= 6 ? 3 : 0;
  const details = ([
    ['class', t('behaviorRewards.chart.class'), label],
    ['teacher', t('behaviorRewards.chart.teacher'), teacher],
    ['pupils', t('behaviorRewards.chart.pupils'), String(section.pupils.length)],
    ['period', t('behaviorRewards.chart.period'), options.periodLabel],
  ] as const).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const rows = section.pupils.map((pupil, index) => `<tr>
      <td>${num(index + 1)}</td>
      <td class="name"><bdi>${e(pupilName(pupil, language))}</bdi></td>
      ${pupil.stars.map((count) => starsCell(count, drawn, art.star)).join('')}
      <td class="total">${num(pupil.total)}${starMark(art.star)}</td>
      <td class="points">${pupil.points ? num(pupil.points) : ''}</td>
    </tr>`).join('');
  const columnShare = (47.6 / Math.max(section.columns.length, 1)).toFixed(3);
  const row = Math.min(DESIGN_MAX_ROW, Math.max(MIN_ROW, layout.room / Math.max(section.pupils.length, 1)));

  return `<section class="sheet design-sheet" dir="${language === 'ar' ? 'rtl' : 'ltr'}" style="--row:${row.toFixed(2)}mm">
    ${img(art.designBackground, 'bg')}
    ${img(art.designBooks, 'header-art header-art-left')}
    ${img(art.designPencils, 'header-art header-art-right')}
    <h1 class="chart-title">${e(t('behaviorRewards.chart.title'))}</h1>
    <div class="school-year">${e(t('behaviorRewards.chart.year'))} <span>${num(options.yearLabel.replace('-', ' - '))}</span></div>
    <section class="meta" style="grid-template-columns:${details.map(([key]) => detailColumn(key, section.awardedBy.length)).join(' ')};--meta-size:${detailFontSize(details.flatMap(([, name, value]) => [name, value])).toFixed(2)}cqw">
      ${details.map(([, name, value]) => `<div>${e(name)} : <strong><bdi>${e(value)}</bdi></strong></div>`).join('')}
    </section>
    <div class="flow">
      <div class="table-wrap"><table>
        <colgroup><col class="num"><col class="student">${section.columns.map(() => `<col style="width:${columnShare}%">`).join('')}<col class="total"><col class="points"></colgroup>
        <thead><tr><th>#</th><th class="name">${e(t('behaviorRewards.chart.pupil'))}</th>
          ${section.columns.map((column, index) => columnHead(column, index, t)).join('')}
          <th>${e(t('behaviorRewards.chart.stars'))}</th><th>${e(t('behaviorRewards.chart.points'))}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      ${designGoal(section.total, options, art)}
    </div>
    <p class="chart-footer">${cheerLines(t('behaviorRewards.chart.cheer')).map((line) => `<span>${e(line)}</span>`).join('')}</p>
  </section>`;
}

/** The framed sheet, for a class too big for the design's table. */
function framedSheet(section: RewardChartSection, options: RewardChartPrintOptions, art: Art, layout: Layout) {
  const { t, language } = options;
  const parts = chartParts(section, options, art, layout.compact);
  // The class's name keeps its own direction, so Arabic does not read "2 - 3AC".
  const title = `${e(t('behaviorRewards.chart.title'))} : <bdi dir="ltr">${e(parts.label)}</bdi> - <bdi>${e(options.periodLabel)}</bdi>`;
  return `<section class="sheet chart-sheet" dir="${language === 'ar' ? 'rtl' : 'ltr'}" data-columns="${section.columns.length}" style="--row:${rowHeight(section.pupils.length, layout.room).toFixed(2)}mm">
    ${img(art.chartFrame, 'frame')}
    ${header(title, 'behaviorRewards.chart.title', options, art, true)}
    ${parts.details}
    ${parts.table}
    ${parts.goal}
    <footer class="foot">
      <span>${parts.legend}</span>
      <span class="cheer">${img(art.mascot, 'mascot')}<b>${e(t('behaviorRewards.chart.cheer'))}</b></span>
    </footer>
  </section>`;
}

function sectionSheet(section: RewardChartSection, chartOptions: RewardChartPrintOptions, art: Art) {
  const options = chartOptions.goalFor ? { ...chartOptions, goal: null, prize: null, ...chartOptions.goalFor(section.id) } : chartOptions;
  const layout = chartLayout(section.pupils.length, (options.goal ?? 0) > 0);
  return layout.kind === 'design' && art.designBackground
    ? designSheet(section, options, art, layout)
    : framedSheet(section, options, art, layout);
}

// Each sheet is one A4 page with its frame drawn 4mm inside the paper's edge,
// where every printer still prints, and the content padded inside the frame's
// text-safe area (kids/manifest.json). The page sets its own margins (none).
const PAGE_STYLES = `
    .sheet{font-family:var(--app-font)}
    .sheet{position:relative;isolation:isolate;gap:2.6mm;width:210mm;min-height:297mm;margin:0 auto 6mm;overflow:hidden}
    .sheet>.frame{position:absolute;z-index:-1;top:4mm;left:4mm;width:202mm;height:289mm;pointer-events:none}
    .chart-sheet{padding:15mm 11mm 14mm}
    .head{border-bottom-color:#e0a800}
    .ribbon{position:relative;display:flex;align-items:center;justify-content:center;min-height:12mm;padding:2.2mm 11%}
    .ribbon .ribbon-art{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
    .ribbon h1{color:#5b3a00;font-size:12pt}
    .chart-sheet .head{grid-template-columns:24mm 1fr 24mm;gap:2mm}
    .chart-sheet .info{flex-wrap:nowrap;gap:1.6mm}
    .chart-sheet .info div{flex:1 1 auto;min-width:0;padding:1.2mm 2mm;background:#fff;border-color:#d7a04d;border-radius:2mm}
    .chart-sheet .info dt{font-size:10pt}.chart-sheet .info dd{font-size:11pt;overflow:hidden;text-overflow:ellipsis}
    .design-sheet{height:297mm;padding:0;container-type:inline-size;color:#172038;font-family:var(--app-font)}
    .design-sheet>.bg{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
    .design-sheet .header-art{position:absolute;object-fit:contain;display:block;filter:drop-shadow(0 .25cqw .4cqw #c9872538)}
    .design-sheet .header-art-left{left:2.34375%;top:3.109%;width:13.37890625%;height:10.0207%}
    .design-sheet .header-art-right{left:86.9140625%;top:4.561%;width:8.88671875%;height:8.5695%}
    .design-sheet .school-year{position:absolute;top:9.58%;left:33.4%;width:33.25%;height:2.6%;display:flex;justify-content:center;align-items:center;white-space:nowrap;font:2.35cqw var(--app-font);color:#632409;gap:.55cqw}
    .design-sheet .chart-title{position:absolute;left:26.7%;top:3.45%;width:46.6%;height:4.25%;margin:0;display:flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap;font:bold 4.6cqw/1 var(--app-font);color:#69230b;letter-spacing:-.12cqw}
    .design-sheet .chart-footer{position:absolute;left:39.4%;top:88.9%;width:33.8%;height:6%;margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;white-space:nowrap;font:bold italic 2.85cqw/1.12 var(--app-font);color:#852b0d}
    .design-sheet[dir="rtl"] .chart-title{font-family:var(--app-font);letter-spacing:normal}
    .design-sheet[dir="rtl"] .chart-footer{font-family:var(--app-font);font-style:normal;font-size:3.4cqw}
    .design-sheet[dir="rtl"] .school-year,.design-sheet[dir="rtl"] .meta>div{font-family:var(--app-font)}
    .design-sheet .meta{position:absolute;top:14.52%;left:2.65%;width:94.7%;height:3.13%;display:grid;gap:.7cqw}
    .design-sheet .meta>div{border:1px solid #d7a04d;border-radius:1.05cqw;background:#fff;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden;gap:.4cqw;font-size:var(--meta-size,1.85cqw);padding:0 .8cqw}
    .design-sheet .meta strong{min-width:0;overflow:hidden;text-overflow:ellipsis}
    .design-sheet .meta strong{font-weight:700}
    .design-sheet .flow{position:absolute;top:18.72%;left:2.65%;width:94.7%;display:flex;flex-direction:column;gap:6.4mm}
    .design-sheet .table-wrap{border:1px solid #d7a04d;border-radius:1.25cqw;overflow:hidden;background:#fff}
    .design-sheet table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:min(2.35cqw,calc(var(--row) * .6))}
    .design-sheet col.num{width:4.9%}.design-sheet col.student{width:27.3%}.design-sheet col.total{width:10.4%}.design-sheet col.points{width:9.8%}
    .design-sheet th,.design-sheet td{border-inline-end:1px solid #dcb778;border-bottom:1px solid #dcb778;text-align:center;padding:0 .65cqw;vertical-align:middle}
    .design-sheet th:last-child,.design-sheet td:last-child{border-inline-end:0}.design-sheet tbody tr:last-child td{border-bottom:0}
    .design-sheet thead tr{height:12.7mm;background:linear-gradient(110deg,#fff1bf,#ffedb6)}
    .design-sheet thead th{color:#8a300b;font:700 2.25cqw/1.15 var(--app-font)}
    .design-sheet th small{display:block;font-size:1.75cqw;line-height:1.2}
    .design-sheet th.name,.design-sheet td.name{text-align:start;padding-inline-start:1.15cqw}
    .design-sheet td.name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .design-sheet tbody tr{height:var(--row)}
    .design-sheet tbody tr:nth-child(even){background:#fcf7e6}.design-sheet tbody tr:nth-child(odd){background:#fff}
    .design-sheet td:first-child{font-family:var(--app-font);color:#963409;font-size:min(1.9cqw,calc(var(--row) * .5));font-weight:600}
    .design-sheet td.total{color:#963409;font:700 min(2.35cqw,calc(var(--row) * .58)) var(--app-font);white-space:nowrap}
    .design-sheet td.points{font-size:min(2.05cqw,calc(var(--row) * .52))}
    .design-sheet img.st{width:min(3.1cqw,calc(var(--row) * .78));height:min(3.2cqw,calc(var(--row) * .8));vertical-align:middle;margin:0 .1cqw}
    .design-sheet td.total img.st{margin-inline-start:.2cqw}
    .design-sheet td.cell small{font:700 min(1.9cqw,calc(var(--row) * .36)) var(--app-font);color:#963409}
    .design-sheet td.cell b.n{font:700 min(2.2cqw,calc(var(--row) * .42)) var(--app-font);color:#d97706}
    .goal-design{position:relative;width:100.24%;aspect-ratio:972/186;font-family:var(--app-font);color:#852b0d;break-inside:avoid}
    .goal-design .goal-art{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
    .goal-design h2{position:absolute;left:16.8%;top:10.7%;margin:0;font-size:2.8cqw;line-height:1.2}
    .goal-design .goal-total{position:absolute;left:72.8%;top:9.7%;width:19.6%;height:26.3%;display:flex;align-items:center;justify-content:center;font-size:2.75cqw;font-weight:800;color:#46190f;gap:.4cqw;white-space:nowrap}
    .goal-design .goal-total img.st{width:3.1cqw;height:3.2cqw}
    .goal-design .goal-track{position:absolute;left:17.15%;top:43.5%;width:70.8%;height:19.2%;border:.35cqw solid #f39800;border-radius:3cqw;background:#fff9e8;padding:.22cqw;overflow:hidden}
    .goal-design .goal-fill{height:100%;border-radius:2cqw;background:linear-gradient(#ffab0b,#ff8b00)}
    .goal-design .goal-note{position:absolute;left:18.1%;top:72%;right:6%;margin:0;font-size:2.15cqw;font-style:italic;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .goal-design .goal-note b{font-weight:800}
    .goal-design.reached .goal-note{color:#15803d;font-weight:700}
    .goal-design .goal-total{direction:ltr}
    .design-sheet .school-year>span{direction:ltr;unicode-bidi:isolate}
    /* The goal picture is not mirrored: an Arabic page keeps its places and right-aligns its text between the jar and the pill or the trophy. */
    [dir="rtl"] .goal-design h2{left:16.8%;right:29%;text-align:right}
    [dir="rtl"] .goal-design .goal-note{left:18.1%;right:14%;text-align:right;font-style:normal}
    img.st{display:inline-block;width:1.15em;height:1.15em;vertical-align:-.2em}
    .foot{display:flex;justify-content:space-between;align-items:center;gap:4mm;margin-top:auto;padding-top:1.6mm;border-top:.6pt solid #e7d7b5;font-size:9pt;color:#64748b}
    .foot .cheer{display:flex;align-items:center;gap:2mm}.foot b{font-size:12pt;color:#92400e}
    .mascot{width:13mm;height:13mm;object-fit:contain}
    @page{size:A4 portrait;margin:0}
    @media print{
      body{background:#fff}.sheet{margin:0;box-shadow:none}
      .sheet+.sheet{break-before:page}
    }`;

/**
 * The dashboard's own fonts (app/layout.tsx): Lora for Latin text and Noto
 * Naskh Arabic for Arabic letters only, so a line mixing both scripts takes
 * each from its font, as on screen. Copies are served from public/fonts/app
 * because the print frame cannot reach Next's hashed font files.
 */
function appFontFaces(origin: string) {
  const fonts = e(safeUrl('/fonts/app/', origin));
  return `@font-face{font-family:AppLatin;src:url('${fonts}Lora.woff2') format('woff2');font-weight:400 700;font-display:block}
    @font-face{font-family:AppArabic;src:url('${fonts}NotoNaskhArabic-400.woff2') format('woff2');font-weight:400;font-display:block;unicode-range:U+0600-06FF,U+0750-077F,U+0870-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}
    @font-face{font-family:AppArabic;src:url('${fonts}NotoNaskhArabic-700.woff2') format('woff2');font-weight:700;font-display:block;unicode-range:U+0600-06FF,U+0750-077F,U+0870-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}
    :root{--app-font:AppArabic,AppLatin,serif}`;
}

function documentOf(title: string, options: RewardSheetOptions, styles: string, body: string) {
  const dir = options.language === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html><html lang="${e(options.language)}" dir="${dir}"><head><meta charset="utf-8"><title>${e(title)}</title><style>
    ${massarFontFaces(options.assetOrigin)}
    ${appFontFaces(options.assetOrigin)}
    ${SHEET_STYLES}
    ${PAGE_STYLES}
    ${styles}
  </style></head><body>${body}</body></html>`;
}

/**
 * The class's star chart, to hang in the classroom: one A4 sheet per section
 * inside the gold frame, under the Competencies reports' header (the
 * Ministry's emblem, the title on its ribbon, the school's logo) and details,
 * then every pupil rewarded over the period in Massar's order (never ranked),
 * a star sticker for each reward in each week of a month, or each month of a
 * semester or the year, their stars and points, and the class goal with its
 * star jar when one is set. A column with none stays blank rather than
 * reading 0. Every value is escaped.
 */
export function buildRewardChartDocument(sections: readonly RewardChartSection[], options: RewardChartPrintOptions) {
  const art = artOf(options);
  return documentOf(options.t('behaviorRewards.chart.title'), options, `
    .table-box{border:.8pt solid #e2c27a;border-radius:3mm;overflow:hidden;background:#fff}
    .chart{width:100%;border-collapse:collapse;table-layout:fixed;background:#fff}
    .chart tr>:first-child{border-inline-start:0}.chart tr>:last-child{border-inline-end:0}.chart thead tr>*{border-top:0}.chart tbody tr:last-child td{border-bottom:0}
    .chart col.c-rank{width:8mm}.chart col.c-name{width:56mm}.chart col.c-total{width:17mm}.chart col.c-points{width:14mm}
    .sheet[data-columns="10"] .chart col.c-name,.sheet[data-columns="9"] .chart col.c-name,.sheet[data-columns="8"] .chart col.c-name{width:44mm}
    .chart th,.chart td{border:.6pt solid #f0e2c0;padding:0 1.2mm;text-align:center;vertical-align:middle}
    .chart thead th{background:#fdf1d6;color:#7c2d12;font:700 10pt/1.2 var(--app-font);padding:1.4mm .6mm}
    .chart th.col small{display:block;font-weight:400;font-size:7.5pt;color:#92400e}
    .chart th.name,.chart td.name{text-align:start}
    .chart tbody tr{height:var(--row)}
    .chart tbody tr:nth-child(even) td{background:#fffcf3}
    .chart td{font:min(11pt,calc(var(--row) * .55))/1 var(--app-font)}
    .chart td.name{font-size:min(13pt,calc(var(--row) * .62));color:#1f2a3a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .chart td.rank{font:700 9pt var(--app-font);color:#9a3412}
    .chart td.cell{padding:0 .4mm}
    .chart td.cell .stars{color:#f59e0b;font-size:min(13pt,calc(var(--row) * .55));font-family:sans-serif;white-space:nowrap}
    .chart td.cell img.st{width:min(4.4mm,calc(var(--row) * .7));height:min(4.4mm,calc(var(--row) * .7));margin:0 .1mm;vertical-align:middle}
    .chart td.cell small{font:700 9pt var(--app-font);color:#92400e}
    .chart td.cell b.n{font:700 min(11pt,calc(var(--row) * .5)) var(--app-font);color:#d97706}
    .chart td.total{font:700 min(12pt,calc(var(--row) * .5)) var(--app-font);color:#78350f;white-space:nowrap}
    .chart td.points{font:min(10.5pt,calc(var(--row) * .45)) var(--app-font);color:#475569}
    .goal{display:flex;align-items:center;gap:3mm;padding:2.2mm 4mm;border:.8pt solid #f3d17a;border-radius:3mm;background:#fffaf0;break-inside:avoid}
    .goal .jar{width:16mm;height:19mm;object-fit:contain;flex:none}
    .goal-body{flex:1;display:flex;flex-direction:column;gap:1.4mm;min-width:0}
    .goal-head{display:flex;justify-content:space-between;align-items:center;font:700 12pt var(--app-font);color:#7c2d12}
    .goal-head .count{font-size:12pt;white-space:nowrap;padding:.8mm 3mm;border:.8pt solid #f3d17a;border-radius:4mm;background:#fff}
    .bar-row{display:flex;align-items:center;gap:2mm}.bar-row .trophy{width:9mm;height:9mm;object-fit:contain;flex:none}
    .bar{flex:1;height:5mm;border:.6pt solid #f59e0b;border-radius:2.5mm;background:#fff;overflow:hidden}
    .bar span{display:block;height:100%;background:linear-gradient(90deg,#fbbf24,#f59e0b);border-radius:2.5mm}
    .goal p{margin:0;font:italic 10pt var(--app-font);color:#92400e}.goal p b{font-style:normal;color:#7c2d12}
    .goal.reached{background:#f0fdf4;border-color:#86efac}.goal.reached p{font-weight:700;color:#15803d}
    .goal.compact{padding:1.2mm 3mm}.goal.compact .goal-body{flex-direction:row;align-items:center;gap:3mm}
    .goal.compact .goal-head{gap:2mm;font-size:9.5pt;white-space:nowrap}.goal.compact .goal-head .count{font-size:10pt;padding:.3mm 2mm}
    .goal.compact .bar-row{flex:1}.goal.compact .bar{height:3.6mm}.goal.compact .bar-row .trophy{width:6mm;height:6mm}
    .goal.compact p{font-size:8.5pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:70mm}
    @media print{.chart thead{display:table-header-group}.chart tr{break-inside:avoid}}`,
  sections.map((section) => sectionSheet(section, options, art)).join(''));
}

/** The card lists the four reasons given most often, so it never runs out of its box. */
export const STAR_REASONS = 4;

/**
 * The card's empty places, measured on star-card/card.png (1122 × 1402) as a
 * share of the picture: each piece of the card is written into its own place.
 * left / top / width / height, in %.
 */
export const STAR_CARD_ZONES = {
  title: [24.0, 17.6, 52.0, 5.2],
  photo: [33.4, 23.5, 31.2, 24.9],
  name: [22.3, 52.1, 55.3, 9.0],
  when: [27.4, 64.7, 52.8, 3.1],
  for: [40.6, 69.8, 19.0, 2.9],
  reasons: [23.2, 74.1, 52.0, 6.2],
  count: [22.3, 83.2, 54.0, 3.7],
  cheer: [26.7, 89.9, 44.6, 4.6],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** The card picture's own proportions, which the printed card keeps. */
const STAR_CARD_RATIO = '1122 / 1402';
/** Cards printed side by side on one A4 landscape sheet, to cut along the dashed line. */
export const STAR_CARDS_PER_PAGE = 2;

/**
 * A font size, in % of the card's width, that fits `text` on one line in a
 * place `room` wide: long names and long translations shrink, down to `min`,
 * rather than being cut. `em` is the font's average letter width.
 */
export const fitSize = (text: string, room: number, max: number, min: number, em: number) =>
  Math.round(Math.max(min, Math.min(max, room / (Math.max([...text].length, 1) * em))) * 100) / 100;
const sized = (text: string, room: number, max: number, min: number, em: number) =>
  `style="font-size:${fitSize(text, room, max, min, em)}cqw"`;

const zone = (name: keyof typeof STAR_CARD_ZONES) => {
  const [left, top, width, height] = STAR_CARD_ZONES[name];
  return `left:${left}%;top:${top}%;width:${width}%;height:${height}%`;
};

export type StarOfTheWeekPrintOptions = RewardSheetOptions & {
  /** A reward category's label, in the page's language. */
  categoryLabel: (category: string) => string;
  /** The pupil's photo, or null for none; the ring then holds a gold star. */
  photoOf?: (pupilId: string) => string | null | undefined;
};

function starCard(star: StarOfTheWeek, options: StarOfTheWeekPrintOptions, art: Art) {
  const { t, language } = options;
  const label = sectionLabel(star.className, star.sectionName);
  // Both spellings of the name, the page's language first, as the certificates print it.
  const names = language === 'ar'
    ? [star.pupil.arabicName, star.pupil.name]
    : [star.pupil.name, star.pupil.arabicName];
  const [main, other] = names.map((name) => name.trim()).filter(Boolean);
  const reasons = star.categories.slice(0, STAR_REASONS);
  const title = t('behaviorRewards.star.kicker');
  const cheer = t('behaviorRewards.star.cheer');
  const when = `${label} • ${weekLabel(star.week, t)}`;
  const photo = safeUrl(options.photoOf?.(star.pupil.id) ?? '', options.assetOrigin);
  const place = (name: keyof typeof STAR_CARD_ZONES, body: string, extra = '') =>
    `<div class="z ${name}${extra}" style="${zone(name)}">${body}</div>`;

  return `<section class="star-card" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
    ${img(art.starCard, 'bg')}
    ${place('title', `<span ${sized(title, 48, 4.4, 2.4, 0.66)}>${e(title)}</span>`)}
    ${place('photo', photo ? `<img class="pic" src="${e(photo)}" alt="">` : img(art.star, 'fallback'))}
    ${place('name', `<b ${sized(main ?? '–', 50, 5.6, 2.6, 0.57)}><bdi>${e(main ?? '–')}</bdi></b>${other ? `<small ${sized(other, 50, 3.6, 2.2, 0.5)}><bdi>${e(other)}</bdi></small>` : ''}`)}
    ${place('when', `<span ${sized(when, 48, 2.7, 1.9, 0.56)}><bdi dir="ltr">${e(label)}</bdi> • ${e(weekLabel(star.week, t))}</span>`)}
    ${place('for', `<span>${e(t('behaviorRewards.star.for'))}</span>`)}
    ${place('reasons', `<ul>${reasons.map((category) => `<li>${img(art.badge(category), 'badge')}<span>${e(options.categoryLabel(category))}</span></li>`).join('')}</ul>`, ` n${Math.max(1, reasons.length)}`)}
    ${place('count', `<span>${e(t('behaviorRewards.star.count', { count: star.count }))} ${starMark(art.star)}</span>`)}
    ${place('cheer', `<span ${sized(cheer, 41, 3.6, 2.2, 0.53)}>${e(cheer)}</span>`)}
  </section>`;
}

/**
 * The star of the week, one card per section for the classroom door, two to
 * an A4 landscape sheet with a dashed line to cut along. The card is one
 * picture with empty places (star-card/card.png) and the page writes each in
 * the sheet's language: the title on the gold ribbon, the pupil's photo in the
 * ring (a gold star without one), the name in both spellings on the plaque,
 * the class and week, what the rewards were for with each category's badge,
 * how many there were, and the cheer on the pink ribbon. Every value is escaped.
 */
export function buildStarOfTheWeekDocument(stars: readonly StarOfTheWeek[], options: StarOfTheWeekPrintOptions) {
  const art = artOf(options);
  return documentOf(options.t('behaviorRewards.star.title'), options, `
    @page{size:A4 landscape;margin:0}
    .card-page{position:relative;display:flex;width:297mm;height:210mm;margin:0 auto 6mm;overflow:hidden;background:#fff}
    .card-page::after{content:"";position:absolute;top:0;bottom:0;left:50%;border-left:.3mm dashed #94a3b8}
    .card-slot{display:flex;align-items:center;justify-content:center;width:148.5mm;height:210mm}
    .star-card{position:relative;isolation:isolate;width:142mm;aspect-ratio:${STAR_CARD_RATIO};container-type:inline-size;font-family:var(--app-font);color:#1e2a5a}
    .star-card>.bg{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
    .star-card .z{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;min-width:0;overflow:hidden}
    .star-card .z>span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .star-card .title{font:700 4.4cqw/1 var(--app-font);color:#7a3b0c;letter-spacing:.15cqw;text-transform:uppercase}
    .star-card[dir="rtl"] .title{letter-spacing:0}
    .star-card .photo{border-radius:50%}
    .star-card .photo .pic{width:100%;height:100%;object-fit:cover;border-radius:50%}
    .star-card .photo .fallback{width:62%;height:62%;object-fit:contain}
    .star-card .name{flex-direction:column;gap:.4cqw;padding:0 2cqw}
    .star-card .name b{max-width:100%;font:700 5.6cqw/1.1 var(--app-font);color:#1e2a5a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .star-card .name small{max-width:100%;font:3.6cqw/1.2 var(--app-font);color:#1e2a5a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .star-card .when{font:700 2.7cqw/1 var(--app-font);color:#1e2a5a;padding:0 1.5cqw}
    .star-card .for{font:700 3cqw/1 var(--app-font);color:#7a3b0c}
    .star-card .reasons ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.3cqw 2cqw;width:100%;margin:0;padding:0 2.5cqw;list-style:none}
    .star-card .reasons li{display:flex;align-items:center;gap:1cqw;min-width:0;font:700 2.3cqw/1.15 var(--app-font);color:#1e2a5a;text-align:start}
    .star-card .reasons li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .star-card .reasons .badge{width:3.3cqw;height:3.3cqw;object-fit:contain;flex:none}
    .star-card[dir="rtl"] .reasons li{line-height:1.4}
    .star-card .reasons.n1 ul{grid-template-columns:auto;justify-content:center}
    .star-card .reasons.n1 li{font-size:4cqw;gap:1.6cqw}.star-card .reasons.n1 .badge{width:7cqw;height:7cqw}
    .star-card .reasons.n2 ul{grid-template-columns:auto;justify-content:center;gap:.3cqw}
    .star-card .reasons.n2 li{font-size:2.8cqw}.star-card .reasons.n2 .badge{width:3.4cqw;height:3.4cqw}
    .star-card .count{font:700 3.1cqw/1 var(--app-font);color:#7a2e0e}
    .star-card .count img.st{width:3.6cqw;height:3.6cqw;vertical-align:-.6cqw}
    .star-card .cheer{font:700 3.5cqw/1 var(--app-font);color:#fff;text-shadow:0 .15cqw .3cqw #9f1239}
    @media print{body{background:#fff}.card-page{margin:0;break-after:page}.card-page:last-child{break-after:auto}}`,
  Array.from({ length: Math.ceil(stars.length / STAR_CARDS_PER_PAGE) }, (_, page) =>
    `<div class="card-page">${stars.slice(page * STAR_CARDS_PER_PAGE, (page + 1) * STAR_CARDS_PER_PAGE)
      .map((star) => `<div class="card-slot">${starCard(star, options, art)}</div>`).join('')}</div>`).join(''));
}

/** The reward types from the fewest points to the most, "other" last: the order the guide's table reads in. */
export const guideRewardTypes = () => [...BEHAVIOR_REWARD_TYPE_VALUES]
  .sort((a, b) => Number(a === 'other') - Number(b === 'other') || rewardTypePoints(a) - rewardTypePoints(b));

const GUIDE_LADDER = ['each', 'five', 'ten', 'month'] as const;
const GUIDE_TIPS = ['everyone', 'precise', 'sameDay', 'neverRemove', 'regular'] as const;

/**
 * The teacher's guide, one A4 page for the staff room, in the sheet's language:
 * what each reward type is worth (from the contracts' scale, so it cannot drift
 * from what the server writes) and when to give it, the progression ladder,
 * the right size for a class goal, and good practice. It teaches the rewards,
 * not the app: nothing on it says which button to press. Every value is escaped.
 */
export function buildTeacherGuideDocument(options: RewardSheetOptions) {
  const { t } = options;
  const art = artOf(options);
  const k = (key: string, params?: Record<string, unknown>) => e(t(`behaviorRewards.guide.${key}`, params));
  const section = (title: string, body: string) => `<section class="part"><h2>${k(`${title}.title`)}</h2>${body}</section>`;
  const notes = (items: readonly string[]) => `<ul class="notes">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;

  const points = `<table class="grid"><thead><tr><th>${k('points.type')}</th><th class="n">${k('points.points')}</th><th>${k('points.when')}</th></tr></thead><tbody>${
    guideRewardTypes().map((type) => `<tr><td class="label">${e(t(`behaviorRewards.rewardTypes.${type}`))}</td><td class="n"><b>${num(rewardTypePoints(type))}</b></td><td>${k(`use.${type}`)}</td></tr>`).join('')
  }</tbody></table>`;
  const ladder = `<table class="grid"><thead><tr><th>${k('ladder.when')}</th><th>${k('ladder.give')}</th></tr></thead><tbody>${
    GUIDE_LADDER.map((step) => `<tr><td class="label">${k(`ladder.${step}When`)}</td><td>${k(`ladder.${step}Give`)}</td></tr>`).join('')
  }</tbody></table>`;
  const goal = notes([k('goal.suggested', { stars: STARS_PER_PUPIL_MONTH }), k('goal.level')]);
  const tips = notes(GUIDE_TIPS.map((tip) => k(`tips.${tip}`)));

  return documentOf(t('behaviorRewards.guide.title'), options, `
    .guide-sheet{padding:15mm 13mm 14mm;gap:4mm;font:11pt/1.4 var(--app-font)}
    .guide-sheet .head{grid-template-columns:24mm 1fr 24mm;gap:2mm}
    .guide-sheet .intro{margin:0;padding:2.2mm 4mm;border:.8pt solid #f3d17a;border-radius:2.5mm;background:#fffaf0;font-weight:700;font-size:11.5pt;color:#7c2d12}
    .part{break-inside:avoid}
    .part h2{margin:0 0 1.6mm;padding-bottom:.8mm;border-bottom:.8pt solid #e0a800;font:700 13pt/1.2 var(--app-font);color:#7c2d12}
    .part ul{margin:0;padding-inline-start:6mm;display:flex;flex-direction:column;gap:1mm}
    .part ul.notes li::marker{content:"★  ";color:#f59e0b}
    .grid{width:100%;border-collapse:collapse;font-size:10.5pt;line-height:1.3}
    .grid th{background:#fdf1d6;color:#7c2d12;font-weight:700;text-align:start;padding:1.2mm 2.4mm;border:.6pt solid #f0e2c0}
    .grid td{padding:1.1mm 2.4mm;border:.6pt solid #f0e2c0;vertical-align:middle}
    .grid tbody tr:nth-child(even) td{background:#fffcf3}
    .grid .n{width:16mm;text-align:center}.grid td.n b{color:#b45309;font-size:12pt}
    .grid td.label{font-weight:700;color:#1f2a3a;white-space:nowrap}`,
  `<section class="sheet guide-sheet" dir="${options.language === 'ar' ? 'rtl' : 'ltr'}">
    ${img(art.chartFrame, 'frame')}
    ${header(e(t('behaviorRewards.guide.title')), 'behaviorRewards.guide.title', options, art, true)}
    <p class="intro">${k('intro')}</p>
    ${section('points', points)}
    ${section('ladder', ladder)}
    ${section('goal', goal)}
    ${section('tips', tips)}
  </section>`);
}
