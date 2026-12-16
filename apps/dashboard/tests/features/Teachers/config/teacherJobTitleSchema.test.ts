import { describe, expect, it } from 'bun:test';
import { createJobTitleSchema, jobTitleDeletesLogin } from '@/features/Teachers/config/teacherSchemas';

const t = (key: string) => key;
const withoutAccess = new Set(['cleaner', 'security']);

describe('teacher job title change', () => {
  it('deletes the login only for a teacher who has one, moving to a title with no app access', () => {
    expect(jobTitleDeletesLogin('cleaner', { hasLogin: true, withoutAccess })).toBe(true);
    expect(jobTitleDeletesLogin('supervisor', { hasLogin: true, withoutAccess })).toBe(false);
    expect(jobTitleDeletesLogin('cleaner', { hasLogin: false, withoutAccess })).toBe(false);
    expect(jobTitleDeletesLogin(undefined, { hasLogin: true, withoutAccess })).toBe(false);
  });

  it('asks for a job title', () => {
    const result = createJobTitleSchema(t, { hasLogin: true, withoutAccess }).safeParse({ role: '', removeLogin: false });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual(['staff.validation.roleRequired']);
  });

  it('asks the admin to tick the login removal when the title gives no app access', () => {
    const result = createJobTitleSchema(t, { hasLogin: true, withoutAccess }).safeParse({ role: 'cleaner', removeLogin: false });
    expect(result.error?.issues).toMatchObject([{ path: ['removeLogin'], message: 'teachers.jobTitle.removeLoginRequired' }]);
  });

  it('sends the login removal only when it applies', () => {
    const schema = createJobTitleSchema(t, { hasLogin: true, withoutAccess });
    expect(schema.parse({ role: 'cleaner', removeLogin: true })).toEqual({ role: 'cleaner', removeLogin: true });
    // A box ticked for a title then changed to one with access is not sent.
    expect(schema.parse({ role: 'supervisor', removeLogin: true })).toEqual({ role: 'supervisor' });
    expect(createJobTitleSchema(t, { hasLogin: false, withoutAccess }).parse({ role: 'cleaner', removeLogin: false }))
      .toEqual({ role: 'cleaner' });
  });
});
