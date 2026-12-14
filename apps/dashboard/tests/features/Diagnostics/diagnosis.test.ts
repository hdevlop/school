import { describe, expect, it } from 'bun:test';
import { diagnose, DIAGNOSIS_THRESHOLDS, slowestRequest, type DiagnosisInput } from '@/features/Diagnostics/config/diagnosis';
import { formatSpeed, longestStep, timingText } from '@/features/Diagnostics/config/reportText';
import { requestPathForLog } from '@/lib/connectionQuality';

const healthy: DiagnosisInput = { online: true, pingMs: [40, 45, 50, 42, 48], readMs: 120, serverDbMs: 1.5, downloadKbps: 20_000, cpuBenchmarkMs: 60 };

describe('diagnosis', () => {
  // JHL, 2026-12-11: pings at 113 ms, but two competency reads had taken 24 s.
  it('blames the server for a page request that waited long while the ping is quick', () => {
    expect(diagnose({ ...healthy, slowestRequestMs: 23_802 })).toEqual(['server_slow']);
    expect(diagnose({ ...healthy, slowestRequestMs: DIAGNOSIS_THRESHOLDS.slowRequestMs })).toEqual(['good']);
    // On a slow network the long request is the network's.
    expect(diagnose({ ...healthy, downloadKbps: 200, slowestRequestMs: 23_802 })).toEqual(['network_slow']);
  });

  it('picks the slowest answered page request, never a measuring one or a failure', () => {
    const entry = (path: string, ms: number | null, status: number | 'failed' | 'stalled' = 200) => ({ at: 1, method: 'GET', path, ms, status });
    expect(slowestRequest([
      entry('/students', 1300),
      entry('/competencies/evaluations?teacherAssignmentId=', 23_802),
      entry('/health/ping', 40_000),
      entry('/diagnostics/server', 40_000),
      entry('/grades', 50_000, 500),
      entry('/fees', null, 'stalled'),
    ])?.path).toBe('/competencies/evaluations?teacherAssignmentId=');
    expect(slowestRequest([])).toBeNull();
  });

  it('finds nothing on a healthy device', () => {
    expect(diagnose(healthy)).toEqual(['good']);
  });

  it('says the server cannot be reached when no ping answered, whatever else', () => {
    expect(diagnose({ ...healthy, pingMs: [null, null, null] })).toEqual(['offline']);
    expect(diagnose({ ...healthy, online: false })).toEqual(['offline']);
  });

  it('blames the network for slow pings or a slow download', () => {
    expect(diagnose({ ...healthy, pingMs: [1200, 900, 1500], readMs: 1600 })).toEqual(['network_slow']);
    expect(diagnose({ ...healthy, downloadKbps: DIAGNOSIS_THRESHOLDS.downloadSlowKbps - 1 })).toEqual(['network_slow']);
    // One lost ping among quick ones is not a slow network.
    expect(diagnose({ ...healthy, pingMs: [40, null, 50] })).toEqual(['good']);
  });

  it('blames the server when reads take long beyond the ping, or the database is slow', () => {
    expect(diagnose({ ...healthy, readMs: 50 + DIAGNOSIS_THRESHOLDS.serverExtraMs + 100 })).toEqual(['server_slow']);
    expect(diagnose({ ...healthy, serverDbMs: DIAGNOSIS_THRESHOLDS.dbSlowMs + 1 })).toEqual(['server_slow']);
  });

  it('blames the device for a slow benchmark, and lists every cause that applies', () => {
    expect(diagnose({ ...healthy, cpuBenchmarkMs: DIAGNOSIS_THRESHOLDS.cpuSlowMs + 1 })).toEqual(['device_slow']);
    expect(diagnose({ ...healthy, pingMs: [2000, 2000, 2000], readMs: 6000, cpuBenchmarkMs: 900 })).toEqual(['network_slow', 'server_slow', 'device_slow']);
  });
});

describe('diagnostic report text', () => {
  it('keeps query keys but never their values in the request log', () => {
    expect(requestPathForLog('/students?search=Amina%20Benali&classId=YtE')).toBe('/students?search=&classId=');
    expect(requestPathForLog('/fees')).toBe('/fees');
  });

  it('says where a request\'s time went, longest step first named', () => {
    const t = (key: string, values?: Record<string, unknown>) => (values ? `${key.split('.').pop()}:${values.value}` : key.split('.').pop()!);
    const timing = { beforeMs: 0, workerMs: 2, queuedMs: 0, dnsMs: 4800, connectMs: 900, tlsMs: 500, serverMs: 450, downloadMs: 60, afterMs: 4, attempts: 2 };
    expect(longestStep(timing)).toBe('dnsMs');
    // Steps under SHOWN_STEP_MS are left out; a second attempt is said.
    expect(timingText(t, timing)).toBe('dns ms:4800 · connect ms:900 · tls ms:500 · server ms:450 · download ms:60 · attempts:2');
  });

  it('writes speeds in the unit a person reads', () => {
    const t = (key: string, values?: Record<string, unknown>) => `${key}:${values?.value ?? ''}`;
    expect(formatSpeed(t, 640)).toBe('diagnostics.metrics.kbps:640');
    expect(formatSpeed(t, 12_500)).toBe('diagnostics.metrics.mbps:12.5');
    expect(formatSpeed(t, null)).toBe('diagnostics.metrics.failed:');
  });
});
