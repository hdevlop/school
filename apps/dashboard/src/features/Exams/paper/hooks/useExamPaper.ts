'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ExamPaper, ExamPaperState, SpellcheckText } from '@sms/contracts';
import { useAcademicYearScope, useYearScopedDetail } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear, yearScopedKey } from '@/features/AcademicYears/utils/yearScope';
import * as examApi from '@/services/examApi';

/** The paper the builder opens: the exam, the sections it is written for, its draft and published version. */
export function useExamPaper(examId: string) {
  const read = useYearScopedDetail({
    resource: 'exams',
    parts: ['paper', examId],
    fetch: () => examApi.getExamPaperApi(examId),
    enabled: Boolean(examId),
  });
  return { ...read, data: read.data as ExamPaperState | null };
}

/**
 * Saves the exam's form from the builder's first tab, on every section's exam
 * the paper is written for, as the exams list saves a Planning row. Quiet: it
 * runs as the teacher types, so success shows in the builder, not as a toast.
 */
export function useExamSave() {
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  return useMutation({
    mutationFn: ({ ids, data }: { ids: readonly string[]; data: Record<string, unknown> }) => withAcademicYear(scope.academicYear, async () => {
      for (const id of ids) await examApi.updateExamApi({ ...data, id });
    }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: yearScopedKey('exams', scope), exact: true }); },
  });
}

/**
 * Saving and publishing. Both answer with the paper's new state; the exams
 * list is refreshed for its paper status, never the open builder's draft.
 */
export function useExamPaperMutations(examId: string) {
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const refreshList = () => queryClient.invalidateQueries({ queryKey: yearScopedKey('exams', scope), exact: true });

  const save = useMutation({
    scope: { id: `exam-paper:${examId}` },
    mutationFn: (paper: ExamPaper) => withAcademicYear(scope.academicYear, () => examApi.saveExamPaperApi({ id: examId, paper })),
    onSuccess: () => { void refreshList(); },
  });
  const publish = useMutation({
    scope: { id: `exam-paper:${examId}` },
    mutationFn: () => withAcademicYear(scope.academicYear, () => examApi.publishExamPaperApi(examId)),
    onSuccess: () => { void refreshList(); },
  });

  const spellcheck = useMutation({
    mutationFn: (texts: SpellcheckText[]) => withAcademicYear(scope.academicYear, () => examApi.spellcheckExamPaperApi(texts)),
  });

  return {
    savePaper: async (paper: ExamPaper) => ((await save.mutateAsync(paper)) as { data: ExamPaperState }).data,
    /** The paper's texts checked for spelling and grammar; nothing is saved. */
    spellcheckPaper: async (texts: SpellcheckText[]) => (await spellcheck.mutateAsync(texts)).data,
    isSpellchecking: spellcheck.isPending,
    publishPaper: async () => ((await publish.mutateAsync()) as { data: ExamPaperState }).data,
    isPublishing: publish.isPending,
  };
}
