import { describe, expect, it } from 'bun:test';
import { DIAGNOSTIC_LIMITS, type DiagnosticReport } from '@sms/contracts';
import { diagnosticReportDto } from '../../src/modules/diagnostics/DiagnosticDto';

const report = (): DiagnosticReport => ({
  version: 1,
  createdAt: '2026-12-10T16:00:00.000Z',
  findings: ['network_slow'],
  context: { page: '/home', viewingYear: '2026-2027', language: 'fr', timeZone: 'Africa/Casablanca', sessionSeconds: 42 },
  device: {
    userAgent: 'Mozilla/5.0 (Linux; Android 13)', platform: 'Android', installed: true,
    screen: { width: 390, height: 844, pixelRatio: 3 }, memoryGb: 4, cpuCores: 8, cpuBenchmarkMs: 120,
    storage: { usedMb: 12, quotaMb: 2048 },
  },
  network: { online: true, type: 'wifi', effectiveType: '3g', downlinkMbps: 0.8, rttMs: 900, saveData: false, quality: 'slow' },
  tests: { pingMs: [900, null, 1100, 950, 1000], readMs: 2200, serverDbMs: 2.1, downloadKbps: 640, downloadBytes: 262144 },
  pageLoad: { ttfbMs: 800, domContentLoadedMs: 3000, loadMs: 4200 },
  requests: [{ at: 3.2, method: 'GET', path: '/students?classId=', ms: 2400, status: 200 }, { at: 9, method: 'GET', path: '/fees', ms: null, status: 'stalled' }],
  errors: [{ at: 5.1, message: 'TypeError: x is undefined', source: 'app.js:10' }],
  app: { version: null, serviceWorker: 'active', push: 'granted', warmedPages: ['/students'] },
});

describe('diagnostic report body', () => {
  it('accepts a report as the dashboard builds it', () => {
    expect(diagnosticReportDto.safeParse(report()).success).toBe(true);
  });

  it('keeps where a request\'s time went, and still accepts a report sent before it was recorded', () => {
    const timing = { beforeMs: 0, workerMs: 0, queuedMs: 1, dnsMs: 4800, connectMs: 900, tlsMs: 500, serverMs: 450, downloadMs: 60, afterMs: 3, attempts: 1 };
    const timed = { ...report(), requests: [{ at: 27878.8, method: 'GET', path: '/classes', ms: 6714, status: 200, timing }, { ...report().requests[1], timing: null }] };
    expect(diagnosticReportDto.parse(timed).requests[0].timing).toEqual(timing);
    expect(diagnosticReportDto.safeParse(report()).success).toBe(true);
    expect(diagnosticReportDto.safeParse({ ...timed, requests: [{ ...timed.requests[0], timing: { ...timing, attempts: 0 } }] }).success).toBe(false);
    expect(diagnosticReportDto.safeParse({ ...timed, requests: [{ ...timed.requests[0], timing: { ...timing, dnsMs: -1 } }] }).success).toBe(false);
  });

  it('drops keys it does not know, so nothing else is stored', () => {
    const parsed = diagnosticReportDto.parse({ ...report(), password: 'secret', device: { ...report().device, token: 'abc' } });
    expect('password' in parsed).toBe(false);
    expect('token' in parsed.device).toBe(false);
  });

  it('refuses a report past its limits or with an unknown finding', () => {
    const many = Array.from({ length: DIAGNOSTIC_LIMITS.requests + 1 }, (_, at) => ({ at, method: 'GET', path: '/x', ms: 1, status: 200 }));
    expect(diagnosticReportDto.safeParse({ ...report(), requests: many }).success).toBe(false);
    expect(diagnosticReportDto.safeParse({ ...report(), findings: ['hacked'] }).success).toBe(false);
    expect(diagnosticReportDto.safeParse({ ...report(), findings: [] }).success).toBe(false);
    expect(diagnosticReportDto.safeParse({ ...report(), context: { ...report().context, page: 'x'.repeat(DIAGNOSTIC_LIMITS.text + 1) } }).success).toBe(false);
  });
});
