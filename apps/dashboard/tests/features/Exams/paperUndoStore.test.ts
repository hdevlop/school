import { describe, expect, test } from 'bun:test';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { dropAside, keepAside, readAside, readUndoSteps, UNDO_KEEP_DAYS, writeUndoSteps } from '@/features/Exams/paper/config/paperUndoStore';

/** A browser storage in memory; `room` limits what one item may hold. */
function memoryStorage(room = Infinity) {
  const items = new Map<string, string>();
  return {
    items,
    get length() { return items.size; },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > room) throw new DOMException('full', 'QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key: string) => { items.delete(key); },
    clear: () => items.clear(),
  };
}

const step = (title: string) => {
  const paper = emptyPaper();
  return { ...paper, parts: [createPart(title, 0, [createQuestion('short_answer')])] };
};

describe('undo steps kept across a reload', () => {
  test('come back when the paper is still the save they lead to', () => {
    const storage = memoryStorage();
    writeUndoSteps(storage, 'exam1', '2026-12-08 12:28:34.585', [step('A'), step('B')]);
    const steps = readUndoSteps(storage, 'exam1', '2026-12-08 12:28:34.585');
    expect(steps.map((paper) => paper.parts[0].title)).toEqual(['A', 'B']);
  });

  test('are dropped when the paper was saved since, elsewhere', () => {
    const storage = memoryStorage();
    writeUndoSteps(storage, 'exam1', '2026-12-08 12:28:34.585', [step('A')]);
    expect(readUndoSteps(storage, 'exam1', '2026-12-08 13:00:00.000')).toEqual([]);
    expect(storage.items.size).toBe(0);
  });

  test('belong to one exam', () => {
    const storage = memoryStorage();
    writeUndoSteps(storage, 'exam1', 'v1', [step('A')]);
    expect(readUndoSteps(storage, 'exam2', 'v1')).toEqual([]);
  });

  test('an emptied history removes what was kept', () => {
    const storage = memoryStorage();
    writeUndoSteps(storage, 'exam1', 'v1', [step('A')]);
    writeUndoSteps(storage, 'exam1', 'v2', []);
    expect(storage.items.size).toBe(0);
  });

  test('out of room, the oldest steps go first', () => {
    const one = JSON.stringify(step('A')).length;
    const storage = memoryStorage(one * 2 + 200);
    writeUndoSteps(storage, 'exam1', 'v1', [step('1'), step('2'), step('3'), step('4')]);
    expect(readUndoSteps(storage, 'exam1', 'v1').map((paper) => paper.parts[0].title)).toEqual(['3', '4']);
  });

  test(`steps left more than ${UNDO_KEEP_DAYS} days are dropped`, () => {
    const storage = memoryStorage();
    const now = Date.UTC(2026, 11, 8);
    writeUndoSteps(storage, 'old', 'v1', [step('A')], now - (UNDO_KEEP_DAYS + 1) * 86_400_000);
    writeUndoSteps(storage, 'recent', 'v1', [step('B')], now - 86_400_000);
    expect(readUndoSteps(storage, 'recent', 'v1', now)).toHaveLength(1);
    expect([...storage.items.keys()]).toEqual(['sms.examPaper.undo.recent']);
  });

  test('unreadable storage is left alone', () => {
    const storage = memoryStorage();
    storage.items.set('sms.examPaper.undo.exam1', '{not json');
    expect(readUndoSteps(storage, 'exam1', 'v1')).toEqual([]);
  });
});

describe('a draft put aside when its page closes on a conflict', () => {
  const DAY = 24 * 60 * 60 * 1000;

  test('comes back to the account and the exam it is kept for, until dropped', () => {
    const storage = memoryStorage();
    keepAside(storage, 'one:exam1', step('Mien'));
    expect(readAside(storage, 'one:exam1')?.parts[0].title).toBe('Mien');
    expect(readAside(storage, 'two:exam1')).toBeNull();
    expect(readAside(storage, 'one:exam2')).toBeNull();
    // The undo steps of the paper saved since leave it alone.
    writeUndoSteps(storage, 'exam1', 'later', [step('A')]);
    expect(readUndoSteps(storage, 'exam1', 'other')).toEqual([]);
    expect(readAside(storage, 'one:exam1')).not.toBeNull();
    dropAside(storage, 'one:exam1');
    expect(readAside(storage, 'one:exam1')).toBeNull();
  });

  test('is dropped once old or unreadable, and a full storage breaks nothing', () => {
    const storage = memoryStorage();
    keepAside(storage, 'k', step('Mien'), 0);
    expect(readAside(storage, 'k', UNDO_KEEP_DAYS * DAY + 1)).toBeNull();
    expect(storage.items.size).toBe(0);
    storage.setItem('sms.examPaper.aside.k', '{');
    expect(readAside(storage, 'k')).toBeNull();
    expect(storage.items.size).toBe(0);
    keepAside(memoryStorage(10), 'k', step('Mien'));
  });
});
