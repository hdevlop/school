import { describe, expect, it } from 'bun:test';
import { DIAGNOSTIC_TIMING_STEPS, type DiagnosticRequestTiming } from '@sms/contracts';
import { measureRequest, recentRequests } from '@/lib/connectionQuality';
import {
  fetchSteps, joinTimings, rememberFetch, requestAddress, watchRequestTiming, type FetchMarks, type LoggedRequest,
} from '@/lib/requestTiming';

type Steps = { worker?: number; dns?: number; connect?: number; tls?: number; server: number; download: number };

/** A fetch as the browser times it, laid out from its steps; a reused connection has no DNS, connect or TLS. */
function fetched(address: string, startTime: number, steps: Steps, responseStatus = 200): FetchMarks {
  let at = startTime;
  const workerStart = steps.worker === undefined ? 0 : at;
  at += steps.worker ?? 0;
  const fetchStart = at;
  const domainLookupStart = at;
  at += steps.dns ?? 0;
  const domainLookupEnd = at;
  const connectStart = at;
  at += steps.connect ?? 0;
  const secureConnectionStart = steps.tls === undefined ? 0 : at;
  at += steps.tls ?? 0;
  const connectEnd = at;
  const requestStart = at;
  at += steps.server;
  const responseStart = at;
  at += steps.download;
  return {
    address, startTime, workerStart, fetchStart, domainLookupStart, domainLookupEnd, connectStart, secureConnectionStart,
    connectEnd, requestStart, responseStart, responseEnd: at, responseStatus,
  };
}

const total = (timing: DiagnosticRequestTiming) => DIAGNOSTIC_TIMING_STEPS.reduce((sum, step) => sum + timing[step], 0);
const quiet: DiagnosticRequestTiming = {
  beforeMs: 0, workerMs: 0, queuedMs: 0, dnsMs: 0, connectMs: 0, tlsMs: 0, serverMs: 0, downloadMs: 0, afterMs: 0, attempts: 1,
};

