import type { ExamPaper, FreeTextBlock } from '@sms/contracts';
import { BLOCK, readKey } from './paperPages';

/**
 * The paper's outline as the Plan shows it: each part, and each heading of
 * its free writing, with the page it begins on (from 1). `key` names the
 * block on the paper; `offset` the heading's first character in its text.
 */
export type OutlineEntry =
  | { kind: 'part'; key: string; partId: string; title: string; page: number }
  | { kind: 'heading'; key: string; blockId: string; offset: number; title: string; page: number; partId: string | null; beforeQuestionId: string | null };

/**
 * An exercise's own line, written as teachers do without a heading style:
 * « Exercice 2 : », « Partie I », « التمرين الثاني », « الوضعية 1 ».
 */
const EXERCISE = /^(exercice|exercise|ejercicio|partie|part|parte|problème|problem|problema|situation|activité|activity|actividad|التمرين|تمرين|الجزء|الوضعية|وضعية|النشاط|نشاط|المكون)(?=$|[\s:.\-–—0-9٠-٩IVX])/iu;
const SHORT = 80;

/** A paragraph that heads what follows: a heading, or a short line naming an exercise. */
export function isOutlineHeading(block: FreeTextBlock, index: number) {
  const text = block.paragraphs[index]?.trim() ?? '';
  if (!text) return false;
  if (block.layout?.some((item) => item.index === index && item.title)) return true;
  return text.length <= SHORT && EXERCISE.test(text);
}

/** The headings of a text, each with its first character's offset (paragraphs joined by one character). */
function headings(block: FreeTextBlock) {
  const found: { offset: number; title: string }[] = [];
  let offset = 0;
  block.paragraphs.forEach((paragraph, index) => {
    if (isOutlineHeading(block, index)) found.push({ offset, title: paragraph.replace(/\s+/gu, ' ').trim() });
    offset += paragraph.length + 1;
  });
  return found;
}

/**
 * Where each block of the paper is, page by page: a block on several pages
 * lists each of its stretches. `pages` as the preview dealt them, null until
 * measured: everything on page 1 then.
 */
function locate(pages: readonly (readonly string[])[] | null) {
  const where = new Map<string, { page: number; from: number; to: number | null }[]>();
  (pages ?? []).forEach((keys, page) => {
    for (const entry of keys) {
      const { key, range } = readKey(entry);
      const list = where.get(key) ?? [];
      list.push({ page: page + 1, ...range });
      where.set(key, list);
    }
  });
  return where;
}

export function paperOutline(paper: ExamPaper, pages: readonly (readonly string[])[] | null): OutlineEntry[] {
  const where = locate(pages);
  const firstPage = (key: string) => where.get(key)?.[0]?.page;
  const pageOf = (key: string, offset: number) => {
    const stretches = where.get(key);
    if (!stretches?.length) return undefined;
    return (stretches.find((stretch) => offset >= stretch.from && (stretch.to === null || offset < stretch.to)) ?? stretches[0]).page;
  };
  const entries: OutlineEntry[] = [];
  const texts = (partId: string | null, beforeQuestionId: string | null) => {
    for (const block of paper.freeBlocks ?? []) {
      if (block.kind !== 'text' || block.partId !== partId || block.beforeQuestionId !== beforeQuestionId) continue;
      const key = BLOCK.free(block.id);
      for (const heading of headings(block)) {
        entries.push({
          kind: 'heading', key, blockId: block.id, offset: heading.offset, title: heading.title,
          page: pageOf(key, heading.offset) ?? 1, partId, beforeQuestionId,
        });
      }
    }
  };
  // The writing before the parts, then each part: its heading, its writing between and after its questions.
  texts(null, null);
  for (const part of paper.parts) {
    const key = BLOCK.part(part.id);
    const page = firstPage(key) ?? part.questions.map((question) => firstPage(BLOCK.question(question.id))).find((value) => value !== undefined);
    if (part.title.trim()) entries.push({ kind: 'part', key, partId: part.id, title: part.title.trim(), page: page ?? 1 });
    for (const question of part.questions) texts(part.id, question.id);
    texts(part.id, null);
  }
  return entries;
}
