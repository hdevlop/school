import { describe, expect, test } from 'bun:test';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { newerCopies, revisionOver, savedTime } from '@/features/Exams/paper/config/paperConflict';

const ONE = '2026-12-29 10:00:00.123', TWO = '2026-12-29 10:05:00', THREE = '2026-12-29 11:00:00.5';
const blank = emptyPaper();
const titled = (title: string): ExamPaper => ({ ...blank, title });

/** The exams A, B, C of one Planning paper as the server answers for each: its own paper, and every section's save. */
const answers = (saves: Record<string, string | null>) => {
  const asked: string[] = [];
  const read = async (id: string) => {
    asked.push(id);
    return {
      draft: saves[id] ? titled(id) : null, updatedAt: saves[id],
      saves: Object.entries(saves).map(([each, updatedAt]) => ({ id: each, updatedAt })),
      targets: Object.keys(saves).map((each) => ({ id: each, section: { id: each, name: `CE1 ${each}` } })),
    } as ExamPaperState;
  };
  return { asked, read };
};
const found = async (saves: Record<string, string | null>, seen: Parameters<typeof newerCopies>[1]) => {
  const { asked, read } = answers(saves);
  return { asked, conflict: await newerCopies('A', seen, read) };
};

describe('what was saved elsewhere since a page’s own save', () => {
  test('is nothing when every section still holds it: the save was refused for another reason', async () => {
    expect((await found({ A: ONE, B: ONE, C: null }, { updatedAt: ONE })).conflict).toBeNull();
    expect((await found({ A: null }, { updatedAt: null })).conflict).toBeNull();
  });

  test('is this exam’s newer copy, with the sections that hold it, read once', async () => {
    const { asked, conflict } = await found({ A: TWO, B: TWO }, { updatedAt: ONE });
    expect(conflict?.copies).toEqual([{ updatedAt: TWO, paper: titled('A'), sections: ['CE1 A', 'CE1 B'] }]);
    expect(asked).toEqual(['A']);
    expect(revisionOver(conflict!)).toEqual({ updatedAt: TWO });
  });

  test('is each other section’s own copy, the last first, and all are replaced together', async () => {
    const { conflict } = await found({ A: ONE, B: TWO, C: THREE }, { updatedAt: ONE });
    expect(conflict?.copies.map((copy) => [copy.updatedAt, copy.paper.title, copy.sections])).toEqual([[THREE, 'C', ['CE1 C']], [TWO, 'B', ['CE1 B']]]);
    expect(revisionOver(conflict!)).toEqual({ updatedAt: ONE, over: [TWO, THREE] });
    // Replaced knowingly, they are no longer news.
    expect((await found({ A: ONE, B: TWO, C: THREE }, revisionOver(conflict!))).conflict).toBeNull();
  });

  test('is a paper taken away: no copy, and a save over none', async () => {
    const { conflict } = await found({ A: null, B: null }, { updatedAt: ONE });
    expect(conflict?.copies).toEqual([]);
    expect(revisionOver(conflict!)).toEqual({ updatedAt: null });
  });

  test('says its time in the reader’s own hours, from the server’s UTC', () => {
    expect(savedTime(ONE).toISOString()).toBe('2026-12-29T10:00:00.123Z');
    expect(savedTime('2026-12-29T10:00:00.123Z').toISOString()).toBe('2026-12-29T10:00:00.123Z');
  });
});
