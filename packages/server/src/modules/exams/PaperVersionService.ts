import type { ExamPaper, ExamPaperReplacement, ExamPaperVersionReason } from '@sms/contracts';
import { Service } from '../../najm';
import { PaperVersionRepository, type PaperHolders } from './PaperVersionRepository';
import { beginsSitting, hasPaperContent, packPaper, paperTime, SAVE_AGAIN_MS, unpackPaper, type PaperSitting } from './paperVersions';

/** A record's paper as it stands before a save. */
export type HeldPaper = PaperSitting & { id: string; paper: ExamPaper | null };
/** The one published of it, which the staff print. */
export type HeldPublication = { id: string; publishedPaper: ExamPaper | null; paperPublishedAt: string | null; paperUpdatedAt: string | null; paperSavedBy: string | null };
/** The papers held, each with the records that hold it: sections written apart hold different ones. */
function copiesOf<Row extends HeldPaper>(held: readonly Row[]) {
  const copies = new Map<string, Row[]>();
  for (const row of held) if (row.paper && row.paperUpdatedAt) copies.set(row.paperUpdatedAt, [...(copies.get(row.paperUpdatedAt) ?? []), row]);
  return [...copies].map(([savedAt, rows]) => ({ savedAt, ids: rows.map((row) => row.id), paper: rows[0].paper!, row: rows[0] }));
}
type Copy = { paper: ExamPaper; savedAt: string; authorId: string | null; reason: ExamPaperVersionReason; published?: boolean };

/**
 * A paper's history: which of its copies are kept, and how one is read back.
 * An autosave keeps nothing by itself. What is kept is how the paper stood
 * before each sitting, before a change of the whole of it, when its writer
 * saves it by hand, and when it is published. Called inside the save's own
 * transaction: a copy is kept with the save that replaces it, or neither is.
 */
@Service()
export class PaperVersionService {
  constructor(private paperVersionRepository: PaperVersionRepository) {}

  /**
   * Keeps what a save is about to replace, when it is worth going back to,
   * and answers since when the writer is at it. Sections that hold different
   * papers are about to hold one: each of theirs is kept.
   */
  async beforeSave(owner: PaperHolders['owner'], held: readonly HeldPaper[], writer: string, before?: ExamPaperReplacement, now = Date.now()): Promise<string> {
    const copies = copiesOf(held);
    let since: string | null = null;
    for (const { row, ids, paper, savedAt } of copies) {
      const reason = before ?? (copies.length > 1 ? 'replace' : beginsSitting(row, writer, now) ? 'sitting' : null);
      if (reason) await this.keep({ owner, ids }, { paper, savedAt, authorId: row.paperSavedBy, reason }, now);
      else since = row.paperSittingAt;
    }
    return since ?? new Date(now).toISOString();
  }

  /** Its writer saved it by hand: it is kept as it stands. */
  async keepSaved(owner: PaperHolders['owner'], held: readonly HeldPaper[]) {
    for (const { row, ids, paper, savedAt } of copiesOf(held)) await this.keep({ owner, ids }, { paper, savedAt, authorId: row.paperSavedBy, reason: 'save' });
  }

  /**
   * What publishing again is about to replace. One published since versions are
   * kept is among them already; one from before is only in its record, and
   * nothing else would hold it once replaced. Who published it is known when
   * nothing was saved since.
   */
  async keepPublished(owner: PaperHolders['owner'], held: readonly HeldPublication[]) {
    const copies = new Map<string, { paper: ExamPaper; savedAt: string; authorId: string | null; ids: string[] }>();
    for (const { id, publishedPaper: paper, paperPublishedAt, paperUpdatedAt, paperSavedBy } of held) {
      if (!paper || !hasPaperContent(paper)) continue;
      const savedAt = paperPublishedAt ?? paperUpdatedAt ?? new Date().toISOString();
      const { digest } = packPaper(paper);
      const copy = copies.get(digest) ?? { paper, savedAt, authorId: paperUpdatedAt === savedAt ? paperSavedBy : null, ids: [] };
      copies.set(digest, { ...copy, ids: [...copy.ids, id] });
    }
    for (const [digest, { paper, savedAt, authorId, ids }] of copies) {
      const kept = new Map<string | null, { id: string; published: boolean }>();
      for (const row of await this.paperVersionRepository.holding({ owner, ids }, digest)) if (!kept.has(row.recordId)) kept.set(row.recordId, row);
      const unmarked = new Set([...kept.values()].filter((row) => !row.published).map((row) => row.id));
      for (const id of unmarked) await this.paperVersionRepository.markPublished(id);
      const missing = ids.filter((id) => !kept.has(id));
      if (missing.length) await this.paperVersionRepository.insert({ owner, ids: missing }, { ...packPaper(paper), savedAt, authorId, reason: 'publish', published: true });
    }
  }

  /** Keeps a copy of a paper; the same one as the last is not kept again. */
  async keep(holders: PaperHolders, { paper, published = false, ...copy }: Copy, now = Date.now()) {
    if (!holders.ids.length || !hasPaperContent(paper)) return;
    const packed = packPaper(paper);
    const newest = await this.paperVersionRepository.newest(holders);
    const last = newest.length === holders.ids.length && newest.every((row) => row.id === newest[0].id) ? newest[0] : null;
    if (last?.digest === packed.digest) {
      if (published && !last.published) await this.paperVersionRepository.markPublished(last.id);
      return;
    }
    if (last && copy.reason === 'save' && last.reason === 'save' && last.authorId === copy.authorId && now - paperTime(last.keptAt) < SAVE_AGAIN_MS) {
      await this.paperVersionRepository.release(holders, last.id);
    }
    await this.paperVersionRepository.insert(holders, { ...copy, ...packed, published });
    await this.paperVersionRepository.trim(holders);
  }

  list(holders: PaperHolders) { return this.paperVersionRepository.list(holders); }

  /** The paper one of their versions holds, or null. */
  async read(holders: PaperHolders, versionId: string): Promise<ExamPaper | null> {
    const found = await this.paperVersionRepository.read(holders, versionId);
    return found && unpackPaper(found.document, found.pictures);
  }

  /** The paper is taken away, its history with it. */
  forget(holders: PaperHolders) { return this.paperVersionRepository.releaseAll(holders); }
}
