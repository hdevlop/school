import { addDays, toMinutes } from '../../shared/schoolClock';

/**
 * The parts of ZKTeco's ADMS "push" protocol a fingerprint terminal (F18 and
 * its family) speaks to School, as pure functions. The device opens with
 * `GET /iclock/cdata?SN=…&options=all`, posts its logs to
 * `POST /iclock/cdata?SN=…&table=ATTLOG` as tab-separated lines, and polls
 * `GET /iclock/getrequest?SN=…` for commands. Every answer is plain text.
 */

export type DevicePunch = { deviceUserId: string; punchedAt: string };
export type DeviceUser = { deviceUserId: string; name: string | null };

const PIN = /^[A-Za-z0-9]{1,24}$/u;
const STAMP = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/u;

/** `YYYY-MM-DD HH:MM[:SS]` as `YYYY-MM-DD HH:MM:SS`, or null when it is no real time. */
export function normalizePunchTime(value: string): string | null {
  const match = STAMP.exec(value.trim());
  if (!match) return null;
  const [, date, hours, minutes, seconds = '00'] = match;
  if (Number(hours) > 23 || Number(minutes) > 59 || Number(seconds) > 59) return null;
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  return `${date} ${hours}:${minutes}:${seconds}`;
}

/**
 * The scans in an ATTLOG upload: one per line, `PIN<TAB>time<TAB>status…`.
 * Some firmware separates with spaces instead; a malformed line is skipped.
 */
export function parseAttendanceLog(body: string): DevicePunch[] {
  const punches: DevicePunch[] = [];
  for (const raw of body.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line) continue;
    let fields = line.split('\t').map((field) => field.trim());
    if (fields.length < 2) {
      const words = line.split(/\s+/u);
      fields = [words[0], `${words[1] ?? ''} ${words[2] ?? ''}`];
    }
    const [deviceUserId, time] = fields;
    const punchedAt = normalizePunchTime(time ?? '');
    if (!PIN.test(deviceUserId ?? '') || !punchedAt) continue;
    punches.push({ deviceUserId, punchedAt });
  }
  return punches;
}

/**
 * The users in an OPERLOG or USERINFO upload: `USER PIN=1<TAB>Name=Ahmed…`.
 * Other operation-log lines (OPLOG, FP templates) are ignored.
 */
export function parseDeviceUsers(body: string): DeviceUser[] {
  const users = new Map<string, DeviceUser>();
  for (const raw of body.split(/\r?\n/u)) {
    const line = raw.trim().replace(/^USER\s+/u, '');
    if (!line.startsWith('PIN=')) continue;
    const fields = Object.fromEntries(line.split('\t').map((field) => {
      const at = field.indexOf('=');
      return at < 0 ? [field, ''] : [field.slice(0, at).trim(), field.slice(at + 1).trim()];
    }));
    const deviceUserId = fields.PIN;
    if (!PIN.test(deviceUserId ?? '')) continue;
    users.set(deviceUserId, { deviceUserId, name: fields.Name ? fields.Name.slice(0, 120) : null });
  }
  return [...users.values()];
}

/**
 * The options School sends on the opening request: send each scan at once
 * (Realtime) and every minute after a failure, with user changes. TimeZone is
 * the school's offset from UTC in hours: the device sets its clock from the
 * server's time (the HTTP Date header, in UTC) and this offset, and without
 * it applies its own default zone, which put JHL's F18 hours ahead again
 * each time someone set it by hand.
 */
export function handshakeReply(serialNumber: string, timeZoneHours: number | null = null): string {
  return [
    `GET OPTION FROM: ${serialNumber}`,
    'ATTLOGStamp=None',
    'OPERLOGStamp=None',
    'ATTPHOTOStamp=None',
    'ErrorDelay=60',
    'Delay=30',
    'TransTimes=00:00;14:05',
    'TransInterval=1',
    'TransFlag=TransData AttLog OpLog EnrollUser ChgUser',
    ...(timeZoneHours === null ? [] : [`TimeZone=${timeZoneHours}`]),
    'Realtime=1',
    'Encrypt=None',
  ].join('\n');
}

/**
 * The commands that make a device upload one day's scans again, answered on
 * its next poll: DATA QUERY for that day, and CHECK for firmware without it
 * (it re-reads the options, whose stamps ask for every stored scan). A scan
 * School already has is ignored, so sending both is safe.
 */
