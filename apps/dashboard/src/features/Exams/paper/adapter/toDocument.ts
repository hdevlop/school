import type { ExamPaper, FreeBlock } from '@sms/contracts';
import type { Block, EditorDocument, Json } from 'najm-editor';
import { pageSetup } from '@/features/Exams/paper/config/paperPage';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';
import { answeredOn } from '@/features/Exams/paper/config/questionBelow';
import { BLOCK_ID, documentBlockId, SCHOOL_TYPES } from './schoolHost';

/** A field taken away: what the document does not hold of a paper's block. */
function without<T extends object, K extends keyof T>(item: T, ...keys: K[]): Omit<T, K> {
  const rest = { ...item };
  for (const key of keys) delete rest[key];
  return rest;
}

/** A writing block of the paper as the editor's: its place among the questions is where it stands, not a field. */
export function writingBlock(block: FreeBlock): Block {
  const id = `${BLOCK_ID.free}${block.id}`;
  if (block.kind === 'lines') {
    const { count, ruling, keep } = block;
    return { id, kind: 'extension', type: SCHOOL_TYPES.answerArea, version: 1, data: { count, ruling, ...(keep ? { keep } : {}) } };
  }
  if (block.kind !== 'text') return { ...without(block, 'partId', 'beforeQuestionId'), id } as Block;
  const { layout, ...rest } = without(block, 'partId', 'beforeQuestionId');
  return {
    ...rest, id,
    ...(layout ? { layout: layout.map(({ points, pointsWritten, ...item }) => ({ ...item, ...(points || pointsWritten ? { annotations: { ...(points ? { [SCHOOL_TYPES.points]: points } : {}), ...(pointsWritten ? { [SCHOOL_TYPES.written]: true } : {}) } } : {}) })) } : {}),
  } as Block;
}

/**
 * The paper as the editor's document: its header and its reading text first,
 * as blocks with nothing in them, its writing as the editor's own blocks,
 * each part and question as a reference in its place, the page as the paper
 * sets it (its margins written out: the package's own are others). The
 * header, the reading text, the questions' words and answers, and every
 * other field of the paper stay in School.
 */
export function toDocument(paper: ExamPaper): EditorDocument {
  const { orientation, margins, header, footer, numbers } = pageSetup(paper.header);
  return {
    schemaVersion: 1,
    language: paper.language,
    page: { size: 'A4', orientation, margins, ...(header ? { header } : {}), ...(footer ? { footer } : {}), ...(numbers === 'auto' ? {} : { numbers }) },
    blocks: [
      { id: BLOCK_ID.header, kind: 'extension', type: SCHOOL_TYPES.header, version: 1, data: {} },
      ...(paper.text.none ? [] : [{ id: BLOCK_ID.text, kind: 'extension', type: SCHOOL_TYPES.text, version: 1, data: {} } satisfies Block]),
      ...paperUnits(paper).map((unit, index, units): Block => {
        if (unit.kind === 'title') return { id: documentBlockId(unit.key), kind: 'extension', type: SCHOOL_TYPES.part, version: 1, data: { partId: unit.part.id } satisfies Json };
        if (unit.kind === 'question') {
          const next = units[index + 1];
          return { id: documentBlockId(unit.key), kind: 'extension', type: SCHOOL_TYPES.question, version: 1, data: { questionId: unit.question.id, ...(next && 'block' in next && answeredOn(unit.question, next.block) ? { keep: true } : {}) } satisfies Json };
        }
        return writingBlock(unit.block);
      }),
    ],
  } as EditorDocument;
}
