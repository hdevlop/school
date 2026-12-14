// Where each request's time went. The app's log knows when it asked and when
// it had the answer; the browser times the steps in between for every fetch
// (Resource Timing): the service worker, the connection, the server's wait,
// the download. Joining the two tells a network that was reconnecting from a
// slow server from a busy page, and shows a request the server refused once
// and that went again after a sign-in renewal. Same-origin requests expose
// every step, so the API's do.
//
// The entries come from an observer, not from the browser's buffer, which
// holds 250 and is full after a few hours of use. They are joined to the log
// when a report is built, by which time every one has arrived.

import type { DiagnosticRequestTiming } from '@sms/contracts';

/** One fetch as the browser timed it, in milliseconds since the page opened. */
export type FetchMarks = {
  /** Path and query, as `requestAddress` writes them. Kept on this device; a report holds the path only. */
  address: string;
  startTime: number;
  workerStart: number;
  fetchStart: number;
  domainLookupStart: number;
  domainLookupEnd: number;
  connectStart: number;
  secureConnectionStart: number;
  connectEnd: number;
  requestStart: number;
  responseStart: number;
  responseEnd: number;
  /** The HTTP status where the browser gives it (Chrome, Firefox); 0 elsewhere. */
  responseStatus: number;
};

/** A request in the app's log: its address and the times the app saw. */
export type LoggedRequest = { address: string | null; started: number; ended: number | null };

/** A request the auth client sends on its own, outside the app's log: the sign-in renewal. */
export type UnloggedRequest = { method: string; path: string };

export type RequestTimingOptions = {
  /** Where the API is served (`/api`): only fetches under it are kept. */
  apiBase: string;
  unlogged: readonly UnloggedRequest[];
};

/** Fetches kept: the log holds 30 requests, and a renewal or a second attempt adds a few. */
const KEPT = 200;
/** Rounding between the browser's marks and the app's clock. */
const SLACK_MS = 2;

let fetches: FetchMarks[] = [];
let options: RequestTimingOptions | null = null;
let observing = false;

/** `/api/classes?x=1`, whichever form the address came in, so the log and the browser compare. */
export function requestAddress(url: string): string {
  try {
    const parsed = new URL(url, 'http://device.invalid');
    return parsed.pathname + parsed.search;
  } catch {
    return url;
  }
}

const positive = (value: number) => Math.max(0, Math.round(value));
const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * The browser's steps for one fetch. A mark the browser left at 0 (a reused
 * connection has no DNS or connect) takes the one before it, so no step is
 * negative and together they cover the fetch from start to end.
 */
export function fetchSteps(marks: FetchMarks): Omit<DiagnosticRequestTiming, 'beforeMs' | 'afterMs' | 'attempts'> {
  const start = marks.startTime;
  const fetchStart = Math.max(marks.fetchStart || start, start);
  const worker = marks.workerStart > 0 ? within(marks.workerStart, start, fetchStart) : null;
  const dnsStart = Math.max(marks.domainLookupStart || fetchStart, fetchStart);
  const dnsEnd = Math.max(marks.domainLookupEnd || dnsStart, dnsStart);
  const connectStart = Math.max(marks.connectStart || dnsEnd, dnsEnd);
  const connectEnd = Math.max(marks.connectEnd || connectStart, connectStart);
  const tlsStart = marks.secureConnectionStart > 0 ? within(marks.secureConnectionStart, connectStart, connectEnd) : connectEnd;
  const requestStart = Math.max(marks.requestStart || connectEnd, connectEnd);
  const responseStart = Math.max(marks.responseStart || requestStart, requestStart);
  const responseEnd = Math.max(marks.responseEnd || responseStart, responseStart);
  return {
    workerMs: worker === null ? 0 : positive(fetchStart - worker),
    queuedMs: positive((worker ?? fetchStart) - start) + positive(dnsStart - fetchStart) + positive(connectStart - dnsEnd) + positive(requestStart - connectEnd),
    dnsMs: positive(dnsEnd - dnsStart),
    connectMs: positive(tlsStart - connectStart),
    tlsMs: positive(connectEnd - tlsStart),
    serverMs: positive(responseStart - requestStart),
    downloadMs: positive(responseEnd - responseStart),
  };
}

/** A fetch nothing else waited around: its steps are all of it. */
export function timingOfFetch(marks: FetchMarks): DiagnosticRequestTiming {
  return { beforeMs: 0, ...fetchSteps(marks), afterMs: 0, attempts: 1 };
}

