import type { ExamBankChange, ExamBankEntry, ExamBankFilters, ExamBankSave, ExamBankSummary } from '@sms/contracts';
import { api } from './http';

/** The exam builder's question bank: one's own saved questions and the ones colleagues shared. Not tied to a school year. */

export const getQuestionBankApi = async (filters: ExamBankFilters) => {
  // Only what narrows the list goes in the query string; « mine » only when asked for.
  const params = Object.fromEntries(Object.entries(filters)
    .filter(([, value]) => value !== undefined && value !== '' && value !== false)
    .map(([key, value]) => [key, String(value)]));
  const res = await api.get('/question-bank', { params });
  return res.data as { data: ExamBankSummary[] };
};

export const getBankQuestionApi = async (id: string) => {
  const res = await api.get(`/question-bank/${id}`);
  return res.data as { data: ExamBankEntry };
};

export const saveBankQuestionApi = async (body: ExamBankSave) => {
  const res = await api.post('/question-bank', body);
  return res.data as { data: ExamBankEntry };
};

export const changeBankQuestionApi = async ({ id, ...change }: ExamBankChange & { id: string }) => {
  const res = await api.put(`/question-bank/${id}`, change);
  return res.data as { data: ExamBankEntry };
};

/** Put on a paper once more: what the bank's « most used » counts. */
export const countBankUseApi = async (id: string) => {
  const res = await api.post(`/question-bank/${id}/use`);
  return res.data as { data: { id: string } };
};

export const removeBankQuestionApi = async (id: string) => {
  const res = await api.delete(`/question-bank/${id}`);
  return res.data as { data: { id: string } };
};
