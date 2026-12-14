import type { ExamPaperQuestion } from '@sms/contracts';
import { markBlanks, unmarkBlanks } from './examPaperModel';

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
