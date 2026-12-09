import { spellcheckLanguage, type ExamPaper, type ExamPaperQuestion, type SpellcheckIssue, type SpellcheckMatch, type SpellcheckText } from '@sms/contracts';
import { questionNumbers, updatePart, updateQuestion } from './examPaperModel';
import { patchText } from './paperBold';

/**
 * The exam builder's spelling and grammar check: which of the paper's texts
 * are sent, where each finding is on the paper, and a correction applied to
 * the text it was found in. Pure functions; the server asks LanguageTool.
 */

/** The part of a question a text is: its prompt, answer key, a choice, a sentence, a row, a table cell or a picture's point. */
export type SpellQuestionField = 'prompt' | 'expected' | 'choice' | 'sentence' | 'pair' | 'table' | 'label';

export type SpellPlace =
  | { kind: 'text'; field: 'body' }
  | { kind: 'part'; partId: string; index: number }
  | { kind: 'question'; questionId: string; number: number; field: SpellQuestionField };

/** One text of the paper the teacher wrote, where it is, and how to write it back. */
export interface SpellField {
  /** Stable while the paper is edited: the same text has the same key. */
  key: string;
  place: SpellPlace;
  text: string;
  write: (paper: ExamPaper, text: string) => ExamPaper;
}

/** One finding, placed in the paper. */
export interface SpellFinding {
  /** Unique in one check. */
  id: string;
  field: SpellField;
  offset: number;
  length: number;
  /** The text found, as it was checked: a correction applies only while the field still holds it there. */
  word: string;
  issue: SpellcheckIssue;
  message: string;
  replacements: string[];
}

/**
 * Fewer letters than this is a fragment, not a word to check: a table cell
 * holding "ال" or "un", a blank to fill, a number.
 */
export const MIN_LETTERS = 3;

/** Types whose pairs and answer key are numbers, labels and values: nothing to check there. */
const NUMERIC_TYPES = new Set<ExamPaperQuestion['type']>(['operations', 'chart']);
/** Types whose pairs are words on both sides. */
const WORD_PAIR_TYPES = new Set<ExamPaperQuestion['type']>(['matching', 'transform', 'problem']);

function questionFields(question: ExamPaperQuestion, number: number): SpellField[] {
  const place = (field: SpellQuestionField) => ({ kind: 'question' as const, questionId: question.id, number, field });
  const edit = (update: (current: ExamPaperQuestion, text: string) => ExamPaperQuestion) =>
    (paper: ExamPaper, text: string) => updateQuestion(paper, question.id, (current) => update(current, text));
  const fields: SpellField[] = [{
    key: `q:${question.id}:prompt`, place: place('prompt'), text: question.prompt,
    write: edit((current, text) => ({ ...current, prompt: text })),
  }];
  if (!NUMERIC_TYPES.has(question.type)) {
    fields.push({
      key: `q:${question.id}:expected`, place: place('expected'), text: question.expected,
      write: edit((current, text) => ({ ...current, expected: text })),
    });
  }
  if (question.type === 'mcq') {
    for (const choice of question.choices) {
      fields.push({
        key: `q:${question.id}:choice:${choice.id}`, place: place('choice'), text: choice.text,
        write: edit((current, text) => ({ ...current, choices: current.choices.map((item) => (item.id === choice.id ? { ...item, text } : item)) })),
      });
    }
  }
  if (question.type === 'reorder') {
    question.sentences.forEach((sentence, index) => fields.push({
      key: `q:${question.id}:sentence:${index}`, place: place('sentence'), text: sentence,
      write: edit((current, text) => ({ ...current, sentences: current.sentences.map((item, at) => (at === index ? text : item)) })),
    }));
  }
  if (question.type === 'true_false' || WORD_PAIR_TYPES.has(question.type)) {
    // A true/false row's right side is "true" or "false", not words.
    const sides = question.type === 'true_false' ? (['left'] as const) : (['left', 'right'] as const);
    for (const pair of question.pairs) {
      for (const side of sides) {
        fields.push({
          key: `q:${question.id}:pair:${pair.id}:${side}`, place: place('pair'), text: pair[side],
          write: edit((current, text) => ({ ...current, pairs: current.pairs.map((item) => (item.id === pair.id ? { ...item, [side]: text } : item)) })),
        });
      }
    }
  }
  if (question.type === 'label') {
    for (const label of question.labels ?? []) {
      fields.push({
        key: `q:${question.id}:label:${label.id}`, place: place('label'), text: label.text,
        write: edit((current, text) => ({ ...current, labels: (current.labels ?? []).map((item) => (item.id === label.id ? { ...item, text } : item)) })),
      });
    }
  }
  if (question.type === 'table') {
    question.table.columns.forEach((column, index) => fields.push({
      key: `q:${question.id}:column:${index}`, place: place('table'), text: column,
      write: edit((current, text) => ({ ...current, table: { ...current.table, columns: current.table.columns.map((item, at) => (at === index ? text : item)) } })),
    }));
    question.table.rows.forEach((row, rowIndex) => row.forEach((cell, cellIndex) => fields.push({
      key: `q:${question.id}:cell:${rowIndex}:${cellIndex}`, place: place('table'), text: cell,
      write: edit((current, text) => ({
        ...current,
        table: { ...current.table, rows: current.table.rows.map((items, at) => (at === rowIndex ? items.map((item, column) => (column === cellIndex ? text : item)) : items)) },
      })),
    })));
  }
  return fields;
}

