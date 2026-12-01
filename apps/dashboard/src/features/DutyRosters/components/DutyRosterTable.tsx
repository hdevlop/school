'use client';

import type { ReactNode } from 'react';
import { Clock3, Pencil, Printer, Trash2, UserRound } from 'lucide-react';
import { cn, NajmScroll } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { RoutineDay } from '@sms/contracts/routines';
import { dutySheet, type DutyHoursTags, type DutySheetBlock } from '../utils/dutyRosterDocument';
import type { DutyRoster, DutyRosterCell } from '../types';
import { routineDayLabel } from '@/features/ClassRoutines/utils/labels';

// The timetable grid's navy header, ruled lines and striped empty slots, at its own values.
const NAVY = 'bg-[#2c4a7a] dark:bg-slate-900';
const RULE = 'border-[#8b97ab] dark:border-border';
const INK = 'text-[#2c4a7a] dark:text-foreground';
const STRIPES = 'bg-[repeating-linear-gradient(45deg,#f4f5f7_0_6px,#eceef2_6px_12px)] dark:bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgba(148,163,184,0.12)_6px_12px)]';
// A roster's first column opens its block with a heavier rule.
const BLOCK_EDGE = 'border-s-2 border-s-[#2c4a7a] dark:border-s-slate-500';
const TAG = 'inline-flex items-center gap-1 rounded-full border border-dashed border-[#b0661a] bg-white/80 px-2.5 py-0.5 text-sm font-bold text-[#b0661a] dark:border-orange-300 dark:bg-transparent dark:text-orange-300';

interface Props {
  rosters: readonly DutyRoster[];
  canEdit: boolean;
  canDelete: boolean;
  onEditHours: (roster: DutyRoster, day: RoutineDay) => void;
  onEditCell: (roster: DutyRoster, day: RoutineDay, groupId: string) => void;
  onPrint: (roster: DutyRoster) => void;
  onEditRoster: (roster: DutyRoster) => void;
  onDeleteRoster: (roster: DutyRoster) => void;
}

