import { correctChoicesOf, EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_STYLES, type ExamPaperBold, type ExamPaperLabel, type ExamPaperPair, type ExamPaperQuestion, type ExamPaperStyles, type ExamPaperTextStyle, type WritingRun } from '@sms/contracts';
import { asksSeveral, blankOffsets, labelPlace, markBlanks, matchRowShown, newPaperId, printOrder, problemBox, problemFlows, problemRows, unmarkBlanks, type QuestionIssue } from './examPaperModel';
import { isBoldAt, rebaseBold, toggleBold } from './paperBold';
import { questionRuns, withQuestionRuns } from './questionLooks';
import { operationChecks, readCalculation, resultText } from './paperCalc';
import { chartValue } from './paperMath';

/**
 * What a text typed on the paper itself changes. Each field the paper prints
 * is edited as the editor's own field holds it, and gives back the question
 * with it changed. A fill-in question's words are edited with each blank's
 * answer between braces, « Le chat {saute} sur le mur », as its editor field
 * shows them; a « mark » question's with its marked words between braces.
 */
export type QuestionEdit = (question: ExamPaperQuestion) => ExamPaperQuestion;

/** The question's words as they are typed: a fill-in question's with its answers in braces. */
export const promptSource = (question: ExamPaperQuestion) => (question.type === 'fill_blank' ? markBlanks(question) : question.prompt);

/** The question with its words typed again; a fill-in question's answers are read back out of their braces. */
export const withPrompt = (text: string): QuestionEdit => (question) => (question.type === 'fill_blank'
  ? { ...question, ...unmarkBlanks(text) }
  : { ...question, prompt: text });

/**
 * Each style's runs where the question's field shows its words (promptSource):
 * a fill-in question's move from its stored blanks to the braces shown.
 */
export function promptStyles(question: ExamPaperQuestion): ExamPaperStyles {
  const offsets = question.type === 'fill_blank' ? blankOffsets(question.prompt, promptSource(question)) : null;
  if (question.type === 'fill_blank' && !offsets) return {};
  return Object.fromEntries(EXAM_PAPER_TEXT_STYLES.flatMap((style) => {
    const runs = question[style];
    if (!runs?.length) return [];
    return [[style, offsets ? runs.map((run) => ({ start: offsets.toShown(run.start, 'start'), end: offsets.toShown(run.end, 'end') })) : runs]];
  }));
}

/** How a text's words look, where its field shows them: a fill-in question's with its answers in braces. */
export function fieldRuns(question: ExamPaperQuestion, at: string): WritingRun[] {
  const runs = questionRuns(question, at);
  if (at !== 'prompt' || question.type !== 'fill_blank' || !runs.length) return runs;
  const offsets = blankOffsets(question.prompt, promptSource(question));
  return offsets ? runs.map((run) => ({ ...run, start: offsets.toShown(run.start, 'start'), end: offsets.toShown(run.end, 'end') })) : [];
}

/** The question with one text looking as its field shows it, `text` typed in it (its words are the question's already). */
export function withFieldRuns(question: ExamPaperQuestion, at: string, text: string, runs: readonly WritingRun[]): ExamPaperQuestion {
  if (at !== 'prompt' || question.type !== 'fill_blank') return withQuestionRuns(question, at, runs);
  const offsets = blankOffsets(question.prompt, text);
  // Two blanks typed side by side are one: the looks follow the words instead.
  return offsets ? withQuestionRuns(question, at, runs.map((run) => ({ ...run, start: offsets.toStored(run.start, 'start'), end: offsets.toStored(run.end, 'end') }))) : question;
}

/**
 * The question with its words as typed in its field (`text`, promptSource's
 * way), the stored prompt they make, `style`'s runs moved to it, and where
 * `start` to `end` of the field falls in it; null when a fill-in question's
 * blanks cannot be matched.
 */