/**
 * Every text of the paper the teacher wrote and the paper prints, in paper
 * order, blank ones and fragments (`MIN_LETTERS`) left out. What the exam sets (its name, subject, level,
 * session) is the exam's and is not checked here.
 */
export function spellFields(paper: ExamPaper): SpellField[] {
  const fields: SpellField[] = [];
  if (!paper.text.none) {
    // The body alone: the paper prints no title or source for its text.
    fields.push({
      key: 'text:body', place: { kind: 'text', field: 'body' }, text: paper.text.body,
      // A corrected reading text moves its bold runs with the words.
      write: (current, text) => ({ ...current, text: patchText(current.text, { body: text }) }),
    });
  }
  const numbers = questionNumbers(paper);
  paper.parts.forEach((part, index) => {
    fields.push({
      key: `part:${part.id}:title`, place: { kind: 'part', partId: part.id, index }, text: part.title,
      write: (current, text) => updatePart(current, part.id, { title: text }),
    });
    for (const question of part.questions) fields.push(...questionFields(question, numbers.get(question.id) ?? 0));
  });
  return fields.filter((field) => (field.text.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETTERS);
}

/** An English paper's Latin text is checked in English; any other in French. */
export function latinLanguage(paper: ExamPaper): 'fr' | 'en' {
  return /anglais|english|إنجليزي|انجليزي/iu.test(paper.header.subject) ? 'en' : 'fr';
}

/** What the server is sent: each field's text in its own language. */
export function spellRequest(paper: ExamPaper, fields: readonly SpellField[]): SpellcheckText[] {
  const latin = latinLanguage(paper);
  return fields.map((field) => ({ language: spellcheckLanguage(field.text, latin), text: field.text }));
}

/** The server's findings, placed on the fields they were sent from. */
export function spellFindings(fields: readonly SpellField[], matches: readonly SpellcheckMatch[]): SpellFinding[] {
  return matches.flatMap((match, at) => {
    const field = fields[match.index];
    if (!field || match.offset < 0 || match.length <= 0 || match.offset + match.length > field.text.length) return [];
    return [{
      id: `${field.key}@${match.offset}#${at}`,
      field,
      offset: match.offset,
      length: match.length,
      word: field.text.slice(match.offset, match.offset + match.length),
      issue: match.issue,
      message: match.message,
      replacements: match.replacements,
    }];
  });
}

/** The words around a finding, for the list: up to `around` characters each side, cut at a word. */
export function findingContext(finding: Pick<SpellFinding, 'field' | 'offset' | 'length'>, around = 40) {
  const { text } = finding.field;
  const wordEnd = finding.offset + finding.length;
  let start = Math.max(0, finding.offset - around);
  let end = Math.min(text.length, wordEnd + around);
  if (start > 0) {
    const space = text.indexOf(' ', start);
    if (space !== -1 && space < finding.offset) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space > wordEnd) end = space;
  }
  return {
    before: `${start > 0 ? '…' : ''}${text.slice(start, finding.offset)}`.replace(/\s+/gu, ' '),
    word: text.slice(finding.offset, wordEnd),
    after: `${text.slice(wordEnd, end)}${end < text.length ? '…' : ''}`.replace(/\s+/gu, ' '),
  };
}

/**
 * The paper with one finding corrected, or null when its text has changed
 * since the check (the correction would land on the wrong words).
 */
export function applyCorrection(paper: ExamPaper, finding: SpellFinding, replacement: string): ExamPaper | null {
  const field = spellFields(paper).find((item) => item.key === finding.field.key);
  if (!field || field.text.slice(finding.offset, finding.offset + finding.length) !== finding.word) return null;
  const text = field.text.slice(0, finding.offset) + replacement + field.text.slice(finding.offset + finding.length);
  return field.write(paper, text);
}

/**
 * The findings left once one is corrected: the others in the same text read
 * the corrected text and move by the change in length, and one overlapping
 * the corrected words is gone.
 */
export function afterCorrection(findings: readonly SpellFinding[], fixed: SpellFinding, replacement: string): SpellFinding[] {
  const end = fixed.offset + fixed.length;
  const shift = replacement.length - fixed.length;
  const field = { ...fixed.field, text: fixed.field.text.slice(0, fixed.offset) + replacement + fixed.field.text.slice(end) };
  return findings.flatMap((finding) => {
    if (finding.id === fixed.id) return [];
    if (finding.field.key !== fixed.field.key) return [finding];
    if (finding.offset + finding.length <= fixed.offset) return [{ ...finding, field }];
    if (finding.offset >= end) return [{ ...finding, field, offset: finding.offset + shift }];
    return [];
  });
}

/**
 * The findings left once one is ignored. An unknown word ignored is ignored
 * everywhere, as a pupil's or a place's name; grammar is ignored where it is.
 */
export function afterIgnoringWord(findings: readonly SpellFinding[], ignored: SpellFinding): SpellFinding[] {
  const sameWord = (finding: SpellFinding) => ignored.issue === 'spelling' && finding.issue === 'spelling' && finding.word === ignored.word;
  return findings.filter((finding) => finding.id !== ignored.id && !sameWord(finding));
}
