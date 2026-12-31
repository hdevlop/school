/**
 * The shared values themselves — named tuples and their types.
 *
 * `enumValues`, the generic by-key lookup, is deliberately not re-exported
 * here: it names every tuple, so re-exporting it would keep all of them alive
 * in any bundle that imported one. The server reaches for it at
 * `@sms/contracts/lookup`.
 */
export * from './enums';
export * from './landing';
export * from './classNames';
export * from './feeTypeNames';
export type { FeeSummary, FeePaymentDateFilters, FeePaymentReport } from './feeSummary';
export { REGISTRATION_WAIVER_PAID_MONTHS } from './registrationWaiver';
export { OVERDUE_GRACE_DAYS, overdueCutoff, isPastOverdueGrace } from './overdue';
export * from './payroll';
export * from './receipts';
export * from './schoolDefaults';
export * from './staffAvatar';
export * from './photos';
export * from './academicStructure';
export * from './assessmentPlanning';
export * from './testParts';
export * from './examPlanning';
export * from './examPlanningJson';
export * from './examControls';
export * from './examPaper';
export * from './examPaperBold';
export * from './examPaperLooks';
export * from './examPaperReads';
export * from './examPaperImport';
export * from './examQuestionBank';
export * from './examStatus';
export * from './spellcheck';
export * from './routineJson';
export type { StudentFinancialImport, FinancialImportDateCorrection, FinancialImportDatePreview } from './financialImport';
export * from './massar';
export * from './homework';
export * from './teacherFiles';
export * from './fleet';
export * from './competencies';
export * from './diagnostics';
export * from './subjectNames';
export * from './personNames';
export * from './academicDegrees';
