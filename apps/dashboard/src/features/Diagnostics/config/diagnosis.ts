import type { DiagnosticFinding, DiagnosticRequestEntry } from '@sms/contracts';

/**
 * Where a measurement starts to explain a slow app. The ping crosses the
 * network and does no work on the server; the ordinary read adds sign-in and
 * the database; the database time is the server's own; the benchmark is a
 * fixed piece of work on the device. Comparing them says which one is slow.
 */
export const DIAGNOSIS_THRESHOLDS = {
  /** A typical round trip above this makes every page wait. */
  pingSlowMs: 800,
  /** Below 1 Mbit/s a page's lists and pictures arrive slowly. */
  downloadSlowKbps: 1000,
  /** A read taking this much longer than the ping is time spent on the server. */
  serverExtraMs: 1500,
  /** The smallest database query should take a few milliseconds. */
  dbSlowMs: 300,
  /** A recent phone does the benchmark in well under 100 ms. */
  cpuSlowMs: 350,
  /** A page's own request that answered after this, while the ping is quick, waited on the server. */
  slowRequestMs: 8000,
} as const;

export const median = (values: readonly number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export type DiagnosisInput = {
  online: boolean;
  pingMs: readonly (number | null)[];
  readMs: number | null;
  serverDbMs: number | null;
  downloadKbps: number | null;
  cpuBenchmarkMs: number;
  /** The slowest request the app answered before the check, from its log. */
  slowestRequestMs?: number | null;
};

/** The check's own requests: they measure, they are not what the user waited for. */
const MEASURING = /^\/(health|diagnostics)(\/|\?|$)/;

/**
 * The slowest request in the log that the server answered, outside the check's
 * own: a quick ping beside a page read that took 20 s points at that read.
 */
export function slowestRequest(requests: readonly DiagnosticRequestEntry[]): DiagnosticRequestEntry | null {
  let slowest: DiagnosticRequestEntry | null = null;
  for (const entry of requests) {
    if (entry.ms === null || typeof entry.status !== 'number' || entry.status >= 400 || MEASURING.test(entry.path)) continue;
    if (!slowest || entry.ms > (slowest.ms ?? 0)) slowest = entry;
  }
  return slowest;
}

/** Every cause that applies, most serious first; "good" when none does. */
export function diagnose(input: DiagnosisInput): DiagnosticFinding[] {
  const pings = input.pingMs.filter((value): value is number => value !== null);
  const ping = median(pings);
  if (!input.online || ping === null) return ['offline'];
  const findings: DiagnosticFinding[] = [];
  const limits = DIAGNOSIS_THRESHOLDS;
  if (ping > limits.pingSlowMs || (input.downloadKbps !== null && input.downloadKbps < limits.downloadSlowKbps)) findings.push('network_slow');
  const pageWaited = !findings.includes('network_slow') && (input.slowestRequestMs ?? 0) > limits.slowRequestMs;
  if ((input.serverDbMs ?? 0) > limits.dbSlowMs || (input.readMs !== null && input.readMs - ping > limits.serverExtraMs) || pageWaited) findings.push('server_slow');
  if (input.cpuBenchmarkMs > limits.cpuSlowMs) findings.push('device_slow');
  return findings.length ? findings : ['good'];
}