function typedPlace(question: ExamPaperQuestion, text: string, style: ExamPaperTextStyle, start: number, end: number) {
  const typed = withPrompt(text)(question);
  const runs: readonly ExamPaperBold[] | undefined = typed.prompt === question.prompt ? question[style] : rebaseBold(question.prompt, typed.prompt, question[style]);
  if (typed.type !== 'fill_blank') return { typed, runs, start, end };
  const offsets = blankOffsets(typed.prompt, text);
  return offsets ? { typed, runs, start: offsets.toStored(start, 'start'), end: offsets.toStored(end, 'end') } : null;
}

/** Which styles every word from `start` to `end` of the field's `text` already has. */
export function stylesAt(question: ExamPaperQuestion, text: string, start: number, end: number): Record<ExamPaperTextStyle, boolean> {
  const at = (style: ExamPaperTextStyle) => {
    const place = typedPlace(question, text, style, start, end);
    return Boolean(place) && isBoldAt(place!.typed.prompt, place!.runs, place!.start, place!.end);
  };
  return { bold: at('bold'), italic: at('italic'), underline: at('underline') };
}

/**
 * The question with its words typed again (`text`, as its field shows them)
 * and `style` toggled on the words from `start` to `end` of that text: off when
 * they all have it, on otherwise, on whole words. The other styles follow the
 * words as any typing moves them.
 */
export const withStyleToggled = (text: string, style: ExamPaperTextStyle, start: number, end: number): QuestionEdit => (question) => {
  const place = typedPlace(question, text, style, start, end);
  if (!place) return withPrompt(text)(question);
  const result = toggleBold(place.typed.prompt, place.runs, place.start, place.end);
  if (!result) return place.typed;
  if (result.runs.length) return { ...place.typed, [style]: result.runs };
  const { [style]: _gone, ...plain } = place.typed;
  return plain;
};

export const withChoice = (choiceId: string, text: string): QuestionEdit => (question) => ({
  ...question,
  choices: question.choices.map((choice) => (choice.id === choiceId ? { ...choice, text } : choice)),
});

/** A matching or transform row's side, a statement (its left) or a problem's question (its left). */
export const withPair = (pairId: string, side: 'left' | 'right', text: string): QuestionEdit => (question) => ({
  ...question,
  pairs: question.pairs.map((pair) => (pair.id === pairId ? { ...pair, [side]: text } : pair)),
});

/** Where each sentence a reorder question prints is stored: an empty one is not printed. */
export const printedSentences = (question: Pick<ExamPaperQuestion, 'sentences'>) =>
  question.sentences.flatMap((sentence, index) => (sentence.trim() ? [index] : []));

/** `index` counts the sentences as stored, the empty ones too (printedSentences). */
export const withSentence = (index: number, text: string): QuestionEdit => (question) => ({
  ...question,
  sentences: question.sentences.map((sentence, at) => (at === index ? text : sentence)),
});

/** A table's header cell (`row` null) or one of its cells; a row shorter than the header is filled out to the cell. */
export const withCell = (row: number | null, column: number, text: string): QuestionEdit => (question) => {
  const { table } = question;
  if (row === null) return { ...question, table: { ...table, columns: table.columns.map((title, at) => (at === column ? text : title)) } };
  return {
    ...question,
    table: {
      ...table,
      rows: table.rows.map((cells, at) => {
        if (at !== row) return cells;
        const next = [...cells];
        while (next.length <= column) next.push('');
        next[column] = text;
        return next;
      }),
    },
  };
};

/**
 * What was typed in a field on the paper, as it is kept. A browser writes a
 * line break as "\n" or as markup, which `innerText` reads as "\n" alike. A
 * field of one line keeps no break; a field of several keeps them, not the
 * spaces and breaks left at its end. (The field keeps its spaces as typed, so
 * the browser types no non-breaking space of its own: the paper's own are kept.)
 */
