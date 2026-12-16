'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExamBankChange, ExamBankFilters, ExamBankSave } from '@sms/contracts';
import * as bankApi from '@/services/questionBankApi';

/** The bank is the school's, not a year's: its keys carry no year, and a question saved last year is found this year. */
const BANK = ['question-bank'] as const;

/** The saved questions one may use, as the filters narrow them; the last list stays shown while the next one loads. */
export function useBankList(filters: ExamBankFilters, enabled = true) {
  return useQuery({
    queryKey: [...BANK, 'list', filters],
    queryFn: async () => (await bankApi.getQuestionBankApi(filters)).data,
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** One saved question, whole: its preview, and what goes on the paper. */
export function useBankQuestion(id: string | null) {
  return useQuery({
    queryKey: [...BANK, 'one', id],
    queryFn: async () => (await bankApi.getBankQuestionApi(id!)).data,
    enabled: Boolean(id),
  });
}

/** Saving a question, renaming or sharing one, removing one: each refreshes every list of the bank. */
export function useBankMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: BANK });
  const save = useMutation({
    mutationFn: async (body: ExamBankSave) => (await bankApi.saveBankQuestionApi(body)).data,
    onSuccess: () => { void refresh(); },
  });
  const change = useMutation({
    mutationFn: async (change: ExamBankChange & { id: string }) => (await bankApi.changeBankQuestionApi(change)).data,
    onSuccess: () => { void refresh(); },
  });
  const remove = useMutation({
    mutationFn: async (id: string) => (await bankApi.removeBankQuestionApi(id)).data,
    onSuccess: () => { void refresh(); },
  });
  // Counted after the question is on the paper; a count that fails takes nothing off the paper.
  const countUse = useMutation({
    mutationFn: async (id: string) => (await bankApi.countBankUseApi(id)).data,
    onSuccess: () => { void refresh(); },
  });
  return { save, change, remove, countUse };
}
