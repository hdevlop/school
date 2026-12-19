import { EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperQuestion, type ExamQuestionType } from '@sms/contracts';
import { questionNumbers, rowShown, updatePart, updateQuestion } from './examPaperModel';
import { patchText } from './paperBold';

/**
 * The texts of a paper's reading text, parts and questions, each where it is
 * and how to write it back: what the spelling check and Find and replace go
 * through. Free writing is blocks of its own (paperFreeText). What the exam
 * sets (its name, subject, level, session) is the exam's, and not here.
 */

/** The part of a question a text is: its prompt, answer key, a choice, a sentence, a row, a table cell or a picture's point. */
export type QuestionTextField = 'prompt' | 'expected' | 'choice' | 'sentence' | 'pair' | 'table' | 'label';

export type TextPlace =
  | { kind: 'text'; field: 'body' }
  | { kind: 'part'; partId: string; index: number }
  | { kind: 'question'; questionId: string; number: number; field: QuestionTextField };

export interface PaperText {
  /** Stable while the paper is edited: its block's key (paperPages' BLOCK), then its own name in it, as `EditableText` is told (`at`). */
  key: string;
  place: TextPlace;
  text: string;
  write: (paper: ExamPaper, text: string) => ExamPaper;
  /** The longest it may be, as the server takes it. */
  limit: number;
  /** An answer, which the pupils' copy does not print. A table cell holds its own between braces, beside what it prints. */
  answer?: boolean;
  /** Its question's type. */
  type?: ExamQuestionType;
}

/** Types whose rows are words on both sides. */
const WORD_PAIR_TYPES = new Set<ExamQuestionType>(['matching', 'transform', 'problem']);

function questionTexts(question: ExamPaperQuestion, number: number): PaperText[] {
  const texts: PaperText[] = [];
  const add = (name: string, field: QuestionTextField, text: string, limit: number, update: (current: ExamPaperQuestion, text: string) => ExamPaperQuestion, answer = false) => texts.push({
    key: `q:${question.id}:${name}`, place: { kind: 'question', questionId: question.id, number, field }, text, limit, type: question.type, ...(answer ? { answer } : {}),
    write: (paper, next) => updateQuestion(paper, question.id, (current) => update(current, next)),
  });
  add('prompt', 'prompt', question.prompt, EXAM_PAPER_LIMITS.prompt, (current, text) => ({ ...current, prompt: text }));
  add('expected', 'expected', question.expected, EXAM_PAPER_LIMITS.expected, (current, text) => ({ ...current, expected: text }), true);
  if (question.type === 'mcq') {
    for (const choice of question.choices) {
      add(`choice:${choice.id}`, 'choice', choice.text, EXAM_PAPER_LIMITS.choiceText,
        (current, text) => ({ ...current, choices: current.choices.map((item) => (item.id === choice.id ? { ...item, text } : item)) }));
    }
  }
  if (question.type === 'reorder') {
    question.sentences.forEach((sentence, index) => add(`sentence:${index}`, 'sentence', sentence, EXAM_PAPER_LIMITS.sentence,
      (current, text) => ({ ...current, sentences: current.sentences.map((item, at) => (at === index ? text : item)) })));
  }
  if (['true_false', 'operations', 'chart'].includes(question.type) || WORD_PAIR_TYPES.has(question.type)) {
    // A true/false row's right side is "true" or "false", and a bar's the number it is drawn from: not words.
    const sides = question.type === 'true_false' || question.type === 'chart' ? (['left'] as const) : (['left', 'right'] as const);
    // The second column of a matching question is printed, and the worked example of a transform one.
    const example = question.type === 'transform' && question.example ? question.pairs.find(rowShown)?.id : undefined;
    for (const pair of question.pairs) {
      for (const side of sides) {
        add(`pair:${pair.id}:${side}`, 'pair', pair[side], EXAM_PAPER_LIMITS.pairText,
          (current, text) => ({ ...current, pairs: current.pairs.map((item) => (item.id === pair.id ? { ...item, [side]: text } : item)) }),
          side === 'right' && question.type !== 'matching' && pair.id !== example);
      }
    }
  }
  if (question.type === 'label') {
    for (const label of question.labels ?? []) {
      add(`label:${label.id}`, 'label', label.text, EXAM_PAPER_LIMITS.pairText,
        (current, text) => ({ ...current, labels: (current.labels ?? []).map((item) => (item.id === label.id ? { ...item, text } : item)) }), true);
    }
  }
  if (question.type === 'table' || question.type === 'classify') {
    question.table.columns.forEach((column, index) => add(`column:${index}`, 'table', column, EXAM_PAPER_LIMITS.cell,
      (current, text) => ({ ...current, table: { ...current.table, columns: current.table.columns.map((item, at) => (at === index ? text : item)) } })));
    question.table.rows.forEach((row, rowIndex) => row.forEach((cell, cellIndex) => add(`cell:${rowIndex}:${cellIndex}`, 'table', cell, EXAM_PAPER_LIMITS.cell,
      (current, text) => ({
        ...current,
        table: { ...current.table, rows: current.table.rows.map((items, at) => (at === rowIndex ? items.map((item, column) => (column === cellIndex ? text : item)) : items)) },
      }))));
  }
  return texts;
}

/** The reading text's body: the paper prints no title or source for it. Its styled words move with the words. */
export const readingText = (paper: ExamPaper): PaperText[] => (paper.text.none ? [] : [{
  key: 'text:body', place: { kind: 'text', field: 'body' }, text: paper.text.body, limit: EXAM_PAPER_LIMITS.textBody,
  write: (current, text) => ({ ...current, text: patchText(current.text, { body: text }) }),
}]);

/** Each part's title, then its questions' texts, question by question, in paper order. */
export function partTexts(paper: ExamPaper): { partId: string; title: PaperText; questions: { id: string; texts: PaperText[] }[] }[] {
  const numbers = questionNumbers(paper);
  return paper.parts.map((part, index) => ({
    partId: part.id,
    title: {
      key: `part:${part.id}:title`, place: { kind: 'part', partId: part.id, index }, text: part.title, limit: EXAM_PAPER_LIMITS.partTitle,
      write: (current, text) => updatePart(current, part.id, { title: text }),
    },
    questions: part.questions.map((question) => ({ id: question.id, texts: questionTexts(question, numbers.get(question.id) ?? 0) })),
  }));
}