export function typedText(raw: string, multiline: boolean) {
  const text = raw.replace(/\r\n?/gu, '\n');
  return multiline ? text.replace(/\s+$/u, '') : text.replace(/\s*\n\s*/gu, ' ').trim();
}

// ---- rows and answers set on the paper ------------------------------------

/** Several changes made as one: one step to undo. */
export const together = (...edits: QuestionEdit[]): QuestionEdit => (question) => edits.reduce((current, edit) => edit(current), question);

/** `row` after the one `after` finds, or at the end; nothing changes once there are `limit`. */
function putAfter<T>(rows: readonly T[], row: T, after: (item: T, index: number) => boolean, limit: number): T[] {
  if (rows.length >= limit) return [...rows];
  const at = rows.findIndex(after);
  return at < 0 ? [...rows, row] : [...rows.slice(0, at + 1), row, ...rows.slice(at + 1)];
}

export const withExpected = (text: string): QuestionEdit => (question) => ({ ...question, expected: text });

/**
 * A choice ticked as right, or no longer. Where several may be, it joins or
 * leaves the others; else it takes the place of the one that was. The first
 * tick of a question that asks for « les bonnes réponses » makes it one of several.
 */
export const withCorrectChoice = (choiceId: string, ticked: boolean): QuestionEdit => (question) => {
  const several = question.correctChoiceIds ?? (question.correctChoiceId === null && asksSeveral(question.prompt) ? [] : undefined);
  if (!several) return { ...question, correctChoiceId: ticked ? choiceId : null };
  const right = new Set(several);
  if (ticked) right.add(choiceId); else right.delete(choiceId);
  return { ...question, correctChoiceId: null, correctChoiceIds: question.choices.flatMap(({ id }) => (right.has(id) ? [id] : [])) };
};

/** Whether several answers may be right. Back to one, an answer alone stays the right one; of several, none is chosen for the teacher. */
export const withSeveralCorrect = (several: boolean): QuestionEdit => (question) => {
  const { correctChoiceIds: _several, ...single } = question;
  const right = correctChoicesOf(question);
  return several ? { ...question, correctChoiceId: null, correctChoiceIds: [...right] } : { ...single, correctChoiceId: right.length === 1 ? right[0] : null };
};

/** Whether a statement is true, or the whole question when it has none (`pairId` null). */
export const withTruth = (pairId: string | null, value: boolean | null): QuestionEdit => (question) => (pairId === null
  ? { ...question, answer: value }
  : { ...question, pairs: question.pairs.map((pair) => (pair.id === pairId ? { ...pair, right: value === null ? '' : String(value) } : pair)) });

export const addChoice = (id: string, after?: string): QuestionEdit => (question) => ({
  ...question, choices: putAfter(question.choices, { id, text: '' }, (choice) => choice.id === after, EXAM_PAPER_LIMITS.choices),
});
export const removeChoice = (id: string): QuestionEdit => (question) => ({
  ...question,
  choices: question.choices.filter((choice) => choice.id !== id),
  correctChoiceId: question.correctChoiceId === id ? null : question.correctChoiceId,
  ...(question.correctChoiceIds ? { correctChoiceIds: question.correctChoiceIds.filter((choice) => choice !== id) } : {}),
});

/** An answer one place earlier or later. It keeps its ID, so the correction and its look go with it. */
export const moveChoice = (id: string, delta: -1 | 1): QuestionEdit => (question) => {
  const from = question.choices.findIndex((choice) => choice.id === id);
  return from >= 0 && question.choices[from + delta] ? { ...question, choices: swapped(question.choices, from, from + delta) } : question;
};