function StaffCell({ cell }: { cell?: DutyRosterCell }) {
  const { t } = useTranslation();
  if (!cell?.staff.length) return <span className="text-slate-400 dark:text-muted-foreground">—</span>;
  if (cell.staff.length === 1) {
    return (
      <span className="flex items-center gap-2 text-base font-bold">
        <UserRound className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
        {cell.staff[0].name}
      </span>
    );
  }
  return (
    <ol className="flex flex-col items-center gap-1 text-base" aria-label={t('dutyRosters.ui.turnsLabel')}>
      {cell.staff.map((member) => {
        const current = cell.onDutyThisWeek?.id === member.id;
        return (
          <li key={member.id} className={cn('flex flex-wrap items-center justify-center gap-1.5', current ? 'font-bold' : 'opacity-60')}>
            <UserRound className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
            <span>{member.name}</span>
            {current ? (
              <span className="rounded-full border border-dashed border-current px-2 py-px text-[11px] font-semibold uppercase tracking-wide">
                {t('dutyRosters.ui.thisWeek')}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function IconButton({ label, onClick, children, danger = false }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn('inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white', danger && 'hover:bg-red-500/80')}
    >
      {children}
    </button>
  );
}

function BlockHeader({ block, canEdit, canDelete, onEditHours, onPrint, onEditRoster, onDeleteRoster }: { block: DutySheetBlock } & Omit<Props, 'rosters' | 'onEditCell'>) {
  const { t } = useTranslation();
  const { roster } = block;
  const firstDay = roster.days[0]?.dayOfWeek;
  return (
    <div className="flex w-full items-center justify-center gap-1">
      <span className="truncate text-xl font-bold">{roster.name}</span>
      <span className="flex shrink-0 items-center gap-0.5">
        {canEdit && firstDay ? (
          <IconButton label={t('dutyRosters.ui.actions.editHours', { name: roster.name })} onClick={() => onEditHours(roster, firstDay)}><Clock3 className="h-5 w-5" /></IconButton>
        ) : null}
        <IconButton label={t('dutyRosters.ui.actions.print', { name: roster.name })} onClick={() => onPrint(roster)}><Printer className="h-5 w-5" /></IconButton>
        {canEdit ? <IconButton label={t('dutyRosters.ui.actions.edit', { name: roster.name })} onClick={() => onEditRoster(roster)}><Pencil className="h-5 w-5" /></IconButton> : null}
        {canDelete ? <IconButton danger label={t('dutyRosters.ui.actions.delete', { name: roster.name })} onClick={() => onDeleteRoster(roster)}><Trash2 className="h-5 w-5" /></IconButton> : null}
      </span>
    </div>
  );
}

/** A watch in the day column: its label, then its times, so a half day reads at a glance. */
function WatchLine({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-baseline justify-between gap-3 whitespace-nowrap text-[15px]">
      <span className="font-medium text-slate-500 dark:text-muted-foreground">{label}</span>
      <span dir="ltr" className="font-bold tabular-nums">{value}</span>
    </span>
  );
}

export default function DutyRosterTable(props: Props) {
  const { rosters, canEdit, onEditHours, onEditCell } = props;
  const { t } = useTranslation();
  const { days, blocks, columnCount, hoursOf } = dutySheet(rosters);
  const entry = t('dutyRosters.ui.fields.entry');
  const exit = t('dutyRosters.ui.fields.exit');
  return (
    // A wide roster scrolls sideways with the Najm bar, shown while scrolling, as the timetable does.
    <NajmScroll axis="x" autoHide="scroll" className={`max-w-full rounded-xl border bg-card shadow-sm ${RULE}`}>
      {/* Separate borders, as on the timetable: a collapsed line straddles two fills. */}
      <table className="w-full table-fixed border-separate border-spacing-0 text-base" style={{ minWidth: `${23 + columnCount * 12}rem` }}>
        <caption className="sr-only">{t('dutyRosters.ui.title')}</caption>
        <colgroup>
          <col className="w-[23rem]" />
          {blocks.flatMap((block) => block.columns.map(({ group }) => <col key={`${block.roster.id}:${group.id}`} />))}
        </colgroup>
        <thead className={`${NAVY} text-white`}>
          <tr>
            <th scope="col" rowSpan={2} className={`border-b border-white/25 px-3 py-2 text-center text-base font-bold ${RULE}`}>{t('dutyRosters.ui.fields.day')}</th>
            {blocks.map((block) => (
              <th key={block.roster.id} scope="colgroup" colSpan={block.columns.length} className="border-s-2 border-b border-s-white/60 border-b-white/25 px-2 py-1.5">
                <BlockHeader block={block} {...props} />
              </th>
            ))}
          </tr>
          <tr>
            {blocks.flatMap((block) => block.columns.map(({ group }, index) => (
              <th
                key={`${block.roster.id}:${group.id}`}
                scope="col"
                className={cn('border-b px-2 py-2 text-center text-base font-bold', RULE, index === 0 ? 'border-s-2 border-s-white/60' : 'border-s border-s-white/25')}
              >
                {group.label}
              </th>
            )))}
          </tr>
        </thead>
        <tbody>
          {days.map((dayOfWeek) => {
            const name = routineDayLabel(dayOfWeek, t);
            const hours = hoursOf(dayOfWeek);
            // The day's hours belong to the first cycle keeping it; another cycle's are set from its header.
            const owner = blocks.find((block) => block.dayOf(dayOfWeek))?.roster;
            // The day, a rule, then its two watches beside it.
            const dayBody = (
              <>
                <span className={`w-24 shrink-0 text-base font-bold ${INK}`}>{name}</span>
                <span className="w-px self-stretch bg-[#8b97ab]/60 dark:bg-border" aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <WatchLine label={entry} value={hours.entry} />
                  <WatchLine label={exit} value={hours.exit} />
                </span>
              </>
            );
            return (
              <tr key={dayOfWeek} className="[&:last-child>*]:border-b-0">
                <th scope="row" className={`border-b bg-[#eef2f8] p-0 text-start dark:bg-card ${INK} ${RULE}`}>
                  {canEdit && owner ? (
                    <button
                      type="button"
                      onClick={() => onEditHours(owner, dayOfWeek)}
                      aria-label={t('dutyRosters.ui.dialogs.editHours', { day: name })}
                      className="flex h-full min-h-20 w-full cursor-pointer items-center gap-3 px-4 py-2 text-start hover:ring-2 hover:ring-inset hover:ring-primary/40 focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      {dayBody}
                    </button>
                  ) : <div className="flex min-h-20 items-center gap-3 px-4 py-2">{dayBody}</div>}
                </th>
                {blocks.map((block) => {
                  const day = block.dayOf(dayOfWeek);
                  if (!day) return <td key={block.roster.id} colSpan={block.columns.length} className={cn('border-b', STRIPES, RULE, BLOCK_EDGE)} />;
                  const own = hours.tagsFor(day);
                  const differs = Boolean(own.entry || own.exit);
                  return block.columns.map(({ group, color }, index) => {
                    const cell = day.turns.find((turn) => turn.groupId === group.id);
                    const fill = cell?.staff.length ? color : 'bg-[#fafafa] dark:bg-transparent';
                    const edge = index === 0 ? BLOCK_EDGE : 'border-s';
                    const body = <StaffCell cell={cell} />;
                    return (
                      <td key={`${block.roster.id}:${group.id}`} className={cn('h-20 border-b p-0 align-middle', fill, RULE, edge)}>
                        <div className="flex h-full min-h-20 flex-col">
                          {/* A cycle keeping other hours than the day column says so in its first cell. */}
                          {index === 0 && differs ? (
                            canEdit ? (
                              <button type="button" onClick={() => onEditHours(block.roster, dayOfWeek)} aria-label={t('dutyRosters.ui.actions.editHours', { name: block.roster.name })}
                                className="mx-auto mt-1.5 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-primary">
                                <HoursTags own={own} entry={entry} exit={exit} />
                              </button>
                            ) : <span className="mx-auto mt-1.5"><HoursTags own={own} entry={entry} exit={exit} /></span>
                          ) : null}
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => onEditCell(block.roster, dayOfWeek, group.id)}
                              aria-label={t('dutyRosters.ui.dialogs.editCell', { day: name, group: group.label })}
                              className="flex flex-1 cursor-pointer items-center justify-center px-2 py-2 text-center hover:ring-2 hover:ring-inset hover:ring-primary/40 focus-visible:outline-2 focus-visible:outline-primary"
                            >
                              {body}
                            </button>
                          ) : <div className="flex flex-1 items-center justify-center px-2 py-2 text-center">{body}</div>}
                        </div>
                      </td>
                    );
                  });
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </NajmScroll>
  );
}

function HoursTags({ own, entry, exit }: { own: DutyHoursTags; entry: string; exit: string }) {
  return (
    <span className="flex flex-wrap justify-center gap-1">
      {own.entry ? <span className={TAG}>{entry} <span dir="ltr" className="tabular-nums">{own.entry}</span></span> : null}
      {own.exit ? <span className={TAG}>{exit} <span dir="ltr" className="tabular-nums">{own.exit}</span></span> : null}
    </span>
  );
}
