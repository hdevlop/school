import {
  EXAM_PAPER_TEXT_SCALE, FREE_LINES, WRITING_LIMITS,
  type ExamPaper, type ExamPaperQuestion, type FreeBlock, type FreeTextBlock,
} from '@sms/contracts';
import { joined, printedBelow, promptWords, readFrom, type Words } from './detachedRows';
import { findQuestion, isSubQuestion, languageDirection, languageInPart, newPaperId, partLanguage, questionKey, subQuestionsOf, withoutSub } from './examPaperModel';
import { fitImageWidth, mergeText } from './freeImage';
import { paperFits } from './freeLines';
import { writingAt, type FreeSelection } from './paperFreeText';
import { pictureUnder } from './pictureLine';

/**
 * A question made ordinary writing again, where it stands: the way back from
 * `writingQuestion`. Everything the pupils read stays, in the order it prints:
 * its words with their looks, its picture, then what it prints under them
 * (`printedBelow`). Its marks go to its first paragraph, so the paper's total
 * is the same. What only the teacher sees goes: the correction, and with it
 * the question's number.
 */

/** What keeps a question from it: something it prints that writing cannot hold, or a kind that is a drawing. */
export type DetachRefusal = 'type' | 'pictures' | 'room';

/** Drawn by the paper from what is set in them: no writing holds that. */
const DRAWN: ReadonlySet<ExamPaperQuestion['type']> = new Set(['figure', 'chart', 'label']);
export const canDetach = ({ type }: Pick<ExamPaperQuestion, 'type'>) => !DRAWN.has(type);
/** A line left empty after a question, in points (`spaceAfter`: 7.5 mm). */
const EMPTY_LINE_PT = 21;

/**
 * `ratio`: the width over the height of its picture, read from it (`pictureRatio`); needed when it has one.
 * `lost`: whether a correction went with it.
 */
