'use client';

import { useMemo, useState } from 'react';
import { Clock4, Layers, Plus, Save, Trash2, UserRoundCog, UserRoundX } from 'lucide-react';
import { ComboboxInput, MultiSelectInput, NBadge, NButton, NEmptyState, NErrorState, NSkeleton, NumberInput, TimeRangeInput } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useStaff } from '@/features/Staff/hooks/useStaff';
import { useAddStaffAllowance, useRemoveStaffAllowance, useSaveCycleHours, useSaveExemptStaff, useStaffHours } from '../hooks/useStaffHours';
import { changedCycleHours, type LevelHours } from '../config/staffHours';

/**
 * When staff are due, beyond the school's hours: each level's own arrival and
 * departure for permanent staff, and extra minutes each morning for one person.
 */
export default function StaffHoursPanel({ canEdit }: { canEdit: boolean }) {
  const { t, language } = useTranslation();
  const { hours, isLoading, error } = useStaffHours();
  const { staff } = useStaff({ attendanceRoster: true });
  const saveCycles = useSaveCycleHours();
  const addAllowance = useAddStaffAllowance();
  const removeAllowance = useRemoveStaffAllowance();
  const saveExempt = useSaveExemptStaff();
  // Who is excluded from attendance, as picked until saved.
  const [exemptDraft, setExemptDraft] = useState<string[] | null>(null);

  // Cycle ID → the hours picked, until saved.
  const [draft, setDraft] = useState<Record<string, LevelHours>>({});
  const [staffId, setStaffId] = useState('');
  const [minutes, setMinutes] = useState<number | undefined>(60);
  const [confirmingRemove, setConfirmingRemove] = useState<string | null>(null);

  const staffItems = useMemo(() => [...(staff ?? [])]
    .filter((person: any) => person.status !== 'inactive' && person.status !== 'terminated')
    .sort((a: any, b: any) => String(a.name ?? '').localeCompare(String(b.name ?? '')))
    .map((person: any) => ({ value: person.id, label: person.name })), [staff]);

  const roleLabel = (role?: string | null) => {
    if (!role) return '';
    const key = `staff.roles.${role}`;
    return t(key) === key ? role : t(key);
  };

  if (isLoading) return <div className="space-y-3"><NSkeleton className="h-40 w-full" /><NSkeleton className="h-24 w-full" /></div>;
  if (error || !hours) return <NErrorState surface="panel" />;

  const changes = changedCycleHours(hours.cycles, draft);
  const savedExempt = hours.staff.filter((person) => person.attendanceExempt).map((person) => person.id);
  const exempt = exemptDraft ?? savedExempt;
  const exemptChanged = exemptDraft !== null
    && (exemptDraft.length !== savedExempt.length || exemptDraft.some((id) => !savedExempt.includes(id)));
  const everyoneItems = hours.staff.map((person) => ({
    value: person.id,
    label: [person.name, roleLabel(person.role)].filter(Boolean).join(' · '),
  }));
  const cycleName = (cycle: (typeof hours.cycles)[number]) => cycle.labels?.[language] || cycle.name;
  const schoolHours = `${hours.arrivalTime} – ${hours.departureTime}`;
  const canAdd = Boolean(staffId && minutes && Number.isInteger(minutes) && minutes >= 1 && minutes <= 240);

  const submitAllowance = () => {
    if (!canAdd || !minutes) return;
    addAllowance.mutate({ staffId, minutes }, { onSuccess: () => { setStaffId(''); setMinutes(60); } });
  };

  return (
    <div className="flex max-h-[75dvh] flex-col gap-4 overflow-y-auto pe-1">
      <section className="rounded-lg border p-3">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Layers className="h-4 w-4" aria-hidden />{t('attendanceDevices.hours.cyclesTitle')}</h3>
          <NBadge variant="outline">{t('attendanceDevices.hours.schoolTime', { arrival: hours.arrivalTime, departure: hours.departureTime })}</NBadge>
        </header>
        {hours.cycles.length === 0
          ? <p className="text-sm text-muted-foreground">{t('attendanceDevices.hours.noCycles')}</p>
          : (
            <ul className="divide-y rounded-md border">
              {hours.cycles.map((cycle) => {
                const value = draft[cycle.id] ?? (cycle.staffArrivalTime && cycle.staffDepartureTime
                  ? { from: cycle.staffArrivalTime, to: cycle.staffDepartureTime }
                  : null);
                return (
                  <li key={cycle.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,14rem)] items-center gap-3 px-3 py-2">
                    <span className="min-w-0 truncate text-sm font-medium">
                      {cycleName(cycle)}
                      {!cycle.active && <span className="ms-1 text-xs font-normal text-muted-foreground">({t('attendanceDevices.hours.inactive')})</span>}
                    </span>
                    <TimeRangeInput
                      ariaLabel={`${cycleName(cycle)} · ${t('attendanceDevices.hours.levelHours')}`}
                      placeholder={schoolHours}
                      value={value}
                      onChange={(range) => setDraft((known) => ({ ...known, [cycle.id]: range }))}
                      disabled={!canEdit || saveCycles.isPending}
                      min="06:00"
                      max="20:00"
                      step={15}
                      durations={[]}
                      defaultDuration={480}
                      className="w-full"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        {canEdit && hours.cycles.length > 0 && (
          <div className="mt-3 flex justify-end">
            <NButton type="button" size="sm" disabled={!changes.length || saveCycles.isPending}
              onClick={() => saveCycles.mutate(changes, { onSuccess: () => setDraft({}) })} leftIcon={<Clock4 className="h-4 w-4" />}>
              {t('attendanceDevices.hours.save')}
            </NButton>
          </div>
        )}
      </section>

      <section className="rounded-lg border p-3">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold"><UserRoundX className="h-4 w-4" aria-hidden />{t('attendanceDevices.hours.exemptTitle')}</h3>
        <p className="mb-3 text-xs text-muted-foreground">{t('attendanceDevices.hours.exemptHelp')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <MultiSelectInput
            ariaLabel={t('attendanceDevices.hours.exemptTitle')}
            placeholder={t('attendanceDevices.hours.exemptPlaceholder')}
            searchPlaceholder={t('attendanceDevices.hours.chooseStaff')}
            items={everyoneItems}
            value={exempt}
            onChange={(value: string[]) => setExemptDraft(value)}
            disabled={!canEdit || saveExempt.isPending}
            showIcon={false}
            className="min-w-64 flex-1"
          />
          {canEdit && (
            <NButton type="button" size="sm" disabled={!exemptChanged || saveExempt.isPending}
              onClick={() => saveExempt.mutate(exempt, { onSuccess: () => setExemptDraft(null) })} leftIcon={<Save className="h-4 w-4" />}>
              {t('attendanceDevices.hours.save')}
            </NButton>
          )}
        </div>
      </section>

      <section className="rounded-lg border p-3">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><UserRoundCog className="h-4 w-4" aria-hidden />{t('attendanceDevices.hours.allowancesTitle')}</h3>

        {canEdit && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <ComboboxInput
              ariaLabel={t('attendanceDevices.hours.staff')}
              placeholder={t('attendanceDevices.hours.chooseStaff')}
              items={staffItems}
              value={staffId}
              onChange={(value: string) => setStaffId(value)}
              disabled={addAllowance.isPending}
              showIcon={false}
              className="min-w-48 flex-1"
            />
            <NumberInput value={minutes} onChange={(value: number | undefined) => setMinutes(value)} min={1} max={240} step={5}
              aria-label={t('attendanceDevices.hours.minutes')} title={t('attendanceDevices.hours.minutes')}
              placeholder={t('attendanceDevices.hours.minutes')} showIcon={false} className="w-28" />
            <span className="text-sm text-muted-foreground">min</span>
            <NButton type="button" size="sm" disabled={!canAdd || addAllowance.isPending} onClick={submitAllowance} leftIcon={<Plus className="h-4 w-4" />}>
              {t('attendanceDevices.hours.add')}
            </NButton>
          </div>
        )}

        {hours.allowances.length === 0
          ? <NEmptyState title={t('attendanceDevices.hours.empty')} className="py-4" />
          : (
            <ul className="divide-y rounded-md border">
              {hours.allowances.map((allowance) => (
                <li key={allowance.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{allowance.staffName}</span>
                  <NBadge variant="secondary">{t('attendanceDevices.hours.extra', { minutes: allowance.minutes })}</NBadge>
                  {canEdit && (confirmingRemove === allowance.id
                    ? (
                      <NButton type="button" size="sm" variant="destructive" disabled={removeAllowance.isPending}
                        onClick={() => removeAllowance.mutate(allowance.id, { onSettled: () => setConfirmingRemove(null) })}>
                        {t('attendanceDevices.hours.removeConfirm')}
                      </NButton>
                    )
                    : (
                      <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                        aria-label={t('attendanceDevices.hours.remove')} title={t('attendanceDevices.hours.remove')}
                        onClick={() => setConfirmingRemove(allowance.id)}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    ))}
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
