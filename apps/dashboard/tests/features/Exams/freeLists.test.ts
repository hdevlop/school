import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExamPaper, FreeBlock, FreeTextBlock } from '@sms/contracts';
import { clearedPaper, createQuestion, emptyPaper, insertPaperQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { listStarts } from '@/features/Exams/paper/config/paperFreeText';
import { WritingText } from '@/features/Exams/paper/components/WritingText';

type Gap = Pick<FreeBlock, 'partId' | 'beforeQuestionId'>;
const numbered = (id: string, gap: Gap, paragraphs: string[], plain: number[] = []): FreeTextBlock => ({
  ...gap, id, kind: 'text', paragraphs,
  layout: paragraphs.map((_, index) => index).filter((index) => !plain.includes(index)).map((index) => ({ index, list: 'number' as const })),
});
const lines = (id: string, gap: Gap): FreeBlock => ({ ...gap, id, kind: 'lines', count: 3, ruling: 'dotted' });

/** A paper with one part holding one question, and the given free writing. */
function paper(build: (part: string, question: string) => FreeBlock[]): ExamPaper {
  const base = insertPaperQuestion(clearedPaper(emptyPaper()), null, createQuestion('short_answer'));
  const part = base.parts[0];
  return { ...base, freeBlocks: build(part.id, part.questions[0].id) };
}
const markers = (block: FreeTextBlock, from?: number) =>
  [...renderToStaticMarkup(createElement(WritingText, { block, listFrom: from })).matchAll(/data-marker="([^"]*)"/g)].map((match) => match[1]);

describe('a numbered list cut in two', () => {
  test('goes on counting after a question, as Word continues a list', () => {
    const value = paper((part, question) => [
      numbered('a', { partId: part, beforeQuestionId: question }, ['Calcule 3 + 4.', 'Calcule 5 + 6.']),
      numbered('b', { partId: part, beforeQuestionId: null }, ['Calcule 7 + 8.']),
    ]);
    expect([...listStarts(value)]).toEqual([['b', 2]]);
    expect(markers(value.freeBlocks![1] as FreeTextBlock, 2)).toEqual(['3.']);
  });

  test('goes on counting after answer lines, a picture or a table in the same gap', () => {
    const value = paper((part) => {
      const gap = { partId: part, beforeQuestionId: null };
      return [numbered('a', gap, ['Écris 345 en lettres.']), lines('l', gap), numbered('b', gap, ['Écris 512 en lettres.', 'Écris 90 en lettres.']), lines('m', gap), numbered('c', gap, ['Écris 7 en lettres.'])];
    });
    expect([...listStarts(value)]).toEqual([['b', 1], ['c', 3]]);
    expect(markers(value.freeBlocks![2] as FreeTextBlock, 1)).toEqual(['2.', '3.']);
  });

  test('starts again after a paragraph that is not numbered, and in each part', () => {
    const value = paper((part, question) => [
      numbered('open', { partId: null, beforeQuestionId: null }, ['Lis la consigne.']),
      numbered('a', { partId: part, beforeQuestionId: question }, ['Calcule 3 + 4.', 'Exercice 2'], [1]),
      numbered('b', { partId: part, beforeQuestionId: null }, ['Calcule 9 + 1.']),
    ]);
    // The opening's list does not go on into the part; « Exercice 2 » ends the first list.
    expect(listStarts(value).size).toBe(0);
    expect(markers(value.freeBlocks![2] as FreeTextBlock)).toEqual(['1.']);
  });

  test('a block that opens with ordinary text is not counted on', () => {
    const value = paper((part) => {
      const gap = { partId: part, beforeQuestionId: null };
      return [numbered('a', gap, ['Calcule 3 + 4.']), lines('l', gap), numbered('b', gap, ['Bon courage', 'Calcule'], [0])];
    });
    expect(listStarts(value).size).toBe(0);
    expect(markers(value.freeBlocks![2] as FreeTextBlock)).toEqual(['1.']);
  });
});
