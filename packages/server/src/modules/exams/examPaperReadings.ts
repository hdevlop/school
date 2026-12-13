import { createHash } from 'node:crypto';

/**
 * Papers read lately, so the same file read again costs nothing: a model
 * paper downloaded by several teachers, or one paper imported into a second
 * exam. Kept in the server's memory only, under a fingerprint of the whole
 * request the model would get (its instructions, the paper's language, the
 * file's bytes), so a changed prompt or file is read anew. The file itself is
 * never kept, and only someone who sends the very same file gets its reading.
 *
 * A reading's age counts from when it was read, never from when it was last
 * answered, so `ttlMs` bounds how long it is kept. With `sweepEveryMs` a timer
 * also removes expired readings nobody asks for again; without one they would
 * stay until newer ones pushed them out or the server restarted.
 */
export class RecentReadings<T> {
  private readonly entries = new Map<string, { at: number; value: T }>();

  constructor(
    private readonly max: number,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
    sweepEveryMs?: number,
  ) {
    // unref: the sweep never keeps a process (a test, a script) alive.
    if (sweepEveryMs) setInterval(() => this.sweep(), sweepEveryMs).unref?.();
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (this.expired(entry.at)) return undefined;
    // Read last, kept last: the oldest unread reading goes first.
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    this.sweep();
    this.entries.delete(key);
    this.entries.set(key, { at: this.now(), value });
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value as string);
  }

  /** Removes every expired reading. A read moves an entry last without renewing it, so all are checked. */
  sweep(): void {
    for (const [key, entry] of this.entries) if (this.expired(entry.at)) this.entries.delete(key);
  }

  private expired(at: number): boolean {
    return this.now() - at > this.ttlMs;
  }
}

/** The fingerprint of a request to the model: equal only for the same model, instructions and paper. */
export const readingKey = (request: unknown) => createHash('sha256').update(JSON.stringify(request)).digest('hex');
