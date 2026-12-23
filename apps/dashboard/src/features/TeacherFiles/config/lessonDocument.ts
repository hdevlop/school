import { createDocument, type EditorDocument } from 'najm-editor';
import { redrawPicture } from 'najm-editor/react';
import { WRITING_FONTS } from '@/features/Exams/paper/config/writingFonts';
import type { LessonValues } from './teacherFileSchemas';

/** The fonts a lesson is written in, by the names Word gives them: a Word file read or written keeps its own. */
export const LESSON_FONTS = Object.fromEntries(Object.values(WRITING_FONTS).map(({ word, stack }) => [word, stack]));
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const blankLesson = (language: LessonValues['language']): EditorDocument => createDocument({ language, page: { numbers: 'total' } });

/** Why a Word file cannot be opened, as `examPaper.word.refused` words it. */
export async function wordRefusal(error: unknown) {
  const { DocxError } = await import('najm-editor/docx');
  if (!(error instanceof DocxError)) return 'damaged';
  switch (error.reason) {
    case 'legacy': case 'encrypted': return 'protected';
    case 'notDocx': case 'macro': case 'damaged': case 'tooLarge': case 'tooLong': case 'empty': return error.reason;
    default: return 'damaged';
  }
}

/** A Word file as a lesson, read on this device, and how many things of it were left out. */
export async function lessonFromWord(file: Blob) {
  const { importDocx } = await import('najm-editor/docx');
  const { document, notices } = await importDocx(await file.arrayBuffer(), { preparePicture: redrawPicture });
  const lost = notices.filter(({ severity }) => severity === 'loss').reduce((sum, { count }) => sum + count, 0);
  return { document, lost };
}

/** A lesson's Word file; `whole` is false when a picture could not be put in it. */
export async function lessonToWord(document: EditorDocument, title: string) {
  const { DocxError, exportDocx } = await import('najm-editor/docx');
  const options = { title, preparePicture: redrawPicture };
  const blobOf = (bytes: Uint8Array) => new Blob([bytes.slice().buffer], { type: DOCX_TYPE });
  try {
    return { blob: blobOf((await exportDocx(document, options)).bytes), whole: true };
  } catch (error) {
    if (!(error instanceof DocxError) || error.reason !== 'pictures') throw error;
    return { blob: blobOf((await exportDocx(document, { ...options, leaveOut: error.detail })).bytes), whole: false };
  }
}
