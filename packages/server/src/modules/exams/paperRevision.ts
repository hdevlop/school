import type { ExamPaperRevision } from '@sms/contracts';

/** When each record's paper was last saved, as the database writes it; null: never, or its paper was taken away. */
export type PaperSaves = readonly { updatedAt: string | null }[];

/** A save about to be written: its time, whose it is, and since when they have been writing the paper. */
export type PaperSave = { at: string; by: string; since: string };

/**
 * Whether a save may take the place of what the records hold: each holds the
 * save the writer's page came from, one the writer saw and chose to replace,
 * or no paper at all. A paper taken away since is refused too, so it never
 * comes back by itself. No revision: a page opened before this check.
 */
export function paperRevisionFits(saves: PaperSaves, revision: ExamPaperRevision): boolean {
  const { updatedAt, over = [] } = revision;
  if (updatedAt === undefined) return true;
  const seen = new Set([updatedAt, ...over].filter((save) => save !== null));
  return saves.every((row) => row.updatedAt === null || seen.has(row.updatedAt))
    && (updatedAt === null || saves.some((row) => row.updatedAt === updatedAt));
}

/** The next save's time: always after the ones it replaces, so two saves never share a revision. */
export function nextPaperSave(saves: PaperSaves, now = Date.now()): string {
  // The column keeps UTC without saying so.
  const last = saves.map((row) => (row.updatedAt ? Date.parse(`${row.updatedAt.replace(' ', 'T')}Z`) : 0));
  return new Date(Math.max(now, ...last.map((time) => (Number.isFinite(time) ? Math.floor(time) + 1 : 0)))).toISOString();
}
