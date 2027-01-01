import type { ExamPaper, ExamPaperRevision, ExamPaperVersion } from '@sms/contracts';
import * as assessmentApi from '@/services/assessmentApi';
import * as examApi from '@/services/examApi';

/**
 * What a paper is written for: an exam, or an assessment. The builder is the
 * same; the owner gives where the paper is read and written, the record its
 * first tab edits, and the list the builder returns to. Both are written and
 * published with the exam-papers permission; each is opened with its own.
 */
export type PaperOwner = 'exams' | 'assessments';

export const PAPER_OWNERS = {
  exams: {
    list: '/exams',
    navigation: 'navigation.exams',
    icon: 'exams',
    /** Changing the record in the builder's first tab. */
    update: 'update:exams',
    create: 'create:exams',
    paperPath: (id: string) => `/exams/${id}/paper`,
    getPaper: examApi.getExamPaperApi,
    savePaper: examApi.saveExamPaperApi,
    publishPaper: examApi.publishExamPaperApi,
    getVersions: examApi.getExamPaperVersionsApi,
    getVersion: examApi.getExamPaperVersionApi,
    keepVersion: examApi.keepExamPaperVersionApi,
    updateRecord: examApi.updateExamApi,
    saveFailed: 'examPaper.examSaveFailed',
  },
  assessments: {
    list: '/assessments',
    navigation: 'navigation.assessments',
    icon: 'assessments',
    update: 'update:assessments',
    create: 'create:assessments',
    paperPath: (id: string) => `/assessments/${id}/paper`,
    getPaper: assessmentApi.getAssessmentPaperApi,
    savePaper: assessmentApi.saveAssessmentPaperApi,
    publishPaper: assessmentApi.publishAssessmentPaperApi,
    getVersions: assessmentApi.getAssessmentPaperVersionsApi,
    getVersion: assessmentApi.getAssessmentPaperVersionApi,
    keepVersion: assessmentApi.keepAssessmentPaperVersionApi,
    updateRecord: assessmentApi.updateAssessmentApi,
    saveFailed: 'examPaper.assessmentSaveFailed',
  },
} as const satisfies Record<PaperOwner, {
  list: string; navigation: string; icon: 'exams' | 'assessments'; update: string; create: string; paperPath: (id: string) => string;
  getPaper: (id: string) => Promise<unknown>; savePaper: (input: { id: string; paper: unknown; revision: ExamPaperRevision }) => Promise<unknown>;
  publishPaper: (id: string, revision: ExamPaperRevision) => Promise<unknown>;
  getVersions: (id: string) => Promise<{ data: ExamPaperVersion[] }>; getVersion: (id: string, versionId: string) => Promise<{ data: ExamPaper }>;
  keepVersion: (id: string, revision: ExamPaperRevision) => Promise<unknown>; updateRecord: (data: any) => Promise<unknown>; saveFailed: string;
}>;
