'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Clock3, Columns3, Plus, Printer, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { NButton, NConfirmDialog, NEmptyState, NPageHeaderActions, NSheet, NSkeleton, NajmScroll } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { weekStartOf, type RoutineDay } from '@sms/contracts/routines';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import { useSchoolPrintOptions } from '@/hooks/useSchoolPrintOptions';
import { useSchoolFormat, useSchoolToday } from '@/hooks/useSchoolFormat';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useActiveAcademicYear, usePublicSettings } from '@/features/Settings/hooks/useSettings';
import { useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { useDutyRosterMutations, useDutyRosters } from '../hooks/useDutyRosters';
import { buildDutyRosterDocument } from '../utils/dutyRosterDocument';
import { EMPTY_DRAFT, hoursAroundSchoolDay, toDraft, withCell, withHours, withSettings } from '../utils/dutyRosterDraft';
import { routineDayLabel } from '@/features/ClassRoutines/utils/labels';
import DutyRosterTable from './DutyRosterTable';
import DutyRosterSettingsForm, { DUTY_ROSTER_SETTINGS_FORM } from './DutyRosterSettingsForm';
import DutyRosterHoursForm, { DUTY_ROSTER_HOURS_FORM } from './DutyRosterHoursForm';
import DutyRosterCellForm, { DUTY_ROSTER_CELL_FORM } from './DutyRosterCellForm';
import type { DutyRoster, DutyRosterDraft } from '../types';

type Editing =
  | { kind: 'settings'; roster?: DutyRoster }
  | { kind: 'hours'; roster: DutyRoster; day: RoutineDay }
  | { kind: 'cell'; roster: DutyRoster; day: RoutineDay; groupId: string };

const NEW_ROSTER_DAYS: RoutineDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

export default function DutyRosterPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { can } = useViewerRole();
  const canCreate = can('create:class-routines');
  const canEdit = can('update:class-routines');
  const canDelete = can('delete:class-routines');
  const { academicYear, isAcademicYearLoading } = useActiveAcademicYear();
  const { viewingYear, isResolving } = useViewingAcademicYear();
  const listedYear = viewingYear ?? academicYear;
  const { publicSettings } = usePublicSettings();
  const printOptions = useSchoolPrintOptions();
  const today = useSchoolToday();
  const { displayDateOnly } = useSchoolFormat();
  const { data: rosters = [], isPending, isError, refetch } = useDutyRosters(listedYear);
  const mutations = useDutyRosterMutations(listedYear);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<DutyRoster | null>(null);

  const busy = mutations.create.isPending || mutations.update.isPending;
  const loading = isResolving || isAcademicYearLoading || (Boolean(listedYear) && isPending);
  const dayLabel = (day: RoutineDay) => routineDayLabel(day, t);
  const groupLabel = (roster: DutyRoster, groupId: string) => roster.groups.find((group) => group.id === groupId)?.label ?? '';
  const rotationNote = (roster: DutyRoster) => t('dutyRosters.ui.rotationNote', { date: displayDateOnly(weekStartOf(roster.rotationStartsOn)) });
  const rotates = (roster: DutyRoster) => roster.days.some((day) => day.turns.some((cell) => cell.staff.length > 1));

  // A new roster starts on weekdays, watching the half hour either side of the school day.
  const newDraft = useMemo<DutyRosterDraft>(() => {
    const settings = Array.isArray(publicSettings) ? publicSettings[0] : publicSettings;
    const hours = hoursAroundSchoolDay(settings?.schoolStartTime, settings?.schoolEndTime);
    return { ...EMPTY_DRAFT, days: NEW_ROSTER_DAYS.map((dayOfWeek) => ({ dayOfWeek, ...hours, turns: [] })) };
  }, [publicSettings]);

  const save = async (roster: DutyRoster | undefined, draft: DutyRosterDraft) => {
    try {
      if (roster) await mutations.update.mutateAsync({ id: roster.id, draft });
      else await mutations.create.mutateAsync(draft);
    } catch {
      return;
    }
    setEditing(null);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try { await mutations.remove.mutateAsync(deleting.id); } catch { return; }
    setDeleting(null);
  };


  const print = async (selected: readonly DutyRoster[]) => {
    if (!selected.length) return;
    // The letterhead the other printed sheets open with: the school, today's date and the year.
    const letterhead = printOptions({
      title: '',
      date: today,
      details: [{ label: t('academicYearViewing.label'), value: listedYear ?? '' }],
      columns: [],
    });
    const html = buildDutyRosterDocument(selected, {
      letterhead,
      title: (roster) => `${t('dutyRosters.ui.title')} · ${roster.name}`,
      dayHeader: t('dutyRosters.ui.print.days'),
      entryHeader: t('dutyRosters.ui.fields.entry'),
      exitHeader: t('dutyRosters.ui.fields.exit'),
      dayLabel,
      note: (roster) => rotates(roster) ? rotationNote(roster) : null,
    });
    try { await printSchoolDocument(html); } catch { toast.error(t('dutyRosters.ui.messages.printFailed')); }
  };

  const editedDay = editing && editing.kind !== 'settings'
    ? editing.roster.days.find((day) => day.dayOfWeek === editing.day)
    : undefined;
  const sheet = (() => {
    if (!editing) return null;
    if (editing.kind === 'settings') {
      const { roster } = editing;
      const draft = roster ? toDraft(roster) : newDraft;
      return {
        icon: Columns3,
        title: roster ? t('dutyRosters.ui.dialogs.editRoster') : t('dutyRosters.ui.dialogs.newRoster'),
        description: roster?.name,
        form: DUTY_ROSTER_SETTINGS_FORM,
        allowed: roster ? canEdit : canCreate,
        body: <DutyRosterSettingsForm
          key={roster?.id ?? 'new'}
          draft={draft}
          readOnly={busy}
          onSubmit={(settings) => save(roster, withSettings(draft, settings, newDraft.days[0]))}
        />,
      };
    }
    if (editing.kind === 'hours') {
      const { roster, day } = editing;
      return {
        icon: Clock3,
        title: t('dutyRosters.ui.dialogs.editHours', { day: dayLabel(day) }),
        description: roster.name,
        form: DUTY_ROSTER_HOURS_FORM,
        allowed: canEdit,
        body: (
          <div className="flex flex-col gap-5">
            {/* Opened from the roster's usual hours, so it lets you pick which day to change. */}
            <div role="group" aria-label={t('dutyRosters.ui.fields.day')} className="flex flex-wrap gap-1.5">
              {roster.days.map(({ dayOfWeek }) => (
                <NButton
                  key={dayOfWeek}
                  size="sm"
                  variant={dayOfWeek === day ? 'default' : 'outline'}
                  aria-pressed={dayOfWeek === day}
                  disabled={busy}
                  onClick={() => setEditing({ kind: 'hours', roster, day: dayOfWeek })}
                >
                  {dayLabel(dayOfWeek)}
                </NButton>
              ))}
            </div>
            {editedDay ? <DutyRosterHoursForm
              key={`${roster.id}:${day}`}
              hours={editedDay}
              readOnly={busy}
              onSubmit={(hours, everyDay) => save(roster, withHours(toDraft(roster), day, hours, everyDay))}
            /> : null}
          </div>
        ),
      };
    }
    const { roster, day, groupId } = editing;
    return {
      icon: UserRound,
      title: t('dutyRosters.ui.dialogs.editCell', { day: dayLabel(day), group: groupLabel(roster, groupId) }),
      description: roster.name,
      form: DUTY_ROSTER_CELL_FORM,
      allowed: canEdit,
      body: <DutyRosterCellForm
        key={`${roster.id}:${day}:${groupId}`}
        staff={editedDay?.turns.find((cell) => cell.groupId === groupId)?.staff ?? []}
        readOnly={busy}
        onSubmit={(staffIds) => save(roster, withCell(toDraft(roster), day, groupId, staffIds))}
      />,
    };
  })();

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col gap-3 overflow-hidden">
      <NPageHeader
        icon={FEATURE_ICONS.classRoutines}
        title={t('dutyRosters.ui.title')}
        subtitle={listedYear ? t('dutyRosters.ui.subtitle', { year: listedYear }) : undefined}
        className="shrink-0"
        onBack={() => router.push('/class-routines')}
        backLabel={t('dutyRosters.ui.actions.backToTimetable')}
      >
        <NPageHeaderActions>
          <NButton variant="ghost" className="hidden md:inline-flex" leftIcon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" />} onClick={() => router.push('/class-routines')}>
            {t('dutyRosters.ui.actions.backToTimetable')}
          </NButton>
          <NButton variant="outline" leftIcon={<Printer className="h-4 w-4" />} disabled={loading || isError || !rosters.length} onClick={() => print(rosters)}>
            {t('dutyRosters.ui.actions.printAll')}
          </NButton>
          {canCreate ? (
            <NButton leftIcon={<Plus className="h-4 w-4" />} disabled={loading || isError || !listedYear} onClick={() => setEditing({ kind: 'settings' })}>
              {t('dutyRosters.ui.actions.newRoster')}
            </NButton>
          ) : null}
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      {loading ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <NSkeleton className="h-8 w-48 rounded-md" />
          <NSkeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : isError ? (
        <div role="alert" className="rounded-xl border p-6 text-center">
          <p>{t('dutyRosters.ui.messages.loadError')}</p>
          <NButton variant="outline" className="mt-3" onClick={() => refetch()}>{t('classRoutines.ui.actions.retry')}</NButton>
        </div>
      ) : !rosters.length ? (
        <NEmptyState
          surface="panel"
          icon={FEATURE_ICONS.classRoutines}
          className="flex-1"
          title={t('dutyRosters.ui.empty.title')}
          description={t('dutyRosters.ui.empty.description')}
        />
      ) : (
        <NajmScroll axis="y" autoHide="scroll" className="min-h-0 flex-1">
          {/* One table per cycle, each with its own days and hours, one under the next. */}
          <div className="flex min-w-0 flex-col pb-6 pe-1">
            {rosters.map((roster, index) => (
              <section key={roster.id} aria-label={roster.name} className="flex min-w-0 flex-col gap-2">
                {index > 0 ? <hr className="my-5 border-0 border-t-2 border-dashed border-[#8b97ab] dark:border-border" /> : null}
                <DutyRosterTable
                  rosters={[roster]}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onEditHours={(owner, day) => setEditing({ kind: 'hours', roster: owner, day })}
                  onEditCell={(owner, day, groupId) => setEditing({ kind: 'cell', roster: owner, day, groupId })}
                  onPrint={(owner) => print([owner])}
                  onEditRoster={(owner) => setEditing({ kind: 'settings', roster: owner })}
                  onDeleteRoster={setDeleting}
                />
                {roster.days.length ? null : <p className="text-xs text-muted-foreground">{t('dutyRosters.ui.empty.noDays')}</p>}
                {rotates(roster) ? <p className="text-xs text-muted-foreground">{rotationNote(roster)}</p> : null}
              </section>
            ))}
          </div>
        </NajmScroll>
      )}

      <NSheet
        open={Boolean(sheet)}
        onOpenChange={(open) => { if (!open && !busy) setEditing(null); }}
        // The sheet still renders while it closes, after `editing` is cleared.
        icon={sheet?.icon ?? Columns3}
        title={sheet?.title ?? ''}
        description={sheet?.description}
        width={560}
        classNames={{ content: 'max-w-full bg-background', body: 'p-4' }}
        footer={sheet ? (
          <div className="ms-auto flex gap-2">
            <NButton type="button" variant="outline" onClick={() => setEditing(null)} disabled={busy}>{t('common.cancel')}</NButton>
            {sheet.allowed ? (
              <NButton type="submit" form={sheet.form} loading={busy} disabled={busy}>{t('dutyRosters.ui.actions.save')}</NButton>
            ) : null}
          </div>
        ) : null}
      >
        {sheet?.body}
      </NSheet>

      <NConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => { if (!open && !mutations.remove.isPending) setDeleting(null); }}
        title={t('dutyRosters.ui.dialogs.deleteTitle')}
        description={deleting ? t('dutyRosters.ui.dialogs.deleteDescription', { name: deleting.name }) : ''}
        confirmLabel={t('dutyRosters.ui.actions.confirmDelete')}
        cancelLabel={t('common.cancel')}
        variant="destructive"
        loading={mutations.remove.isPending}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
