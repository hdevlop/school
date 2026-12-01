import { describe, expect, it } from 'bun:test';
import { schoolI18n } from '@sms/contracts/locales';
import { STUDENT_ATTENDANCE_STATUS_VALUES } from '@sms/contracts';

import { createAttendanceSchema } from '@/features/Attendance/config/attendanceSchemas';

// The English catalog, so a message a test reads proves its key exists.
const english = (key: string, params?: Record<string, unknown>) => schoolI18n.translate('en', key as never, params as never);
const attendanceSchema = createAttendanceSchema(english);

const valid = {
  studentId: 'st1',
  teacherId: 'tch1',
  subjectId: 'sub1',
  sectionId: 'sec1',
  date: '2026-01-05',
};

describe('attendanceSchema', () => {
  it('marks a student present unless told otherwise', () => {
    expect(attendanceSchema.parse(valid).status).toBe('present');
  });

  it('accepts every status the register can record', () => {
    for (const status of STUDENT_ATTENDANCE_STATUS_VALUES) {
      expect(attendanceSchema.safeParse({ ...valid, status }).success).toBe(true);
    }
    expect(attendanceSchema.safeParse({ ...valid, status: 'excused' }).success).toBe(false);
  });

  it('needs every party to the record', () => {
    for (const field of ['studentId', 'teacherId', 'subjectId', 'sectionId'] as const) {
      expect(attendanceSchema.safeParse({ ...valid, [field]: '' }).success).toBe(false);
    }
  });
});
