import type { ExamPaperPart, ExamPaperQuestion } from '@sms/contracts';
import { questionWords } from '@/features/Exams/paper/config/examPaperModel';
import type { SpanUnit } from '@/features/Exams/paper/config/paperSpan';

/**
 * The parts and questions of the last copy or cut on najm-editor's sheet, as
 * they were then. The document, and so the editor's own copy, names them by
 * their ids alone: a question cut is no more in the paper, and one changed
 * since says other words. They stay in this page's memory, answers included;
 * the clipboard is only given a question's instruction (`copiedWords`).
 */
export type CopiedBlocks = { question: (id: string) => ExamPaperQuestion | undefined; part: (id: string) => ExamPaperPart | undefined };

const questions = new Map<string, ExamPaperQuestion>();
const parts = new Map<string, ExamPaperPart>();

export function keepCopied(units: readonly SpanUnit[]) {
  questions.clear();
  parts.clear();
  for (const unit of units) {
    if (unit.kind === 'question') questions.set(unit.question.id, unit.question);
    else if (unit.kind === 'title') parts.set(unit.part.id, unit.part);
  }
}

export const lastCopied: CopiedBlocks = { question: (id) => questions.get(id), part: (id) => parts.get(id) };

/** What another program is given of a part or a question copied: nothing of its answers. */
export const copiedWords = {
  question: (id: string) => { const question = questions.get(id); return question ? questionWords(question) : ''; },
  part: (id: string) => parts.get(id)?.title ?? '',
};
