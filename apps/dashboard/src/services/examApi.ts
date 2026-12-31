import { EXAM_PAPER_READS, type ExamPaper, type ExamPaperImport, type ExamPaperImportRequest, type ExamPaperRevision, type ExamPaperVersion, type SpellcheckMatch, type SpellcheckText } from '@sms/contracts';
import { api } from './http';

export const getExamsApi = async () => {
  const res = await api.get('/exams');
  return res.data;
};

export const getExamByIdApi = async (id: string) => {
  const res = await api.get(`/exams/${id}`);
  return res.data;
};

export const getTodayExamsApi = async () => {
  const res = await api.get('/exams/today');
  return res.data;
};

export const getUpcomingExamsApi = async () => {
  const res = await api.get('/exams/upcoming');
  return res.data;
};

export const getExamsBySectionApi = async (sectionId: string) => {
  const res = await api.get(`/exams/section/${sectionId}`);
  return res.data;
};

export const getExamsBySubjectApi = async (subjectId: string) => {
  const res = await api.get(`/exams/subject/${subjectId}`);
  return res.data;
};

export const getExamsByTeacherApi = async (teacherId: string) => {
  const res = await api.get(`/exams/teacher/${teacherId}`);
  return res.data;
};

export const createExamApi = async (data) => {
  const res = await api.post('/exams', data);
  return res.data;
};

export const updateExamApi = async (data) => {
  const res = await api.put(`/exams/${data.id}`, data);
  return res.data;
};

export const deleteExamApi = async (id: string) => {
  const res = await api.delete(`/exams/${id}`);
  return res.data;
};

export const deleteBulkExamsApi = async (ids: string[]) => {
  const res = await api.delete('/exams/bulk', { data: ids });
  return res.data;
};

export const deleteAllExamsApi = async () => {
  const res = await api.delete('/exams');
  return res.data;
};

export const seedDemoExamsApi = async (data) => {
  const res = await api.post('/exams/seed', data);
  return res.data;
};

/** The exam builder's paper: its draft, its published version, and the exams it is written for. */
export const getExamPaperApi = async (id: string) => {
  const res = await api.get(`/exams/${id}/paper`);
  return res.data;
};

/** Saved only over the save `revision` names: the server answers 409 when there is a newer one. */
export const saveExamPaperApi = async ({ id, paper, revision }: { id: string; paper: unknown; revision: ExamPaperRevision }) => {
  const res = await api.put(`/exams/${id}/paper`, { paper, reads: EXAM_PAPER_READS, ...revision });
  return res.data;
};

/** The paper taken away from every section's exam it is written for; the exams stay. */
export const deleteExamPaperApi = async (id: string) => {
  const res = await api.delete(`/exams/${id}/paper`);
  return res.data as { data: { ids: string[] } };
};

/** The builder's spelling and grammar check: the paper's texts in, findings out. */
export const spellcheckExamPaperApi = async (texts: SpellcheckText[]) => {
  const res = await api.post('/exams/paper/spellcheck', { texts });
  return res.data as { data: SpellcheckMatch[] };
};

/**
 * How long the builder waits for a paper to be read: the server waits up to
 * 120 seconds for the model, and a paper of several pages takes 30 to 50.
 */
const IMPORT_TIMEOUT_MS = 150_000;

/** The builder's AI import: a PDF, photos or a Word file's text in, the paper read out; nothing is saved. */
export const importExamPaperApi = async (body: ExamPaperImportRequest) => {
  const res = await api.post('/exams/paper/import', body, { timeout: IMPORT_TIMEOUT_MS });
  return res.data as { data: ExamPaperImport };
};

export const publishExamPaperApi = async (id: string, revision: ExamPaperRevision) => {
  const res = await api.post(`/exams/${id}/paper/publish`, { supportsFreeText: true, reads: EXAM_PAPER_READS, ...revision });
  return res.data;
};

/** The paper's earlier versions, the last first, without what they hold. */
export const getExamPaperVersionsApi = async (id: string) => {
  const res = await api.get(`/exams/${id}/paper/versions`);
  return res.data as { data: ExamPaperVersion[] };
};

export const getExamPaperVersionApi = async (id: string, versionId: string) => {
  const res = await api.get(`/exams/${id}/paper/versions/${versionId}`);
  return res.data as { data: ExamPaper };
};

/** Keeps the save `revision` names among the paper's versions: 409 when there is a newer one. */
export const keepExamPaperVersionApi = async (id: string, revision: ExamPaperRevision) => {
  const res = await api.post(`/exams/${id}/paper/versions`, { reads: EXAM_PAPER_READS, ...revision });
  return res.data;
};
