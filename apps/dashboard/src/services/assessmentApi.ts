import { EXAM_PAPER_READS, type ExamPaper, type ExamPaperRevision, type ExamPaperVersion } from '@sms/contracts';
import { api } from './http';

export const getAssessmentsApi = async () => {
  const res = await api.get('/assessments');
  return res.data;
};

export const getAssessmentByIdApi = async (id: string) => {
  const res = await api.get(`/assessments/${id}`);
  return res.data;
};

export const getTodayAssessmentsApi = async () => {
  const res = await api.get('/assessments/today');
  return res.data;
};

export const getUpcomingAssessmentsApi = async () => {
  const res = await api.get('/assessments/upcoming');
  return res.data;
};

export const getDueThisWeekAssessmentsApi = async () => {
  const res = await api.get('/assessments/due-this-week');
  return res.data;
};

export const getOverdueAssessmentsApi = async () => {
  const res = await api.get('/assessments/overdue');
  return res.data;
};

export const getAssessmentsByClassApi = async (classId: string) => {
  const res = await api.get(`/assessments/class/${classId}`);
  return res.data;
};

export const getAssessmentsBySectionApi = async (sectionId: string) => {
  const res = await api.get(`/assessments/section/${sectionId}`);
  return res.data;
};

export const getAssessmentsBySubjectApi = async (subjectId: string) => {
  const res = await api.get(`/assessments/subject/${subjectId}`);
  return res.data;
};

export const getAssessmentsByTeacherApi = async (teacherId: string) => {
  const res = await api.get(`/assessments/teacher/${teacherId}`);
  return res.data;
};

export const createAssessmentApi = async (data) => {
  const res = await api.post('/assessments', data);
  return res.data;
};

export const updateAssessmentApi = async (data) => {
  const res = await api.put(`/assessments/${data.id}`, data);
  return res.data;
};

export const deleteAssessmentApi = async (id: string) => {
  const res = await api.delete(`/assessments/${id}`);
  return res.data;
};

export const deleteBulkAssessmentsApi = async (ids: string[]) => {
  const res = await api.delete('/assessments/bulk', { data: ids });
  return res.data;
};

export const deleteAllAssessmentsApi = async () => {
  const res = await api.delete('/assessments');
  return res.data;
};

export const seedDemoAssessmentsApi = async (data) => {
  const res = await api.post('/assessments/seed', data);
  return res.data;
};

/** The assessment's paper, written in the exam builder: its draft and its published version. */
export const getAssessmentPaperApi = async (id: string) => {
  const res = await api.get(`/assessments/${id}/paper`);
  return res.data;
};

export const saveAssessmentPaperApi = async ({ id, paper, revision }: { id: string; paper: unknown; revision: ExamPaperRevision }) => {
  const res = await api.put(`/assessments/${id}/paper`, { paper, reads: EXAM_PAPER_READS, ...revision });
  return res.data;
};

export const publishAssessmentPaperApi = async (id: string, revision: ExamPaperRevision) => {
  const res = await api.post(`/assessments/${id}/paper/publish`, { supportsFreeText: true, reads: EXAM_PAPER_READS, ...revision });
  return res.data;
};

/** The paper's earlier versions, the last first, without what they hold. */
export const getAssessmentPaperVersionsApi = async (id: string) => {
  const res = await api.get(`/assessments/${id}/paper/versions`);
  return res.data as { data: ExamPaperVersion[] };
};

export const getAssessmentPaperVersionApi = async (id: string, versionId: string) => {
  const res = await api.get(`/assessments/${id}/paper/versions/${versionId}`);
  return res.data as { data: ExamPaper };
};

/** Keeps the save `revision` names among the paper's versions: 409 when there is a newer one. */
export const keepAssessmentPaperVersionApi = async (id: string, revision: ExamPaperRevision) => {
  const res = await api.post(`/assessments/${id}/paper/versions`, { reads: EXAM_PAPER_READS, ...revision });
  return res.data;
};
