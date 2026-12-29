import { describe, expect, it } from 'bun:test';
import type { ExamPaper } from '@sms/contracts';
import { beginsSitting, hasPaperContent, packPaper, paperTime, SITTING_GAP_MS, SITTING_MAX_MS, unpackPaper } from '../../src/modules/exams/paperVersions';

const picture = (letter: string) => `data:image/png;base64,${letter.repeat(2_000)}`;
const paper = (over: object = {}) => ({
  version: 1, title: 'Contrôle', language: 'fr', header: { kind: 'continuous', subject: 'SVT' }, text: { title: '', body: '', none: true }, parts: [], freeBlocks: [], ...over,
}) as unknown as ExamPaper;
const drawn = paper({
  parts: [{ id: 'p', title: '', questions: [
    { id: 'a', type: 'label', prompt: 'Observe', image: { src: picture('A'), width: 60 }, linePictures: ['', picture('B')] },
    { id: 'b', type: 'label', prompt: 'Encore', image: { src: picture('A'), width: 40 } },
  ] }],
  freeBlocks: [{ kind: 'image', id: 'free', src: picture('C'), width: 50 }, { kind: 'image', id: 'small', src: 'data:image/png;base64,AAAA', width: 20 }],
});

describe('what a version keeps of a paper', () => {
  it('has each large picture once, apart, and gives the very same paper back', () => {
    const { document, pictures } = packPaper(drawn);
    expect(pictures.map(({ data }) => data).sort()).toEqual([picture('A'), picture('B'), picture('C')]);
    expect(JSON.stringify(document).length).toBeLessThan(1_500);
    expect(JSON.stringify(document)).toContain('data:image/png;base64,AAAA');
    expect(unpackPaper(document, pictures)).toEqual(drawn);
  });

  it('leaves alone words that look like a picture’s name', () => {
    const { pictures } = packPaper(drawn);
    const words = paper({ freeBlocks: [{ kind: 'text', id: 't', paragraphs: ['paper-picture:abc', 'data:image/png'] }] });
    expect(unpackPaper(packPaper(words).document, pictures)).toEqual(words);
  });

  it('is known again whatever the order the database gives its fields, and not once a word or a picture changes', () => {
    const { digest } = packPaper(drawn);
    const turned = Object.fromEntries(Object.entries(drawn).reverse()) as unknown as ExamPaper;
    expect(packPaper(turned).digest).toBe(digest);
    expect(packPaper({ ...drawn, title: 'Autre' }).digest).not.toBe(digest);
    expect(packPaper({ ...drawn, freeBlocks: [{ ...drawn.freeBlocks![0], src: picture('D') }, drawn.freeBlocks![1]] } as ExamPaper).digest).not.toBe(digest);
  });

  it('is nothing for a paper with nothing on it', () => {
    expect(hasPaperContent(paper())).toBe(false);
    expect(hasPaperContent(paper({ freeBlocks: [{ kind: 'text', id: 't', paragraphs: [' ', ''] }], parts: [{ id: 'p', title: 'I', questions: [] }] }))).toBe(false);
    for (const one of [drawn, paper({ text: { title: '', body: 'Lis.', none: false } }), paper({ freeBlocks: [{ kind: 'lines', id: 'l' }] })]) expect(hasPaperContent(one)).toBe(true);
  });
});

describe('a new sitting', () => {
  const now = Date.parse('2026-12-29T10:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString().replace('T', ' ').replace('Z', '');
  const last = (updated: number, since: number, by: string | null = 'moi') => ({ paperUpdatedAt: ago(updated), paperSittingAt: ago(since), paperSavedBy: by });

  it('is another person, a pause, or an hour at it', () => {
    expect(beginsSitting(last(1_000, 60_000), 'moi', now)).toBe(false);
    expect(beginsSitting(last(1_000, 60_000), 'autre', now)).toBe(true);
    expect(beginsSitting(last(SITTING_GAP_MS - 1, SITTING_GAP_MS), 'moi', now)).toBe(false);
    expect(beginsSitting(last(SITTING_GAP_MS, SITTING_GAP_MS), 'moi', now)).toBe(true);
    expect(beginsSitting(last(1_000, SITTING_MAX_MS), 'moi', now)).toBe(true);
  });

  it('is a paper from before this was noted', () => {
    expect(beginsSitting({ ...last(0, 0, null), paperSittingAt: null }, 'moi', now)).toBe(true);
    expect(beginsSitting({ paperUpdatedAt: null, paperSavedBy: null, paperSittingAt: null }, 'moi', now)).toBe(true);
  });

  it('reads the database’s times as UTC', () => {
    expect(paperTime('2026-12-29 10:00:00.5')).toBe(now + 500);
    expect(paperTime('2026-12-29T10:00:00.000Z')).toBe(now);
  });
});
