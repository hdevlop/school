import { createHash } from 'node:crypto';

/**
 * Papers read lately, so the same file read again costs nothing: a model
 * paper downloaded by several teachers, or one paper imported into a second
 * exam. Kept in the server's memory only, under a fingerprint of the whole
 * request the model would get (its instructions, the paper's language, the
 * file's bytes), so a changed prompt or file is read anew. The file itself is
 * never kept, and only someone who sends the very same file gets its reading.
 */
export class RecentReadings<T> {
  private readonly entries = new Map<string, { at: number; value: T }>();

  constructor(
    private readonly max: number,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (this.now() - entry.at > this.ttlMs) return undefined;
    // Read last, kept last: the oldest unread reading goes first.
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { at: this.now(), value });
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value as string);
  }
}

/** The fingerprint of a request to the model: equal only for the same model, instructions and paper. */
export const readingKey = (request: unknown) => createHash('sha256').update(JSON.stringify(request)).digest('hex');