describe('request timing', () => {
  it('shows a quick read on an open connection as the server and the download', () => {
    const request: LoggedRequest = { address: '/api/classes', started: 1000, ended: 1505 };
    const [timing] = joinTimings([request], [fetched('/api/classes', 1000, { server: 450, download: 50 })]).timings;
    expect(timing).toEqual({ ...quiet, serverMs: 450, downloadMs: 50, afterMs: 5 });
  });

  // JHL, 2026-12-14: six reads after 53 minutes hidden, each 6.5 s, 0.3-0.5 s before.
  it('names the connection opened again after a long pause', () => {
    const request: LoggedRequest = { address: '/api/classes', started: 0, ended: 6714 };
    const [timing] = joinTimings([request], [fetched('/api/classes', 0, { dns: 4800, connect: 900, tls: 500, server: 450, download: 60 })]).timings;
    expect(timing).toMatchObject({ dnsMs: 4800, connectMs: 900, tlsMs: 500, serverMs: 450, downloadMs: 60, afterMs: 4 });
    expect(total(timing!)).toBe(6714);
  });

  it('names the service worker when it had to start first', () => {
    const request: LoggedRequest = { address: '/api/subjects', started: 50, ended: 1450 };
    const [timing] = joinTimings([request], [fetched('/api/subjects', 50, { worker: 1000, server: 380, download: 20 })]).timings;
    expect(timing).toMatchObject({ workerMs: 1000, serverMs: 380, downloadMs: 20, queuedMs: 0 });
  });

  it('shows a read refused for an expired sign-in, the renewal, and the second attempt', () => {
    const request: LoggedRequest = { address: '/api/teachers', started: 0, ended: 1160 };
    const { timings, unlogged } = joinTimings(
      [request],
      [
        fetched('/api/teachers', 0, { server: 140, download: 20 }, 401),
        fetched('/api/auth/refresh', 160, { server: 520, download: 20 }),
        fetched('/api/teachers', 700, { server: 400, download: 50 }),
      ],
      [{ method: 'POST', path: '/auth/refresh' }],
      '/api',
    );
    expect(timings[0]).toMatchObject({ attempts: 2, beforeMs: 700, serverMs: 400, downloadMs: 50, afterMs: 10 });
    expect(unlogged).toHaveLength(1);
    expect(unlogged[0]).toMatchObject({ method: 'POST', path: '/auth/refresh', timing: { serverMs: 520, downloadMs: 20, attempts: 1 } });
  });

  it('never takes an answered fetch as a second attempt', () => {
    const request: LoggedRequest = { address: '/api/fees', started: 0, ended: 1000 };
    const [timing] = joinTimings([request], [
      fetched('/api/fees', 0, { server: 250, download: 50 }),
      fetched('/api/fees', 400, { server: 400, download: 100 }),
    ]).timings;
    expect(timing).toMatchObject({ attempts: 1, serverMs: 250, afterMs: 700 });
  });

  it('gives two reads of one address at once their own fetches', () => {
    const first: LoggedRequest = { address: '/api/students', started: 0, ended: 500 };
    const second: LoggedRequest = { address: '/api/students', started: 1, ended: 520 };
    const { timings } = joinTimings([first, second], [
      fetched('/api/students', 1, { server: 480, download: 29 }),
      fetched('/api/students', 0, { server: 450, download: 40 }),
    ]);
    expect(timings[0]).toMatchObject({ serverMs: 450, attempts: 1 });
    expect(timings[1]).toMatchObject({ serverMs: 480, attempts: 1 });
  });

  it('has no timing for a request still waiting, one the browser did not time, or one sent elsewhere', () => {
    const marks = [fetched('/api/grades', 0, { server: 100, download: 10 })];
    expect(joinTimings([{ address: '/api/grades', started: 0, ended: null }], marks).timings).toEqual([null]);
    expect(joinTimings([{ address: '/api/grades', started: 0, ended: 200 }], []).timings).toEqual([null]);
    expect(joinTimings([{ address: null, started: 0, ended: 200 }], marks).timings).toEqual([null]);
    expect(joinTimings([{ address: '/api/fees', started: 0, ended: 200 }], marks).timings).toEqual([null]);
  });

  it('never gives a negative step when the browser leaves marks at zero', () => {
    const bare: FetchMarks = {
      address: '/api/x', startTime: 100, workerStart: 0, fetchStart: 0, domainLookupStart: 0, domainLookupEnd: 0, connectStart: 0,
      secureConnectionStart: 0, connectEnd: 0, requestStart: 0, responseStart: 0, responseEnd: 400, responseStatus: 0,
    };
    const steps = fetchSteps(bare);
    expect(Object.values(steps).every((value) => value >= 0)).toBe(true);
    expect(Object.values(steps).reduce((sum, value) => sum + value, 0)).toBe(300);
  });

  it('compares an address whichever form it comes in', () => {
    expect(requestAddress('https://school.example/api/classes?year=2026')).toBe('/api/classes?year=2026');
    expect(requestAddress('/api/classes?year=2026')).toBe('/api/classes?year=2026');
  });

  it('puts the timing and the renewals in the report, without query values', async () => {
    watchRequestTiming({ apiBase: '/api', unlogged: [{ method: 'POST', path: '/auth/refresh' }] });
    await measureRequest({ method: 'GET', url: '/classes?year=2026', address: '/api/classes?year=2026' }, async () => {
      // The app calls fetch as it starts timing; the browser's marks follow.
      const start = performance.now();
      rememberFetch(fetched('/api/classes?year=2026', start, { server: 8, download: 1 }));
      rememberFetch(fetched('/api/auth/refresh', start + 1, { server: 3, download: 1 }));
      await new Promise((resolve) => setTimeout(resolve, 20));
      return null;
    }, () => true);
    const requests = recentRequests();
    const read = requests.findLast((entry) => entry.path === '/classes?year=');
    expect(read?.timing).toMatchObject({ serverMs: 8, downloadMs: 1, attempts: 1 });
    expect(requests.findLast((entry) => entry.path === '/auth/refresh')).toMatchObject({ method: 'POST', ms: 4, status: 200 });
    expect(requests.some((entry) => entry.path.includes('2026'))).toBe(false);
  });
});
