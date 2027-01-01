import type { ExamPaper, ExamPaperLanguage, ExamPaperQuestion, FreeBlock } from '@sms/contracts';
import { alike } from '../adapter/alike';
import type { WordItem } from './paperWordImport';
import { freeValue, sliceWriting } from './writingFormat';

/**
 * A teacher's correction is often a Word file of its own: the exam again,
 * its answers in red. Imported, it is a paper like any other, and printing it
 * for the pupils would give them the answers. What says so is its heading
 * (« Corrigé », « عناصر الإجابة »), so that heading always stays on the
 * paper, and is asked about before a pupils' copy is made.
 */

/** The longest line that is a heading rather than a sentence. */
const HEADING_LENGTH = 90;
const LABEL = new RegExp([
  // « Corrigé du contrôle 2 », « Contrôle 2 – corrigé »: the word alone says it, unlike « corrige ».
  String.raw`(?<!\p{L})[Cc]orrigé(?!\p{L})`,
  String.raw`(?<!\p{L})CORRIG[EÉ](?![\p{L}])`,
  String.raw`(?<!\p{L})[ÉéEe]l[ée]ments de (?:la )?(?:réponses?|correction)`,
  // « Correction » opens the heading; « la correction de Karim » is a sentence.
  String.raw`^[\s\p{P}]*[Cc]orrection\s*(?:$|[:–—-]\s*$|(?:de l['’]|du |de la |des |et ))`,
  String.raw`^[\s\p{P}]*CORRECTION(?!\p{L})`,
  String.raw`عناصر\s+(?:الإجابة|الاجابة|الأجوبة|التصحيح)`,
  String.raw`^[\s\p{P}]*(?:ال)?تصحيح\s*(?:$|[:–—-]\s*$|(?:ال)?(?:امتحان|إمتحان|فرض|مراقبة|اختبار|تقويم))`,
  String.raw`(?<!\p{L})(?:[Aa]nswer key|ANSWER KEY|[Mm]ark(?:ing)? scheme)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:[Ss]olucionario|[Cc]lave de respuestas|[Hh]oja de respuestas)(?!\p{L})`,
].join('|'), 'u');
/** The heading a line is, when it says the paper is a correction. */
export const correctionLabel = (line: string) => {
  const text = line.replace(/\s+/gu, ' ').trim();
  return text && text.length <= HEADING_LENGTH && LABEL.test(text) ? text : null;
};
/**
 * The same in a question's words, which speak of correcting more often (« Le
 * maître a corrigé les cahiers »): there it opens the line, or follows what
 * sets a heading apart (« Exercice 1 – Corrigé : … »), however long the line.
 */