export type JoinedTimings = {
  /** One per logged request, in the same order; null when the browser timed none of its attempts. */
  timings: (DiagnosticRequestTiming | null)[];
  /** The auth client's own requests (`RequestTimingOptions.unlogged`), oldest first. */
  unlogged: Array<UnloggedRequest & { marks: FetchMarks; timing: DiagnosticRequestTiming }>;
};

/**
 * Gives each logged request the fetches it made. The app calls fetch the
 * moment it starts timing, so a request's first attempt starts with it and
 * ends before it settles. A later fetch of the same address, after an attempt
 * the server refused (401), is the same request sent again; the time up to
 * that last attempt is `beforeMs`, and the time from its answer to the app
 * having it is `afterMs`. Two requests for one address at once each keep
 * their own, as each takes the earliest still unclaimed.
 */
export function joinTimings(
  requests: readonly LoggedRequest[],
  marks: readonly FetchMarks[],
  unlogged: readonly UnloggedRequest[] = [],
  apiBase = '',
): JoinedTimings {
  const ordered = [...marks].sort((a, b) => a.startTime - b.startTime);
  const claimed = new Set<FetchMarks>();
  const timings = requests.map((request) => {
    if (request.ended === null || request.address === null) return null;
    const attempts: FetchMarks[] = [];
    for (const fetched of ordered) {
      if (claimed.has(fetched) || fetched.address !== request.address) continue;
      if (fetched.startTime < request.started - SLACK_MS || fetched.responseEnd > request.ended + SLACK_MS) continue;
      const previous = attempts.at(-1);
      if (previous && (fetched.startTime < previous.responseEnd - SLACK_MS || (previous.responseStatus && previous.responseStatus !== 401))) continue;
      attempts.push(fetched);
    }
    const answered = attempts.at(-1);
    if (!answered) return null;
    for (const fetched of attempts) claimed.add(fetched);
    return {
      beforeMs: positive(answered.startTime - request.started),
      ...fetchSteps(answered),
      afterMs: positive(request.ended - answered.responseEnd),
      attempts: attempts.length,
    };
  });
  const own = new Map(unlogged.map((request) => [requestAddress(`${apiBase}${request.path}`), request]));
  return {
    timings,
    unlogged: ordered.flatMap((fetched) => {
      const request = claimed.has(fetched) ? undefined : own.get(fetched.address);
      return request ? [{ ...request, marks: fetched, timing: timingOfFetch(fetched) }] : [];
    }),
  };
}

function marksOf(entry: PerformanceResourceTiming, apiBase: string): FetchMarks | null {
  if (entry.initiatorType !== 'fetch' && entry.initiatorType !== 'xmlhttprequest') return null;
  let url: URL;
  try {
    url = new URL(entry.name);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin || !url.pathname.startsWith(`${apiBase.replace(/\/$/, '')}/`)) return null;
  return {
    address: url.pathname + url.search,
    startTime: entry.startTime,
    workerStart: entry.workerStart,
    fetchStart: entry.fetchStart,
    domainLookupStart: entry.domainLookupStart,
    domainLookupEnd: entry.domainLookupEnd,
    connectStart: entry.connectStart,
    secureConnectionStart: entry.secureConnectionStart,
    connectEnd: entry.connectEnd,
    requestStart: entry.requestStart,
    responseStart: entry.responseStart,
    responseEnd: entry.responseEnd,
    responseStatus: (entry as PerformanceResourceTiming & { responseStatus?: number }).responseStatus ?? 0,
  };
}

/** Keeps one timed fetch; the observer's way in, and a test's. */
export function rememberFetch(marks: FetchMarks) {
  fetches.push(marks);
  if (fetches.length > KEPT) fetches = fetches.slice(-KEPT);
}

/**
 * Starts keeping the timing of the API's fetches, the ones the browser still
 * holds from before included. Safe to call on every request; only the first
 * call in a browser starts the observer.
 */
export function watchRequestTiming(next: RequestTimingOptions) {
  options = next;
  if (observing || typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;
  observing = true;
  try {
    new PerformanceObserver((list) => {
      if (!options) return;
      for (const entry of list.getEntries()) {
        const marks = marksOf(entry as PerformanceResourceTiming, options.apiBase);
        if (marks) rememberFetch(marks);
      }
    }).observe({ type: 'resource', buffered: true });
  } catch {
    // No resource timing in this browser: requests keep their totals.
  }
}

/** The log's requests joined to the fetches kept so far. */
export function joinKeptTimings(requests: readonly LoggedRequest[]): JoinedTimings {
  return joinTimings(requests, fetches, options?.unlogged ?? [], options?.apiBase ?? '');
}
