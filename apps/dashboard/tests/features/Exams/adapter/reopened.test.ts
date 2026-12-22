import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExamPaper } from '@sms/contracts';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';
import { normalizePaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { documentOf } from '../baseline/capture';
import { pictures } from '../baseline/papers';

/** Every paper the adapter gives (recorded by `applyDocumentChange.test.ts`), opened again in the editor School has today. */
const { papers } = JSON.parse(readFileSync(join(import.meta.dir, 'expected', 'edited.json'), 'utf8')) as { papers: Record<string, ExamPaper> };

const draw = (paper: ExamPaper, showKey: boolean) => renderToStaticMarkup(createElement(PaperPreview, {
  paper, numbers: new Map(paper.parts.flatMap((part) => part.questions).map((question, index) => [question.id, index + 1])),
  activeQuestionId: null, showKey, emptyText: '',
}));
/** Its words, tags apart and, for a word formatted in pieces, tags away. */
const words = (html: string) => [' ', ''].map((between) => html.replace(/<[^>]+>/gu, between).replace(/&[a-z#0-9]+;/giu, ' ').replace(/\s+/gu, ' ')).join('\n');

describe('the previous editor reopens what najm-editor changed', () => {
  for (const [name, paper] of Object.entries(papers)) {
    it(name, () => {
      // Loaded as it loads a saved paper: nothing taken away, nothing added.
      expect(JSON.parse(JSON.stringify(normalizePaper(structuredClone(paper))))).toEqual(paper);
      const pupils = words(draw(paper, false));
      for (const block of paper.freeBlocks ?? []) {
        if (block.kind === 'text') for (const paragraph of block.paragraphs) for (const word of paragraph.split(/[\s\t]+/u).filter((item) => /^\p{L}{3,}$/u.test(item))) expect(pupils).toContain(word);
      }
      expect(draw(paper, true).length).toBeGreaterThan(0);
      // Its Word copies, for pupils and the key, and what School reads back of them.
      for (const key of [false, true]) expect(paperDocx(paper, { key, pictures, title: 'Copie' }).bytes.length).toBeGreaterThan(0);
      expect(() => documentOf({ paper } as Parameters<typeof documentOf>[0])).not.toThrow();
    });
  }

  it('draws the formatting najm-editor writes, on the paper School draws today', () => {
    const html = draw(papers.formatting, false);
    expect(html).toContain('line-through');
    expect(html).toContain('line-height:20pt');
    expect(html).toContain('margin-inline-start:35.45pt');
  });
});
