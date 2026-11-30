import { api } from './http';

export const getClassGoalsApi = async () => {
  const response = await api.get('/class-goals');
  return response.data;
};

/** Sets a section's goal for a period, replacing the one already there. */
export const setClassGoalApi = async (data: unknown) => {
  const response = await api.put('/class-goals', data);
  return response.data;
};

export const deleteClassGoalApi = async (id: string) => {
  const response = await api.delete(`/class-goals/${id}`);
  return response.data;
};
