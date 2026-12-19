import { spellcheckLanguage, type ExamPaper, type ExamPaperQuestion, type SpellcheckIssue, type SpellcheckMatch, type SpellcheckText } from '@sms/contracts';
import { partTexts, readingText, type PaperText, type TextPlace } from './paperTexts';

/**
 * The exam builder's spelling and grammar check: which of the paper's texts
 * are sent, where each finding is on the paper, and a correction applied to
 * the text it was found in. Pure functions; the server asks LanguageTool.
 */

export type SpellPlace = TextPlace;
/** One text of the paper the teacher wrote, where it is, and how to write it back. */
export type SpellField = Pick<PaperText, 'key' | 'place' | 'text' | 'write'>;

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

/** Whether a question's text is words to check: an instruction always, not a calculation, nor single words to sort. */
const isChecked = ({ place, type }: PaperText) => place.kind !== 'question' || place.field === 'prompt'
  || !(type && NUMERIC_TYPES.has(type)) && !(type === 'classify' && place.field === 'table');

/**
 * Every text of the paper the teacher wrote and the paper prints, in paper
 * order, blank ones and fragments (`MIN_LETTERS`) left out.
 */
export function spellFields(paper: ExamPaper): SpellField[] {
  const texts = [...readingText(paper), ...partTexts(paper).flatMap((part) => [part.title, ...part.questions.flatMap((question) => question.texts)])];
  return texts.filter((field) => isChecked(field) && (field.text.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETTERS);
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
