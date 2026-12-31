import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { isMathLine } from './paperMath';
import { pictureUnder } from './pictureLine';

/**
 * Dots enough for the widest page, written after a question's last word: they
 * take no room on the line, and what goes past its end is cut there.
 */
export const BESIDE_DOTS = '.'.repeat(400);

/** Whether a question may have its first answer line on its own last line: an answer written on dotted lines, with nothing drawn between the two. */
export const takesBeside = ({ type, lines, ruling, prompt, image, shape, mediaPlace, linePictures, pictureLine }: ExamPaperQuestion) => {
  const last = prompt.split('\n').at(-1)!;
  const drawn = Boolean(shape) || (Boolean(image) && pictureUnder({ type, prompt, image, mediaPlace, pictureLine }) === null);
  return (type === 'short_answer' || type === 'writing') && lines > 0 && (ruling ?? 'dotted') === 'dotted'
    && Boolean(last.trim()) && !isMathLine(last) && !linePictures?.some(Boolean) && !(drawn && mediaPlace !== 'after');
};

/** Whether it prints so: on the pupils' copy. The answer key writes its answer on lines of their own. */
export const printsBeside = (question: ExamPaperQuestion, showKey: boolean) => Boolean(question.linesBeside) && !showKey && takesBeside(question);

/** The paper without the look recognised writing keeps (`numberStyle: 'plain'`, `linesBeside`, `titleBox`): what a build from before them opens. */
export function withoutWrittenLook(paper: ExamPaper): ExamPaper {
  const { numberStyle, ...header } = paper.header;
  return {
    ...paper, header: numberStyle === 'plain' ? header : paper.header,
    parts: paper.parts.map(({ titleBox: _box, ...part }) => ({ ...part, questions: part.questions.map(({ linesBeside: _beside, ...question }) => question) })),
  };
}

/** The lines it prints under its words. */
export const linesUnder = (question: ExamPaperQuestion, showKey: boolean) => question.lines - (printsBeside(question, showKey) ? 1 : 0);
