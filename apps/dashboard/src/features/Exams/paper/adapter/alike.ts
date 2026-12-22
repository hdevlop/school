/**
 * Whether two documents, papers or parts of them say the same: whatever the
 * order of their fields, one left out being the same as one not set. What is
 * the same object is not looked into, so a paper with only a word changed is
 * compared at once, its pictures included.
 */
export function alike(one: unknown, other: unknown): boolean {
  if (one === other) return true;
  if (typeof one !== 'object' || typeof other !== 'object' || !one || !other || Array.isArray(one) !== Array.isArray(other)) return false;
  if (Array.isArray(one)) return one.length === (other as unknown[]).length && one.every((item, index) => alike(item, (other as unknown[])[index]));
  const [first, second] = [one as Record<string, unknown>, other as Record<string, unknown>];
  return Object.keys(first).every((key) => alike(first[key], second[key])) && Object.keys(second).every((key) => key in first || second[key] === undefined);
}
