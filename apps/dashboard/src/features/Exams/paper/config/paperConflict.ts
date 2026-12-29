import type { ExamPaper, ExamPaperRevision, ExamPaperState } from '@sms/contracts';

/** A save made elsewhere since this page's own, and the sections that hold it. */
export type NewerCopy = { updatedAt: string; paper: ExamPaper; sections: string[] };

/** What the server holds in place of the save this page came from. No copy: the paper was taken away. */
export type PaperConflict = { state: ExamPaperState; copies: NewerCopy[] };

/**
 * What was saved since `seen`, the last first: this exam's, and each other
 * section's that holds a save of its own. Null when nothing was: the save was
 * refused for another reason. It only reads.
 */
export async function newerCopies(examId: string, seen: ExamPaperRevision, read: (id: string) => Promise<ExamPaperState>): Promise<PaperConflict | null> {
  const state = await read(examId);
  const known = new Set([seen.updatedAt, ...(seen.over ?? [])]);
  const others = new Map<string, string>();
  for (const { id, updatedAt } of state.saves) if (updatedAt && !known.has(updatedAt) && !others.has(updatedAt)) others.set(updatedAt, id);
  if (!others.size) return seen.updatedAt && !state.updatedAt ? { state, copies: [] } : null;
  const copies = await Promise.all([...others].sort(([one], [other]) => other.localeCompare(one)).map(async ([updatedAt, id]) => {
    const { draft } = updatedAt === state.updatedAt ? state : await read(id);
    const held = new Set(state.saves.filter((save) => save.updatedAt === updatedAt).map((save) => save.id));
    const sections = state.targets.filter((target) => held.has(target.id)).flatMap((target) => target.section?.name || []);
    return draft && { updatedAt, paper: draft, sections };
  }));
  return { state, copies: copies.filter((copy) => copy !== null) };
}

/** The revision that replaces everything a conflict showed, and nothing saved after it. */
export function revisionOver({ state }: PaperConflict): ExamPaperRevision {
  const saves = new Set(state.saves.flatMap((save) => (save.updatedAt && save.updatedAt !== state.updatedAt ? [save.updatedAt] : [])));
  return { updatedAt: state.updatedAt, ...(saves.size && { over: [...saves] }) };
}

/** A save's time: the server writes it in UTC without saying so. */
export const savedTime = (updatedAt: string) => new Date(/Z|[+-]\d\d:?\d\d$/.test(updatedAt) ? updatedAt : `${updatedAt.replace(' ', 'T')}Z`);

/** That time as a reader of `language` says it. */
export const versionTime = (savedAt: string, language: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(savedTime(savedAt));
