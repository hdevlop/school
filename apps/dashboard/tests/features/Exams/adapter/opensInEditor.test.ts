import { describe, expect, it } from 'bun:test';
import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { opensInEditor, staysOpenable } from '@/features/Exams/paper/adapter/opensInEditor';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { BASELINE } from '../baseline/papers';

const written = (layout: object): ExamPaper => ({
  ...emptyPaper(),
  freeBlocks: [{ id: 'words', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Lis le texte.'], layout: [{ index: 0, ...layout }] } as FreeTextBlock],
});
const good = written({ align: 'center' });
/** What a Word file gave once the import knew a format the editor on the page did not. */
const unreadable = written({ align: 'center', formatFromLater: { fill: 'eeeeee' } });

describe('a paper the editor could not open', () => {
  it('is known before it is saved', () => {
    expect(opensInEditor(good)).toBe(true);
    expect(opensInEditor(unreadable)).toBe(false);
    expect(staysOpenable(unreadable, good)).toBe(false);
  });
  it('may still be mended, and changed on the way', () => {
    expect(staysOpenable(good, unreadable)).toBe(true);
    expect(staysOpenable({ ...unreadable, title: 'Autre' }, unreadable)).toBe(true);
  });
  it('is none of the papers there are', () => {
    for (const [name, { paper }] of Object.entries(BASELINE)) expect([name, opensInEditor(paper)]).toEqual([name, true]);
  });
});
