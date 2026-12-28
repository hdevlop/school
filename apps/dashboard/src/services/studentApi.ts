import type { MassarLetterhead } from '@sms/contracts';
import { api, formApi } from './http';

export const validateStudentAdmissionApi = async (data: { studentCode: string; classId: string; sectionId: string; yearEnrolledOn: string }) => {
  const res = await api.post('/students/validate-admission', data);
  return res.data;
};

export const getStudentsApi = async () => {
  const res = await api.get('/students');
  return res.data;
};

// The school and its levels as Massar names them, or null before the year's first import.
export const getMassarLetterheadApi = async (): Promise<MassarLetterhead | null> => (await api.get('/massar/letterhead')).data.data ?? null;

// The students enrolled and placed on one day of the year, each with the
// class and section valid that day.
export const getStudentsOnDateApi = async (onDate: string) => {
  const res = await api.get('/students', { params: { onDate } });
  return res.data;
};

export const getStudentByIdApi = async (id) => {
  const res = await api.get(`/students/${id}`);
  return res.data;
};

export const getStudentByCodeApi = async (studentCode) => {
  const res = await api.get(`/students/code/${studentCode}`);
  return res.data;
};

export const getStudentGradesApi = async (id) => {
  const res = await api.get(`/students/${id}/grades`);
  return res.data;
};

export const getStudentAttendanceApi = async (id) => {
  const res = await api.get(`/students/${id}/attendance`);
  return res.data;
};

export const getStudentAssessmentsApi = async (id) => {
  const res = await api.get(`/students/${id}/assessments`);
  return res.data;
};

export const getStudentAnalyticsApi = async (id) => {
  const res = await api.get(`/students/${id}/analytics`);
  return res.data;
};

export const getStudentParentsApi = async (id) => {
  const res = await api.get(`/students/${id}/parents`);
  return res.data;
};

export const createStudentApi = async (data) => {
  const res = await formApi.post('/students', data);
  return res.data;
};

export const importStudentApi = async (data) => {
  const res = await api.post('/students/import', data);
  return res.data;
};

export const updateStudentApi = async (data) => {
  const res = await formApi.put(`/students/${data.id}`, data);
  return res.data;
};

export const deleteStudentApi = async (id) => {
  const res = await api.delete(`/students/${id}`);
  return res.data;
};

export const createBulkStudentsApi = async (data) => {
  const res = await api.post('/students/bulk', data);
  return res.data;
};

export const deleteBulkStudentsApi = async (data) => {
  const payload = Array.isArray(data) ? { ids: data } : data;
  const res = await api.delete('/students/bulk', { data: payload });
  return res.data;
};
