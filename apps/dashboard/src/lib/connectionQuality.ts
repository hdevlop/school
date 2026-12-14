// How well this device reaches the server, from what the browser reports and
// from how long the app's own reads take. iPhones report nothing about their
// network (no `navigator.connection`), so the timings are what works on every
// device; the browser's report, where it exists, only adds to them.

import { useSyncExternalStore } from 'react';
import { DIAGNOSTIC_LIMITS, type ConnectionQualityValue, type DiagnosticRequestEntry } from '@sms/contracts';
import { joinKeptTimings, requestAddress, type LoggedRequest } from './requestTiming';

export type ConnectionQuality = ConnectionQualityValue;

/** How many recent reads the decision looks at, and how many it needs first. */
const SAMPLE_COUNT = 5;
const MIN_SAMPLES = 3;
/** A typical read slower than this is a slow connection… */
export const SLOW_READ_MS = 3000;
/** …and it stays slow until reads are back under this, so the state does not flicker. */
export const RECOVERED_READ_MS = 1500;
/** A read still unanswered after this long counts as a slow one, without waiting for it. */
export const STALLED_READ_MS = 8000;
/** This many reads in a row that never reached the server: the connection is lost. */
export const FAILURES_OFFLINE = 2;

/** Network types the browser calls slow (Android Chrome; other browsers say nothing). */
const SLOW_NETWORK_TYPES = new Set(['slow-2g', '2g']);

export type ConnectionSignals = {
  /** `navigator.onLine`: false only when the device has no network at all. */
  online: boolean;
  /** `navigator.connection.effectiveType`, where the browser reports it. */
  effectiveType?: string;
  /** How long the latest reads took, oldest first. */
  durations: readonly number[];
  /** Reads in a row that failed before any answer came back. */
  failuresInARow: number;
  previous: ConnectionQuality;
};

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The connection's state from its signals. Pure, so it can be tested. */
export function classifyConnection({ online, effectiveType, durations, failuresInARow, previous }: ConnectionSignals): ConnectionQuality {
  if (!online || failuresInARow >= FAILURES_OFFLINE) return 'offline';
  if (effectiveType && SLOW_NETWORK_TYPES.has(effectiveType)) return 'slow';
  const recent = durations.slice(-SAMPLE_COUNT);
  if (recent.length < MIN_SAMPLES) return previous === 'offline' ? 'good' : previous;
  const typical = median(recent);
  if (typical > SLOW_READ_MS) return 'slow';
  if (previous === 'slow' && typical > RECOVERED_READ_MS) return 'slow';
  return 'good';
}

type NetworkInformation = EventTarget & { effectiveType?: string; saveData?: boolean };
const networkInformation = () => (typeof navigator === 'undefined'
  ? undefined
  : (navigator as Navigator & { connection?: NetworkInformation }).connection);

/** A logged request with what the report leaves out: its full address and the app's own times, to find its fetches. */
type LoggedRecord = LoggedRequest & { entry: DiagnosticRequestEntry };

let durations: number[] = [];
let requestLog: LoggedRecord[] = [];
let failuresInARow = 0;
let quality: ConnectionQuality = 'good';
let paused = 0;
let watching = false;
const listeners = new Set<() => void>();

function update() {
  const next = classifyConnection({
    // Only an explicit false: a runtime without the flag is not offline.
    online: typeof navigator === 'undefined' || navigator.onLine !== false,
    effectiveType: networkInformation()?.effectiveType,
    durations,
    failuresInARow,
    previous: quality,
  });
  if (next === quality) return;
  quality = next;
  for (const listener of listeners) listener();
}

function watchBrowser() {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('online', () => { failuresInARow = 0; update(); });
  window.addEventListener('offline', update);
  networkInformation()?.addEventListener?.('change', update);
}

/** An address without its query values: `/students?classId=`, so names typed in a search stay on the device. */
export function requestPathForLog(url: string): string {
  const [path, query] = url.split('?');
  if (!query) return path.slice(0, DIAGNOSTIC_LIMITS.text);
  const keys = [...new URLSearchParams(query).keys()].map((key) => `${key}=`);
  return `${path}?${keys.join('&')}`.slice(0, DIAGNOSTIC_LIMITS.text);
}

