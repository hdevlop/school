/** A job title as the staff roles list returns it. */
export type StaffJobTitle = {
  code: string;
  label?: string | null;
  labels?: Record<string, string> | null;
  accessRoleId?: string | null;
};

/** Teachers are hired on their own page, so no staff form offers that title. */
const TEACHER_TITLE = 'teacher';

/**
 * The job titles a staff member can be given, named in the interface language
 * and sorted by that name, with "Other" last. Used by the Staff form and by a
 * teacher's job title change.
 */
export const jobTitleOptions = (titles: readonly StaffJobTitle[] | undefined, language: string) => (titles ?? [])
  .filter((title) => title.code !== TEACHER_TITLE)
  .map((title) => ({ value: title.code, label: title.labels?.[language] || title.label || title.code }))
  .sort((a, b) => {
    if (a.value === 'other') return b.value === 'other' ? 0 : 1;
    if (b.value === 'other') return -1;
    return a.label.localeCompare(b.label);
  });

/** The titles that give no app login: someone moved to one keeps no account. */
export const titlesWithoutAppAccess = (titles: readonly StaffJobTitle[] | undefined) =>
  new Set((titles ?? []).filter((title) => !title.accessRoleId).map((title) => title.code));
