import { describe, expect, it } from 'bun:test';
import {
  classifyConnection, FAILURES_OFFLINE, getConnectionQuality, measureRequest, RECOVERED_READ_MS, SLOW_READ_MS, type ConnectionSignals,
} from '@/lib/connectionQuality';

const signals = (overrides: Partial<ConnectionSignals>): ConnectionSignals =>
  ({ online: true, durations: [], failuresInARow: 0, previous: 'good', ...overrides });

describe('connection quality', () => {
  it('is lost when the device is offline or reads keep failing before any answer', () => {
    expect(classifyConnection(signals({ online: false }))).toBe('offline');
    expect(classifyConnection(signals({ failuresInARow: FAILURES_OFFLINE }))).toBe('offline');
    expect(classifyConnection(signals({ failuresInARow: FAILURES_OFFLINE - 1 }))).toBe('good');
  });

  it('is slow when the browser says so, or when a typical read is slow', () => {
    expect(classifyConnection(signals({ effectiveType: '2g' }))).toBe('slow');
    expect(classifyConnection(signals({ effectiveType: '4g' }))).toBe('good');
    expect(classifyConnection(signals({ durations: [SLOW_READ_MS + 500, SLOW_READ_MS + 900, 200] }))).toBe('slow');
    // One slow list among quick ones is the server's, not the connection's.
    expect(classifyConnection(signals({ durations: [200, 9000, 300] }))).toBe('good');
  });

  it('waits for a few reads before deciding, and does not flicker back', () => {
    expect(classifyConnection(signals({ durations: [9000, 9000] }))).toBe('good');
    const between = RECOVERED_READ_MS + 200;
    expect(classifyConnection(signals({ durations: [between, between, between], previous: 'slow' }))).toBe('slow');
    expect(classifyConnection(signals({ durations: [between, between, between], previous: 'good' }))).toBe('good');
    expect(classifyConnection(signals({ durations: [300, 300, 300], previous: 'slow' }))).toBe('good');
  });

  it('counts a request that never reached the server, and one answer clears it', async () => {
    const lost = () => Promise.reject(new TypeError('Failed to fetch'));
    const refused = Object.assign(new Error('Forbidden'), { name: 'AuthError', status: 403 });
    const reached = (error: unknown) => (error as { status?: number }).status !== undefined;
    for (let i = 0; i < FAILURES_OFFLINE; i++) await measureRequest({ method: 'GET', url: '/students' }, lost, reached).catch(() => undefined);
    expect(getConnectionQuality()).toBe('offline');
    // A refusal is still an answer: the connection works.
    await measureRequest({ method: 'GET', url: '/students' }, () => Promise.reject(refused), reached).catch(() => undefined);
    expect(getConnectionQuality()).toBe('good');
  });
});
