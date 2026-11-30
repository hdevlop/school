/**
 * Suggests which staff member each fingerprint-device ID belongs to, from
 * the name typed on the device. A suggestion is only offered when it points
 * at one person: two staff members the name could be, or two device IDs that
 * point at the same person (the same first name entered twice), suggest
 * nothing. The person still checks each one before it is saved.
 */

export type DeviceMatchPerson = { deviceUserId: string; deviceName: string | null; staffId: string | null };
export type DeviceMatchStaff = { id: string; name: string | null };

/** Lower case, accents dropped, split on anything that is not a letter or digit. */
export function nameTokens(name: string | null | undefined): string[] {
  return (name ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const EXACT = 2;
const CONTAINED = 1;

/**
 * How well a device name fits a staff name: 2 when they are the same words
 * (in any order, or written together: "EL AMRANI" / "Elamrani"), 1 when every
 * device word is one of the staff member's words, the last one possibly cut
 * short (the device keeps short names), 0 otherwise.
 */
export function matchStrength(device: string[], person: string[]): number {
  if (!device.length || !person.length) return 0;
  const sorted = (tokens: string[]) => [...tokens].sort().join(' ');
  if (sorted(device) === sorted(person) || device.join('') === person.join('')) return EXACT;

  const left = [...person];
  for (const [index, token] of device.entries()) {
    const last = index === device.length - 1;
    let at = left.indexOf(token);
    if (at < 0 && last && token.length >= 3) at = left.findIndex((word) => word.startsWith(token));
    if (at < 0) return 0;
    left.splice(at, 1);
  }
  return CONTAINED;
}

/** Device ID → staff ID, for unlinked device IDs whose name points at one unlinked staff member. */
export function suggestDeviceMatches(people: DeviceMatchPerson[], staff: DeviceMatchStaff[]): Map<string, string> {
  const linked = new Set(people.map((person) => person.staffId).filter(Boolean));
  const candidates = staff
    .filter((person) => !linked.has(person.id))
    .map((person) => ({ id: person.id, tokens: nameTokens(person.name) }))
    .filter((person) => person.tokens.length);

  const picks = new Map<string, string>();
  for (const person of people) {
    if (person.staffId) continue;
    const device = nameTokens(person.deviceName);
    if (!device.length) continue;
    let best = 0;
    let found: string[] = [];
    for (const candidate of candidates) {
      const strength = matchStrength(device, candidate.tokens);
      if (strength > best) { best = strength; found = [candidate.id]; } else if (strength && strength === best) found.push(candidate.id);
    }
    if (found.length === 1) picks.set(person.deviceUserId, found[0]);
  }

  const claims = new Map<string, number>();
  for (const staffId of picks.values()) claims.set(staffId, (claims.get(staffId) ?? 0) + 1);
  for (const [deviceUserId, staffId] of picks) if (claims.get(staffId)! > 1) picks.delete(deviceUserId);
  return picks;
}
