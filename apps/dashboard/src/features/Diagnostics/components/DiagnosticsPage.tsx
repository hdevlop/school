'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Copy, Stethoscope, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { NBadge, NButton, NEmptyState, NPageHeaderActions, NSheet, NSkeleton, useNajmFormat, type BadgeColor } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { DiagnosticFinding, DiagnosticReport, DiagnosticReportSummary } from '@sms/contracts';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { useDialog } from '@/shared/useDialog';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { hasFailedToLoad, isCountUnknown } from '@/services/apiError';
import { formatMs, formatSpeed, reportMetrics, reportText, timingText } from '../config/reportText';
import { useDiagnosticReports } from '../hooks/useDiagnostics';
import { DiagnosticsCard } from './DiagnosticsCard';

export const FINDING_COLORS: Record<DiagnosticFinding, BadgeColor> = {
  good: 'success', network_slow: 'warning', server_slow: 'warning', device_slow: 'warning', offline: 'destructive',
};

function Findings({ findings }: { findings: readonly DiagnosticFinding[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-1">
      {findings.map((finding) => <NBadge key={finding} color={FINDING_COLORS[finding]} label={t(`diagnostics.findings.${finding}`)} look="soft" />)}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-border/60 pt-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReportDetails({ report }: { report: DiagnosticReport }) {
  const { t } = useTranslation();
  const unknown = t('diagnostics.details.unknown');
  const yesNo = (value: boolean | null) => value === null ? unknown : t(value ? 'diagnostics.details.yes' : 'diagnostics.details.no');
  const orUnknown = (value: ReactNode | null | undefined) => value === null || value === undefined || value === '' ? unknown : value;
  const { device, network, tests, pageLoad, context, app } = report;

  return (
    <div className="flex flex-col gap-3">
      <Findings findings={report.findings} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-muted px-3 py-2 text-sm">
        {reportMetrics(t, report).map((metric) => (
          <div key={metric.key} className="contents">
            <dt className="text-muted-foreground">{metric.label}</dt>
            <dd className="font-medium tabular-nums">{metric.value}</dd>
          </div>
        ))}
      </dl>

      <Section title={t('diagnostics.details.context')}>
        <Facts rows={[
          [t('diagnostics.details.page'), context.page],
          [t('diagnostics.details.viewingYear'), orUnknown(context.viewingYear)],
          [t('diagnostics.details.language'), context.language],
          [t('diagnostics.details.timeZone'), context.timeZone],
          [t('diagnostics.details.session'), t('diagnostics.details.seconds', { value: context.sessionSeconds })],
        ]} />
      </Section>

      <Section title={t('diagnostics.details.device')}>
        <Facts rows={[
          [t('diagnostics.details.userAgent'), device.userAgent],
          [t('diagnostics.details.platform'), orUnknown(device.platform)],
          [t('diagnostics.details.installed'), yesNo(device.installed)],
          [t('diagnostics.details.screen'), `${device.screen.width} × ${device.screen.height} @${device.screen.pixelRatio}x`],
          [t('diagnostics.details.memory'), device.memoryGb === null ? unknown : t('diagnostics.details.gb', { value: device.memoryGb })],
          [t('diagnostics.details.cpuCores'), orUnknown(device.cpuCores)],
          [t('diagnostics.metrics.device'), formatMs(t, device.cpuBenchmarkMs)],
          [t('diagnostics.details.storage'), device.storage ? t('diagnostics.details.mbOf', { used: device.storage.usedMb, quota: device.storage.quotaMb }) : unknown],
        ]} />
      </Section>

      <Section title={t('diagnostics.details.network')}>
        <Facts rows={[
          [t('diagnostics.details.online'), yesNo(network.online)],
          [t('diagnostics.details.quality'), t(`diagnostics.findings.${network.quality === 'good' ? 'good' : network.quality === 'slow' ? 'network_slow' : 'offline'}`)],
          [t('diagnostics.details.type'), orUnknown(network.type)],
          [t('diagnostics.details.effectiveType'), orUnknown(network.effectiveType)],
          [t('diagnostics.details.downlink'), network.downlinkMbps === null ? unknown : formatSpeed(t, network.downlinkMbps * 1000)],
          [t('diagnostics.details.rtt'), network.rttMs === null ? unknown : formatMs(t, network.rttMs)],
          [t('diagnostics.details.saveData'), yesNo(network.saveData)],
        ]} />
      </Section>

      <Section title={t('diagnostics.details.tests')}>
        <Facts rows={[
          [t('diagnostics.details.pings'), tests.pingMs.map((value) => formatMs(t, value)).join(' · ')],
          [t('diagnostics.metrics.read'), formatMs(t, tests.readMs)],
          [t('diagnostics.metrics.serverDb'), formatMs(t, tests.serverDbMs)],
          [t('diagnostics.metrics.download'), formatSpeed(t, tests.downloadKbps)],
        ]} />
      </Section>

      {pageLoad ? (
        <Section title={t('diagnostics.details.pageLoad')}>
          <Facts rows={[
            [t('diagnostics.details.ttfb'), formatMs(t, pageLoad.ttfbMs)],
            [t('diagnostics.details.domContentLoaded'), formatMs(t, pageLoad.domContentLoadedMs)],
            [t('diagnostics.details.load'), formatMs(t, pageLoad.loadMs)],
          ]} />
        </Section>
      ) : null}

      <Section title={t('diagnostics.details.app')}>
        <Facts rows={[
          [t('diagnostics.details.version'), orUnknown(app.version)],
          [t('diagnostics.details.serviceWorker'), app.serviceWorker],
          [t('diagnostics.details.push'), app.push],
          [t('diagnostics.details.warmedPages'), app.warmedPages.length ? app.warmedPages.join(', ') : t('diagnostics.details.none')],
        ]} />
      </Section>

      <Section title={t('diagnostics.details.requests')}>
        {report.requests.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <tbody>
                {[...report.requests].reverse().map((request, index) => (
                  <tr key={`${request.at}-${index}`} className="border-b border-border/40 last:border-0">
                    <td className="py-1 pe-2 tabular-nums text-muted-foreground">{t('diagnostics.details.seconds', { value: request.at })}</td>
                    <td className="py-1 pe-2 font-medium">{request.method}</td>
                    <td className="max-w-[16rem] break-all py-1 pe-2">
                      {request.path}
                      {request.timing ? <div className="break-normal text-muted-foreground">{timingText(t, request.timing)}</div> : null}
                    </td>
                    <td className="py-1 pe-2 text-end tabular-nums">{request.ms === null ? '…' : formatMs(t, request.ms)}</td>
                    <td className={`py-1 text-end tabular-nums ${typeof request.status === 'number' && request.status < 400 ? '' : 'text-destructive'}`}>{request.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-muted-foreground">{t('diagnostics.details.none')}</p>}
      </Section>

      <Section title={t('diagnostics.details.errors')}>
        {report.errors.length ? (
          <ul className="flex flex-col gap-1 text-xs">
            {report.errors.map((error, index) => (
              <li key={`${error.at}-${index}`} className="break-words">
                <span className="tabular-nums text-muted-foreground">{t('diagnostics.details.seconds', { value: error.at })}</span>{' '}
                <span className="text-destructive">{error.message}</span>
                {error.source ? <span className="text-muted-foreground"> · {error.source}</span> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{t('diagnostics.details.none')}</p>}
      </Section>
    </div>
  );
}

/** A report on a phone: tapping it opens the details, as the table's row action does. */
function ReportCard({ data, onOpen }: { data: DiagnosticReportSummary; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const format = useNajmFormat();
  return (
    <article className="p-4 pe-12">
      <button type="button" onClick={() => onOpen(data.id)} className="flex w-full flex-col items-start gap-2 text-start focus-visible:outline-none">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{data.userName || data.userEmail || t('diagnostics.columns.deletedAccount')}</span>
          <span className="text-xs text-muted-foreground">{format.dateTime(data.createdAt)}</span>
        </span>
        <Findings findings={data.findings} />
        <span className="text-sm text-muted-foreground">
          {t('diagnostics.columns.ping')}: {formatMs(t, data.pingMs)} · {t('diagnostics.columns.download')}: {formatSpeed(t, data.downloadKbps)}
        </span>
      </button>
    </article>
  );
}

/**
 * The reports people sent from "Diagnose the app", newest first. A report
 * opens in a side panel with everything the device measured; a notification
 * links here with `?report=<id>` and opens it at once.
 */
export function DiagnosticsPage() {
  const { t } = useTranslation();
  const format = useNajmFormat();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { can } = useViewerRole();
  const { confirmDelete } = useDialog();
  const [checkOpen, setCheckOpen] = useState(false);
  const openId = searchParams.get('report');
  const { reports, error, isLoading, report, isReportLoading, deleteReport, isDeleting } = useDiagnosticReports(openId);
  const failed = hasFailedToLoad(error, reports);

  const open = (id: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set('report', id);
    else params.delete('report');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const remove = (row: DiagnosticReportSummary) => confirmDelete({
    title: t('diagnostics.page.deleteTitle'),
    warningText: t('diagnostics.page.deleteDescription'),
    itemName: row.userName || row.userEmail || format.dateTime(row.createdAt),
    loading: isDeleting,
    onConfirm: async () => {
      await deleteReport(row.id);
      if (openId === row.id) open(null);
    },
  });

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportText(t, report.report, { name: report.userName || report.userEmail, withDetails: true }));
      toast.success(t('diagnostics.card.copied'));
    } catch {
      // Clipboard refused (an old browser or no permission): nothing copied.
    }
  };

  const columns = useMemo(() => {
    // Login roles share their names with the job titles; an unnamed one shows as stored.
    const roleLabel = (role: string | null) => {
      if (!role) return '—';
      const key = `staff.roles.${role}`;
      return t(key) === key ? role : t(key);
    };
    return [
      { accessorKey: 'createdAt', header: t('diagnostics.columns.date'), cell: ({ row }: { row: { original: DiagnosticReportSummary } }) => format.dateTime(row.original.createdAt) },
      { accessorKey: 'userName', header: t('diagnostics.columns.person'), cell: ({ row }: { row: { original: DiagnosticReportSummary } }) => row.original.userName || row.original.userEmail || t('diagnostics.columns.deletedAccount') },
      { accessorKey: 'roleName', header: t('diagnostics.columns.role'), cell: ({ row }: { row: { original: DiagnosticReportSummary } }) => roleLabel(row.original.roleName) },
      { id: 'findings', header: t('diagnostics.columns.findings'), cell: ({ row }: { row: { original: DiagnosticReportSummary } }) => <Findings findings={row.original.findings} /> },
      { accessorKey: 'pingMs', header: t('diagnostics.columns.ping'), cell: ({ row }: { row: { original: DiagnosticReportSummary } }) => formatMs(t, row.original.pingMs) },
      { accessorKey: 'downloadKbps', header: t('diagnostics.columns.download'), cell: ({ row }: { row: { original: DiagnosticReportSummary } }) => formatSpeed(t, row.original.downloadKbps) },
      { accessorKey: 'page', header: t('diagnostics.columns.page') },
    ];
  }, [format, t]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <NPageHeader icon={FEATURE_ICONS.diagnostics} title={t('navigation.diagnostics')}
        subtitle={isCountUnknown(error, reports, isLoading) ? undefined : t('diagnostics.page.subtitle', { count: reports.length })}>
        <NPageHeaderActions>
          <NButton type="button" variant="outline" onClick={() => setCheckOpen(true)} leftIcon={<Stethoscope className="h-4 w-4" />}>
            {t('diagnostics.page.checkThisDevice')}
          </NButton>
        </NPageHeaderActions>
      </NPageHeader>

      <NTable
        exportTitle={t('navigation.diagnostics')}
        permissionResource="diagnostics"
        data={reports}
        columns={columns}
        loading={isLoading}
        onView={(row: DiagnosticReportSummary) => open(row.id)}
        onDelete={can('delete:diagnostics') ? remove : undefined}
        renderCard={({ data }: { data: DiagnosticReportSummary }) => <ReportCard data={data} onOpen={open} />}
        error={failed ? error : null}
        renderError={() => <p role="alert">{(error as Error)?.message}</p>}
        renderEmpty={() => <NEmptyState icon={FEATURE_ICONS.diagnostics} title={t('diagnostics.page.emptyTitle')} description={t('diagnostics.page.emptyDescription')} />}
        className="min-h-0 flex-1"
      />

      <NSheet
        open={Boolean(openId)}
        onOpenChange={(next) => { if (!next) open(null); }}
        icon={FEATURE_ICONS.diagnostics}
        title={report ? (report.userName || report.userEmail || t('diagnostics.columns.deletedAccount')) : t('navigation.diagnostics')}
        description={report ? format.dateTime(report.createdAt) : undefined}
        width={640}
        footer={report ? (
          <div className="flex w-full flex-wrap justify-end gap-2">
            {can('delete:diagnostics') ? (
              <NButton type="button" variant="ghost" onClick={() => remove(report)} leftIcon={<Trash2 className="h-4 w-4" />}>{t('common.delete')}</NButton>
            ) : null}
            <NButton type="button" onClick={() => void copy()} leftIcon={<Copy className="h-4 w-4" />}>{t('diagnostics.page.copy')}</NButton>
          </div>
        ) : undefined}
      >
        {isReportLoading ? (
          <div className="flex flex-col gap-2">{Array.from({ length: 6 }, (_, index) => <NSkeleton key={index} className="h-6 w-full" />)}</div>
        ) : report ? <ReportDetails report={report.report} /> : (
          <p role="alert" className="text-sm text-destructive">{t('diagnostics.errors.notFound')}</p>
        )}
      </NSheet>

      <NSheet open={checkOpen} onOpenChange={setCheckOpen} icon={Stethoscope} title={t('diagnostics.page.checkThisDevice')} width={520}>
        <DiagnosticsCard />
      </NSheet>
    </div>
  );
}
