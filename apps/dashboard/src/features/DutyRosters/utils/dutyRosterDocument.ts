import { ROUTINE_DAYS, type RoutineDay } from '@sms/contracts/routines';
import {
  escapePrintHtml, schoolPrintAccentCss, schoolPrintLetterhead, SCHOOL_PRINT_LETTERHEAD_CSS, type SchoolPrintDocumentOptions,
} from '@/shared/schoolPrintDocument';
import { paletteColor, printedInk } from '@/features/ClassRoutines/utils/subjectColors';
import type { DutyRoster, DutyRosterDay, DutyRosterGroup, DutyRosterHours } from '../types';

// The timetable sheet's navy header and rules, so both print as one family.
const NAVY = '#2c4a7a';
const RULE = '#8b97ab';

/** A column's pale fill and ink, from the timetable's palette in column order. */
export const dutyColumnColor = (index: number) => paletteColor(index);

const watch = (start: string | null, end: string | null) => start && end ? `${start} – ${end}` : '—';
export const entryWatch = (hours: DutyRosterHours) => watch(hours.entryStart, hours.entryEnd);
export const exitWatch = (hours: DutyRosterHours) => watch(hours.exitStart, hours.exitEnd);

/** The value most often given; a tie goes to the first given. */
function mostCommon(values: readonly string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let common = values[0] ?? watch(null, null);
  for (const [value, count] of counts) if (count > counts.get(common)!) common = value;
  return common;
}

export interface DutySheetBlock {
  roster: DutyRoster;
  columns: { group: DutyRosterGroup; color: string }[];
  dayOf: (day: RoutineDay) => DutyRosterDay | undefined;
}

/** A cycle's own watches on a day, where they differ from what the day column says. */
export interface DutyHoursTags { entry: string | null; exit: string | null }

/**
 * Every roster side by side on one sheet: the days any of them keeps down the
 * side, each roster a block of its columns, colored in order across the sheet.
 * Each day states its own hours, so a school sets its half day where it falls
 * (a Friday morning, a Wednesday). When cycles keep different hours that day,
 * the day says the most common and a cycle that differs is tagged.
 */
export function dutySheet(rosters: readonly DutyRoster[]) {
  const days = ROUTINE_DAYS.filter((day) => rosters.some((roster) => roster.days.some((kept) => kept.dayOfWeek === day)));
  let index = 0;
  const blocks: DutySheetBlock[] = rosters.map((roster) => ({
    roster,
    columns: roster.groups.map((group) => ({ group, color: dutyColumnColor(index++) })),
    dayOf: (day) => roster.days.find((kept) => kept.dayOfWeek === day),
  }));
  const hoursOf = (dayOfWeek: RoutineDay) => {
    const kept = blocks.flatMap((block) => block.dayOf(dayOfWeek) ?? []);
    const entry = mostCommon(kept.map(entryWatch));
    const exit = mostCommon(kept.map(exitWatch));
    const tagsFor = (day: DutyRosterHours): DutyHoursTags => ({
      entry: entryWatch(day) === entry ? null : entryWatch(day),
      exit: exitWatch(day) === exit ? null : exitWatch(day),
    });
    return { entry, exit, tagsFor };
  };
  return { days, blocks, columnCount: index, hoursOf };
}

export interface DutyRosterDocumentOptions {
  /** The school letterhead every printed sheet opens with: logo, name, contact, date, details. */
  letterhead: Pick<SchoolPrintDocumentOptions, 'language' | 'school' | 'date' | 'details' | 'assetOrigin' | 'accent'>;
  /** A roster's page heading. */
  title: (roster: DutyRoster) => string;
  dayHeader: string;
  entryHeader: string;
  exitHeader: string;
  dayLabel: (day: RoutineDay) => string;
  /** Printed under a roster's table, e.g. how "A / B" take turns there; null for none. */
  note: (roster: DutyRoster) => string | null;
}

/**
 * One A4 landscape page per roster, each opening with the school letterhead
 * the other printed sheets use, then the roster's own days, hours and columns.
 */
