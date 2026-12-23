/**
 * Folders made from a list's own rows: each level names the folder a row
 * belongs to (its class). Nothing is stored, so a new record
 * is in its folder at once and an empty folder does not exist.
 */
export type FolderRef = { key: string; label: string };

export type FolderLevel<Row> = {
  /** The row's folder at this level; `null` when the row has none. */
  of: (row: Row) => FolderRef | null;
  /** Orders this level's folders by name; alphabetical when left out. */
  compare?: (left: string, right: string) => number;
};

export type Folder = FolderRef & { count: number };

/** The folder of the rows a level has no value for; it comes last. */
export const NO_FOLDER = '__none__';

const folderOf = <Row>(level: FolderLevel<Row>, row: Row, unnamed: string): FolderRef =>
  level.of(row) ?? { key: NO_FOLDER, label: unnamed };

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
    const next = inside.filter((row) => folderOf(level, row, unnamed).key === key);
    if (!next.length) break;
    trail.push(folderOf(level, next[0], unnamed));
    inside = next;
  }

  const level = levels[trail.length];
  if (!level) return { trail, folders: [] as Folder[], files: inside, inside };

  const folders = new Map<string, Folder>();
  for (const row of inside) {
    const ref = folderOf(level, row, unnamed);
    const folder = folders.get(ref.key);
    if (folder) folder.count += 1;
    else folders.set(ref.key, { ...ref, count: 1 });
  }
  const compare = level.compare ?? ((left: string, right: string) => left.localeCompare(right));
  return {
    trail,
    folders: [...folders.values()].sort((left, right) =>
      Number(left.key === NO_FOLDER) - Number(right.key === NO_FOLDER) || compare(left.label, right.label)),
    files: [] as Row[],
    inside,
  };
}
