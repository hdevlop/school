'use client';

import { useMemo, useState } from 'react';
import { Fingerprint, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import { ComboboxInput, NBadge, NButton, NEmptyState, NErrorState, NSkeleton } from 'najm-kit';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { useStaff } from '@/features/Staff/hooks/useStaff';
import { useAttendanceDevices, useLinkDeviceUser, useLinkDeviceUsers, useRequestDeviceResend } from '../hooks/useAttendanceDevices';
import type { AttendanceDevice } from '@/services/attendanceDeviceApi';
import { nameTokens, suggestDeviceMatches } from '../config/deviceMatches';

const NOT_LINKED = '';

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
  const { staff } = useStaff();
  const link = useLinkDeviceUser();
  const linkMany = useLinkDeviceUsers();
  const resend = useRequestDeviceResend();
  const busy = link.isPending || linkMany.isPending;
  // Device ID → suggested staff ID, shown until saved, dismissed or replaced.
  const [suggestions, setSuggestions] = useState<Map<string, string>>(new Map());
  const [search, setSearch] = useState('');

  const activeStaff = useMemo(() => (staff ?? [])
    .filter((person: any) => person.status !== 'inactive' && person.status !== 'terminated'), [staff]);
  const staffItems = useMemo(() => [
    { value: NOT_LINKED, label: t('attendanceDevices.people.notLinked') },
    ...activeStaff.map((person: any) => ({ value: person.id, label: person.name })),
  ], [activeStaff, t]);

  // Matches the device ID, the name on the device or the linked staff member.
  const visiblePeople = useMemo(() => {
    const words = nameTokens(search);
    if (!words.length) return people;
    return people.filter((person) => {
      const haystack = nameTokens(`${person.deviceUserId} ${person.deviceName ?? ''} ${person.staffName ?? ''}`).join(' ');
      return words.every((word) => haystack.includes(word));
    });
  }, [people, search]);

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
  const saveSuggestions = () => linkMany.mutate(
    [...suggestions].map(([deviceUserId, staffId]) => ({ deviceUserId, staffId })),
    { onSuccess: () => setSuggestions(new Map()) },
  );

  if (error) return <NErrorState surface="panel" />;
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <NSkeleton className="h-14 w-full" />
        <NSkeleton className="h-40 w-full" />
      </div>
    );
  }

  const unlinked = people.filter((person) => !person.staffId).length;

  return (
    <div className="flex max-h-[70dvh] min-h-0 flex-col gap-3">
      <section className="flex shrink-0 flex-col gap-1.5">
        {devices.length === 0 && waiting.length === 0 && (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            {t('attendanceDevices.devices.noneConfigured')}
          </p>
        )}
        {devices.map((device) => {
          const resendState = resendKey(device);
          const refused = device.resendResult !== null && device.resendResult < 0;
          return (
            <div key={device.id} className="flex flex-col gap-1.5 rounded-md border px-3 py-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Fingerprint className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="font-mono text-sm">{device.serialNumber}</span>
                <NBadge color={device.online ? 'success' : 'neutral'} label={t(device.online ? 'attendanceDevices.devices.online' : 'attendanceDevices.devices.offline')} />
                <span className="ms-auto text-xs text-muted-foreground">
                  {device.lastPunchAt
                    ? t('attendanceDevices.devices.lastScan', { time: scanTime(device.lastPunchAt) })
                    : t('attendanceDevices.devices.noScanYet')}
                  {device.lastSeenAt && <> · {t('attendanceDevices.devices.lastContact', { time: displayDateTime(device.lastSeenAt) })}</>}
                </span>
              </div>
              {(canEdit || resendState) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`min-w-0 flex-1 text-xs ${refused ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {resendState
                      ? t(resendState, { date: displayDateOnly(device.resendDate!), code: device.resendResult })
                      : t('attendanceDevices.devices.resendHelp')}
                  </span>
                  {canEdit && (
                    <NButton type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={resend.isPending}
                      onClick={() => resend.mutate(device.id)} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
                      {t('attendanceDevices.devices.resend')}
                    </NButton>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {waiting.map((serial) => (
          <div key={serial} className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm">
            <Fingerprint className="h-4 w-4 text-muted-foreground" aria-hidden />
            <span className="font-mono">{serial}</span>
            <span className="text-muted-foreground">{t('attendanceDevices.devices.waiting')}</span>
          </div>
        ))}
      </section>

      <section className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">{t('attendanceDevices.people.title')}</h3>
          {unlinked > 0 && <span className="text-xs text-amber-700">{t('attendanceDevices.people.unlinkedCount', { count: unlinked })}</span>}
          {canEdit && unlinked > 0 && (
            <NButton type="button" size="sm" variant="outline" className="ms-auto h-7 px-2 text-xs" disabled={busy} onClick={suggest}
              leftIcon={<Sparkles className="h-3.5 w-3.5" />}>
              {t('attendanceDevices.people.suggest')}
            </NButton>
          )}
        </div>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">{t('attendanceDevices.people.howItWorks')}</summary>
          <p className="mt-1">{t('attendanceDevices.people.help')}</p>
        </details>
        {suggestions.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs">
            <span className="min-w-0 flex-1">{t('attendanceDevices.people.suggestionsFound', { count: suggestions.size })}</span>
            <NButton type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => setSuggestions(new Map())}>
              {t('attendanceDevices.people.clearSuggestions')}
            </NButton>
            <NButton type="button" size="sm" className="h-7 px-2 text-xs" disabled={busy} loading={linkMany.isPending} onClick={saveSuggestions}>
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
            <>
              <label className="relative block">
                <Search className="pointer-events-none absolute start-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('attendanceDevices.people.search')}
                  aria-label={t('attendanceDevices.people.search')}
                  className="h-8 w-full rounded-md border bg-background ps-7 pe-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
              <div className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain rounded-md border">
                {visiblePeople.length === 0 && (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">{t('attendanceDevices.people.noMatch')}</p>
                )}
                {visiblePeople.map((person) => {
                  const suggested = suggestions.get(person.deviceUserId);
                  const rule = person.staffId
                    ? t(person.staffCompensationMode === 'hourly' ? 'attendanceDevices.people.ruleVacataire' : 'attendanceDevices.people.rulePermanent')
                    : null;
                  const scans = person.lastPunchAt
                    ? t('attendanceDevices.people.scans', { count: person.punchCount, time: scanTime(person.lastPunchAt) })
                    : t('attendanceDevices.people.noScans');
                  return (
                    <div key={person.deviceUserId} className={`flex items-center gap-2 px-2 py-1.5 ${suggested ? 'bg-primary/5' : ''}`}>
                      <span className="w-9 shrink-0 font-mono text-xs text-muted-foreground">#{person.deviceUserId}</span>
                      <div className="min-w-0 flex-1" title={[person.deviceName, rule, scans].filter(Boolean).join(' · ')}>
                        <div className="truncate text-sm leading-tight">
                          {person.deviceName || <span className="text-muted-foreground">{t('attendanceDevices.people.noDeviceName')}</span>}
                        </div>
                        <div className="truncate text-[11px] leading-tight text-muted-foreground">
                          {rule && <span className="font-medium text-foreground/80">{rule} · </span>}
                          {suggested ? <span className="text-primary">{t('attendanceDevices.people.suggested')}</span> : scans}
                        </div>
                      </div>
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
                        className={`w-40 shrink-0 sm:w-56 ${suggested ? 'rounded-md ring-2 ring-primary/50' : ''}`}
                      />
                      {suggested && (
                        <button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label={t('attendanceDevices.people.dismissSuggestion')} title={t('attendanceDevices.people.dismissSuggestion')}
                          onClick={() => dismiss(person.deviceUserId)}>
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
      </section>
    </div>
  );
}
