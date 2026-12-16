import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, type ExamPaper } from '@sms/contracts';
import { saveExamPaperDto, publishExamPaperDto } from '../../src/modules/exams/ExamPaperDto';
import { ExamPaperService, paperTestParts } from '../../src/modules/exams/ExamPaperService';
import { AssessmentPaperService } from '../../src/modules/assessments/AssessmentPaperService';

const opening = { kind: 'text', id: 'a', partId: null, beforeQuestionId: null, paragraphs: ['Écris.', '', 'أرتّب الأعداد\n55,34'] } as const;
const original = {
  version: 1, title: '', language: 'fr',
  header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20 },
  text: { none: true, title: '', body: '' },
  parts: [],
};
const save = (freeBlocks: unknown) => saveExamPaperDto.safeParse({ paper: { ...original, freeBlocks } });

describe('paper writing', () => {
  it('keeps old papers and validates the new data without flattening or trimming', () => {
    expect(saveExamPaperDto.safeParse({ paper: original }).success).toBe(true);
    expect(save([opening]).success).toBe(true);
    expect(publishExamPaperDto.safeParse({ supportsFreeText: true }).success).toBe(true);
    expect(publishExamPaperDto.safeParse({ supportsFreeText: 'yes' }).success).toBe(false);
    expect(save([opening, opening]).success).toBe(false);
    for (const patch of [
      { kind: 'html' }, { id: 'a@0-3' }, { html: '<b>test</b>' }, { partId: 'unknown' }, { beforeQuestionId: 'q' },
      { paragraphs: [] }, { paragraphs: ['x'.repeat(EXAM_PAPER_LIMITS.freeCharacters + 1)] },
      { paragraphs: ['\n'.repeat(EXAM_PAPER_LIMITS.freeLines)] },
    ]) expect(save([{ ...opening, ...patch }]).success).toBe(false);

    const question = { id: 'q', type: 'short_answer', prompt: 'Test', points: 1, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 1, sentences: [] };
    const parts = [{ id: 'p', title: '', planned: 0, questions: [question] }, { id: 'p2', title: '', planned: 0, questions: [] }];
    const mixed = (partId: string) => saveExamPaperDto.safeParse({ paper: {
      ...original, parts, freeBlocks: [{ ...opening, partId, beforeQuestionId: 'q' }],
    } });
    expect(mixed('p').success).toBe(true);
    expect(mixed('p2').success).toBe(false);
  });

  for (const owner of ['exam', 'assessment']) {
    it('saves and publishes a text-only ' + owner + ' across its targets and refuses incompatible clients', async () => {
      const stored = { id: 'a', paper: null as ExamPaper | null, publishedPaper: null as ExamPaper | null };
      const targets = [stored, { ...stored, id: 'b' }];
      const expected = owner === 'exam' ? ['a', 'b'] : 'a';
      const repo = {
        savePaper: async (ids: unknown, paper: ExamPaper) => {
          expect(ids).toEqual(expected);
          stored.paper = paper;
        },
        publishPaper: async (ids: unknown, paper: ExamPaper, parts: unknown) => {
          expect(ids).toEqual(expected);
          expect(parts).toBeUndefined();
          stored.publishedPaper = paper;
        },
      };
      const service = owner === 'exam'
        ? new ExamPaperService(repo as never, null!, null!)
        : new AssessmentPaperService(repo as never, null!, null!);
      const facts = { title: 'Test', subject: null, className: null, date: '2026-12-01', duration: 60, totalMarks: 40, control: null, planned: false };
      Object.assign(service, {
        context: async () => ({ targets, stored, source: stored, facts }),
        get: async () => stored, et: (key: string) => key, at: (key: string) => key,
      });
      const draft = saveExamPaperDto.parse({ paper: { ...original, freeBlocks: [opening] } }).paper as ExamPaper;
      expect(paperTestParts(draft)).toBeUndefined();
      await service.save('a', draft);
      expect(stored.paper?.freeBlocks).toEqual([opening]);
      expect(stored.publishedPaper).toBeNull();
      await expect(service.save('a', { ...draft, freeBlocks: undefined })).rejects.toThrow();
      await expect(service.publish('a')).rejects.toThrow();
      await service.publish('a', true);
      expect(stored.publishedPaper?.freeBlocks).toEqual([opening]);
      expect(stored.publishedPaper?.header.totalPoints).toBe(40);
      await service.save('a', { ...draft, freeBlocks: [] });
      expect(stored.paper?.freeBlocks).toEqual([]);
      expect(stored.publishedPaper?.freeBlocks).toEqual([opening]);
    });
  }
});
