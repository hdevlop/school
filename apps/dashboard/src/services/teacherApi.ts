import type { AcademicDegree } from '@sms/contracts'
import { api, formApi } from './http'

export const getTeachersApi = async () => {
  const res = await api.get('/teachers')
  return res.data
}

export const getTeacherByIdApi = async (id) => {
  const res = await api.get(`/teachers/${id}`)
  return res.data
}

export const getTeacherByEmailApi = async (email) => {
  const res = await api.get(`/teachers/email/${email}`)
  return res.data
}

export const getTeacherByCinApi = async (cin) => {
  const res = await api.get(`/teachers/cin/${cin}`)
  return res.data
}

/** What deleting this teacher would erase with them, in every year. */
export type TeacherDeletionImpact = { exams: number; assessments: number; grades: number; attendance: number; lessons: number; homework: number; competencies: number; files: number }
export const getTeacherDeletionImpactApi = async (id: string): Promise<TeacherDeletionImpact> => {
  const res = await api.get(`/teachers/${id}/deletion-impact`)
  // The server's envelope carries the counts in `data`.
  return res.data.data
}

export const getTeacherClassesApi = async (id) => {
  const res = await api.get(`/teachers/${id}/classes`)
  return res.data
}

export const getTeacherTeachersApi = async (id) => {
  const res = await api.get(`/teachers/${id}/teachers`)
  return res.data
}

/** The details a teacher may change on their own record. */
export type OwnTeacherProfile = {
  name: string
  nameAr: string | null
  cin: string | null
  phone: string | null
  address: string | null
  academicDegrees: AcademicDegree[]
  emergencyContact: string | null
  emergencyPhone: string | null
  /** They sign in with the phone, so only the school changes it. */
  phoneIsLogin: boolean
}
export type OwnTeacherProfileChanges = Partial<Omit<OwnTeacherProfile, 'phoneIsLogin'>>

export const getOwnTeacherProfileApi = async (): Promise<OwnTeacherProfile> => {
  const res = await api.get('/teachers/my-profile')
  return res.data.data
}

export const updateOwnTeacherProfileApi = async (data: OwnTeacherProfileChanges): Promise<OwnTeacherProfile> => {
  const res = await api.put('/teachers/my-profile', data)
  return res.data.data
}

export const createTeacherApi = async (data) => {
  const res = await formApi.post('/teachers', data)
  return res.data
}

export const updateTeacherApi = async (data) => {
  const res = await formApi.put(`/teachers/${data.id}`, data);
  return res.data;
};

/** Moves someone added as a teacher by mistake to another staff job title. */
export const changeTeacherJobTitleApi = async (id: string, data: { role: string; removeLogin?: boolean }) => {
  const res = await api.put(`/teachers/${id}/job-title`, data)
  return res.data
}

export const deleteTeacherApi = async (id) => {
  const res = await api.delete(`/teachers/${id}`)
  return res.data
}

export const createBulkTeachersApi = async (data) => {
  const res = await api.post('/teachers/bulk', data);
  return res.data;
};

export const deleteBulkTeachersApi = async (data) => {
  const res = await api.delete('/teachers/bulk', { data });
  return res.data;
};
