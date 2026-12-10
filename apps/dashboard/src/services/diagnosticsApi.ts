import type { DiagnosticReport, DiagnosticReportDetail, DiagnosticReportSummary } from '@sms/contracts';
import { api, fetchBytes } from './http';

export const sendDiagnosticReportApi = async (report: DiagnosticReport) => (await api.post('/diagnostics', report)).data as { data: { id: string } };

/** The server's own database time, read through sign-in like any request. */
export const getDiagnosticServerCheckApi = async () => (await api.get('/diagnostics/server')).data as { data: { dbMs: number; serverTime: string } };

/** The network alone: the ping does no work on the server. */
export const pingServerApi = async () => (await api.get('/health/ping')).data;

/** An ordinary read through sign-in and the database, as the pages make. */
export const ordinaryReadApi = async () => (await api.get('/notifications/unread-count')).data;

export const downloadTestApi = () => fetchBytes(`/diagnostics/download?t=${Date.now()}`);

export const getDiagnosticReportsApi = async () => (await api.get('/diagnostics')).data as { data: DiagnosticReportSummary[] };
export const getDiagnosticReportApi = async (id: string) => (await api.get(`/diagnostics/${encodeURIComponent(id)}`)).data as { data: DiagnosticReportDetail };
export const deleteDiagnosticReportApi = async (id: string) => (await api.delete(`/diagnostics/${encodeURIComponent(id)}`)).data;