const seconds = (at: number) => Math.round(at / 100) / 10;

function logRequest(record: LoggedRecord) {
  requestLog = [...requestLog, record].slice(-DIAGNOSTIC_LIMITS.requests);
}

/**
 * The latest requests this tab made, for a diagnostic report, each with where
 * its time went where the browser timed it. The sign-in renewals made in the
 * same stretch are listed among them: the auth client sends those itself.
 */
export function recentRequests(): DiagnosticRequestEntry[] {
  const { timings, unlogged } = joinKeptTimings(requestLog);
  const since = requestLog[0]?.started ?? 0;
  const logged = requestLog.map((record, index) => ({ ...record.entry, timing: timings[index] }));
  const renewals = unlogged
    .filter(({ marks }) => marks.startTime >= since)
    .map(({ method, path, marks, timing }): DiagnosticRequestEntry => ({
      at: seconds(marks.startTime),
      method,
      path: requestPathForLog(path),
      ms: Math.round(marks.responseEnd - marks.startTime),
      status: marks.responseStatus,
      timing,
    }));
  return [...logged, ...renewals].sort((a, b) => a.at - b.at).slice(-DIAGNOSTIC_LIMITS.requests);
}

/**
 * Times one request to the server. Only reads count towards speed: a save or
 * an upload may take long for its own reasons. Any request that fails before
 * an answer comes back counts as a lost connection; one that answers, even
 * with an error, shows the connection works. Every request is also kept in a
 * short log for a diagnostic report.
 */
export async function measureRequest<T>(
  /** `address` is what the browser fetches (`/api/students?…`), to find the request's timing; `url` is what the log shows. */
  request: { method: string; url: string; address?: string },
  send: () => Promise<T>,
  reachedServer: (error: unknown) => boolean,
  statusOf: (error: unknown) => number | undefined = () => undefined,
): Promise<T> {
  watchBrowser();
  const sampled = request.method === 'GET' && paused === 0;
  const started = performance.now();
  const entry: DiagnosticRequestEntry = { at: seconds(started), method: request.method, path: requestPathForLog(request.url), ms: null, status: 'stalled' };
  const logged: LoggedRecord = { entry, address: request.address ? requestAddress(request.address) : null, started, ended: null };
  logRequest(logged);
  let stalled = false;
  const stallTimer = sampled ? setTimeout(() => { stalled = true; record(STALLED_READ_MS); }, STALLED_READ_MS) : undefined;
  const settle = (answered: boolean, status: DiagnosticRequestEntry['status']) => {
    clearTimeout(stallTimer);
    logged.ended = performance.now();
    const elapsed = logged.ended - started;
    entry.ms = Math.round(elapsed);
    entry.status = status;
    if (!answered) {
      failuresInARow += 1;
    } else {
      failuresInARow = 0;
      if (sampled && !stalled) durations = [...durations, elapsed].slice(-SAMPLE_COUNT);
    }
    update();
  };
  try {
    const result = await send();
    settle(true, 200);
    return result;
  } catch (error) {
    const answered = reachedServer(error);
    settle(answered, answered ? statusOf(error) ?? 0 : 'failed');
    throw error;
  }
}

function record(ms: number) {
  durations = [...durations, ms].slice(-SAMPLE_COUNT);
  update();
}

/**
 * Reads made in the background (the page warm-up) run many at once and on
 * purpose ask for the slowest lists, so their timings say nothing about the
 * connection: they are left out while `run` lasts. Failures still count.
 */
export async function withoutSampling<T>(run: () => Promise<T>): Promise<T> {
  paused += 1;
  try {
    return await run();
  } finally {
    paused -= 1;
  }
}

/** The connection's state now, outside React. */
export function getConnectionQuality(): ConnectionQuality {
  watchBrowser();
  return quality;
}

/** True when the person asked their browser to save data (Android Chrome's Lite mode, data saver). */
export function prefersSavingData(): boolean {
  return networkInformation()?.saveData === true;
}

function subscribe(listener: () => void) {
  watchBrowser();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The connection's state, kept current in a component. */
export function useConnectionQuality(): ConnectionQuality {
  return useSyncExternalStore(subscribe, getConnectionQuality, () => 'good');
}
