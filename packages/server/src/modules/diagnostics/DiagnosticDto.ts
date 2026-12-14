import { z } from 'zod';
import {
  CONNECTION_QUALITY_VALUES, DIAGNOSTIC_FINDING_VALUES, DIAGNOSTIC_LIMITS, DIAGNOSTIC_TIMING_STEPS, type DiagnosticTimingStep,
} from '@sms/contracts';

// What a device may send. Unknown keys are dropped, every list and text is
// capped, so a report cannot grow past a few tens of kilobytes.
const text = z.string().max(DIAGNOSTIC_LIMITS.text);
const shortText = z.string().max(100);
const ms = z.number().finite().min(0).max(600_000);
const seconds = z.number().finite().min(0).max(100_000_000);

const requestTiming = z.object({
  ...Object.fromEntries(DIAGNOSTIC_TIMING_STEPS.map((step) => [step, ms])) as Record<DiagnosticTimingStep, typeof ms>,
  attempts: z.number().int().min(1).max(10),
});

export const diagnosticReportDto = z.object({
  version: z.literal(1),
  createdAt: z.string().max(40),
  findings: z.array(z.enum(DIAGNOSTIC_FINDING_VALUES)).min(1).max(DIAGNOSTIC_FINDING_VALUES.length),
  context: z.object({
    page: text,
    viewingYear: z.string().max(20).nullable(),
    language: z.string().max(20),
    timeZone: z.string().max(64),
    sessionSeconds: seconds,
  }),
  device: z.object({
    userAgent: text,
    platform: shortText.nullable(),
    installed: z.boolean(),
    screen: z.object({ width: z.number().min(0).max(100_000), height: z.number().min(0).max(100_000), pixelRatio: z.number().min(0).max(20) }),
    memoryGb: z.number().min(0).max(4096).nullable(),
    cpuCores: z.number().int().min(0).max(4096).nullable(),
    cpuBenchmarkMs: ms,
    storage: z.object({ usedMb: z.number().min(0), quotaMb: z.number().min(0) }).nullable(),
  }),
  network: z.object({
    online: z.boolean(),
    type: z.string().max(30).nullable(),
    effectiveType: z.string().max(30).nullable(),
    downlinkMbps: z.number().min(0).max(100_000).nullable(),
    rttMs: ms.nullable(),
    saveData: z.boolean().nullable(),
    quality: z.enum(CONNECTION_QUALITY_VALUES),
  }),
  tests: z.object({
    pingMs: z.array(ms.nullable()).max(DIAGNOSTIC_LIMITS.pings),
    readMs: ms.nullable(),
    serverDbMs: ms.nullable(),
    downloadKbps: z.number().min(0).max(100_000_000).nullable(),
    downloadBytes: z.number().int().min(0).max(100_000_000),
  }),
  pageLoad: z.object({ ttfbMs: ms, domContentLoadedMs: ms, loadMs: ms }).nullable(),
  requests: z.array(z.object({
    at: seconds,
    method: z.string().max(10),
    path: text,
    ms: ms.nullable(),
    status: z.union([z.number().int().min(0).max(999), z.enum(['failed', 'stalled'])]),
    timing: requestTiming.nullable().optional(),
  })).max(DIAGNOSTIC_LIMITS.requests),
  errors: z.array(z.object({ at: seconds, message: text, source: text.nullable() })).max(DIAGNOSTIC_LIMITS.errors),
  app: z.object({
    version: shortText.nullable(),
    serviceWorker: z.enum(['active', 'none', 'unsupported']),
    push: z.enum(['granted', 'denied', 'default', 'unsupported']),
    warmedPages: z.array(shortText).max(DIAGNOSTIC_LIMITS.warmedPages),
  }),
});
export type DiagnosticReportDto = z.infer<typeof diagnosticReportDto>;

export const diagnosticIdParam = z.object({ id: z.string().min(1).max(100) });
