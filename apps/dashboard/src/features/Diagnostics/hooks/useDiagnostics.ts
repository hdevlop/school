'use client';

import { useEntityCRUD } from 'najm-kit/query/crud';
import type { DiagnosticReportDetail, DiagnosticReportSummary } from '@sms/contracts';
import { deleteDiagnosticReportApi, getDiagnosticReportApi, getDiagnosticReportsApi } from '@/services/diagnosticsApi';

/** The reports people sent, newest first, and one report's full details. */
export function useDiagnosticReports(reportId?: string | null) {
  const crud = useEntityCRUD('diagnostics', {
    getAll: getDiagnosticReportsApi,
    getById: getDiagnosticReportApi,
    delete: deleteDiagnosticReportApi,
  });
  const list = crud.useGetAll();
  const detail = crud.useGetById(reportId ?? undefined, Boolean(reportId));
  const remove = crud.useDelete();
  return {
    reports: (Array.isArray(list.data) ? list.data : []) as DiagnosticReportSummary[],
    error: list.error,
    isLoading: list.isLoading,
    report: (detail.data ?? null) as DiagnosticReportDetail | null,
    isReportLoading: detail.isLoading,
    reportError: detail.error,
    deleteReport: remove.mutateAsync,
    isDeleting: remove.isLoading,
  };
}
