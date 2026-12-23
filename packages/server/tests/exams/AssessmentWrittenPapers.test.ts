import { describe, expect, it } from 'bun:test';
import { AssessmentService } from '../../src/modules/assessments/AssessmentService';

const serviceOver = (rows: { id: string; paperStatus: string }[], written: string[]) => {
  const asked: string[][] = [];
  const repository = {
    getAll: async () => rows,
    getWrittenPaperIds: async (ids: string[]) => { asked.push(ids); return written; },
  };
  return { asked, service: new AssessmentService(repository as any, {} as any, {} as any) };
};

describe('assessments listed with whether their paper is written', () => {
  it('tells a paper with content from one only opened, which is a draft too', async () => {
    const { asked, service } = serviceOver([{ id: 'written', paperStatus: 'draft' }, { id: 'blank', paperStatus: 'draft' }], ['written']);
    expect((await service.getAll()).map(({ id, hasPaper }: any) => [id, hasPaper])).toEqual([['written', true], ['blank', false]]);
    expect(asked).toEqual([['written', 'blank']]);
  });

  it('asks nothing of the papers when no assessment is listed', async () => {
    const { asked, service } = serviceOver([], []);
    expect(await service.getAll()).toEqual([]);
    expect(asked).toEqual([]);
  });
});
