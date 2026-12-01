import { describe, expect, it } from 'bun:test';
import { utcOffsetMinutes } from '../../src/shared/schoolClock';
import {
  allowanceOn,
  arrivalDeadline,
  expectedDeparture,
  clockAheadMinutes,
  closableDates,
  correctedStamp,
  expectedOn,
  handshakeReply,
  minutesFromNow,
  normalizePunchTime,
  parseAttendanceLog,
  parseCommandResults,
  parseDeviceUsers,
  receivedLocal,
  resendCommands,
  resendOutcome,
  staffMarkFor,
} from '../../src/modules/attendanceDevices/admsProtocol';

describe('ADMS attendance log', () => {
  it('reads tab-separated scans and skips malformed lines', () => {
    const body = [
      '1\t2026-11-27 07:58:12\t0\t1\t0\t0\t0',
      '42\t2026-11-27 08:21:00\t0\t1',
      '',
      'bad line',
      '7\t2026-13-01 08:00:00\t0\t1',
      '../x\t2026-11-27 08:00:00\t0\t1',
      '9\t2026-11-27 8:00:00\t0\t1',
    ].join('\r\n');
    expect(parseAttendanceLog(body)).toEqual([
      { deviceUserId: '1', punchedAt: '2026-11-27 07:58:12' },
      { deviceUserId: '42', punchedAt: '2026-11-27 08:21:00' },
    ]);
  });

  it('accepts firmware that separates with spaces and times without seconds', () => {
    expect(parseAttendanceLog('5 2026-11-27 08:01 0 1')).toEqual([
      { deviceUserId: '5', punchedAt: '2026-11-27 08:01:00' },
    ]);
  });

  it('refuses impossible times', () => {
    expect(normalizePunchTime('2026-02-30 08:00:00')).toBeNull();
    expect(normalizePunchTime('2026-11-27 24:00:00')).toBeNull();
    expect(normalizePunchTime('2026-11-27 23:59:59')).toBe('2026-11-27 23:59:59');
  });
});

describe('ADMS users', () => {
  it('reads USER lines from the operation log and ignores the rest', () => {
    const body = [
      'USER PIN=1\tName=Ahmed Alaoui\tPri=0\tPasswd=\tCard=\tGrp=1',
      'OPLOG 4\t0\t2026-11-27 08:00:00\t0\t0\t0\t0',
      'FP PIN=1\tFID=6\tSize=1024\tValid=1\tTMP=abc',
      'PIN=2\tName=',
    ].join('\n');
    expect(parseDeviceUsers(body)).toEqual([
      { deviceUserId: '1', name: 'Ahmed Alaoui' },
      { deviceUserId: '2', name: null },
    ]);
  });
});

describe('ADMS handshake', () => {
  it('names the device and asks for real-time scans', () => {
    const reply = handshakeReply('ABC123');
    expect(reply.split('\n')[0]).toBe('GET OPTION FROM: ABC123');
    expect(reply).toContain('Realtime=1');
    expect(reply).toContain('TransFlag=TransData AttLog');
    expect(reply).not.toContain('TimeZone=');
  });

  it("tells the device the school's offset from UTC, so it sets its clock right", () => {
    expect(handshakeReply('ABC123', 1).split('\n')).toContain('TimeZone=1');
    expect(handshakeReply('ABC123', 0).split('\n')).toContain('TimeZone=0');
  });
});

describe('a time zone offset', () => {
  it('is minutes ahead of UTC at the moment asked', () => {
    const now = new Date('2026-11-30T18:52:30Z');
    expect(utcOffsetMinutes('UTC', now)).toBe(0);
    expect(utcOffsetMinutes('Etc/GMT-1', now)).toBe(60);
    expect(utcOffsetMinutes('America/New_York', now)).toBe(-300);
  });
});

describe('a device clock', () => {
  const now = { date: '2026-11-30', minutes: 19 * 60 + 7 };

  it('measures a scan from now, across midnight', () => {
    expect(minutesFromNow('2026-12-01 00:05:00', now)).toBe(298);
    expect(minutesFromNow('2026-11-30 18:07:00', now)).toBe(-60);
  });

  it('runs ahead when a scan is in the future, looks right after a scan just made', () => {
    const punch = (punchedAt: string) => ({ deviceUserId: '1', punchedAt });
    expect(clockAheadMinutes([punch('2026-12-01 00:05:00'), punch('2026-11-30 19:00:00')], now)).toBe(298);
    expect(clockAheadMinutes([punch('2026-11-30 19:10:00')], now)).toBe(0);
    expect(clockAheadMinutes([punch('2026-11-30 08:00:00')], now)).toBeNull();
  });
});

describe('a misdated scan', () => {
  it('reads the receipt on the school clock', () => {
    expect(receivedLocal('2026-11-30 16:02:10.123', 0)).toBe('2026-11-30 16:02:10');
    expect(receivedLocal('2026-11-30 23:30:00', 1)).toBe('2026-12-01 00:30:00');
  });

  it('takes the receipt when stamped well after it, and stands otherwise', () => {
    expect(correctedStamp('2026-11-30 23:45:00', '2026-11-30 16:02:10')).toBe('2026-11-30 16:02:10');
    expect(correctedStamp('2026-12-01 00:05:00', '2026-11-30 16:20:00')).toBe('2026-11-30 16:20:00');
    expect(correctedStamp('2026-11-30 08:00:00', '2026-11-30 11:00:00')).toBeNull();
    expect(correctedStamp('2026-11-30 16:10:00', '2026-11-30 16:02:00')).toBeNull();
  });
});