// Rows moved. What the pupils' copy prints mixed stays as it was mixed, whatever moves on the key: `order` follows its items.
// An order that would print every answer beside its question is none: the paper mixes them itself again.
function swapped<T>(list: readonly T[], one: number, other: number): T[] {
  const next = [...list];
  [next[one], next[other]] = [list[other], list[one]];
  return next;
}
const inOrder = (order: readonly number[]) => order.every((item, at) => item === at);
const withOrder = ({ order: _was, ...question }: ExamPaperQuestion, order: number[]): ExamPaperQuestion => (inOrder(order) ? question : { ...question, order });
const orderKept = (order: readonly number[], one: number, other: number) => order.map((item) => (item === one ? other : item === other ? one : item));

/** Where a row goes: a problem's question past its answer boxes, which stay; none for a transform's worked example, whose answer is printed. */
export function pairBeside({ type, pairs, example }: Pick<ExamPaperQuestion, 'type' | 'pairs' | 'example'>, pairId: string, delta: -1 | 1): number | null {
  const from = pairs.findIndex((pair) => pair.id === pairId);
  if (from < 0 || pairs[from].box) return null;
  let to = from + delta;
  while (pairs[to]?.box) to += delta;
  return !pairs[to] || (type === 'transform' && example && Math.min(from, to) === 0) ? null : to;
}
/** A statement, a pair, an operation, a bar or a problem's question one place earlier or later, its answer with it. */
export const movePair = (pairId: string, delta: -1 | 1): QuestionEdit => (question) => {
  const to = pairBeside(question, pairId, delta);
  if (to === null) return question;
  const from = question.pairs.findIndex((pair) => pair.id === pairId);
  const moved = { ...question, pairs: swapped(question.pairs, from, to) };
  return question.type === 'matching' && question.pairs.every(matchRowShown)
    ? withOrder(moved, orderKept(printOrder(question, matchSeed(question), question.pairs.length), from, to)) : moved;
};
/** A sentence one place earlier or later in the right order. */
export const moveSentence = (index: number, delta: -1 | 1): QuestionEdit => (question) => {
  const { sentences } = question;
  if (sentences[index] === undefined || sentences[index + delta] === undefined) return question;
  const moved = { ...question, sentences: swapped(sentences, index, index + delta) };
  return sentences.every((sentence) => sentence.trim()) ? withOrder(moved, orderKept(printOrder(question, question.id, sentences.length), index, index + delta)) : moved;
};
/** What a second column is mixed under (`printOrder`). */
export const matchSeed = ({ id }: Pick<ExamPaperQuestion, 'id'>) => `${id}:match`;
export const bankSeed = ({ id }: Pick<ExamPaperQuestion, 'id'>) => `${id}:bank`;
/** The order of the pupils' copy with the item printed at `at` one place earlier or later; null at the end, or where every item would stand in its right place. */
export function printedMoved(question: Pick<ExamPaperQuestion, 'order'>, seed: string, count: number, at: number, delta: -1 | 1): number[] | null {
  const order = printOrder(question, seed, count);
  if (order[at] === undefined || order[at + delta] === undefined) return null;
  const next = swapped(order, at, at + delta);
  return inOrder(next) ? null : next;
}
export const withPrintedOrder = (order: number[]): QuestionEdit => (question) => ({ ...question, order });
/** A table's row one place earlier or later, its answers with it. */
export const moveTableRow = (row: number, delta: -1 | 1): QuestionEdit => (question) => (question.table.rows[row] && question.table.rows[row + delta]
  ? { ...question, table: { ...question.table, rows: swapped(question.table.rows, row, row + delta) } } : question);

/** A statement, a matching or a transform row more. */
export const addPair = (id: string, after?: string): QuestionEdit => (question) => ({
  ...question, pairs: putAfter(question.pairs, { id, left: '', right: '' }, (pair) => pair.id === after, EXAM_PAPER_LIMITS.pairs),
});
export const removePair = (id: string): QuestionEdit => (question) => ({ ...question, pairs: question.pairs.filter((pair) => pair.id !== id) });

