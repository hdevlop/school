import 'reflect-metadata';
import { afterEach, describe, expect, it } from 'bun:test';
import { checkServerEnv } from '../../src/env';
import { inNetworks, parseNetwork } from '../../src/shared/networks';
import { AttendanceDeviceValidator } from '../../src/modules/attendanceDevices/AttendanceDeviceValidator';

const networks = (...items: string[]) => items.map((item) => parseNetwork(item)!);
const saved = { networks: process.env.ATTENDANCE_DEVICE_NETWORKS, hops: process.env.SCHOOL_TRUSTED_PROXY_HOPS };
afterEach(() => {
  for (const [name, value] of [['ATTENDANCE_DEVICE_NETWORKS', saved.networks], ['SCHOOL_TRUSTED_PROXY_HOPS', saved.hops]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

describe('terminal networks', () => {
  it('matches single addresses and ranges, IPv4 and IPv6', () => {
    const school = networks('203.0.113.7', '198.51.100.0/24', '2001:db8:aa::/48');
    expect(inNetworks('203.0.113.7', school)).toBe(true);
    expect(inNetworks('203.0.113.8', school)).toBe(false);
    expect(inNetworks('198.51.100.200', school)).toBe(true);
    expect(inNetworks('198.51.101.1', school)).toBe(false);
    expect(inNetworks('2001:db8:aa:1::5', school)).toBe(true);
    expect(inNetworks('2001:db8:ab::5', school)).toBe(false);
    // An IPv4 address seen as IPv4-mapped IPv6 is still that address.
    expect(inNetworks('::ffff:203.0.113.7', school)).toBe(true);
    expect(inNetworks('unresolved', school)).toBe(false);
    expect(inNetworks('0.0.0.1', networks('0.0.0.0/0'))).toBe(true);
  });

  it('refuses a malformed address or range by name', () => {
    for (const bad of ['203.0.113', '203.0.113.256', '203.0.113.0/33', '2001:db8::/129', '2001:db8:::1', 'school', '10.0.0.0/8/1']) {
      expect(parseNetwork(bad), bad).toBeNull();
    }
    process.env.ATTENDANCE_DEVICE_NETWORKS = '203.0.113.7, 10.0.0.0/33';
    expect(checkServerEnv().join('\n')).toContain("ATTENDANCE_DEVICE_NETWORKS holds a malformed address or range: '10.0.0.0/33'");
  });
});

describe('a terminal outside the school network', () => {
  const validator = new AttendanceDeviceValidator({} as never);
  (validator as unknown as { t: (key: string) => string }).t = (key) => key;

  it('is answered from anywhere while no network is set', () => {
    delete process.env.ATTENDANCE_DEVICE_NETWORKS;
    expect(() => validator.ensureDeviceNetwork(undefined)).not.toThrow();
    expect(() => validator.ensureDeviceNetwork('192.0.2.50')).not.toThrow();
  });

  it('is refused once networks are set, by the address behind the trusted proxy', () => {
    process.env.ATTENDANCE_DEVICE_NETWORKS = '203.0.113.7';
    process.env.SCHOOL_TRUSTED_PROXY_HOPS = '1';
    expect(() => validator.ensureDeviceNetwork('203.0.113.7')).not.toThrow();
    // The last hop is the proxy's view; an address the client wrote before it is not trusted.
    expect(() => validator.ensureDeviceNetwork('203.0.113.7, 192.0.2.50')).toThrow();
    expect(() => validator.ensureDeviceNetwork('192.0.2.50')).toThrow();
    // No forwarded address behind a declared proxy: unresolved, so refused.
    expect(() => validator.ensureDeviceNetwork(undefined)).toThrow();
  });
});
