import { beforeEach, describe, expect, it } from 'bun:test';
import { AttendanceDeviceService } from '../../src/modules/attendanceDevices/AttendanceDeviceService';
import { AttendanceDeviceValidator } from '../../src/modules/attendanceDevices/AttendanceDeviceValidator';
import { devicePeople } from '../../src/modules/attendanceDevices/devicePeople';
import type { DeviceStaffMark, StaffMark } from '../../src/modules/attendance/AttendanceRepository';
import { addDays, schoolClock } from '../../src/shared/schoolClock';
import { withEnglishMessages } from '../support/englishMessages';

const SERIAL = 'F18TEST01';
process.env.ATTENDANCE_DEVICE_SERIALS = SERIAL;

// The service reads the real clock in the school's zone; UTC keeps it plain.
const today = schoolClock('UTC').date;
const yesterday = addDays(today, -1);

type Person = { id: string; deviceUserId: string | null; teacherId: string | null; status?: string; compensationMode?: 'monthly' | 'hourly'; attendanceExempt?: boolean };

/**
 * One school in memory: a device, staff with PINs, attendance marks and the
 * timetable. Each fake does only what its repository promises.
 */
function school(options: {
  people: Person[];
  plan?: Record<string, { firstStart: string; lastEnd: string; firstCycleId?: string | null; lastCycleId?: string | null }>;
  cycleHours?: Record<string, { arrival: string | null; departure: string | null }>;
  allowances?: { staffId: string; minutes: number; startDate: string | null; endDate: string | null }[];
  marks?: StaffMark[];
  holidays?: string[];
  departureTime?: string;
  closedThrough?: string | null;
}) {
  const device = {
    id: 'd1',
    serialNumber: SERIAL,
    lastSeenAt: null as string | null,
    closedThrough: options.closedThrough === undefined ? yesterday : options.closedThrough,
    createdAt: `${addDays(today, -30)} 09:00:00`,
    resendDate: null as string | null,
    resendRequestedAt: null as string | null,
    resendSentAt: null as string | null,
    resendCommandId: null as number | null,
    resendResult: null as number | null,
    clockAheadMinutes: null as number | null,
    updatedAt: null as string | null,
  };
  const punches: { id: string; deviceUserId: string; punchedAt: string; staffId: string | null; receivedAt?: string }[] = [];
  const marks: StaffMark[] = [...(options.marks ?? [])];
  const calls = { plan: 0, touched: 0, removed: [] as string[] };

  const devices = {
    touchDevice: async () => { calls.touched += 1; return { ...device }; },
    setClosedThrough: async (_id: string, date: string) => { device.closedThrough = date; },
    requestResend: async (id: string, date: string) => {
      if (id !== device.id) return null;
      Object.assign(device, { resendDate: date, resendRequestedAt: 'now', resendSentAt: null, resendCommandId: null, resendResult: null });
      return { id };
    },
    markResendSent: async (_id: string, commandId: number) => { Object.assign(device, { resendSentAt: 'now', resendCommandId: commandId }); },
    setResendResult: async (_id: string, result: number) => { device.resendResult = result; },
    setClockAhead: async (_id: string, minutes: number) => { device.clockAheadMinutes = minutes; },
    findDevice: async (id: string) => (id === device.id ? { id } : null),
    punchesReceivedSince: async () => punches.map(({ id, deviceUserId, staffId, punchedAt, receivedAt }) => ({ id, deviceUserId, staffId, punchedAt, receivedAt: receivedAt ?? null })),
    movePunch: async (id: string, punchedAt: string) => { punches.find((punch) => punch.id === id)!.punchedAt = punchedAt; },
    staffPunchesOn: async (staffId: string, date: string) => punches
      .filter((punch) => punch.staffId === staffId && punch.punchedAt.startsWith(date))
      .map((punch) => punch.punchedAt).sort(),
    removeDeviceUsers: async (pins: string[]) => {
      calls.removed.push(...pins);
      for (let i = punches.length - 1; i >= 0; i -= 1) if (pins.includes(punches[i].deviceUserId) && !punches[i].staffId) punches.splice(i, 1);
    },
    insertPunches: async (_id: string, list: { deviceUserId: string; punchedAt: string }[]) => {
      const fresh = list
        .filter((punch) => !punches.some((known) => known.deviceUserId === punch.deviceUserId && known.punchedAt === punch.punchedAt))
        .map((punch) => ({ ...punch, id: `p${punches.length + 1}-${punch.deviceUserId}`, staffId: null }));
      punches.push(...fresh);
      return fresh.map(({ id, deviceUserId, punchedAt }) => ({ id, deviceUserId, punchedAt }));
    },
    assignPunches: async (ids: string[], staffId: string) => {
      for (const punch of punches) if (ids.includes(punch.id)) punch.staffId = staffId;
    },
    unassignedPunchesFor: async (pin: string) => punches.filter((punch) => punch.deviceUserId === pin && !punch.staffId),
    hasPunchesOn: async (_id: string, date: string) => punches.some((punch) => punch.punchedAt.startsWith(date)),
    saveDeviceUsers: async () => {},
  };
  const attendance = {
    getStaffMarksOn: async (ids: string[], date: string) => marks.filter((mark) => ids.includes(mark.staffId) && (mark as StaffMark & { date?: string }).date === date),
    insertDeviceStaffMarks: async (rows: DeviceStaffMark[]) => {
      let saved = 0;
      for (const row of rows) {
        if (marks.some((mark) => mark.staffId === row.staffId && (mark as StaffMark & { date?: string }).date === row.date)) continue;
        marks.push({
          id: `m${marks.length + 1}`, staffId: row.staffId, status: row.status, source: row.source,
          arrivalTime: row.arrivalTime, departureTime: row.departureTime ?? null, date: row.date,
        } as StaffMark);
        saved += 1;
      }
      return saved;
    },
    replaceStaffDeparture: async (id: string, departureTime: string | null) => {
      marks.find((row) => row.id === id)!.departureTime = departureTime;
    },
    setDeviceDeparture: async (id: string, departureTime: string) => {
      const stored = marks.find((row) => row.id === id);
      if (stored && (stored.source !== 'manual' || !stored.departureTime)) stored.departureTime = departureTime;
    },
    replaceDeviceStaffMark: async (mark: StaffMark, next: { status: 'present' | 'late'; arrivalTime: string }) => {
      const stored = marks.find((row) => row.id === mark.id);
      if (!stored || stored.source === 'manual') return false;
      Object.assign(stored, next, { source: 'device' });
      return true;
    },
  };
  const staffRecords = options.people.map((person) => ({
    id: person.id,
    deviceUserId: person.deviceUserId,
    status: person.status ?? 'active',
    hireDate: '2020-01-01',
    endDate: null,
    teacherId: person.teacherId,
    compensationMode: person.compensationMode ?? 'monthly',
    attendanceExempt: person.attendanceExempt ?? false,
  }));
  const staff = {
    getByDeviceUserIds: async (pins: string[]) => staffRecords.filter((person) => person.deviceUserId && pins.includes(person.deviceUserId)),
    findNameById: async (id: string) => staffRecords.find((person) => person.id === id) && { id, name: id },
    findNameByDeviceUserId: async (pin: string) => {
      const holder = staffRecords.find((person) => person.deviceUserId === pin);
      return holder && { id: holder.id, name: holder.id };
    },
    setDeviceUserId: async (id: string, pin: string) => { staffRecords.find((person) => person.id === id)!.deviceUserId = pin; },
    getWorkingOn: async () => staffRecords.filter((person) => person.status === 'active' && !person.attendanceExempt).map(({ id, compensationMode }) => ({ id, compensationMode })),
    getLinkedToDevice: async () => staffRecords.filter((person) => person.deviceUserId)
      .map(({ id, deviceUserId, compensationMode, attendanceExempt }) => ({ id, name: id, role: null, deviceUserId, compensationMode, attendanceExempt })),
    getOnDeviceWorkingOn: async () => staffRecords.filter((person) => person.deviceUserId && person.status === 'active' && !person.attendanceExempt).map(({ id, teacherId, compensationMode }) => ({ id, teacherId, compensationMode })),
  };
  const settings = {
    getStaffAttendanceDay: async () => ({
      timeZone: 'UTC',
      arrivalTime: '08:15',
      departureTime: options.departureTime ?? '00:00',
      hourlyLeadMinutes: 5,
      teachingDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
    }),
  };
  const routines = {
    getStaffDayPlan: async () => { calls.plan += 1; return new Map(Object.entries(options.plan ?? {})); },
  };
  const allowances = [...(options.allowances ?? [])];
  const staffHours = {
    cycleHours: async () => new Map(Object.entries(options.cycleHours ?? {})),
    allowanceRules: async () => allowances,
  };
  const academicYears = { findForDate: async () => ({ id: 'y1', label: '2026-2027' }) };
  const events = { isHolidayOn: async (date: string) => (options.holidays ?? []).includes(date) };

  const validator = withEnglishMessages(new AttendanceDeviceValidator(staff as any));
  const service = new AttendanceDeviceService(
    devices as any, validator, attendance as any, academicYears as any,
    events as any, settings as any, staff as any, routines as any, staffHours as any,
  );
  // The school's clock reads late evening today, so every scan of the day is past.
  service.now = () => new Date(`${today}T23:00:00Z`);
  const markOf = (staffId: string, date = today) => marks.find((mark) => mark.staffId === staffId && (mark as StaffMark & { date?: string }).date === date);
  return { service, device, marks, markOf, calls, punches, allowances };
}