export function resendCommands(commandId: number, date: string): string {
  return [
    `C:${commandId}:DATA QUERY ATTLOG StartTime=${date} 00:00:00\tEndTime=${date} 23:59:59`,
    `C:${commandId + 1}:CHECK`,
  ].join('\n');
}

/** The answers in a POST /iclock/devicecmd, one `ID=…&Return=…&CMD=…` per line. */
export function parseCommandResults(body: string): { id: number; result: number }[] {
  const results: { id: number; result: number }[] = [];
  for (const line of body.split(/\r?\n/u)) {
    const fields = new URLSearchParams(line.trim());
    const id = Number(fields.get('ID'));
    const result = Number(fields.get('Return'));
    if (fields.get('ID') && fields.get('Return') && Number.isInteger(id) && Number.isInteger(result)) results.push({ id, result });
  }
  return results;
}

/**
 * A resend's outcome from the device's answers so far: 0 once either command
 * ran, else the first refusal code (negative), else null (no answer yet).
 */
export function resendOutcome(previous: number | null, results: number[]): number | null {
  const all = previous === null ? results : [previous, ...results];
  if (!all.length) return null;
  return all.some((result) => result >= 0) ? 0 : all[0];
}

/** The school's rules for one staff member's day. */
export type StaffHours = {
  /** Permanent (monthly) staff: the fixed arrival time, `HH:MM` (their cycle's, else the school's). */
  arrivalTime: string;
  /** A vacataire (hourly) arrives this many minutes before their first lesson or duty. */
  hourlyLeadMinutes: number;
};

