import {
  DIAGNOSTIC_TIMING_STEPS, type DiagnosticReport, type DiagnosticRequestTiming, type DiagnosticTimingStep,
} from '@sms/contracts';
import { median, slowestRequest } from './diagnosis';

type T = (key: string, values?: Record<string, unknown>) => string;

/** A number as the measurement lines show it, or "Failed" when the test did not answer. */
export function formatMs(t: T, value: number | null) {
  return value === null ? t('diagnostics.metrics.failed') : t('diagnostics.metrics.ms', { value: Math.round(value) });
}

export function formatSpeed(t: T, kbps: number | null) {
  if (kbps === null) return t('diagnostics.metrics.failed');
  return kbps >= 1000
    ? t('diagnostics.metrics.mbps', { value: (kbps / 1000).toFixed(1) })
    : t('diagnostics.metrics.kbps', { value: Math.round(kbps) });
}

export function typicalPing(report: DiagnosticReport) {
  return median(report.tests.pingMs.filter((value): value is number => value !== null));
}

/** The measurements every result shows, in the order they were taken. */
export function reportMetrics(t: T, report: DiagnosticReport) {
  return [
    { key: 'ping', label: t('diagnostics.metrics.ping'), value: formatMs(t, typicalPing(report)) },
    { key: 'read', label: t('diagnostics.metrics.read'), value: formatMs(t, report.tests.readMs) },
    { key: 'serverDb', label: t('diagnostics.metrics.serverDb'), value: formatMs(t, report.tests.serverDbMs) },
    { key: 'download', label: t('diagnostics.metrics.download'), value: formatSpeed(t, report.tests.downloadKbps) },
    { key: 'device', label: t('diagnostics.metrics.device'), value: formatMs(t, report.device.cpuBenchmarkMs) },
    ...slowestMetric(t, report),
  ];
}

const TIMING_LABELS: Record<DiagnosticTimingStep, string> = {
  beforeMs: 'diagnostics.timing.before',
  workerMs: 'diagnostics.timing.worker',
  queuedMs: 'diagnostics.timing.queued',
  dnsMs: 'diagnostics.timing.dns',
  connectMs: 'diagnostics.timing.connect',
  tlsMs: 'diagnostics.timing.tls',
  serverMs: 'diagnostics.timing.server',
  downloadMs: 'diagnostics.timing.download',
  afterMs: 'diagnostics.timing.after',
};

/** Steps shorter than this are left out of a request's line; a quick request still shows its server and download. */
export const SHOWN_STEP_MS = 20;

/** The step that took most of a request's time: what the person waited for. */
export function longestStep(timing: DiagnosticRequestTiming): DiagnosticTimingStep {
  return DIAGNOSTIC_TIMING_STEPS.reduce((longest, step) => (timing[step] > timing[longest] ? step : longest));
}

const stepText = (t: T, timing: DiagnosticRequestTiming, step: DiagnosticTimingStep) => `${t(TIMING_LABELS[step])} ${formatMs(t, timing[step])}`;

/** Where one request's time went, in the order it went: "Connection 5900 ms · Server 280 ms · Sent 2 times". */
export function timingText(t: T, timing: DiagnosticRequestTiming) {
  const steps = DIAGNOSTIC_TIMING_STEPS.filter((step) => timing[step] >= SHOWN_STEP_MS).map((step) => stepText(t, timing, step));
  if (timing.attempts > 1) steps.push(t('diagnostics.timing.attempts', { value: timing.attempts }));
  return steps.join(' · ');
}

/** The slowest page request before the check, with its address and its longest step: it names what the user waited for. */
function slowestMetric(t: T, report: DiagnosticReport) {
  const slowest = slowestRequest(report.requests);
  if (!slowest) return [];
  const cause = slowest.timing ? ` · ${stepText(t, slowest.timing, longestStep(slowest.timing))}` : '';
  return [{ key: 'slowest', label: t('diagnostics.metrics.slowest'), value: `${formatMs(t, slowest.ms)} · ${slowest.path}${cause}` }];
}

/**
 * The report as text a person can paste in a message: the conclusion and the
 * measurements first, then the device. `withDetails` adds the full report.
 */
export function reportText(t: T, report: DiagnosticReport, { name, withDetails = false }: { name?: string | null; withDetails?: boolean } = {}) {
  const lines = [
    `${t('diagnostics.card.title')}${name ? ` · ${name}` : ''}`,
    new Date(report.createdAt).toLocaleString(),
    '',
    ...report.findings.map((finding) => `• ${t(`diagnostics.findings.${finding}`)}`),
    '',
    ...reportMetrics(t, report).map((metric) => `${metric.label}: ${metric.value}`),
    '',
    `${t('diagnostics.details.page')}: ${report.context.page}`,
    `${t('diagnostics.details.userAgent')}: ${report.device.userAgent}`,
  ];
  if (withDetails) lines.push('', JSON.stringify(report, null, 2));
  return lines.join('\n');
}
