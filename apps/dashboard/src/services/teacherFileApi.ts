import type { TeacherFile, TeacherLesson } from '@sms/contracts';
import { api, fileRequest, formApi } from './http';

/** The files staff keep in their « Divers » folder: one's own, or everyone's for the principal. Not tied to a school year. */

export const getTeacherFilesApi = async (): Promise<TeacherFile[]> => {
  const res = await api.get('/teacher-files');
  return res.data.data;
};

/** One file a request, so one refused does not take the others with it. */
export const addTeacherFileApi = async ({ file, staffId }: { file: File; staffId?: string }): Promise<TeacherFile> => {
  const res = await formApi.post('/teacher-files', { file, ...(staffId ? { staffId } : {}) });
  return res.data.data;
};

/** Private, so read with the sign-in rather than linked. */
export const getTeacherFileContentApi = async (id: string): Promise<Blob> =>
  (await fileRequest('GET', `/teacher-files/${id}/content`)).blob();

export const createLessonApi = async (lesson: { name: string; staffId?: string; content: unknown }): Promise<TeacherFile> => {
  const res = await api.post('/teacher-files/lessons', lesson);
  return res.data.data;
};

export const getLessonApi = async (id: string): Promise<TeacherLesson> => {
  const res = await api.get(`/teacher-files/${id}/lesson`);
  return res.data.data;
};

/** `revision`: the one written over; the server refuses an older one (409). */
export const saveLessonApi = async (id: string, lesson: { content: unknown; revision: number }): Promise<TeacherFile> => {
  const res = await api.put(`/teacher-files/${id}/lesson`, lesson);
  return res.data.data;
};

export const renameTeacherFileApi = async ({ id, name }: { id: string; name: string }): Promise<TeacherFile> => {
  const res = await api.put(`/teacher-files/${id}`, { name });
  return res.data.data;
};

export const removeTeacherFileApi = async (id: string) => {
  await api.delete(`/teacher-files/${id}`);
};