export function detachQuestion(paper: ExamPaper, questionId: string, ratio?: number): { paper: ExamPaper; at: FreeSelection; lost: boolean } | { refused: DetachRefusal } {
  const place = findQuestion(paper, questionId);
  if (!place || !canDetach(place.question)) return { refused: 'type' };
  const { part, index, question } = place;
  if (question.shape || question.linePictures?.some(Boolean) || question.choices.some((choice) => choice.picture) || question.pairs.some((pair) => pair.leftPicture || pair.rightPicture) || (question.image && !ratio)) return { refused: 'pictures' };

  const next = part.questions[index + 1]?.id ?? null;
  const gap = { partId: part.id, beforeQuestionId: next };
  const size = question.textSize && EXAM_PAPER_TEXT_SCALE[question.textSize] !== EXAM_PAPER_TEXT_SCALE[paper.header.textSize ?? 'normal'] ? question.textSize : undefined;
  /** The looks of words, the question's own size among them. */
  const looked = ({ text, runs }: Words) => {
    if (!size || !text) return runs;
    const cuts = [...new Set([0, text.length, ...runs.flatMap((run) => [run.start, run.end])])].sort((a, b) => a - b);
    return cuts.slice(0, -1).map((start, at) => { const run = runs.find((item) => item.start <= start && start < item.end); return { ...run, ...(run?.pt || run?.size ? {} : { size }), start, end: cuts[at + 1] }; });
  };
  const written = (words: Words, layout?: FreeTextBlock['layout']): FreeTextBlock => {
    const runs = looked(words);
    return { id: newPaperId(), kind: 'text', ...gap, paragraphs: words.text.split('\n'), ...(runs.length ? { runs } : {}), ...(layout?.length ? { layout } : {}) };
  };
  const first = { ...(question.points > 0 ? { points: question.points } : {}), ...(question.pageBreak ? { pageBreak: true as const } : {}) };
  const said = promptWords(question);
  // A picture between two of its paragraphs stays there: the words are a text before it, and one after.
  const under = pictureUnder(question);
  const cut = under === null ? said.text.length : said.text.split('\n').slice(0, under + 1).join('\n').length;
  const share = (from: number, to: number): Words => ({ text: said.text.slice(from, to), runs: said.runs.filter((run) => run.end > from && run.start < to).map((run) => ({ ...run, start: Math.max(run.start, from) - from, end: Math.min(run.end, to) - from })) });
  const words = written(share(0, cut), Object.keys(first).length ? [{ index: 0, ...first }] : []);
  const picture: FreeBlock[] = question.image ? [{ id: newPaperId(), kind: 'image', ...gap, src: question.image.src, ratio: ratio!, width: fitImageWidth(question.image.width, ratio!), align: 'center' }] : [];
  // Every line is set from the side the question is read from, whatever letters it is in: « ☐ Rabat » under Arabic words.
  const language = languageInPart(part, index, partLanguage(part, paper.language));
  const direction = languageDirection(language);
  const below = printedBelow(question, language).map((item): FreeBlock => {
    if ('room' in item) return { id: newPaperId(), kind: 'lines', ...gap, count: Math.min(item.room, FREE_LINES.max), ruling: question.ruling ?? 'dotted' };
    if ('table' in item) {
      const { cells, ...table } = item.table;
      const formats = cells.flatMap((row, at) => row.flatMap((cell, column) => { const runs = looked(cell); return runs.length ? [{ row: at, column, runs }] : []; }));
      return { id: newPaperId(), kind: 'table', ...gap, ...table, rows: cells.map((row) => row.map(({ text }) => text)), ...(formats.length ? { formats } : {}) };
    }
    return written(joined(item.lines, '\n'), item.lines.flatMap(({ text }, at): NonNullable<FreeTextBlock['layout']> => (readFrom(text) === direction ? [] : [{ index: at, direction }])));
  });
  const own = mergeText([words, ...(under !== null ? [...picture, written(share(cut + 1, said.text.length)), ...below] : question.mediaPlace === 'after' ? [...below, ...picture] : [...picture, ...below])]);
  // The line over a table or a picture stays on its page, as a question's words do.
  own.forEach((block, at) => {
    if (block.kind !== 'text' || !['table', 'image'].includes(own[at + 1]?.kind)) return;
    const index = block.paragraphs.length - 1;
    own[at] = { ...block, layout: [...(block.layout ?? []).filter((item) => item.index !== index), { ...block.layout?.find((item) => item.index === index), index, keepNext: true }] };
  });
  const last = own.at(-1)!;
  if (question.spaceAfter && last.kind === 'text') {
    const at = last.paragraphs.length - 1;
    const after = Math.min(question.spaceAfter * EMPTY_LINE_PT, WRITING_LIMITS.space);
    own[own.length - 1] = { ...last, layout: [...(last.layout ?? []).filter((item) => item.index !== at), { ...last.layout?.find((item) => item.index === at), index: at, after }] };
  }

  // What stood before it, then its own, then what stood after it, in the place it leaves.
  const before = writingAt(paper, part.id, questionId);
  const after = writingAt(paper, part.id, next);
  const start = before.at(-1)?.kind === 'text' ? (before.at(-1) as FreeTextBlock).paragraphs.join('\n').length + 1 : 0;
  const blocks = mergeText([...before.map((block) => ({ ...block, ...gap })), ...own, ...after]);
  const id = start ? before.at(-1)!.id : words.id;
  // Its sub-questions had their letters from it: each is a question of its own now.
  const subs = new Set(isSubQuestion(part, index) ? [] : subQuestionsOf(part, index).map((sub) => sub.id));
  const others = (paper.freeBlocks ?? []).filter((block) => !before.includes(block) && !after.includes(block));
  const done = paperFits({
    ...paper,
    parts: paper.parts.map((item) => (item.id === part.id ? { ...item, questions: item.questions.filter((each) => each.id !== questionId).map((each) => (subs.has(each.id) ? withoutSub(each) : each)) } : item)),
    freeBlocks: [...blocks, ...others],
  });
  return done ? { paper: done, at: { ...gap, id, start, end: start + cut }, lost: questionKey(question).answered > 0 } : { refused: 'room' };
}