const calculated = (text: string, remainder: string) => { const calculation = readCalculation(text); return calculation && resultText(calculation, remainder); };
/**
 * An operation typed on the paper, its result worked out with it. A result the
 * teacher typed (rounded, with its unit) stays as it is; the one worked out
 * before follows the operation, and leaves when it can no longer be.
 */
export const withOperation = (pairId: string, text: string, remainder: string): QuestionEdit => (question) => ({
  ...question,
  pairs: question.pairs.map((pair) => {
    if (pair.id !== pairId) return pair;
    const typed = pair.right.trim();
    const worked = !typed || typed === calculated(pair.left, remainder);
    return { ...pair, left: text, right: worked ? calculated(text, remainder) ?? '' : pair.right };
  }),
});
/** Every operation without a result given its own, where it can be worked out. */
export const withResults = (remainder: string): QuestionEdit => (question) => ({
  ...question,
  pairs: question.pairs.map((pair) => (pair.right.trim() ? pair : { ...pair, right: calculated(pair.left, remainder) ?? '' })),
});

// ---- a picture and its numbered points --------------------------------------

/** The picture as wide as asked, in whole per cents of the writing width. */
export const withImageWidth = (width: number): QuestionEdit => (question) => (question.image
  ? { ...question, image: { ...question.image, width: Math.round(Math.min(EXAM_PAPER_LIMITS.imageWidthMax, Math.max(EXAM_PAPER_LIMITS.imageWidthMin, width))) } }
  : question);
export const withoutImage: QuestionEdit = ({ image: _removed, pictureLine: _line, ...question }) => question;

const withPoints = (change: (points: ExamPaperLabel[]) => ExamPaperLabel[]): QuestionEdit => (question) => ({ ...question, labels: change(question.labels ?? []) });
/** A point more, after the others, at a place in per cent of the picture. */
export const addPoint = (id: string, x: number, y: number) => withPoints((points) => (points.length < EXAM_PAPER_LIMITS.labels
  ? [...points, { id, x: labelPlace(x), y: labelPlace(y), text: '' }] : points));
export const movePoint = (id: string, x: number, y: number) => withPoints((points) => points.map((point) => (point.id === id ? { ...point, x: labelPlace(x), y: labelPlace(y) } : point)));
export const removePoint = (id: string) => withPoints((points) => points.filter((point) => point.id !== id));
export const withPointName = (id: string, text: string) => withPoints((points) => points.map((point) => (point.id === id ? { ...point, text } : point)));

/** A bar's value as the papers write it: « 7,5 ». */
export const barText = (value: number) => String(Number(value.toFixed(6))).replace('.', ',');

export const addSentence = (after?: number): QuestionEdit => (question) => ({
  ...question, sentences: putAfter(question.sentences, '', (_, index) => index === after, EXAM_PAPER_LIMITS.sentences),
});
export const removeSentence = (index: number): QuestionEdit => (question) => ({ ...question, sentences: question.sentences.filter((_, at) => at !== index) });

/** A problem's rows, its boxes among them: one saved before boxes were rows prints one under each question. */
export const problemPairs = (question: ExamPaperQuestion): ExamPaperPair[] => (problemFlows(question)
  ? question.pairs
  : problemRows(question).flatMap((row) => [row.id.endsWith(':only') ? { ...row, id: newPaperId() } : row, problemBox()]));
/** A question or an answer box at a problem's end. */
export const addProblemRow = (row: ExamPaperPair): QuestionEdit => (question) => {
  const pairs = problemPairs(question);
  return { ...question, pairs: pairs.length < EXAM_PAPER_LIMITS.pairs ? [...pairs, row] : pairs };
};

/**
 * A fill-in question's words with a blank made at the selection: the words
 * selected become its answer; nothing selected, an empty one. On a blank, it
 * is taken away and its answer stays as words. Null across a blank or a line.
 */