const LAST_MINUTE = 23 * 60 + 59;
const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * The latest on-time arrival, `HH:MM`, or null when the day has no deadline.
 * Permanent (monthly) staff keep a fixed arrival time whatever they teach. A
 * vacataire (hourly) is due `hourlyLeadMinutes` before their first lesson or
 * duty, and has no deadline on a day without one. A personal allowance (a
 * nursing mother's hour) moves either deadline later, never past 23:59.
 */
export function arrivalDeadline(
  compensationMode: string | null | undefined,
  firstStart: string | null | undefined,
  hours: StaffHours,
  allowanceMinutes = 0,
): string | null {
  let minutes: number;
  if (compensationMode !== 'hourly') minutes = toMinutes(hours.arrivalTime.slice(0, 5));
  else if (!firstStart) return null;
  else minutes = Math.max(0, toMinutes(firstStart) - Math.max(0, hours.hourlyLeadMinutes));
  return clockOf(Math.min(LAST_MINUTE, minutes + Math.max(0, allowanceMinutes)));
}

/**
 * When a staff member is expected to leave, `HH:MM`, or null when nothing is
 * expected: permanent (monthly) staff at a fixed departure time (the cycle of
 * their last lesson's, else the school's), a vacataire (hourly) at the end of
 * their last lesson or duty, and not at all on a day without one.
 */
export function expectedDeparture(
  compensationMode: string | null | undefined,
  lastEnd: string | null | undefined,
  departureTime: string,
): string | null {
  if (compensationMode !== 'hourly') return departureTime.slice(0, 5);
  return lastEnd ? lastEnd.slice(0, 5) : null;
}

/** A staff member's allowance minutes on `date`: the largest one in force, or 0. */
export function allowanceOn(
  allowances: readonly { staffId: string; minutes: number; startDate: string | null; endDate: string | null }[],
  staffId: string,
  date: string,
) {
  return allowances
    .filter((allowance) => allowance.staffId === staffId
      && (!allowance.startDate || allowance.startDate <= date)
      && (!allowance.endDate || allowance.endDate >= date))
    .reduce((most, allowance) => Math.max(most, allowance.minutes), 0);
}

/**
 * Whether the close expects this staff member that day: permanent staff on
 * every teaching day, a vacataire only on a day with a lesson or duty.
 */
export function expectedOn(compensationMode: string | null | undefined, hasLessonOrDuty: boolean, teachingDay: boolean) {
  return compensationMode === 'hourly' ? hasLessonOrDuty : teachingDay || hasLessonOrDuty;
}

/**
 * Present, or late once the scan is past the deadline's minute: with 08:15,
 * 08:15:59 is on time and 08:16 is late. No deadline means no lateness.
 */
export function staffMarkFor(punchedAt: string, deadline: string | null): 'present' | 'late' {
  if (!deadline) return 'present';
  return toMinutes(punchedAt.slice(11, 16)) > toMinutes(deadline) ? 'late' : 'present';
}

/** `HH:MM`, the form attendance stores an arrival in. */
export const arrivalTimeOf = (punchedAt: string) => punchedAt.slice(11, 16);

/** A scan stamped further ahead of the school clock than this is not a real scan yet. */
export const FUTURE_TOLERANCE_MINUTES = 15;

/** Minutes from the school's `now` to a scan's stamp: positive when the scan is in the future. */
export function minutesFromNow(punchedAt: string, now: { date: string; minutes: number }): number {
  const days = (Date.parse(`${dateOf(punchedAt)}T00:00:00Z`) - Date.parse(`${now.date}T00:00:00Z`)) / 86_400_000;
  return days * 1440 + toMinutes(arrivalTimeOf(punchedAt)) - now.minutes;
}

/**
 * How far ahead the device's clock runs, judged on an upload: the furthest a
 * scan is ahead of now when one is in the future; 0 when a scan was made in
 * the last half hour and none is ahead (the clock looks right); null when the
 * upload holds only older scans, which tell nothing about the clock.
 */
export function clockAheadMinutes(punches: readonly DevicePunch[], now: { date: string; minutes: number }): number | null {
  const offsets = punches.map((punch) => minutesFromNow(punch.punchedAt, now));
  const ahead = offsets.filter((offset) => offset > FUTURE_TOLERANCE_MINUTES);
  if (ahead.length) return Math.max(...ahead);
  return offsets.some((offset) => offset >= -30) ? 0 : null;
}

/**
 * When a scan reached School, on the school's wall clock: `receivedAt` is the
 * database's UTC time, shifted by the school's offset from UTC in hours.
 */
export function receivedLocal(receivedAt: string, offsetHours: number): string {
  const utc = Date.parse(`${receivedAt.slice(0, 19).replace(' ', 'T')}Z`);
  return new Date(utc + offsetHours * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * The time a scan was really made, when its stamp is later than when School
 * received it: a device sends each scan as it is made, so a stamp more than
 * FUTURE_TOLERANCE_MINUTES after receipt came from a clock running ahead, and
 * the receipt is the true time. Null when the stamp can stand.
 */
export function correctedStamp(punchedAt: string, received: string): string | null {
  const [date, time] = received.split(' ');
  return minutesFromNow(punchedAt, { date, minutes: toMinutes(time) }) > FUTURE_TOLERANCE_MINUTES ? received : null;
}

/** A second scan this soon after the first is the same arrival, not a departure. */
export const MIN_STAY_MINUTES = 30;

/**
 * When someone left, `HH:MM`, from their last scan of the day; null when it
 * came less than MIN_STAY_MINUTES after they arrived (a scan made twice).
 */
export function departureTimeOf(arrivalTime: string | null, lastPunchedAt: string): string | null {
  if (!arrivalTime) return null;
  const departure = arrivalTimeOf(lastPunchedAt);
  return toMinutes(departure) - toMinutes(arrivalTime) >= MIN_STAY_MINUTES ? departure : null;
}
export const dateOf = (punchedAt: string) => punchedAt.slice(0, 10);

/**
 * The school days the end-of-day close still owes, oldest first: after the
 * last closed day, at most `maxDays` back, and today only once the school's
 * clock is past the day's closing time.
 */
export function closableDates(input: {
  closedThrough: string | null;
  firstDay: string;
  today: string;
  nowMinutes: number;
  closingMinutes: number;
  maxDays?: number;
}): string[] {
  const { closedThrough, firstDay, today, nowMinutes, closingMinutes, maxDays = 7 } = input;
  const lastDay = nowMinutes >= closingMinutes ? today : addDays(today, -1);
  let from = addDays(today, -(maxDays - 1));
  if (closedThrough && addDays(closedThrough, 1) > from) from = addDays(closedThrough, 1);
  if (firstDay > from) from = firstDay;
  const dates: string[] = [];
  for (let date = from; date <= lastDay; date = addDays(date, 1)) dates.push(date);
  return dates;
}
