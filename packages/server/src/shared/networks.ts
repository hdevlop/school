/**
 * The networks fingerprint terminals may call /iclock from
 * (ATTENDANCE_DEVICE_NETWORKS): single addresses or CIDR ranges, IPv4 or
 * IPv6. A terminal's serial number travels in every request, so it is only an
 * identifier; the school's address is what a stranger cannot borrow.
 */
// BigInt() rather than literals: the dashboard compiles this below ES2020.
const N0 = BigInt(0);
const N8 = BigInt(8);
const N16 = BigInt(16);
const LOW_16_BITS = BigInt(0xffff);
const N32 = BigInt(32);
const LOW_32_BITS = BigInt(0xffffffff);
const N1 = BigInt(1);

export interface DeviceNetwork {
  readonly text: string;
  readonly version: 4 | 6;
  readonly base: bigint;
  readonly prefix: number;
}

function ipv4(text: string): bigint | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let value = N0;
  for (const part of parts) {
    if (!/^\d{1,3}$/u.test(part) || Number(part) > 255) return null;
    value = (value << N8) | BigInt(Number(part));
  }
  return value;
}

function ipv6(text: string): bigint | null {
  let source = text.toLowerCase();
  // An IPv4 tail ("::ffff:192.0.2.1") is two groups.
  const tail = source.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/u);
  if (tail) {
    const v4 = ipv4(tail[2]);
    if (v4 === null) return null;
    source = `${tail[1]}${(v4 >> N16).toString(16)}:${(v4 & LOW_16_BITS).toString(16)}`;
  }
  const halves = source.split('::');
  if (halves.length > 2) return null;
  const groups = (half: string) => (half ? half.split(':') : []);
  const head = groups(halves[0]);
  const rest = halves.length === 2 ? groups(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  let value = N0;
  for (const group of [...head, ...Array(missing).fill('0'), ...rest]) {
    if (!/^[0-9a-f]{1,4}$/u.test(group)) return null;
    value = (value << N16) | BigInt(parseInt(group, 16));
  }
  return value;
}

/** An address as a number, IPv4-mapped IPv6 read as the IPv4 address it carries. */
export function parseAddress(text: string): { version: 4 | 6; value: bigint } | null {
  const v4 = ipv4(text);
  if (v4 !== null) return { version: 4, value: v4 };
  const v6 = ipv6(text);
  if (v6 === null) return null;
  if (v6 >> N32 === LOW_16_BITS) return { version: 4, value: v6 & LOW_32_BITS };
  return { version: 6, value: v6 };
}

/** "192.0.2.10", "192.0.2.0/24" or "2001:db8::/48"; null when malformed. */
export function parseNetwork(text: string): DeviceNetwork | null {
  const [address, prefixText, extra] = text.trim().split('/');
  if (extra !== undefined || !address) return null;
  const parsed = parseAddress(address);
  if (!parsed) return null;
  const width = parsed.version === 4 ? 32 : 128;
  if (prefixText !== undefined && !/^\d{1,3}$/u.test(prefixText)) return null;
  const prefix = prefixText === undefined ? width : Number(prefixText);
  if (prefix > width) return null;
  const mask = prefix === 0 ? N0 : ((N1 << BigInt(prefix)) - N1) << BigInt(width - prefix);
  return { text: text.trim(), version: parsed.version, base: parsed.value & mask, prefix };
}

export function inNetworks(address: string, networks: readonly DeviceNetwork[]): boolean {
  const parsed = parseAddress(address);
  if (!parsed) return false;
  return networks.some((network) => {
    if (network.version !== parsed.version) return false;
    const width = network.version === 4 ? 32 : 128;
    const shift = BigInt(width - network.prefix);
    return (parsed.value >> shift) === (network.base >> shift);
  });
}