export function toggleBlankAt(value: string, start: number, end: number): { value: string; start: number; end: number } | null {
  for (const match of value.matchAll(/\{([^{}\n]*)\}/gu)) {
    const [open, close] = [match.index, match.index + match[0].length];
    if (start < end ? open <= start && end <= close : open < start && start < close) {
      return { value: `${value.slice(0, open)}${match[1]}${value.slice(close)}`, start: open, end: open + match[1].length };
    }
  }
  let [from, to] = [start, end];
  while (from < to && /\s/u.test(value[from])) from += 1;
  while (to > from && /\s/u.test(value[to - 1])) to -= 1;
  const words = value.slice(from, to);
  if (/[{}\n]/u.test(words)) return null;
  const after = to + 2;
  return { value: `${value.slice(0, from)}{${words}}${value.slice(to)}`, start: after, end: after };
}

/** A question's text on the paper, by its name in it (paperTexts). */
export type IssuePlaceOnPaper = { at: string } | null;

/** Where on the paper a warning is mended: the first text it lacks; null where choosing the question shows it. */
export function issueOnPaper(question: ExamPaperQuestion, issue: QuestionIssue | 'key' | undefined): IssuePlaceOnPaper {
  if (issue === 'prompt' || issue === 'blank') return { at: 'prompt' };
  if (issue === undefined || issue === 'points') return null;
  if (question.type === 'label') {
    const unnamed = issue === 'labels' && question.labels?.find((label) => !label.text.trim());
    return unnamed ? { at: `label:${unnamed.id}` } : null;
  }
  if (question.type === 'operations') {
    const wrong = operationChecks(question).find((check) => check.status === 'mismatch');
    if (issue === 'result') return wrong ? { at: `pair:${wrong.id}:right` } : null;
    const empty = question.pairs.find((pair) => !pair[issue === 'key' && pair.left.trim() ? 'right' : 'left'].trim());
    return empty ? { at: `pair:${empty.id}:${empty.left.trim() ? 'right' : 'left'}` } : null;
  }
  if (question.type === 'chart') {
    if (issue === 'key') return { at: 'expected' };
    const bar = issue === 'bars' && question.pairs.find((pair) => !pair.left.trim() || chartValue(pair.right) === null);
    return bar ? { at: `pair:${bar.id}:${bar.left.trim() ? 'right' : 'left'}` } : null;
  }
  const missing = (['left', 'right'] as const).flatMap((side) => question.pairs.filter((pair) => !pair.box && !pair[side].trim() && !pair[side === 'left' ? 'leftPicture' : 'rightPicture'])
    .map((pair) => ({ at: `pair:${pair.id}:${side}` })));
  switch (question.type) {
    case 'mcq': {
      const empty = issue === 'choices' && question.choices.find((choice) => !choice.text.trim() && !choice.picture);
      return empty ? { at: `choice:${empty.id}` } : null;
    }
    case 'reorder': {
      const empty = question.sentences.findIndex((sentence) => !sentence.trim());
      return empty < 0 ? null : { at: `sentence:${empty}` };
    }
    case 'matching': case 'transform': return missing[0] ?? null;
    case 'problem': return missing.find(({ at }) => at.endsWith(':right')) ?? { at: 'expected' };
    case 'short_answer': case 'writing': return issue === 'key' ? { at: 'expected' } : null;
    default: return null;
  }
}

/**
 * Whether a question's text (paperTexts' name for it) is an answer the pupils'
 * copy never prints: on najm-editor's sheet it is there to type only while the
 * answer key is shown.
 */
export function isAnswerField(question: ExamPaperQuestion, at: string): boolean {
  if (at === 'expected' || at.startsWith('label:')) return true;
  if (question.type === 'classify') return at.startsWith('cell:');
  if (!at.startsWith('pair:') || !at.endsWith(':right')) return false;
  // The example's answer is printed for the pupils.
  if (question.type === 'transform') return !(question.example && at === `pair:${question.pairs[0]?.id}:right`);
  return question.type === 'operations' || question.type === 'problem';
}