export function buildDutyRosterDocument(rosters: readonly DutyRoster[], options: DutyRosterDocumentOptions): string {
  if (!rosters.length) throw new Error('No rosters to print');
  const e = escapePrintHtml;
  const { letterhead } = options;
  const dir = letterhead.language === 'ar' ? 'rtl' : 'ltr';
  const watchLine = (label: string, value: string) =>
    `<span class="watch"><span class="label">${e(label)}</span> <span dir="ltr">${e(value)}</span></span>`;

  const page = (roster: DutyRoster) => {
    const { days, blocks, hoursOf } = dutySheet([roster]);
    // The rows fill what the landscape page leaves, as the timetable's do: 210mm less the margins,
    // letterhead and two header rows is about 139mm; the note under the table takes 7mm, and 3mm is kept
    // spare so a slightly taller letterhead never pushes the table onto a second page.
    const note = options.note(roster);
    const room = 136 - (note ? 7 : 0);
    const rowHeight = Math.min(40, Math.floor(room / Math.max(days.length, 1)));
    const head = `<tr><th scope="col" rowspan="2" class="dayhead">${e(options.dayHeader)}</th>${blocks.map(({ columns }) =>
      `<th scope="colgroup" colspan="${columns.length}" class="cycle"><bdi>${e(roster.name)}</bdi></th>`).join('')}</tr>
      <tr>${blocks.map(({ columns }) => columns.map(({ group }) => `<th scope="col"><bdi>${e(group.label)}</bdi></th>`).join('')).join('')}</tr>`;
    const body = days.map((dayOfWeek) => {
      const hours = hoursOf(dayOfWeek);
      const dayCell = `<th scope="row" class="day"><div class="dayrow"><span class="name">${e(options.dayLabel(dayOfWeek))}</span><span class="watches">${watchLine(options.entryHeader, hours.entry)}${watchLine(options.exitHeader, hours.exit)}</span></div></th>`;
      return `<tr style="height:${rowHeight}mm">${dayCell}${blocks.map((block) => {
        const day = block.dayOf(dayOfWeek)!;
        return block.columns.map(({ group, color }) => {
          const staff = day.turns.find((cell) => cell.groupId === group.id)?.staff ?? [];
          if (!staff.length) return '<td class="empty"><span class="none">—</span></td>';
          const { fill, ink } = printedInk(color);
          return `<td class="staff" style="background:${fill};color:${ink}"><span class="names">${staff.map((member) => `<bdi>${e(member.name)}</bdi>`).join('<span class="slash"> / </span>')}</span></td>`;
        }).join('');
      }).join('')}</tr>`;
    }).join('');
    return `<section class="roster-page">${schoolPrintLetterhead({ ...letterhead, title: options.title(roster) }, '')}
  <div class="frame"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>${note ? `<p class="note">${e(note)}</p>` : ''}</section>`;
  };

  return `<!doctype html><html lang="${e(letterhead.language)}" dir="${dir}"><head><meta charset="utf-8"><title>${e(options.title(rosters[0]))}</title><style>
    ${schoolPrintAccentCss(letterhead.accent)}
    ${SCHOOL_PRINT_LETTERHEAD_CSS}
    .roster-page{break-after:page;page-break-after:always}
    .roster-page:last-child{break-after:auto;page-break-after:auto}
    .meta .summary:empty{display:none}
    .frame{border:1px solid ${RULE};border-radius:2mm;overflow:hidden}
    /* Collapsed borders are painted after every fill; the hidden table edge
       leaves the outline to the rounded frame, as on the timetable. */
    table{width:100%;border-collapse:collapse;border-style:hidden;table-layout:fixed}
    th,td{border:1px solid ${RULE};padding:2mm;text-align:center;vertical-align:middle}
    thead th{background:${NAVY};color:#fff;font-size:10.5pt;font-weight:700;border-color:rgba(255,255,255,.3)}
    /* Day name 22mm, a rule, then a watch label and its two times (about 33mm at 9.5pt) on one line. */
    thead .dayhead{width:70mm}
    .cycle{font-size:12pt;font-weight:800}
    .day{background:#eef2f8;color:${NAVY};text-align:start;padding-inline:3mm}
    .dayrow{display:flex;align-items:center;gap:3mm}
    .day .name{flex:0 0 22mm;font-size:11.5pt;font-weight:800}
    .watches{flex:1;min-width:0;display:flex;flex-direction:column;gap:1.2mm;padding-inline-start:3mm;border-inline-start:0.75pt solid ${RULE}}
    .watch{display:flex;justify-content:space-between;gap:3mm;font-size:9.5pt;font-weight:700;white-space:nowrap}
    .watch .label{font-weight:600;color:#475569}
    .names{font-size:11pt;font-weight:700;text-transform:uppercase;overflow-wrap:anywhere}
    .empty{background:#fafafa}.none{color:#94a3b8}
    .slash{font-weight:400}
    .note{margin:2.5mm 0 0;font-size:8.5pt;color:#374151}
    @page{size:A4 landscape;margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  </style></head><body>
  ${rosters.map(page).join('')}
  </body></html>`;
}
