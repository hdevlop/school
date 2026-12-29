import {
  EXAM_PAPER_TEXT_SCALE, FREE_LINES, questionRuns, WRITING_LIMITS,
  type ExamPaper, type ExamPaperQuestion, type FreeBlock, type FreeTextBlock, type WritingRun,
} from '@sms/contracts';
import { choiceShown, findQuestion, isSubQuestion, languageDirection, languageInPart, newPaperId, partLanguage, subQuestionsOf, withoutSub } from './examPaperModel';
import { fitImageWidth, mergeText } from './freeImage';
import { paperFits } from './freeLines';
import { writingAt, type FreeSelection } from './paperFreeText';

/**
 * A question made ordinary writing again, where it stands: the way back from
 * `writingQuestion`. Everything the pupils read stays, in the order it prints:
 * its words with their looks, its picture, its answers each after a box, its
 * lines. Its marks go to its first paragraph, so the paper's total is the
 * same. What only the teacher sees goes: the correction, and with it the
 * question's number.
 */

/** What keeps a question from it: something it prints that writing cannot hold, or a kind not done yet. */
export type DetachRefusal = 'type' | 'pictures' | 'room';

const TYPES: ReadonlySet<ExamPaperQuestion['type']> = new Set(['short_answer', 'mcq']);
export const canDetach = ({ type }: Pick<ExamPaperQuestion, 'type'>) => TYPES.has(type);
/** The answers of one line are no wider than this together, in letters. */
const LINE_LETTERS = 70;
/** A line left empty after a question, in points (`spaceAfter`: 7.5 mm). */
const EMPTY_LINE_PT = 21;

type Words = { text: string; runs: WritingRun[] };
const joined = (pieces: readonly Words[], between: string): Words => pieces.reduce((all, piece) => {
  const at = all.text ? all.text.length + between.length : 0;
  return { text: all.text ? all.text + between + piece.text : piece.text, runs: [...all.runs, ...piece.runs.map((run) => ({ ...run, start: run.start + at, end: run.end + at }))] };
}, { text: '', runs: [] });

/** The side a line is read from by its first letter, as the page sets it. */
const readFrom = (text: string) => (/\p{L}/u.exec(text)?.[0].match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u) ? 'rtl' : 'ltr');

/**
 * The answers as lines of text: as many on one as the question prints, or all of them where they are short.
 * One a line where one is in letters read from the other side than the question: on one line, « Fès » and « Rabat » under
 * Arabic words are read as one piece, and shown in the reverse order.
 */
function answerLines(question: ExamPaperQuestion, direction: 'ltr' | 'rtl'): Words[] {
  const answers = question.choices.filter(choiceShown).map((choice): Words => ({
    text: `☐ ${choice.text}`, runs: questionRuns(question, `choice:${choice.id}`).map((run) => ({ ...run, start: run.start + 2, end: run.end + 2 })),
  }));
  const mixed = answers.some(({ text }) => /\p{L}/u.test(text) && readFrom(text) !== direction);
  const each = mixed ? 1 : question.perLine ?? (joined(answers, '\t').text.length <= LINE_LETTERS ? answers.length : 1);
  return Array.from({ length: Math.ceil(answers.length / each) }, (_, line) => joined(answers.slice(line * each, (line + 1) * each), '\t'));
}

/** `ratio`: the width over the height of its picture, read from it (`pictureRatio`); needed when it has one. */
export function detachQuestion(paper: ExamPaper, questionId: string, ratio?: number): { paper: ExamPaper; at: FreeSelection } | { refused: DetachRefusal } {
  const place = findQuestion(paper, questionId);
  if (!place || !canDetach(place.question)) return { refused: 'type' };
  const { part, index, question } = place;
  if (question.shape || question.linePictures?.some(Boolean) || (question.type === 'mcq' && question.choices.some((choice) => choice.picture)) || (question.image && !ratio)) return { refused: 'pictures' };

  const next = part.questions[index + 1]?.id ?? null;
  const gap = { partId: part.id, beforeQuestionId: next };
  const size = question.textSize && EXAM_PAPER_TEXT_SCALE[question.textSize] !== EXAM_PAPER_TEXT_SCALE[paper.header.textSize ?? 'normal'] ? question.textSize : undefined;
  const written = ({ text, runs }: Words, layout?: FreeTextBlock['layout']): FreeTextBlock => {
    const cuts = [...new Set([0, text.length, ...runs.flatMap((run) => [run.start, run.end])])].sort((a, b) => a - b);
    const sized = size ? cuts.slice(0, -1).map((start, at) => { const run = runs.find((item) => item.start <= start && start < item.end); return { ...run, ...(run?.pt || run?.size ? {} : { size }), start, end: cuts[at + 1] }; }) : runs;
    return { id: newPaperId(), kind: 'text', ...gap, paragraphs: text.split('\n'), ...(sized.length ? { runs: sized } : {}), ...(layout?.length ? { layout } : {}) };
  };
  const first = { ...(question.points > 0 ? { points: question.points } : {}), ...(question.pageBreak ? { pageBreak: true as const } : {}) };
  const words = written({ text: question.prompt, runs: questionRuns(question, 'prompt') }, Object.keys(first).length ? [{ index: 0, ...first }] : []);
  // The answers are set from the side the question is read from, whatever letters they are in: « ☐ Rabat » under Arabic words.
  const direction = languageDirection(languageInPart(part, index, partLanguage(part, paper.language)));
  const answers = question.type === 'mcq' ? answerLines(question, direction) : [];
  const turned = answers.flatMap(({ text }, at): NonNullable<FreeTextBlock['layout']> => (readFrom(text) === direction ? [] : [{ index: at, direction }]));
  const picture: FreeBlock[] = question.image ? [{ id: newPaperId(), kind: 'image', ...gap, src: question.image.src, ratio: ratio!, width: fitImageWidth(question.image.width, ratio!), align: 'center' }] : [];
  const below: FreeBlock[] = [
    ...(answers.length ? [written(joined(answers, '\n'), turned)] : []),
    ...(question.type === 'short_answer' && question.lines > 0 ? [{ id: newPaperId(), kind: 'lines' as const, ...gap, count: Math.min(question.lines, FREE_LINES.max), ruling: question.ruling ?? 'dotted' }] : []),
  ];
  const own = mergeText([words, ...(question.mediaPlace === 'after' ? [...below, ...picture] : [...picture, ...below])]);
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
  return done ? { paper: done, at: { ...gap, id, start, end: start + question.prompt.length } } : { refused: 'room' };
}
