import type { ExamPaper, WritingFont } from '@sms/contracts';

/**
 * The font most of a paper's words were written in, on one that keeps the
 * look of its Word file (`numberStyle: 'plain'`): its numbers, its exercises'
 * names and its marks, which have no font of their own, print in it too.
 * Undefined when most are in the paper's own, as on every other paper.
 */
export function writtenFont({ header, parts, freeBlocks }: ExamPaper): WritingFont | undefined {
  if (header.numberStyle !== 'plain') return undefined;
  const letters = new Map<WritingFont, number>();
  let all = 0;
  const count = (words: string, runs: readonly { start: number; end: number; font?: WritingFont }[] = []) => {
    all += words.replace(/[\s.…_]+/gu, '').length;
    for (const { start, end, font } of runs) if (font) letters.set(font, (letters.get(font) ?? 0) + words.slice(start, end).replace(/[\s.…_]+/gu, '').length);
  };
  for (const question of parts.flatMap((part) => part.questions)) count(question.prompt, question.looks?.find(({ at }) => at === 'prompt')?.runs);
  for (const block of freeBlocks ?? []) if (block.kind === 'text') count(block.paragraphs.join('\n'), block.runs);
  return [...letters].find(([, written]) => written * 2 > all)?.[0];
}
