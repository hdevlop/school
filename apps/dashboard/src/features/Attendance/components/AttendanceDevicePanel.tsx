'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock4, Fingerprint, RotateCcw, Search, Sparkles, Trash2, X } from 'lucide-react';
import { ComboboxInput, NBadge, NButton, NEmptyState, NErrorState, NSkeleton } from 'najm-kit';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { useStaff } from '@/features/Staff/hooks/useStaff';
import {
  useAttendanceDevices, useLinkDeviceUser, useLinkDeviceUsers, useRemoveDeviceUsers, useRepairDeviceClock, useRequestDeviceResend,
} from '../hooks/useAttendanceDevices';
import type { AttendanceDevice } from '@/services/attendanceDeviceApi';
import { nameTokens, suggestDeviceMatches } from '../config/deviceMatches';

const NOT_LINKED = '';
type Show = 'all' | 'unlinked' | 'linked';
const SHOW_LABELS: Record<Show, string> = {
  all: 'attendanceDevices.people.showAll',
  unlinked: 'attendanceDevices.people.showUnlinked',
  linked: 'attendanceDevices.people.showLinked',
};

/** Where a request to send a day's scans again stands, as a catalog key. */
function resendKey(device: AttendanceDevice) {
  if (!device.resendRequestedAt || !device.resendDate) return null;
  if (device.resendResult === null) {
    return device.resendSentAt ? 'attendanceDevices.devices.resendSent' : 'attendanceDevices.devices.resendWaiting';
  }
  return device.resendResult >= 0 ? 'attendanceDevices.devices.resendDone' : 'attendanceDevices.devices.resendFailed';
}

/**
 * The fingerprint terminals that push scans to School, and which device PIN
 * belongs to which staff member. A PIN no one holds is listed first: its scans
 * are kept and counted as soon as it is linked.
 *
 * The device may hold a hundred IDs, so the list scrolls inside the panel and
 * each ID takes one line; the dialog itself never grows past the screen.
 */