const log = (...lines: [pin: string, time: string][]) => lines.map(([pin, time]) => `${pin}\t${time}\t0\t1`).join('\n');

describe('a fingerprint scan', () => {
  it('holds a permanent teacher to the fixed arrival time, not their first lesson', async () => {
    const { service, markOf } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }, { id: 's2', deviceUserId: '2', teacherId: 't2' }],
      plan: { s1: { firstStart: '10:30', lastEnd: '12:00' }, s2: { firstStart: '10:30', lastEnd: '12:00' } },
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 08:15:59`], ['2', `${today} 08:16:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'present', source: 'device', arrivalTime: '08:15' });
    expect(markOf('s2')).toMatchObject({ status: 'late', source: 'device', arrivalTime: '08:16' });
  });

  it('wants a vacataire five minutes before their first lesson', async () => {
    const { service, markOf } = school({
      people: [
        { id: 'v1', deviceUserId: '1', teacherId: 't1', compensationMode: 'hourly' },
        { id: 'v2', deviceUserId: '2', teacherId: 't2', compensationMode: 'hourly' },
      ],
      plan: { v1: { firstStart: '10:30', lastEnd: '12:00' }, v2: { firstStart: '10:30', lastEnd: '12:00' } },
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 10:25:00`], ['2', `${today} 10:26:00`]));
    expect(markOf('v1')).toMatchObject({ status: 'present', arrivalTime: '10:25' });
    expect(markOf('v2')).toMatchObject({ status: 'late', arrivalTime: '10:26' });
  });

  it("holds a permanent teacher to the arrival time of their first lesson's cycle", async () => {
    const { service, markOf } = school({
      people: [
        { id: 'c1', deviceUserId: '1', teacherId: 't1' },
        { id: 'l1', deviceUserId: '2', teacherId: 't2' },
        { id: 'a1', deviceUserId: '3', teacherId: null },
      ],
      plan: {
        c1: { firstStart: '08:30', lastEnd: '12:00', firstCycleId: 'college' },
        l1: { firstStart: '08:00', lastEnd: '12:00', firstCycleId: 'lycee' },
      },
      cycleHours: { college: { arrival: '08:30', departure: '16:30' } },
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 08:25:00`], ['2', `${today} 08:25:00`], ['3', `${today} 08:25:00`]));
    expect(markOf('c1')).toMatchObject({ status: 'present' });
    // A cycle without its own time, and staff with no lesson, keep the school's 08:15.
    expect(markOf('l1')).toMatchObject({ status: 'late' });
    expect(markOf('a1')).toMatchObject({ status: 'late' });
  });

  it('tells the register when each person is due and expected to leave', async () => {
    const { service } = school({
      people: [
        { id: 'c1', deviceUserId: '1', teacherId: 't1' },
        { id: 'm1', deviceUserId: '2', teacherId: 't2' },
        { id: 'v1', deviceUserId: '3', teacherId: 't3', compensationMode: 'hourly' },
        { id: 'v2', deviceUserId: null, teacherId: 't4', compensationMode: 'hourly' },
      ],
      plan: {
        // Collège in the morning, lycée last: the lycée has no hours of its own.
        c1: { firstStart: '08:30', lastEnd: '17:00', firstCycleId: 'college', lastCycleId: 'lycee' },
        m1: { firstStart: '08:00', lastEnd: '12:00', firstCycleId: 'lycee', lastCycleId: 'college' },
        v1: { firstStart: '10:00', lastEnd: '12:00', firstCycleId: 'college', lastCycleId: 'college' },
      },
      cycleHours: { college: { arrival: '08:30', departure: '16:30' } },
      allowances: [{ staffId: 'm1', minutes: 60, startDate: today, endDate: null }],
      departureTime: '15:45',
    });
    const expected = new Map((await service.expectedOn(today)).map((row) => [row.staffId, row]));
    expect(expected.get('c1')).toEqual({ staffId: 'c1', arrival: '08:30', departure: '15:45' });
    expect(expected.get('m1')).toEqual({ staffId: 'm1', arrival: '09:15', departure: '16:30' });
    expect(expected.get('v1')).toEqual({ staffId: 'v1', arrival: '09:55', departure: '12:00' });
    expect(expected.get('v2')).toEqual({ staffId: 'v2', arrival: null, departure: null });
  });

  it('gives a staff member their allowance on the days it covers', async () => {
    const { service, markOf } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }, { id: 's2', deviceUserId: '2', teacherId: 't2' }],
      allowances: [
        { staffId: 's1', minutes: 60, startDate: yesterday, endDate: null },
        { staffId: 's2', minutes: 60, startDate: addDays(today, 1), endDate: null },
      ],
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 09:10:00`], ['2', `${today} 09:10:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'present', arrivalTime: '09:10' });
    expect(markOf('s2')).toMatchObject({ status: 'late' });
  });

  it('judges marks again when the hours change, leaving a person’s mark alone', async () => {
    const { service, markOf, allowances } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }, { id: 's2', deviceUserId: '2', teacherId: 't2' }],
      marks: [{ id: 'm1', staffId: 's2', status: 'late', source: 'manual', arrivalTime: '09:00', departureTime: null, date: today } as StaffMark],
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 09:00:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'late' });
    allowances.push(
      { staffId: 's1', minutes: 60, startDate: null, endDate: null },
      { staffId: 's2', minutes: 60, startDate: null, endDate: null },
    );
    expect(await service.rejudge({ from: today })).toBe(1);
    expect(markOf('s1')).toMatchObject({ status: 'present', arrivalTime: '09:00', source: 'device' });
    expect(markOf('s2')).toMatchObject({ status: 'late', source: 'manual' });
    allowances.length = 0;
    expect(await service.rejudge({ staffId: 's1', from: today })).toBe(1);
    expect(markOf('s1')).toMatchObject({ status: 'late' });
  });

  it('never replaces a mark a person saved', async () => {
    const { service, markOf } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: null }],
      marks: [{ id: 'm1', staffId: 's1', status: 'absent', source: 'manual', arrivalTime: null, date: today } as StaffMark],
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 07:50:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'absent', source: 'manual' });
  });

  it('keeps the earliest scan of the day, even when it arrives late', async () => {
    const { service, markOf } = school({ people: [{ id: 's1', deviceUserId: '1', teacherId: null }] });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 08:20:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'late', arrivalTime: '08:20' });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 09:00:00`]));
    expect(markOf('s1')).toMatchObject({ arrivalTime: '08:20' });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 07:55:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'present', arrivalTime: '07:55' });
  });

  it('replaces the close’s absence when a scan for that day arrives afterwards', async () => {
    const { service, markOf } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: null }],
      marks: [{ id: 'm1', staffId: 's1', status: 'absent', source: 'auto', arrivalTime: null, date: today } as StaffMark],
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 07:58:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'present', source: 'device', arrivalTime: '07:58' });
  });

  it('only counts a vacataire present when they have no lesson that day', async () => {
    const { service, markOf } = school({ people: [{ id: 's1', deviceUserId: '1', teacherId: 't1', compensationMode: 'hourly' }] });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 11:00:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'present' });
  });

  it('refuses a serial number that is not listed, before storing anything', async () => {
    const { service, calls } = school({ people: [] });
    await expect(service.receive('UNKNOWN', 'ATTLOG', log(['1', `${today} 08:00:00`]))).rejects.toMatchObject({ status: 403 });
    expect(calls.touched).toBe(0);
  });
});

describe('the opening request', () => {
  it("sends the school's offset from UTC with the options", async () => {
    const { service } = school({ people: [] });
    expect((await service.handshake(SERIAL)).split('\n')).toContain('TimeZone=0');
  });

  it('sends ATTENDANCE_DEVICE_TIMEZONE instead when it is set', async () => {
    const { service } = school({ people: [] });
    process.env.ATTENDANCE_DEVICE_TIMEZONE = '-5';
    try {
      expect((await service.handshake(SERIAL)).split('\n')).toContain('TimeZone=-5');
    } finally {
      delete process.env.ATTENDANCE_DEVICE_TIMEZONE;
    }
  });
});

describe('a device clock running ahead', () => {
  it('keeps scans stamped in the future out and records how far ahead it runs', async () => {
    const { service, markOf, device, punches } = school({ people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }] });
    const tomorrow = addDays(today, 1);
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${tomorrow} 00:05:00`]));
    expect(markOf('s1', tomorrow)).toBeUndefined();
    expect(punches).toHaveLength(0);
    expect(device.clockAheadMinutes).toBe(65);

    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 22:55:00`]));
    expect(markOf('s1')).toMatchObject({ arrivalTime: '22:55' });
    expect(device.clockAheadMinutes).toBe(0);
  });
});

describe('repairing scans from a clock running ahead', () => {
  it('gives each misdated scan the time it was received, then fixes the departure', async () => {
    const { service, markOf, punches } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }, { id: 's2', deviceUserId: '2', teacherId: 't2' }, { id: 's3', deviceUserId: '3', teacherId: 't3' }],
      marks: [
        { id: 'm1', staffId: 's1', status: 'present', source: 'device', arrivalTime: '08:00', departureTime: '23:45', date: today } as StaffMark,
        { id: 'm2', staffId: 's2', status: 'present', source: 'manual', arrivalTime: '07:55', departureTime: '15:00', date: today } as StaffMark,
        { id: 'm3', staffId: 's3', status: 'present', source: 'manual', arrivalTime: '07:50', departureTime: '23:47', date: today } as StaffMark,
      ],
    });
    punches.push(
      // Sent again late in the morning: stamped before it was received, so it stands.
      { id: 'a1', deviceUserId: '1', staffId: 's1', punchedAt: `${today} 08:00:00`, receivedAt: `${today} 11:00:00` },
      { id: 'd1', deviceUserId: '1', staffId: 's1', punchedAt: `${today} 23:45:00`, receivedAt: `${today} 16:02:10` },
      { id: 'a2', deviceUserId: '2', staffId: 's2', punchedAt: `${today} 07:55:00`, receivedAt: `${today} 11:00:00` },
      { id: 'd2', deviceUserId: '2', staffId: 's2', punchedAt: `${today} 23:46:00`, receivedAt: `${today} 16:03:00` },
      { id: 'a3', deviceUserId: '3', staffId: 's3', punchedAt: `${today} 07:50:00`, receivedAt: `${today} 11:00:00` },
      { id: 'd3', deviceUserId: '3', staffId: 's3', punchedAt: `${today} 23:47:00`, receivedAt: `${today} 16:05:00` },
      { id: 'u9', deviceUserId: '9', staffId: null, punchedAt: `${today} 23:50:00`, receivedAt: `${today} 16:10:00` },
    );

    expect(await service.repairClock('d1')).toEqual({ corrected: 4, marks: 3 });
    expect(punches.find((punch) => punch.id === 'a1')!.punchedAt).toBe(`${today} 08:00:00`);
    expect(punches.find((punch) => punch.id === 'd1')!.punchedAt).toBe(`${today} 16:02:10`);
    expect(punches.find((punch) => punch.id === 'u9')!.punchedAt).toBe(`${today} 16:10:00`);
    expect(markOf('s1')).toMatchObject({ arrivalTime: '08:00', departureTime: '16:02' });
    // A departure typed in stays; one a misdated scan set is put right.
    expect(markOf('s2')).toMatchObject({ departureTime: '15:00' });
    expect(markOf('s3')).toMatchObject({ departureTime: '16:05' });
  });

  it('refuses an unknown device', async () => {
    const { service } = school({ people: [] });
    await expect(service.repairClock('nope')).rejects.toThrow();
  });
});

describe('removing device IDs', () => {
  it('forgets unlinked IDs and refuses a linked one', async () => {
    const { service, calls } = school({ people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }] });
    expect(await service.removePeople(['7', '8'])).toEqual({ removed: 2 });
    expect(calls.removed).toEqual(['7', '8']);
    await expect(service.removePeople(['9', '1'])).rejects.toThrow();
    expect(calls.removed).toEqual(['7', '8']);
  });
});

describe('the departure time', () => {
  it('is the last scan of the day, half an hour or more after the first', async () => {
    const { service, markOf } = school({ people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }, { id: 's2', deviceUserId: '2', teacherId: 't2' }] });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 08:00:00`], ['1', `${today} 08:01:00`], ['2', `${today} 08:05:00`]));
    expect(markOf('s1')).toMatchObject({ arrivalTime: '08:00', departureTime: null });

    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 15:50:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'present', arrivalTime: '08:00', departureTime: '15:50' });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 16:10:00`], ['2', `${today} 12:00:00`]));
    expect(markOf('s1')).toMatchObject({ departureTime: '16:10' });
    expect(markOf('s2')).toMatchObject({ arrivalTime: '08:05', departureTime: '12:00' });
  });

  it('fills a departure a person left empty, never one they typed', async () => {
    const { service, markOf } = school({
      people: [{ id: 's1', deviceUserId: '1', teacherId: 't1' }, { id: 's2', deviceUserId: '2', teacherId: 't2' }],
      marks: [
        { id: 'm1', staffId: 's1', status: 'excused', source: 'manual', arrivalTime: null, departureTime: null, date: today } as StaffMark,
        { id: 'm2', staffId: 's2', status: 'present', source: 'manual', arrivalTime: '08:00', departureTime: '15:00', date: today } as StaffMark,
      ],
    });
    await service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 08:00:00`], ['1', `${today} 16:00:00`], ['2', `${today} 16:30:00`]));
    expect(markOf('s1')).toMatchObject({ status: 'excused', arrivalTime: null, departureTime: '16:00' });
    expect(markOf('s2')).toMatchObject({ departureTime: '15:00' });
  });
});

