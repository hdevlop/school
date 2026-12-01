import { describe, expect, it } from 'bun:test';
import { createAttendanceDto, staffAttendanceRosterItemDto, updateAttendanceStatusDto } from '../../src/modules/attendance/AttendanceDto';

describe('a justified absence', () => {
  it('is a staff status', () => {
    expect(staffAttendanceRosterItemDto.safeParse({ staffId: 's1', date: '2026-12-01', status: 'excused', notes: 'Certificat' }).success).toBe(true);
    expect(createAttendanceDto.safeParse({ type: 'staff', staffId: 's1', date: '2026-12-01', status: 'excused' }).success).toBe(true);
  });

  it("is refused on a pupil's mark", () => {
    const created = createAttendanceDto.safeParse({ type: 'student', studentId: 'p1', sectionId: 'x1', date: '2026-12-01', status: 'excused' });
    expect(created.success).toBe(false);
    expect(created.error?.issues.map((issue) => issue.message)).toContain('validationMessages.excusedStaffOnly');
    expect(updateAttendanceStatusDto.safeParse({ studentId: 'p1', sectionId: 'x1', status: 'excused' }).success).toBe(false);
    expect(updateAttendanceStatusDto.safeParse({ studentId: 'p1', sectionId: 'x1', status: 'absent' }).success).toBe(true);
  });
});
