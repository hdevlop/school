/**
 * Suggests which staff member each fingerprint-device ID belongs to, from
 * the name typed on the device. Names are written many ways in Latin letters
 * (Mouadeb / Mouaddeb, Khoumry / Khoumri), in any order and often cut short,
 * so words are compared by spelling distance, and a name that only partly
 * matches (the first name alone) is still suggested when one person fits it
 * clearly better than anyone else. Nothing is saved until the person checks it.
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

/**
 * One spelling for the common variants of a name in Latin letters: y as i,
 * ou and w as u (Saloua / Salwa), doubled letters once (Mouaddeb / Mouadeb).
 */
function canonical(word: string) {
  return word.replace(/y/gu, 'i').replace(/ou|w/gu, 'u').replace(/(.)\1+/gu, '$1');
}

function editDistance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/** How alike two words are, 0 to 1; a device word cut short counts as whole when `prefix`. */
export function wordSimilarity(device: string, person: string, prefix = false): number {
  const a = canonical(device);
  const b = canonical(person);
  if (a === b) return 1;
  if (prefix && a.length >= 3 && b.startsWith(a)) return 1;
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

/** A word this alike is the same name spelled another way. */
const SAME_WORD = 0.75;
/** The least score worth suggesting: half the device's name, say the first name alone. */
const MIN_SCORE = 0.45;
/** Words that join a name rather than name anyone. */
const PARTICLES = new Set(['el', 'al', 'ben', 'bin', 'bent', 'bint', 'ait', 'ou', 'oul', 'ould', 'abou', 'abu', 'de', 'la']);
/** How far the best person must lead the next one to be suggested. */
const MIN_LEAD = 0.1;

/**
 * How well a device name fits a staff name, 0 to 1: the share of the device's
 * words found among the person's (counted twice) and of the person's words the
 * device has, so "Sara" fits the staff member "Sara" better than "Sara Alaoui".
 */
export function matchScore(deviceWords: string[], personWords: string[]): number {
  // "El", "Ben", "Ait"… are written, joined or left out at will; the words
  // around them name the person.
  const named = (words: string[]) => (words.some((word) => !PARTICLES.has(word)) ? words.filter((word) => !PARTICLES.has(word)) : words);
  const device = named(deviceWords);
  const person = named(personWords);
  if (!device.length || !person.length) return 0;
  const left = [...person];
  let found = 0;
  for (const [index, word] of device.entries()) {
    const last = index === device.length - 1;
    let best = -1;
    let bestSimilarity = 0;
    for (const [at, candidate] of left.entries()) {
      const similarity = wordSimilarity(word, candidate, last);
      if (similarity > bestSimilarity) { best = at; bestSimilarity = similarity; }
    }
    if (best >= 0 && bestSimilarity >= SAME_WORD) {
      found += bestSimilarity;
      left.splice(best, 1);
    }
  }
  return (2 * (found / device.length) + found / person.length) / 3;
}

/** Device ID → staff ID, for unlinked device IDs whose name points at one unlinked staff member. */
export function suggestDeviceMatches(people: DeviceMatchPerson[], staff: DeviceMatchStaff[]): Map<string, string> {
  const linked = new Set(people.map((person) => person.staffId).filter(Boolean));
  const candidates = staff
    .filter((person) => !linked.has(person.id))
    .map((person) => ({ id: person.id, tokens: nameTokens(person.name) }))
    .filter((person) => person.tokens.length);

  const picks = new Map<string, { staffId: string; score: number }>();
  for (const person of people) {
    if (person.staffId) continue;
    const device = nameTokens(person.deviceName);
    if (!device.length) continue;
    let best = { id: '', score: 0 };
    let second = 0;
    for (const candidate of candidates) {
      const score = matchScore(device, candidate.tokens);
      if (score > best.score) { second = best.score; best = { id: candidate.id, score }; } else if (score > second) second = score;
    }
    if (best.score >= MIN_SCORE && best.score - second >= MIN_LEAD) picks.set(person.deviceUserId, { staffId: best.id, score: best.score });
  }

  // Two device IDs pointing at one person: the closer name keeps the
  // suggestion; when both fit as well (the same name entered twice), neither does.
  const bestFor = new Map<string, { deviceUserId: string; score: number; tied: boolean }>();
  for (const [deviceUserId, pick] of picks) {
    const held = bestFor.get(pick.staffId);
    if (!held || pick.score > held.score) bestFor.set(pick.staffId, { deviceUserId, score: pick.score, tied: false });
    else if (pick.score === held.score) held.tied = true;
  }
  const result = new Map<string, string>();
  for (const [staffId, held] of bestFor) if (!held.tied) result.set(held.deviceUserId, staffId);
  return result;
}
