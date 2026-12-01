import { api } from './http';

export const getDutyRostersApi = async () => (await api.get('/duty-rosters')).data;
export const createDutyRosterApi = async (data) => (await api.post('/duty-rosters', data)).data;
export const updateDutyRosterApi = async ({ id, ...data }) => (await api.put(`/duty-rosters/${id}`, data)).data;
export const deleteDutyRosterApi = async (id) => (await api.delete(`/duty-rosters/${id}`)).data;
