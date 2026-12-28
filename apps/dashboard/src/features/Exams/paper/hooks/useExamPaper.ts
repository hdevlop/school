'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ExamPaper, ExamPaperImportRequest, ExamPaperState, SpellcheckText } from '@sms/contracts';
import { useAcademicYearScope, useYearScopedDetail } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear, yearScopedKey } from '@/features/AcademicYears/utils/yearScope';
import * as examApi from '@/services/examApi';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';

/** The paper the builder opens: the exam (or assessment), the sections it is written for, its draft and published version. */
export function useExamPaper(examId: string, owner: PaperOwner = 'exams') {
  const read = useYearScopedDetail({
    resource: owner,
    parts: ['paper', examId],
    fetch: () => PAPER_OWNERS[owner].getPaper(examId),
    enabled: Boolean(examId),
  });
  return { ...read, data: read.data as ExamPaperState | null };
}

/**
 * Saves the exam's form from the builder's first tab, on every section's exam
 * the paper is written for, as the exams list saves a Planning row. Quiet: it
 * runs as the teacher types, so success shows in the builder, not as a toast.
 */
export function useExamSave(owner: PaperOwner = 'exams') {
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  return useMutation({
    mutationFn: ({ ids, data }: { ids: readonly string[]; data: Record<string, unknown> }) => withAcademicYear(scope.academicYear, async () => {
      for (const id of ids) await PAPER_OWNERS[owner].updateRecord({ ...data, id });
    }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: yearScopedKey(owner, scope), exact: true }); },
  });
}

/**
 * Takes an exam's paper away, from the exams list: its file leaves the
 * folders, and opened again the exam begins a new paper.
 */
export function useExamPaperDelete() {
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  return useMutation({
    mutationFn: (id: string) => withAcademicYear(scope.academicYear, () => examApi.deleteExamPaperApi(id)),
    onSuccess: ({ data }) => {
      // Never the paper read before: the builder would save it back.
      for (const id of data.ids) queryClient.removeQueries({ queryKey: yearScopedKey('exams', scope, 'paper', id) });
      return queryClient.invalidateQueries({ queryKey: yearScopedKey('exams', scope), exact: true });
    },
  });
}

/**
 * Saving and publishing. Both answer with the paper's new state; the exams
 * list is refreshed for its paper status, never the open builder's draft.
 */
export function useExamPaperMutations(examId: string, owner: PaperOwner = 'exams') {
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const refreshList = () => queryClient.invalidateQueries({ queryKey: yearScopedKey(owner, scope), exact: true });
  const { savePaper, publishPaper } = PAPER_OWNERS[owner];

  const save = useMutation({
    scope: { id: `${owner}-paper:${examId}` },
    mutationFn: (paper: ExamPaper) => withAcademicYear(scope.academicYear, () => savePaper({ id: examId, paper: { ...paper, freeBlocks: paper.freeBlocks ?? [] } })),
    onSuccess: () => { void refreshList(); },
  });
  const publish = useMutation({
    scope: { id: `${owner}-paper:${examId}` },
    mutationFn: () => withAcademicYear(scope.academicYear, () => publishPaper(examId)),
    onSuccess: () => { void refreshList(); },
  });

  const spellcheck = useMutation({
    mutationFn: (texts: SpellcheckText[]) => withAcademicYear(scope.academicYear, () => examApi.spellcheckExamPaperApi(texts)),
  });

  const importPaper = useMutation({
    mutationFn: (body: ExamPaperImportRequest) => withAcademicYear(scope.academicYear, () => examApi.importExamPaperApi(body)),
  });

  return {
    savePaper: async (paper: ExamPaper) => ((await save.mutateAsync(paper)) as { data: ExamPaperState }).data,
    /** The paper's texts checked for spelling and grammar; nothing is saved. */
    spellcheckPaper: async (texts: SpellcheckText[]) => (await spellcheck.mutateAsync(texts)).data,
    isSpellchecking: spellcheck.isPending,
    /** A paper read by the AI import from a PDF, photos or text; nothing is saved. */
    readPaper: async (body: ExamPaperImportRequest) => (await importPaper.mutateAsync(body)).data,
    publishPaper: async () => ((await publish.mutateAsync()) as { data: ExamPaperState }).data,
    isPublishing: publish.isPending,
  };
}
