import { describe, expect, it } from 'bun:test';
import { ExamPaperService } from '../../src/modules/exams/ExamPaperService';

const serviceOver = (exam: { id: string; planningEntryId: string | null }, targets: string[]) => {
  const asked: unknown[][] = [], deleted: string[][] = [];
  const repository = {
    getPaperTargets: async (...args: unknown[]) => { asked.push(args); return targets.map((id) => ({ id })); },
    deletePaper: async (ids: string[]) => { deleted.push(ids); },
  };
  const validator = { ensureExists: async (id: string) => { if (id !== exam.id) throw new Error('notFound'); return exam; } };
  return { asked, deleted, service: new ExamPaperService(repository as any, validator as any, {} as any) };
};

describe('an exam paper taken away', () => {
  it('leaves every section the paper is written for, so the folders lose the file at once', async () => {
    const { asked, deleted, service } = serviceOver({ id: 'a', planningEntryId: 'entry' }, ['a', 'b']);
    expect(await service.delete('a')).toEqual({ ids: ['a', 'b'] });
    expect(asked).toEqual([['a', 'entry']]);
    expect(deleted).toEqual([['a', 'b']]);
  });

  it('touches nothing when the reader may not open the exam', async () => {
    const { deleted, service } = serviceOver({ id: 'a', planningEntryId: null }, ['a']);
    await expect(service.delete('other')).rejects.toThrow('notFound');
    expect(deleted).toEqual([]);
  });
});