describe('the end-of-day close', () => {
  let world: ReturnType<typeof school>;

  beforeEach(() => {
    world = school({
      closedThrough: addDays(today, -1),
      people: [
        { id: 'came', deviceUserId: '1', teacherId: null },
        { id: 'missing', deviceUserId: '2', teacherId: null },
        { id: 'permanent-teacher', deviceUserId: '3', teacherId: 't3' },
        { id: 'vacataire-free', deviceUserId: '4', teacherId: 't4', compensationMode: 'hourly' },
        { id: 'vacataire-teaching', deviceUserId: '5', teacherId: 't5', compensationMode: 'hourly' },
        { id: 'director', deviceUserId: '6', teacherId: null, attendanceExempt: true },
      ],
      // The lesson ends at midnight so the close is already due on the test's clock.
      plan: { 'vacataire-teaching': { firstStart: '00:00', lastEnd: '00:00' } },
    });
  });

  it('marks expected staff with no mark absent on a day the device delivered scans', async () => {
    await world.service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 07:55:00`]));
    expect(world.markOf('came')).toMatchObject({ status: 'present', source: 'device' });
    expect(world.markOf('missing')).toMatchObject({ status: 'absent', source: 'auto' });
    // Permanent staff keep fixed hours, lesson or not.
    expect(world.markOf('permanent-teacher')).toMatchObject({ status: 'absent', source: 'auto' });
    // A vacataire is expected only on a day they teach.
    expect(world.markOf('vacataire-free')).toBeUndefined();
    expect(world.markOf('vacataire-teaching')).toMatchObject({ status: 'absent', source: 'auto' });
    // Excluded from attendance: never marked absent.
    expect(world.markOf('director')).toBeUndefined();
    expect(world.device.closedThrough).toBe(today);
  });

  it("keeps an excluded person's scan with the device, marking nothing", async () => {
    await world.service.receive(SERIAL, 'ATTLOG', log(['6', `${today} 07:40:00`]));
    expect(world.markOf('director')).toBeUndefined();
    expect(world.punches.some((punch) => punch.deviceUserId === '6' && punch.staffId === 'director')).toBe(true);
  });

  it('marks no one absent on a day without scans, but still closes it', async () => {
    await world.service.poll(SERIAL);
    expect(world.marks).toHaveLength(0);
    expect(world.device.closedThrough).toBe(today);
  });

  it('marks no one absent on a holiday', async () => {
    const holiday = school({
      closedThrough: addDays(today, -1),
      holidays: [today],
      people: [{ id: 'came', deviceUserId: '1', teacherId: null }, { id: 'missing', deviceUserId: '2', teacherId: null }],
    });
    await holiday.service.receive(SERIAL, 'ATTLOG', log(['1', `${today} 07:55:00`]));
    expect(holiday.markOf('missing')).toBeUndefined();
    expect(holiday.device.closedThrough).toBe(today);
  });

  it('reads no timetable on a poll before the staff departure time', async () => {
    const early = school({ closedThrough: yesterday, departureTime: '23:59', people: [] });
    await early.service.poll(SERIAL);
    expect(early.calls.plan).toBe(0);
    expect(early.device.closedThrough).toBe(yesterday);
  });
});

describe('asking the device to send today again', () => {
  it('sends the commands once, at the next poll, and records the answer', async () => {
    const { service, device } = school({ people: [] });
    expect(await service.poll(SERIAL)).toBe('OK');

    expect(await service.requestResend('d1')).toEqual({ deviceId: 'd1', date: today });
    const commands = await service.poll(SERIAL);
    const id = device.resendCommandId!;
    expect(commands).toBe(`C:${id}:DATA QUERY ATTLOG StartTime=${today} 00:00:00\tEndTime=${today} 23:59:59\nC:${id + 1}:CHECK`);
    expect(await service.poll(SERIAL)).toBe('OK');

    await service.commandResult(SERIAL, `ID=${id}&Return=-1002&CMD=DATA`);
    expect(device.resendResult).toBe(-1002);
    await service.commandResult(SERIAL, `ID=${id + 1}&Return=0&CMD=CHECK`);
    expect(device.resendResult).toBe(0);
    await service.commandResult(SERIAL, `ID=${id + 7}&Return=-1&CMD=INFO`);
    expect(device.resendResult).toBe(0);
  });

  it('refuses an unknown device', async () => {
    const { service } = school({ people: [] });
    await expect(service.requestResend('nope')).rejects.toThrow();
  });
});

describe('linking accepted suggestions', () => {
  it('links every PIN at once and counts the scans each one made before', async () => {
    const { service, markOf } = school({
      people: [{ id: 's1', deviceUserId: null, teacherId: 't1' }, { id: 's2', deviceUserId: null, teacherId: 't2' }],
    });
    await service.receive(SERIAL, 'ATTLOG', log(['7', `${today} 08:05:00`], ['8', `${today} 08:40:00`]));
    expect(markOf('s1')).toBeUndefined();

    expect(await service.linkMany([{ deviceUserId: '7', staffId: 's1' }, { deviceUserId: '8', staffId: 's2' }]))
      .toEqual({ linked: 2, counted: 2 });
    expect(markOf('s1')).toMatchObject({ status: 'present', arrivalTime: '08:05' });
    expect(markOf('s2')).toMatchObject({ status: 'late', arrivalTime: '08:40' });
  });

  it('refuses a PIN that already belongs to someone else', async () => {
    const { service } = school({
      people: [{ id: 's1', deviceUserId: '7', teacherId: 't1' }, { id: 's2', deviceUserId: null, teacherId: 't2' }],
    });
    await expect(service.linkMany([{ deviceUserId: '7', staffId: 's2' }])).rejects.toThrow();
  });
});

describe('device people', () => {
  it('lists every known PIN once, unlinked first, in the device’s order, with the latest name', () => {
    const people = devicePeople(
      [
        { deviceUserId: '10', name: 'Karim' },
        { deviceUserId: '2', name: null },
        { deviceUserId: '2', name: 'Sara' },
        { deviceUserId: '10', name: 'Old name' },
      ],
      [
        { deviceUserId: '2', punchCount: 3, lastPunchAt: `${today} 08:01:00` },
        { deviceUserId: '7', punchCount: 1, lastPunchAt: `${today} 07:40:00` },
      ],
      [{ id: 's7', name: 'Nadia', role: 'teacher', compensationMode: 'hourly', deviceUserId: '7' }],
    );
    expect(people.map((person) => person.deviceUserId)).toEqual(['2', '10', '7']);
    expect(people[0]).toMatchObject({ deviceName: 'Sara', punchCount: 3, staffId: null });
    expect(people[1]).toMatchObject({ deviceName: 'Karim', punchCount: 0, lastPunchAt: null });
    expect(people[2]).toMatchObject({ staffId: 's7', staffName: 'Nadia', staffRole: 'teacher', staffCompensationMode: 'hourly', deviceName: null });
  });
});