export default function AttendanceDevicePanel({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const { displayDateOnly, displayDateTime } = useSchoolFormat();
  // A scan's time is the school's wall clock as the device sent it, with no
  // zone: its date is formatted as a calendar day and its time kept as is.
  const scanTime = (punchedAt: string) => `${displayDateOnly(punchedAt.slice(0, 10))} ${punchedAt.slice(11, 16)}`;
  const { devices, waiting, people, isLoading, error } = useAttendanceDevices();
  // The register's own list: everyone employed today, teachers included. The
  // general staff list leaves teachers out, who have a screen of their own.
  const { staff } = useStaff({ attendanceRoster: true });
  const link = useLinkDeviceUser();
  const linkMany = useLinkDeviceUsers();
  const resend = useRequestDeviceResend();
  const remove = useRemoveDeviceUsers();
  const repair = useRepairDeviceClock();
  // The device whose misdated scans await a yes before they are put right.
  const [repairing, setRepairing] = useState<string | null>(null);
  const busy = link.isPending || linkMany.isPending || remove.isPending;
  // Unlinked device IDs ticked for removal, and whether removing them awaits a yes.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  // Device ID → suggested staff ID, shown until saved, dismissed or replaced.
  const [suggestions, setSuggestions] = useState<Map<string, string>>(new Map());
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<Show>('all');

  const activeStaff = useMemo(() => [...(staff ?? [])]
    .filter((person: any) => person.status !== 'inactive' && person.status !== 'terminated')
    .sort((a: any, b: any) => String(a.name ?? '').localeCompare(String(b.name ?? ''))), [staff]);
  // The role beside each name tells a teacher from a namesake on the staff.
  const staffItems = useMemo(() => {
    const roleLabel = (role?: string | null) => {
      if (!role) return '';
      const key = `staff.roles.${role}`;
      return t(key) === key ? role : t(key);
    };
    return [
      { value: NOT_LINKED, label: t('attendanceDevices.people.notLinked') },
      ...activeStaff.map((person: any) => ({
        value: person.id,
        label: [person.name, roleLabel(person.role)].filter(Boolean).join(' · '),
      })),
    ];
  }, [activeStaff, t]);

  // Matches the device ID, the name on the device or the linked staff member.
  const visiblePeople = useMemo(() => {
    const words = nameTokens(search);
    return people.filter((person) => {
      if (show === 'linked' && !person.staffId) return false;
      if (show === 'unlinked' && person.staffId) return false;
      if (!words.length) return true;
      const haystack = nameTokens(`${person.deviceUserId} ${person.deviceName ?? ''} ${person.staffName ?? ''}`).join(' ');
      return words.every((word) => haystack.includes(word));
    });
  }, [people, search, show]);

  const suggest = () => {
    const found = suggestDeviceMatches(people, activeStaff);
    setSuggestions(found);
    toast.info(found.size
      ? t('attendanceDevices.people.suggestionsFound', { count: found.size })
      : t('attendanceDevices.people.noSuggestions'));
  };
  const dismiss = (deviceUserId: string) => setSuggestions((previous) => {
    const next = new Map(previous);
    next.delete(deviceUserId);
    return next;
  });
  const toggle = (deviceUserId: string) => setSelected((previous) => {
    const next = new Set(previous);
    if (next.has(deviceUserId)) next.delete(deviceUserId); else next.add(deviceUserId);
    return next;
  });
  const clearSelection = () => { setSelected(new Set()); setConfirmingRemove(false); };
  const removeSelected = () => remove.mutate([...selected], { onSuccess: clearSelection });

  const saveSuggestions = () => linkMany.mutate(
    [...suggestions].map(([deviceUserId, staffId]) => ({ deviceUserId, staffId })),
    { onSuccess: () => setSuggestions(new Map()) },
  );

  if (error) return <NErrorState surface="panel" />;
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <NSkeleton className="h-16 w-full" />
        <NSkeleton className="h-64 w-full" />
      </div>
    );
  }

  const unlinked = people.filter((person) => !person.staffId).length;
  const linked = people.length - unlinked;
  const selectable = visiblePeople.filter((person) => !person.staffId).map((person) => person.deviceUserId);
  const allSelected = selectable.length > 0 && selectable.every((pin) => selected.has(pin));

  return (
    <div className="flex h-[75dvh] min-h-0 flex-col gap-3">
      <section className="flex shrink-0 flex-col gap-2">
        {devices.length === 0 && waiting.length === 0 && (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            {t('attendanceDevices.devices.noneConfigured')}
          </p>
        )}
        {devices.map((device) => {
          const resendState = resendKey(device);
          const refused = device.resendResult !== null && device.resendResult < 0;
          const ahead = device.clockAheadMinutes ?? 0;
          return (
            <div key={device.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background">
                <Fingerprint className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold">{device.serialNumber}</span>
                  <NBadge color={device.online ? 'success' : 'neutral'} label={t(device.online ? 'attendanceDevices.devices.online' : 'attendanceDevices.devices.offline')} />
                </div>
                <div className="text-xs text-muted-foreground">
                  {device.lastPunchAt
                    ? t('attendanceDevices.devices.lastScan', { time: scanTime(device.lastPunchAt) })
                    : t('attendanceDevices.devices.noScanYet')}
                  {device.lastSeenAt && <> · {t('attendanceDevices.devices.lastContact', { time: displayDateTime(device.lastSeenAt) })}</>}
                </div>
                {ahead > 15 && (
                  <div className="mt-1 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{t('attendanceDevices.devices.clockAhead', { hours: Math.floor(ahead / 60), minutes: ahead % 60 })}</span>
                  </div>
                )}
                {(canEdit || resendState) && (
                  <div className={`text-xs ${refused ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {resendState
                      ? t(resendState, { date: displayDateOnly(device.resendDate!), code: device.resendResult })
                      : t('attendanceDevices.devices.resendHelp')}
                  </div>
                )}
              </div>
              {canEdit && (
                <div className="flex flex-col items-stretch gap-1.5">
                  <NButton type="button" size="sm" variant="outline" disabled={resend.isPending}
                    onClick={() => resend.mutate(device.id)} leftIcon={<RotateCcw className="h-4 w-4" />}>
                    {t('attendanceDevices.devices.resend')}
                  </NButton>
                  <NButton type="button" size="sm" variant="ghost" disabled={repair.isPending}
                    onClick={() => setRepairing(device.id)} leftIcon={<Clock4 className="h-4 w-4" />}>
                    {t('attendanceDevices.devices.repairClock')}
                  </NButton>
                </div>
              )}
              {repairing === device.id && (
                <div className="flex basis-full flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <span className="min-w-0 flex-1">{t('attendanceDevices.devices.repairClockConfirm')}</span>
                  <NButton type="button" size="sm" variant="ghost" disabled={repair.isPending} onClick={() => setRepairing(null)}>
                    {t('attendanceDevices.people.cancel')}
                  </NButton>
                  <NButton type="button" size="sm" loading={repair.isPending}
                    onClick={() => repair.mutate(device.id, { onSettled: () => setRepairing(null) })}>
                    {t('attendanceDevices.devices.repairClockYes')}
                  </NButton>
                </div>
              )}
            </div>
          );
        })}
        {waiting.map((serial) => (
          <div key={serial} className="flex items-center gap-2 rounded-lg border border-dashed px-4 py-3 text-sm">
            <Fingerprint className="h-4 w-4 text-muted-foreground" aria-hidden />
            <span className="font-mono">{serial}</span>
            <span className="text-muted-foreground">{t('attendanceDevices.devices.waiting')}</span>
          </div>
        ))}
      </section>

      <section className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">{t('attendanceDevices.people.title')}</h3>
          <NBadge color="success" label={t('attendanceDevices.people.linkedCount', { count: linked })} />
          {unlinked > 0 && <NBadge color="warning" label={t('attendanceDevices.people.unlinkedCount', { count: unlinked })} />}
          <details className="text-xs text-muted-foreground [&[open]]:basis-full">
            <summary className="cursor-pointer select-none">{t('attendanceDevices.people.howItWorks')}</summary>
            <p className="mt-1 max-w-3xl">{t('attendanceDevices.people.help')}</p>
          </details>
        </div>

        {people.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('attendanceDevices.people.search')}
                aria-label={t('attendanceDevices.people.search')}
                className="h-9 w-full rounded-md border bg-background ps-8 pe-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <div className="flex rounded-md border p-0.5" role="group" aria-label={t('attendanceDevices.people.show')}>
              {(Object.keys(SHOW_LABELS) as Show[]).map((value) => (
                <button key={value} type="button" aria-pressed={show === value} onClick={() => setShow(value)}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${show === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
                  {t(SHOW_LABELS[value])}
                </button>
              ))}
            </div>
            {canEdit && unlinked > 0 && (
              <NButton type="button" size="sm" variant="outline" disabled={busy} onClick={suggest} leftIcon={<Sparkles className="h-4 w-4" />}>
                {t('attendanceDevices.people.suggest')}
              </NButton>
            )}
          </div>
        )}

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
            <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
            <span className="min-w-0 flex-1">
              {confirmingRemove
                ? t('attendanceDevices.people.removeConfirm', { count: selected.size })
                : t('attendanceDevices.people.selected', { count: selected.size })}
            </span>
            <NButton type="button" size="sm" variant="ghost" disabled={busy} onClick={clearSelection}>
              {t('attendanceDevices.people.cancel')}
            </NButton>
            {confirmingRemove
              ? (
                <NButton type="button" size="sm" variant="destructive" disabled={busy} loading={remove.isPending} onClick={removeSelected}>
                  {t('attendanceDevices.people.removeYes')}
                </NButton>
              )
              : (
                <NButton type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirmingRemove(true)}
                  leftIcon={<Trash2 className="h-4 w-4" />}>
                  {t('attendanceDevices.people.remove')}
                </NButton>
              )}
          </div>
        )}

        {suggestions.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">{t('attendanceDevices.people.suggestionsFound', { count: suggestions.size })}</span>
            <NButton type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setSuggestions(new Map())}>
              {t('attendanceDevices.people.clearSuggestions')}
            </NButton>
            <NButton type="button" size="sm" disabled={busy} loading={linkMany.isPending} onClick={saveSuggestions}>
              {t('attendanceDevices.people.saveSuggestions', { count: suggestions.size })}
            </NButton>
          </div>
        )}

        {people.length === 0
          ? (
            <NEmptyState
              surface="panel"
              icon={Fingerprint}
              title={t('attendanceDevices.people.emptyTitle')}
              description={t('attendanceDevices.people.emptyDescription')}
            />
          )
          : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
              <div className="hidden shrink-0 grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)_20rem] items-center gap-3 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground md:grid">
                <span className="flex items-center gap-2">
                  {canEdit && (
                    <input type="checkbox" className="size-3.5 accent-primary" checked={allSelected} disabled={!selectable.length || busy}
                      aria-label={t('attendanceDevices.people.selectAll')} title={t('attendanceDevices.people.selectAll')}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(selectable))} />
                  )}
                  {t('attendanceDevices.people.columnId')}
                </span>
                <span>{t('attendanceDevices.people.columnName')}</span>
                <span>{t('attendanceDevices.people.columnScans')}</span>
                <span>{t('attendanceDevices.people.columnStaff')}</span>
              </div>
              <div className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain">
                {visiblePeople.length === 0 && (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('attendanceDevices.people.noMatch')}</p>
                )}
                {visiblePeople.map((person) => {
                  const suggested = suggestions.get(person.deviceUserId);
                  const rule = person.staffId
                    ? t(person.staffCompensationMode === 'hourly' ? 'attendanceDevices.people.ruleVacataire' : 'attendanceDevices.people.rulePermanent')
                    : null;
                  return (
                    <div key={person.deviceUserId}
                      className={`grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 py-2 md:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)_20rem] ${suggested ? 'bg-primary/5' : selected.has(person.deviceUserId) ? 'bg-destructive/5' : ''}`}>
                      <span className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                        {canEdit && (
                          <input type="checkbox" className="size-3.5 accent-primary" disabled={Boolean(person.staffId) || busy}
                            checked={selected.has(person.deviceUserId)} onChange={() => toggle(person.deviceUserId)}
                            aria-label={t('attendanceDevices.people.select', { id: person.deviceUserId })}
                            title={person.staffId ? t('attendanceDevices.people.unlinkFirst') : undefined} />
                        )}
                        #{person.deviceUserId}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium" title={person.deviceName ?? undefined}>
                          {person.deviceName || <span className="font-normal text-muted-foreground">{t('attendanceDevices.people.noDeviceName')}</span>}
                        </div>
                        {suggested
                          ? <div className="text-[11px] text-primary">{t('attendanceDevices.people.suggested')}</div>
                          : rule && <div className="text-[11px] text-muted-foreground">{rule}</div>}
                      </div>
                      <div className="col-start-2 text-xs leading-tight text-muted-foreground md:col-start-auto">
                        {person.lastPunchAt
                          ? (
                            <>
                              <div>{t('attendanceDevices.people.scanCount', { count: person.punchCount })}</div>
                              <div className="font-medium text-foreground/80" dir="ltr">{scanTime(person.lastPunchAt)}</div>
                            </>
                          )
                          : t('attendanceDevices.people.noScans')}
                      </div>
                      <div className="col-start-2 flex min-w-0 items-center gap-1.5 md:col-start-auto">
                        {person.staffId && !suggested
                          ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                          : <span className="w-4 shrink-0" aria-hidden />}
                        <ComboboxInput
                          ariaLabel={t('attendanceDevices.people.staffFor', { id: person.deviceUserId })}
                          placeholder={t('attendanceDevices.people.chooseStaff')}
                          items={staffItems}
                          value={suggested ?? person.staffId ?? NOT_LINKED}
                          disabled={!canEdit || busy}
                          onChange={(value: string) => {
                            const staffId = value || null;
                            // Choosing by hand replaces the suggestion and saves at once.
                            if (suggested) dismiss(person.deviceUserId);
                            if (staffId === (person.staffId ?? null)) return;
                            link.mutate({ deviceUserId: person.deviceUserId, staffId });
                          }}
                          showIcon={false}
                          className={`min-w-0 flex-1 ${suggested ? 'rounded-md ring-2 ring-primary/50' : ''}`}
                        />
                        {suggested && (
                          <button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label={t('attendanceDevices.people.dismissSuggestion')} title={t('attendanceDevices.people.dismissSuggestion')}
                            onClick={() => dismiss(person.deviceUserId)}>
                            <X className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
      </section>
    </div>
  );
}