const questionLabel = (line: string) => {
  const text = line.replace(/\s+/gu, ' ').trim();
  const found = LABEL.exec(text);
  return found && /(?:^|[:–—\-(|])[\s\p{P}]*$/u.test(text.slice(0, found.index)) ? text.slice(0, HEADING_LENGTH) : null;
};
/** « ce6_mahali4_tasshih.docx », « Corrigé contrôle 2.docx »: teachers name the file so. */
const FILE_NAME = /tas+?h?h?i+h|corrig[ée](?!\p{L})|(?<!\p{L})correction(?!\p{L})|تصحيح|عناصر.?ال[إا]جابة|answer.?key/iu;

const HEADINGS: Record<ExamPaperLanguage, string> = { fr: 'Corrigé', ar: 'عناصر الإجابة' };

type Written = { kind: string; paragraphs?: readonly string[]; rows?: readonly (readonly string[])[] };
const linesOf = (block: Written) => (block.paragraphs ?? block.rows?.flat() ?? []).flatMap((text) => text.split(/[\n\u2028]/u));
const labelIn = (block: Written) => { for (const line of linesOf(block)) { const label = correctionLabel(line); if (label) return label; } return null; };
/** How far from the top a file's heading is looked for. */
const TOP = 6;
const labelOf = (items: readonly WordItem[]) => {
  for (const item of items.slice(0, TOP)) { const label = labelIn(item.kind === 'text' ? { kind: item.kind, ...item.fragment } : item); if (label) return label; }
  return null;
};

/**
 * What a Word file that is a correction is headed with: its own heading, or
 * the usual one when only its name, or the paper's own key, says it is one.
 * `null`: it is none.
 */
export function wordCorrection(word: { name: string; items: readonly WordItem[]; heading?: { items: readonly WordItem[] }; notes: readonly { kind: string }[] }, language: ExamPaperLanguage): string | null {
  return labelOf([...(word.heading?.items ?? []), ...word.items])
    ?? (word.notes.some((note) => note.kind === 'answerKey') || FILE_NAME.test(word.name.replace(/[_.]+/gu, ' ')) ? HEADINGS[language] : null);
}

/** The file's writing under its heading: added at the top when the header left out took it away. */
export function underCorrectionLabel(items: WordItem[], label: string | null): WordItem[] {
  if (!label || !items.length || labelOf(items)) return items;
  const words = { paragraphs: [label], runs: [{ start: 0, end: label.length, bold: true as const }] };
  return [{ kind: 'text', fragment: { ...words, layout: [{ index: 0, align: 'center', direction: /[\u0600-\u06ff]/u.test(label) ? 'rtl' : 'ltr' }] } }, ...items];
}

/**
 * The writing without the heading `underCorrectionLabel` put over it, when
 * the header that has it comes back: it is said once. Only as it was made: one
 * the teacher wrote, or changed, stays.
 */
export function withoutAddedLabel(block: FreeBlock | undefined, header: readonly FreeBlock[]): { block: FreeBlock | null } | null {
  if (block?.kind !== 'text') return null;
  const label = header.reduce<string | null>((found, each) => found ?? labelIn(each), null);
  if (!label || block.paragraphs[0] !== label) return null;
  const made = underCorrectionLabel([{ kind: 'text', fragment: { paragraphs: [''] } }], label)[0];
  if (made.kind !== 'text') return null;
  const runs = (block.runs ?? []).filter((run) => run.start < label.length);
  const look = (block.layout ?? []).filter((item) => item.index === 0);
  const plain = runs.length === 1 && runs[0].start === 0 && runs[0].end >= label.length && Object.keys(runs[0]).sort().join() === 'bold,end,start';
  if (!plain || !alike(look, made.fragment.layout)) return null;
  return { block: block.paragraphs.length > 1 ? sliceWriting(block, label.length + 1, freeValue(block).length) : null };
}

const read = new WeakMap<FreeBlock | ExamPaperQuestion, string | null>();
const labelOnce = <T extends FreeBlock | ExamPaperQuestion>(item: T, find: (item: T) => string | null) => {
  if (!read.has(item)) read.set(item, find(item));
  return read.get(item) ?? null;
};
const labelAsked = ({ prompt }: ExamPaperQuestion) => { for (const line of prompt.split(/[\n\u2028]/u)) { const label = questionLabel(line); if (label) return label; } return null; };

/** Where a paper says it is a correction: in its writing (`blockId`), in a question's words (`questionId`), or in an exercise's title. */
export type CorrectionPlace = { partId: string | null; beforeQuestionId: string | null; blockId?: string; questionId?: string };
/**
 * Where, and in which words. Its exercises recognised, the heading may be an
 * exercise's title or a question's words, and says it all the same. A paper
 * typed over is read again only where it changed.
 */
export function paperCorrection(paper: ExamPaper): (CorrectionPlace & { label: string }) | null {
  for (const block of paper.freeBlocks ?? []) {
    const label = labelOnce(block, labelIn);
    if (label) return { label, partId: block.partId, beforeQuestionId: block.beforeQuestionId, blockId: block.id };
  }
  for (const part of paper.parts) {
    const title = correctionLabel(part.title);
    if (title) return { label: title, partId: part.id, beforeQuestionId: null };
    for (const question of part.questions) {
      const label = labelOnce(question, labelAsked);
      if (label) return { label, partId: part.id, beforeQuestionId: null, questionId: question.id };
    }
  }
  return null;
}
