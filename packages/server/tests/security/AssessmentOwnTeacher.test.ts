import { describe, expect, it } from 'bun:test';
import { AssessmentService } from '../../src/modules/assessments/AssessmentService';
import { AssessmentValidator } from '../../src/modules/assessments/AssessmentValidator';
import { withEnglishMessages } from '../support/englishMessages';

// The account `teacher-user` is the teacher record `teacher-1`.
const validator = (lookups: string[] = []) => withEnglishMessages(new AssessmentValidator(
  { teacherIdForUser: async (userId: string) => { lookups.push(userId); return userId === 'teacher-user' ? 'teacher-1' : null; } } as any,
  {} as any, {} as any, {} as any, {} as any, {} as any,
));
const teacher = { id: 'teacher-user', role: 'teacher' };
const refusal = 'You can only set up your own assessments';

describe('a teacher sets up their own assessments only', () => {
  it('lets a teacher name themselves', async () => {
    await expect(validator().ensureOwnTeacher(teacher, 'teacher-1')).resolves.toBeUndefined();
  });

  it("refuses a teacher naming another teacher, or a teacher's account with no teacher record", async () => {
    await expect(validator().ensureOwnTeacher(teacher, 'teacher-2')).rejects.toThrow(refusal);
    await expect(validator().ensureOwnTeacher({ id: 'no-record', role: 'teacher' }, 'teacher-1')).rejects.toThrow(refusal);
  });

  it('lets the school-wide roles name any teacher without a lookup', async () => {
    const lookups: string[] = [];
    await expect(validator(lookups).ensureOwnTeacher({ id: 'admin-user', role: 'principal' }, 'teacher-2')).resolves.toBeUndefined();
    expect(lookups).toEqual([]);
  });

  it('checks nothing when an update leaves the teacher as it is', async () => {
    const lookups: string[] = [];
    await expect(validator(lookups).ensureOwnTeacher(teacher, undefined)).resolves.toBeUndefined();
    expect(lookups).toEqual([]);
  });

  it('refuses before anything is read or written', async () => {
    let touched = 0;
    const repository = { create: async () => { touched++; }, update: async () => { touched++; } };
    const checks = validator();
    (checks as any).ensureExists = async () => { touched++; return { teacher: { id: 'teacher-1' } }; };
    const service = new AssessmentService(repository as any, checks, { ensureTargetsValid: async () => { touched++; } } as any);
    await expect(service.create({ teacherId: 'teacher-2', subjectId: 'subject-1', sectionIds: ['section-1'] } as any, teacher))
      .rejects.toThrow(refusal);
    expect(touched).toBe(0);
    await expect(service.update('assessment-1', { teacherId: 'teacher-2' } as any, teacher)).rejects.toThrow(refusal);
    expect(touched).toBe(1); // the assessment is read, nothing is written
  });
});
