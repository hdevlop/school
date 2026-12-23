/**
 * The names files are shown under. Two of the same name in one folder could
 * not be told apart, so those, and only those, take what sets them apart.
 */
export function distinctNames(files: ReadonlyArray<{ title: string; distinction?: string }>): string[] {
  const seen = new Map<string, number>();
  for (const { title } of files) seen.set(title, (seen.get(title) ?? 0) + 1);
  return files.map(({ title, distinction }) => (seen.get(title)! > 1 && distinction ? `${title} (${distinction})` : title));
}
