import type { ExamPaper } from '@sms/contracts';
import { questionCount } from './examPaperModel';
import { paragraphStyle } from './writingFormat';

/** Whether most of the writing is set tight, on a paper with no questions and no spacing of its own yet: what is around it is then too, or it would take more pages than it did. */
export function writtenTight(paper: ExamPaper) {
  if (paper.header.spacing || questionCount(paper)) return false;
  let tight = 0;
  let all = 0;
  for (const block of paper.freeBlocks ?? []) {
    if (block.kind !== 'text') continue;
    block.paragraphs.forEach((words, index) => { if (!words.trim()) return; all += 1; if (paragraphStyle(block, index).spacing === 'compact') tight += 1; });
  }
  return tight * 2 > all;
}
