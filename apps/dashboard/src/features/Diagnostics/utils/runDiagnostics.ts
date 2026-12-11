import { DIAGNOSTIC_LIMITS, type DiagnosticReport } from '@sms/contracts';
import { getConnectionQuality, recentRequests, withoutSampling } from '@/lib/connectionQuality';
import { recentErrors } from '@/lib/errorLog';
import { warmedPages } from '@/shared/PageWarmup/warmedPages';
import { downloadTestApi, getDiagnosticServerCheckApi, ordinaryReadApi, pingServerApi } from '@/services/diagnosticsApi';
import { diagnose, slowestRequest } from '../config/diagnosis';

export type DiagnosticStep = 'network' | 'server' | 'download' | 'device';

/** A test that does not answer in time counts as failed rather than holding the check up. */
const PING_TIMEOUT_MS = 10_000;
const READ_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 30_000;

type NetworkInformation = { type?: string; effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

/** Milliseconds `run` took, or null when it failed or ran out of time. */
async function timed(run: () => Promise<unknown>, timeoutMs: number): Promise<number | null> {
  const started = performance.now();
  try {
    await withTimeout(run(), timeoutMs);
    return Math.round(performance.now() - started);
  } catch {
    return null;
  }
}

/**
 * A fixed piece of work, the kind a page does with a long list: fill, sort,
 * serialise. Its time compares one device with another; the median of three
 * runs, so a moment of background work does not decide.
 */
export function cpuBenchmark(): number {
  const once = () => {
    const started = performance.now();
    const values = new Float64Array(200_000);
    let seed = 1;
    for (let i = 0; i < values.length; i++) { seed = (seed * 16_807) % 2_147_483_647; values[i] = seed; }
    values.sort();
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: i, name: `Row ${i}`, value: values[i * 10] }));
    JSON.parse(JSON.stringify(rows));
    return performance.now() - started;
  };
  const runs = [once(), once(), once()].sort((a, b) => a - b);
  return Math.round(runs[1]);
}

function networkInformation(): NetworkInformation | undefined {
  return (navigator as Navigator & { connection?: NetworkInformation }).connection;
}

function pageLoad(): DiagnosticReport['pageLoad'] {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if (!entry) return null;
  return {
    ttfbMs: Math.round(entry.responseStart),
    domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd),
    loadMs: Math.round(entry.loadEventEnd),
  };
}

async function storageUse(): Promise<DiagnosticReport['device']['storage']> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate?.quota) return null;
    const mb = (bytes = 0) => Math.round(bytes / 1024 / 1024);
    return { usedMb: mb(estimate.usage), quotaMb: mb(estimate.quota) };
  } catch {
    return null;
  }
}

function serviceWorkerState(): DiagnosticReport['app']['serviceWorker'] {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  return navigator.serviceWorker.controller ? 'active' : 'none';
}

function pushPermission(): DiagnosticReport['app']['push'] {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

function installed(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/**
 * Runs every test on this device, one after another, and builds the report.
 * Its own requests stay out of the connection banner's timing, so running the
 * check does not change what it is checking.
 */
export async function runDiagnostics({ onStep, viewingYear, language }: {
  onStep: (step: DiagnosticStep) => void;
  viewingYear: string | null;
  language: string;
}): Promise<DiagnosticReport> {
  return withoutSampling(async () => {
    onStep('network');
    const pingMs: (number | null)[] = [];
    for (let i = 0; i < DIAGNOSTIC_LIMITS.pings; i++) pingMs.push(await timed(pingServerApi, PING_TIMEOUT_MS));
    const reachable = pingMs.some((value) => value !== null);

    onStep('server');
    let serverDbMs: number | null = null;
    let readMs: number | null = null;
    if (reachable) {
      try { serverDbMs = (await withTimeout(getDiagnosticServerCheckApi(), READ_TIMEOUT_MS)).data.dbMs; } catch { serverDbMs = null; }
      readMs = await timed(ordinaryReadApi, READ_TIMEOUT_MS);
    }

    onStep('download');
    let downloadKbps: number | null = null;
    let downloadBytes = 0;
    if (reachable) {
      const started = performance.now();
      try {
        const bytes = await withTimeout(downloadTestApi(), DOWNLOAD_TIMEOUT_MS);
        downloadBytes = bytes.byteLength;
        // Bits per millisecond are kilobits per second.
        downloadKbps = Math.round((downloadBytes * 8) / Math.max(1, performance.now() - started));
      } catch {
        downloadKbps = null;
      }
    }

    onStep('device');
    // Let the progress text paint before the benchmark takes the main thread.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const cpuBenchmarkMs = cpuBenchmark();
    const connection = networkInformation();
    const memory = (navigator as { deviceMemory?: number }).deviceMemory;
    const online = navigator.onLine !== false;
    const requests = recentRequests().map((entry) => ({ ...entry }));
    const slowestRequestMs = slowestRequest(requests)?.ms ?? null;

    return {
      version: 1,
      createdAt: new Date().toISOString(),
      findings: diagnose({ online, pingMs, readMs, serverDbMs, downloadKbps, cpuBenchmarkMs, slowestRequestMs }),
      context: {
        page: window.location.pathname.slice(0, DIAGNOSTIC_LIMITS.text),
        viewingYear,
        language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        sessionSeconds: Math.round(performance.now() / 1000),
      },
      device: {
        userAgent: navigator.userAgent.slice(0, DIAGNOSTIC_LIMITS.text),
        platform: ((navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || null)?.slice(0, 100) ?? null,
        installed: installed(),
        screen: { width: window.screen.width, height: window.screen.height, pixelRatio: window.devicePixelRatio || 1 },
        memoryGb: typeof memory === 'number' ? memory : null,
        cpuCores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
        cpuBenchmarkMs,
        storage: await storageUse(),
      },
      network: {
        online,
        type: connection?.type ?? null,
        effectiveType: connection?.effectiveType ?? null,
        downlinkMbps: typeof connection?.downlink === 'number' ? connection.downlink : null,
        rttMs: typeof connection?.rtt === 'number' ? connection.rtt : null,
        saveData: typeof connection?.saveData === 'boolean' ? connection.saveData : null,
        quality: getConnectionQuality(),
      },
      tests: { pingMs, readMs, serverDbMs, downloadKbps, downloadBytes },
      pageLoad: pageLoad(),
      requests,
      errors: [...recentErrors()],
      app: {
        version: process.env.NEXT_PUBLIC_APP_VERSION?.slice(0, 100) || null,
        serviceWorker: serviceWorkerState(),
        push: pushPermission(),
        warmedPages: [...warmedPages()],
      },
    };
  });
}
