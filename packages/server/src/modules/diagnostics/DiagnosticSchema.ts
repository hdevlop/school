import { index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import type { DiagnosticFinding, DiagnosticReport } from '@sms/contracts';
import { idField, timestamps } from '../../database/shared';
import { usersTable } from '../../auth';

/**
 * Reports a person sent from "Diagnose" when the app felt slow. The few values
 * the admin list shows are columns; the rest is the report as sent. They
 * belong to the installation, not to an academic year.
 */
export const diagnosticReports = pgTable('diagnostic_reports', {
  id: idField(),
  // A removed account keeps its reports, without a name.
  userId: text('user_id').references(() => usersTable.id, { onDelete: 'set null' }),
  findings: jsonb('findings').$type<DiagnosticFinding[]>().notNull(),
  page: text('page').notNull(),
  pingMs: integer('ping_ms'),
  downloadKbps: integer('download_kbps'),
  report: jsonb('report').$type<DiagnosticReport>().notNull(),
  ...timestamps,
}, (table) => [index('diagnostic_reports_created_idx').on(table.createdAt)]);
