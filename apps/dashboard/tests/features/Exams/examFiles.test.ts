import { describe, expect, it } from 'bun:test';
import { isExamFile } from '../../../src/features/Exams/hooks/useExamFiles';

const exam = { id: 'a', date: '2026-11-12' };

describe('exams shown as files', () => {
  it('leaves out an exam only planned, even one a past date marks as published', () => {
    expect(isExamFile({ ...exam, paperStatus: 'none' }, true)).toBe(false);
    expect(isExamFile({ ...exam, paperStatus: 'published', hasPaper: false }, true)).toBe(false);
    expect(isExamFile({ ...exam, paperStatus: 'draft', hasPaper: false }, true)).toBe(false);
    expect(isExamFile({ ...exam, paperStatus: 'draft', hasPaper: true }, true)).toBe(true);
  });

  it('shows a Planning exam once any of its sections has the paper', () => {
    expect(isExamFile({ ...exam, hasPaper: false, members: [{ ...exam, hasPaper: false }, { ...exam, id: 'b', hasPaper: true }] }, true)).toBe(true);
  });

  it('shows every exam to whoever may not open papers', () => {
    expect(isExamFile({ ...exam, hasPaper: false }, false)).toBe(true);
  });
});
