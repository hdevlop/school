'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ExamPaper, ExamPaperImportRequest, ExamPaperRevision, ExamPaperState, ExamPaperVersion, SpellcheckText } from '@sms/contracts';
import { useAcademicYearScope, useYearScopedDetail } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear, yearScopedKey } from '@/features/AcademicYears/utils/yearScope';
import * as examApi from '@/services/examApi';
import { newerCopies } from '../config/paperConflict';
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

/** The paper's earlier versions, read again each time its history opens. */
export function usePaperVersions(examId: string, owner: PaperOwner) {
  const read = useYearScopedDetail({ resource: owner, parts: ['paper', examId, 'versions'], fetch: () => PAPER_OWNERS[owner].getVersions(examId) });
  return { ...read, data: read.data as ExamPaperVersion[] | null };
}

/** What one of them holds; none until one is chosen. */
export function usePaperVersion(examId: string, owner: PaperOwner, versionId: string | null) {
  const read = useYearScopedDetail({
    resource: owner,
    parts: ['paper', examId, 'versions', versionId],
    fetch: () => PAPER_OWNERS[owner].getVersion(examId, versionId ?? ''),
    enabled: versionId !== null,
  });
  return { ...read, data: read.data as ExamPaper | null };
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
  const { getPaper, savePaper, publishPaper, keepVersion } = PAPER_OWNERS[owner];

  const save = useMutation({
    scope: { id: `${owner}-paper:${examId}` },
    mutationFn: ({ paper, revision }: { paper: ExamPaper; revision: ExamPaperRevision }) => withAcademicYear(scope.academicYear, () => savePaper({ id: examId, paper: { ...paper, freeBlocks: paper.freeBlocks ?? [] }, revision })),
    onSuccess: () => { void refreshList(); },
  });
  const publish = useMutation({
    scope: { id: `${owner}-paper:${examId}` },
    mutationFn: (revision: ExamPaperRevision) => withAcademicYear(scope.academicYear, () => publishPaper(examId, revision)),
    onSuccess: () => { void refreshList(); },
  });

  const spellcheck = useMutation({
    mutationFn: (texts: SpellcheckText[]) => withAcademicYear(scope.academicYear, () => examApi.spellcheckExamPaperApi(texts)),
  });

  const importPaper = useMutation({
    mutationFn: (body: ExamPaperImportRequest) => withAcademicYear(scope.academicYear, () => examApi.importExamPaperApi(body)),
  });

  return {
    savePaper: async (paper: ExamPaper, revision: ExamPaperRevision) => ((await save.mutateAsync({ paper, revision })) as { data: ExamPaperState }).data,
    /** The paper as it is saved now, kept among its versions; nothing is lost when it is not. */
    keepVersion: () => withAcademicYear(scope.academicYear, () => keepVersion(examId)).then(() => true, () => false),
    /** What was saved elsewhere since `revision`, read from the server now; the builder's own reading stays as it is. */
    newerPaper: (revision: ExamPaperRevision) => newerCopies(examId, revision, async (id) =>
      ((await withAcademicYear(scope.academicYear, () => getPaper(id))) as { data: ExamPaperState }).data),
    /** The paper's texts checked for spelling and grammar; nothing is saved. */
    spellcheckPaper: async (texts: SpellcheckText[]) => (await spellcheck.mutateAsync(texts)).data,
    isSpellchecking: spellcheck.isPending,
    /** A paper read by the AI import from a PDF, photos or text; nothing is saved. */
    readPaper: async (body: ExamPaperImportRequest) => (await importPaper.mutateAsync(body)).data,
    publishPaper: async (revision: ExamPaperRevision) => ((await publish.mutateAsync(revision)) as { data: ExamPaperState }).data,
    isPublishing: publish.isPending,
  };
}