describe('ADMS resend commands', () => {
  it('asks for the day, then CHECK for firmware without DATA QUERY', () => {
    expect(resendCommands(500, '2026-11-30').split('\n')).toEqual([
      'C:500:DATA QUERY ATTLOG StartTime=2026-11-30 00:00:00\tEndTime=2026-11-30 23:59:59',
      'C:501:CHECK',
    ]);
  });

  it('reads the device\'s answers and skips anything else', () => {
    expect(parseCommandResults('ID=500&Return=-1002&CMD=DATA\r\nID=501&Return=0&CMD=CHECK\nnoise\nID=x&Return=0'))
      .toEqual([{ id: 500, result: -1002 }, { id: 501, result: 0 }]);
  });

  it('counts the resend done once either command ran', () => {
    expect(resendOutcome(null, [])).toBeNull();
    expect(resendOutcome(null, [-1002])).toBe(-1002);
    expect(resendOutcome(-1002, [0])).toBe(0);
    expect(resendOutcome(0, [-1002])).toBe(0);
  });
});

describe('staff lateness', () => {
  const hours = { arrivalTime: '08:15', hourlyLeadMinutes: 5 };

  it('holds permanent staff to the fixed arrival time, whatever their first lesson', () => {
    expect(arrivalDeadline('monthly', '10:30:00', hours)).toBe('08:15');
    expect(arrivalDeadline('monthly', null, hours)).toBe('08:15');
    expect(staffMarkFor('2026-11-27 08:15:59', '08:15')).toBe('present');
    expect(staffMarkFor('2026-11-27 08:16:00', '08:15')).toBe('late');
  });

  it('wants a vacataire five minutes before their first lesson', () => {
    expect(arrivalDeadline('hourly', '08:30:00', hours)).toBe('08:25');
    expect(staffMarkFor('2026-11-27 08:25:00', '08:25')).toBe('present');
    expect(staffMarkFor('2026-11-27 08:26:00', '08:25')).toBe('late');
    expect(arrivalDeadline('hourly', '10:00', hours)).toBe('09:55');
  });

  it('moves either deadline later by a personal allowance, never past 23:59', () => {
    expect(arrivalDeadline('monthly', null, { ...hours, arrivalTime: '08:30' })).toBe('08:30');
    expect(arrivalDeadline('monthly', null, hours, 60)).toBe('09:15');
    expect(arrivalDeadline('hourly', '10:00', hours, 30)).toBe('10:25');
    expect(arrivalDeadline('hourly', null, hours, 60)).toBeNull();
    expect(arrivalDeadline('monthly', null, { ...hours, arrivalTime: '23:30' }, 60)).toBe('23:59');
  });

  it('expects permanent staff at a fixed departure and a vacataire at the end of their last lesson', () => {
    expect(expectedDeparture('monthly', '17:00:00', '16:30')).toBe('16:30');
    expect(expectedDeparture('hourly', '12:00:00', '16:30')).toBe('12:00');
    expect(expectedDeparture('hourly', null, '16:30')).toBeNull();
  });

  it('takes the largest allowance in force on the day', () => {
    const allowances = [
      { staffId: 's1', minutes: 60, startDate: '2026-12-01', endDate: '2028-11-30' },
      { staffId: 's1', minutes: 15, startDate: '2026-01-01', endDate: null },
      { staffId: 's2', minutes: 90, startDate: '2026-01-01', endDate: null },
      { staffId: 's4', minutes: 60, startDate: null, endDate: null },
    ];
    expect(allowanceOn(allowances, 's4', '2020-01-01')).toBe(60);
    expect(allowanceOn(allowances, 's1', '2026-11-30')).toBe(15);
    expect(allowanceOn(allowances, 's1', '2026-12-01')).toBe(60);
    expect(allowanceOn(allowances, 's1', '2028-11-30')).toBe(60);
    expect(allowanceOn(allowances, 's1', '2028-12-01')).toBe(15);
    expect(allowanceOn(allowances, 's3', '2026-12-01')).toBe(0);
  });

  it('gives a vacataire no deadline on a day without a lesson', () => {
    expect(arrivalDeadline('hourly', null, hours)).toBeNull();
    expect(staffMarkFor('2026-11-27 16:00:00', null)).toBe('present');
  });

  it('expects permanent staff every teaching day and a vacataire only when they teach', () => {
    expect(expectedOn('monthly', false, true)).toBe(true);
    expect(expectedOn('monthly', false, false)).toBe(false);
    expect(expectedOn('hourly', false, true)).toBe(false);
    expect(expectedOn('hourly', true, true)).toBe(true);
  });
});

describe('end-of-day close', () => {
  it('waits for the closing time before closing today', () => {
    const base = { closedThrough: '2026-11-26', firstDay: '2026-11-01', today: '2026-11-27', closingMinutes: 17 * 60 };
    expect(closableDates({ ...base, nowMinutes: 16 * 60 })).toEqual([]);
    expect(closableDates({ ...base, nowMinutes: 17 * 60 })).toEqual(['2026-11-27']);
  });

  it('catches up on missed days, at most a week back and never before the first day', () => {
    expect(closableDates({
      closedThrough: '2026-11-01', firstDay: '2026-10-01', today: '2026-11-27', nowMinutes: 0, closingMinutes: 900,
    })).toEqual(['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']);
    expect(closableDates({
      closedThrough: null, firstDay: '2026-11-26', today: '2026-11-27', nowMinutes: 0, closingMinutes: 900,
    })).toEqual(['2026-11-26']);
  });
});
