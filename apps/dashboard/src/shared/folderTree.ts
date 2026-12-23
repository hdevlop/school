/**
 * Folders made from a list's own rows: each level names the folder a row
 * belongs to (its class). Nothing is stored, so a new record
 * is in its folder at once and an empty folder does not exist, unless its
 * level says it always does.
 */
export type FolderRef = { key: string; label: string };

export type FolderLevel<Row> = {
  /** The row's folder at this level; `null` when it lacks one, `undefined` when it is a file of the folder above. */
  of: (row: Row) => FolderRef | null | undefined;
  /** Folders shown even when empty, first and in this order. */
  always?: readonly FolderRef[];
  /** Orders this level's folders by name; alphabetical when left out. */
  compare?: (left: string, right: string) => number;
};

export type Folder = FolderRef & { count: number };

/** The folder of the rows a level has no value for; it comes last. */
export const NO_FOLDER = '__none__';

const folderOf = <Row>(level: FolderLevel<Row>, row: Row, unnamed: string): FolderRef | undefined => {
  const ref = level.of(row);
  return ref === null ? { key: NO_FOLDER, label: unnamed } : ref;
};

/**
 * What the folder at `path` holds: its sub-folders, or its files at the last
 * level. A path that no longer leads anywhere (a filter hides it, its last
 * record was deleted, another year is open) stops at its nearest folder, whose
 * trail is `trail`.
 */
export function openFolder<Row>(rows: readonly Row[], levels: readonly FolderLevel<Row>[], path: readonly string[], unnamed: string) {
  const trail: FolderRef[] = [];
  let inside = [...rows];
  for (const key of path.slice(0, levels.length)) {
    const level = levels[trail.length];
    const next = inside.filter((row) => folderOf(level, row, unnamed)?.key === key);
    const folder = level.always?.find((fixed) => fixed.key === key) ?? (next.length ? folderOf(level, next[0], unnamed) : undefined);
    if (!folder) break;
    trail.push(folder);
    inside = next;
  }

  const level = levels[trail.length];
  if (!level) return { trail, folders: [] as Folder[], files: inside, inside };

  const fixed = level.always ?? [];
  const folders = new Map<string, Folder>(fixed.map((ref) => [ref.key, { ...ref, count: 0 }]));
  const files: Row[] = [];
  for (const row of inside) {
    const ref = folderOf(level, row, unnamed);
    if (!ref) { files.push(row); continue; }
    const folder = folders.get(ref.key);
    if (folder) folder.count += 1;
    else folders.set(ref.key, { ...ref, count: 1 });
  }
  const place = ({ key }: Folder) => { const at = fixed.findIndex((ref) => ref.key === key); return at < 0 ? fixed.length : at; };
  const compare = level.compare ?? ((left: string, right: string) => left.localeCompare(right));
  return {
    trail,
    folders: [...folders.values()].sort((left, right) =>
      place(left) - place(right) || Number(left.key === NO_FOLDER) - Number(right.key === NO_FOLDER) || compare(left.label, right.label)),
    files,
    inside,
  };
}
