import { z } from 'zod';
import { TEACHER_FILE_LIMITS, teacherFileName } from '@sms/contracts';

/** A file's new name. Its extension is kept, so it is not asked for. */
export const createTeacherFileNameSchema = (t: (key: string) => string) => z.object({
  name: z.string().trim().max(TEACHER_FILE_LIMITS.name)
    .refine((name) => teacherFileName(name).length > 0, t('teacherFiles.nameRequired')),
});
export type TeacherFileNameValues = z.infer<ReturnType<typeof createTeacherFileNameSchema>>;

/** A new lesson: its title, and the language it is written in, which sets its direction. */
export const LESSON_LANGUAGE_VALUES = ['fr', 'ar', 'en', 'es'] as const;
export const createLessonSchema = (t: (key: string) => string) => createTeacherFileNameSchema(t).extend({
  language: z.enum(LESSON_LANGUAGE_VALUES),
});
export type LessonValues = z.infer<ReturnType<typeof createLessonSchema>>;
