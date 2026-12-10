import { describe, expect, it } from 'bun:test';
import { diagnose, DIAGNOSIS_THRESHOLDS, type DiagnosisInput } from '@/features/Diagnostics/config/diagnosis';
import { formatSpeed } from '@/features/Diagnostics/config/reportText';
import { requestPathForLog } from '@/lib/connectionQuality';

const healthy: DiagnosisInput = { online: true, pingMs: [40, 45, 50, 42, 48], readMs: 120, serverDbMs: 1.5, downloadKbps: 20_000, cpuBenchmarkMs: 60 };

describe('diagnosis', () => {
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

  it('writes speeds in the unit a person reads', () => {
    const t = (key: string, values?: Record<string, unknown>) => `${key}:${values?.value ?? ''}`;
    expect(formatSpeed(t, 640)).toBe('diagnostics.metrics.kbps:640');
    expect(formatSpeed(t, 12_500)).toBe('diagnostics.metrics.mbps:12.5');
    expect(formatSpeed(t, null)).toBe('diagnostics.metrics.failed:');
  });
});
