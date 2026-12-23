import { z } from 'zod';

const id = z.string().trim().min(1).max(64);
const name = z.string().trim().min(1).max(300);
/** Whose folder, for the principal and the administrator; anyone else's own is read from their account. */
const staffId = id.optional();
/** The editor's document: `TeacherFileValidator.ensureLesson` reads it whole. */
const content = z.record(z.string(), z.unknown());

export const teacherFileIdParam = z.object({ id });
/** The file travels beside it. */
export const addTeacherFileDto = z.object({ staffId });
export const renameTeacherFileDto = z.object({ name });
export const createLessonDto = z.object({ name, staffId, content }).strict();
export const saveLessonDto = z.object({ content, revision: z.number().int().min(0) }).strict();

export type AddTeacherFileDto = z.infer<typeof addTeacherFileDto>;
export type RenameTeacherFileDto = z.infer<typeof renameTeacherFileDto>;
export type CreateLessonDto = z.infer<typeof createLessonDto>;
export type SaveLessonDto = z.infer<typeof saveLessonDto>;
