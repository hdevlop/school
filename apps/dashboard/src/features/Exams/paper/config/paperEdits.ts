import { EXAM_PAPER_TEXT_STYLES, type ExamPaperBold, type ExamPaperQuestion, type ExamPaperStyles, type ExamPaperTextStyle } from '@sms/contracts';
import { blankOffsets, markBlanks, unmarkBlanks } from './examPaperModel';
import { isBoldAt, rebaseBold, toggleBold } from './paperBold';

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
