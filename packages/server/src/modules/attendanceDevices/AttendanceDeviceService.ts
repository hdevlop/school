import { Injectable, Transaction } from '../../najm';
import { env } from '../../env';
import { getBusinessDateOverride } from '../../shared/businessDate';
import { addDays, schoolClock, toMinutes, utcOffsetMinutes, weekdayOf } from '../../shared/schoolClock';
import { AcademicYearRepository } from '../academicYears/AcademicYearRepository';
import { AttendanceRepository } from '../attendance/AttendanceRepository';
import { ClassRoutineRepository } from '../classRoutines/ClassRoutineRepository';
import { EventRepository } from '../events/EventRepository';
import { SettingsRepository } from '../settings/SettingsRepository';
import { StaffRepository } from '../staff/StaffRepository';
import {
  allowanceOn,
  arrivalDeadline,
  arrivalTimeOf,
  clockAheadMinutes,
  closableDates,
  correctedStamp,
  dateOf,
  departureTimeOf,
  expectedDeparture,
  expectedOn,
  FUTURE_TOLERANCE_MINUTES,
  handshakeReply,
  minutesFromNow,
  parseAttendanceLog,
  parseCommandResults,
  parseDeviceUsers,
  receivedLocal,
  resendCommands,
  resendOutcome,
  staffMarkFor,
} from './admsProtocol';
import { AttendanceDeviceRepository } from './AttendanceDeviceRepository';
import { devicePeople } from './devicePeople';
import { AttendanceDeviceValidator } from './AttendanceDeviceValidator';
import { StaffHoursRepository } from './StaffHoursRepository';

type Device = Awaited<ReturnType<AttendanceDeviceRepository['touchDevice']>>;
type Punch = { id: string; deviceUserId: string; punchedAt: string };
type DayPlan = Awaited<ReturnType<ClassRoutineRepository['getStaffDayPlan']>>;
type SchoolDay = NonNullable<Awaited<ReturnType<SettingsRepository['getStaffAttendanceDay']>>>;
type Year = { id: string; label: string };
type Allowance = Awaited<ReturnType<StaffHoursRepository['allowanceRules']>>[number];
type CycleHours = Awaited<ReturnType<StaffHoursRepository['cycleHours']>>;
type DeadlinePerson = { id: string; compensationMode: string | null };

/** Judged marks reach back this many days when the hours change. */
const REJUDGE_DAYS = 30;

const DEFAULT_ARRIVAL = '08:15';
const DEFAULT_DEPARTURE = '15:45';

/** What one request learns once and reuses for every scan in it. */
class DayContext {
  private years = new Map<string, Promise<Year | null>>();
  private plans = new Map<string, Promise<DayPlan>>();
  private rules: Promise<{ cycles: CycleHours; allowances: Allowance[] }> | null = null;

  constructor(
    private academicYears: AcademicYearRepository,
    private routines: ClassRoutineRepository,
    private staffHours: StaffHoursRepository,
    readonly settings: SchoolDay,
  ) {}

  /** Each cycle's staff hours and the personal allowances, read once and only when needed. */
  hours() {
    this.rules ??= Promise.all([this.staffHours.cycleHours(), this.staffHours.allowanceRules()])
      .then(([cycles, allowances]) => ({ cycles, allowances }));
    return this.rules;
  }

  year(date: string) {
    if (!this.years.has(date)) this.years.set(date, this.academicYears.findForDate(date));
    return this.years.get(date)!;
  }

  async plan(date: string) {
    const year = await this.year(date);
    if (!year) return new Map() as DayPlan;
    const weekday = weekdayOf(date);
    const key = `${year.label}:${weekday}`;
    if (!this.plans.has(key)) this.plans.set(key, this.routines.getStaffDayPlan(year.label, weekday));
    return this.plans.get(key)!;
  }
}

/**
 * Staff attendance from a fingerprint terminal. A scan marks its staff member
 * present or late, by one of two rules (`arrivalDeadline`):
 *
 * - permanent (monthly) staff keep fixed hours: late after the staff arrival
 *   time (08:15), or the arrival time of the cycle their first lesson of the
 *   day is in when it sets one; expected every teaching day;
 * - a vacataire (hourly) is late after their first lesson or duty of the day
 *   minus the lead minutes (5), and expected only on a day they teach; on a
 *   day without a lesson a scan is only present.
 *
 * A personal allowance (a nursing mother's hour) moves either deadline later
 * on the days it covers.
 *
 * The earliest scan of the day counts. A person's mark always wins: a scan
 * replaces only a scan's or the close's mark.
 *
 * The end-of-day close marks absent every active staff member on the device
 * who was expected that day and has no mark. It runs from the device's own
 * requests, after the staff departure time (15:45) and the day's last lesson,
 * and only for a day the device delivered scans on and that is no holiday: a
 * device that was off, or a day nobody came, marks no one absent.
 *
 * A device request has no session and no selected year, so every read and
 * write here names the year of the scan's own date.
 */
@Injectable()
export class AttendanceDeviceService {
  constructor(
    private devices: AttendanceDeviceRepository,
    private validator: AttendanceDeviceValidator,
    private attendance: AttendanceRepository,
    private academicYears: AcademicYearRepository,
    private events: EventRepository,
    private settings: SettingsRepository,
    private staff: StaffRepository,
    private routines: ClassRoutineRepository,
    private staffHours: StaffHoursRepository,
  ) {}

  // ---------- the device ----------

  /** Refuses a terminal calling from outside ATTENDANCE_DEVICE_NETWORKS, before its serial is looked at. */
  admit(forwardedFor: string | undefined) {
    this.validator.ensureDeviceNetwork(forwardedFor);
  }

  async handshake(serialNumber: string | undefined) {
    const serial = this.validator.ensureAllowedDevice(serialNumber);
    await this.devices.touchDevice(serial);
    return handshakeReply(serial, await this.deviceTimeZoneHours());
  }

  /**
   * The offset the device sets its clock with: ATTENDANCE_DEVICE_TIMEZONE when
   * set, else the school's time zone in whole hours (the device takes no
   * fraction), else none rather than the server machine's own zone.
   */
  private async deviceTimeZoneHours() {
    if (env.attendance.deviceTimeZoneHours !== null) return env.attendance.deviceTimeZoneHours;
    const settings = await this.settings.getStaffAttendanceDay();
    return settings?.timeZone ? Math.round(utcOffsetMinutes(settings.timeZone, this.now()) / 60) : null;
  }

  /** An upload: scans (ATTLOG) or users (OPERLOG, USERINFO). Returns how many lines it took. */
  @Transaction()
  async receive(serialNumber: string | undefined, table: string | undefined, body: string) {
    const serial = this.validator.ensureAllowedDevice(serialNumber);
    const device = await this.devices.touchDevice(serial);
    const kind = (table ?? '').toUpperCase();
    let accepted = 0;
    if (kind === 'ATTLOG') {
      // Logs from before the device first reached School stay on the device.
      const firstDay = this.firstDay(device);
      const sent = parseAttendanceLog(body).filter((punch) => dateOf(punch.punchedAt) >= firstDay);
      // A device whose clock runs ahead stamps scans with times not reached
      // yet; they would make marks for the wrong hour or day, so they stay on
      // the device, and the window says how far ahead its clock is.
      const now = await this.schoolNow();
      const punches = now ? sent.filter((punch) => minutesFromNow(punch.punchedAt, now) <= FUTURE_TOLERANCE_MINUTES) : sent;
      const ahead = now ? clockAheadMinutes(sent, now) : null;
      if (ahead !== null && ahead !== device.clockAheadMinutes) await this.devices.setClockAhead(device.id, ahead);
      accepted = sent.length;
      const fresh = await this.devices.insertPunches(device.id, punches);
      await this.countPunches(fresh);
    } else if (kind === 'OPERLOG' || kind === 'USERINFO' || kind === 'USER') {
      const users = parseDeviceUsers(body);
      accepted = users.length;
      await this.devices.saveDeviceUsers(device.id, users);
    }
    await this.closeOwedDays(device);
    return accepted;
  }

  /**
   * The device's poll for commands: closes any owed day, then answers with a
   * waiting request to send a day's scans again, or `OK` when there is none.
   */
  @Transaction()
  async poll(serialNumber: string | undefined) {
    const serial = this.validator.ensureAllowedDevice(serialNumber);
    const device = await this.devices.touchDevice(serial);
    await this.closeOwedDays(device);
    if (!device.resendDate || !device.resendRequestedAt || device.resendSentAt) return 'OK';
    // Unique enough for the device to tell its commands apart; fits an int.
    const commandId = Math.floor(Date.now() / 1000) % 1_000_000_000;
    await this.devices.markResendSent(device.id, commandId);
    return resendCommands(commandId, device.resendDate);
  }

  /** The device's answer to the commands from its last poll. */
  @Transaction()
  async commandResult(serialNumber: string | undefined, body: string) {
    const serial = this.validator.ensureAllowedDevice(serialNumber);
    const device = await this.devices.touchDevice(serial);
    const commandId = device.resendCommandId;
    if (commandId === null || commandId === undefined) return;
    const answers = parseCommandResults(body)
      .filter((answer) => answer.id === commandId || answer.id === commandId + 1)
      .map((answer) => answer.result);
    if (!answers.length) return;
    const outcome = resendOutcome(device.resendResult, answers);
    if (outcome !== null && outcome !== device.resendResult) await this.devices.setResendResult(device.id, outcome);
  }

  /**
   * Forgets device IDs deleted on the device, which never says so. A linked
   * ID is refused: unlinking it first keeps a person's marks from going with it.
   */
  @Transaction()
  async removePeople(deviceUserIds: string[]) {
    await this.validator.ensureNoneLinked(deviceUserIds);
    await this.devices.removeDeviceUsers(deviceUserIds);
    return { removed: deviceUserIds.length };
  }

  /**
   * Puts right the scans a device stamped ahead of time over the last week:
   * each one takes the time School received it (the device sends a scan as
   * it is made), then the arrival, lateness and departure of everyone whose
   * day changed are worked out again from all their scans that day. A
   * departure typed in the register stays, unless it came from a misdated scan.
   */
  @Transaction()
  async repairClock(deviceId: string) {
    this.validator.ensureDeviceFound(await this.devices.findDevice(deviceId));
    const offset = (await this.deviceTimeZoneHours()) ?? 0;
    const since = receivedLocal(this.now().toISOString().slice(0, 19).replace('T', ' '), -7 * 24);
    const received = await this.devices.punchesReceivedSince(deviceId, since);
    const taken = new Set(received.map((punch) => `${punch.deviceUserId}|${punch.punchedAt}`));

    const days = new Map<string, { staffId: string; date: string; wrong: Set<string> }>();
    const pins = new Set<string>();
    let corrected = 0;
    for (const punch of received) {
      if (!punch.receivedAt) continue;
      const stamp = correctedStamp(punch.punchedAt, receivedLocal(punch.receivedAt, offset));
      if (!stamp || taken.has(`${punch.deviceUserId}|${stamp}`)) continue;
      await this.devices.movePunch(punch.id, stamp);
      taken.add(`${punch.deviceUserId}|${stamp}`);
      corrected += 1;
      if (!punch.staffId) continue;
      pins.add(punch.deviceUserId);
      const key = `${punch.staffId}:${dateOf(stamp)}`;
      const day = days.get(key) ?? { staffId: punch.staffId, date: dateOf(stamp), wrong: new Set<string>() };
      day.wrong.add(arrivalTimeOf(punch.punchedAt));
      days.set(key, day);
    }

    const context = await this.context();
    let marks = 0;
    if (context && days.size) {
      const people = await this.staff.getByDeviceUserIds([...pins]);
      const byId = new Map(people.map((person) => [person.id, person]));
      for (const day of days.values()) {
        const person = byId.get(day.staffId);
        const stamps = await this.devices.staffPunchesOn(day.staffId, day.date);
        if (!person || !stamps.length) continue;
        await this.applyScan(context, person, day.date, stamps[0], stamps[stamps.length - 1]);
        const [mark] = await this.attendance.getStaffMarksOn([day.staffId], day.date);
        if (!mark) continue;
        const departure = departureTimeOf(mark.arrivalTime ?? arrivalTimeOf(stamps[0]), stamps[stamps.length - 1]);
        const fromDevice = mark.source !== 'manual' || (mark.departureTime !== null && day.wrong.has(mark.departureTime));
        if (fromDevice && mark.departureTime !== departure) await this.attendance.replaceStaffDeparture(mark.id, departure);
        marks += 1;
      }
    }
    return { corrected, marks };
  }

  /** The current time; a test sets its own. */
  now = () => new Date();

  /** The school's date and minute of the day, or null before the school is set up. */
  private async schoolNow() {
    const settings = await this.settings.getStaffAttendanceDay();
    if (!settings) return null;
    const clock = schoolClock(settings.timeZone, this.now(), getBusinessDateOverride());
    return { date: clock.date, minutes: clock.minutes };
  }

  /**
   * Asks a device to send today's scans again at its next contact: some
   * firmware uploads only what was scanned after ADMS was switched on.
   */
  @Transaction()
  async requestResend(deviceId: string) {
    const settings = await this.settings.getStaffAttendanceDay();
    const today = schoolClock(settings?.timeZone, new Date(), getBusinessDateOverride()).date;
    this.validator.ensureDeviceFound(await this.devices.requestResend(deviceId, today));
    return { deviceId, date: today };
  }

  // ---------- the dashboard ----------

  async listDevices() {
    const devices = await this.devices.listDevices();
    const known = new Set(devices.map((device) => device.serialNumber));
    return {
      devices,
      // Listed in ATTENDANCE_DEVICE_SERIALS but never connected yet.
      waiting: env.attendance.deviceSerials.filter((serial) => !known.has(serial)),
    };
  }

  async listPeople() {
    const [users, stats, linked] = await Promise.all([
      this.devices.listDeviceUsers(),
      this.devices.punchStatsByPin(),
      this.staff.getLinkedToDevice(),
    ]);
    return devicePeople(users, stats, linked);
  }

  /**
   * Links a device PIN to a staff member (or unlinks it). The PIN's scans that
   * belonged to no one yet are counted for them at once.
   */
  @Transaction()
  async link(deviceUserId: string, staffId: string | null) {
    if (!staffId) {
      await this.staff.clearDeviceUserId(deviceUserId);
      return { deviceUserId, staffId: null, counted: 0 };
    }
    await this.validator.ensureStaffExists(staffId);
    await this.validator.ensureDeviceUserIdFree(deviceUserId, staffId);
    await this.staff.setDeviceUserId(staffId, deviceUserId);
    const punches = await this.devices.unassignedPunchesFor(deviceUserId);
    await this.countPunches(punches);
    return { deviceUserId, staffId, counted: punches.length };
  }

  /**
   * Links several PINs at once (the suggestions accepted in the panel), all
   * or none, then counts every one's waiting scans together.
   */
  @Transaction()
  async linkMany(links: { deviceUserId: string; staffId: string }[]) {
    const punches: Punch[] = [];
    for (const { deviceUserId, staffId } of links) {
      await this.validator.ensureStaffExists(staffId);
      await this.validator.ensureDeviceUserIdFree(deviceUserId, staffId);
      await this.staff.setDeviceUserId(staffId, deviceUserId);
      punches.push(...await this.devices.unassignedPunchesFor(deviceUserId));
    }
    await this.countPunches(punches);
    return { linked: links.length, counted: punches.length };
  }

  // ---------- marks ----------

  private firstDay(device: Pick<Device, 'createdAt'>) {
    return (device.createdAt ?? '').slice(0, 10) || '0000-01-01';
  }

  /** The latest on-time arrival for `person` on `date`, `HH:MM`, or null when nothing is late. */
  private async deadlineFor(context: DayContext, person: DeadlinePerson, date: string) {
    const [plan, rules] = await Promise.all([context.plan(date), context.hours()]);
    const day = plan.get(person.id);
    const cycleArrival = day?.firstCycleId ? rules.cycles.get(day.firstCycleId)?.arrival : null;
    return arrivalDeadline(person.compensationMode, day?.firstStart, {
      arrivalTime: cycleArrival || context.settings.arrivalTime || DEFAULT_ARRIVAL,
      hourlyLeadMinutes: context.settings.hourlyLeadMinutes ?? 5,
    }, allowanceOn(rules.allowances, person.id, date));
  }

  /** When `person` is expected to leave on `date`, `HH:MM`, or null when nothing is expected. */
  private async departureFor(context: DayContext, person: DeadlinePerson, date: string) {
    const [plan, rules] = await Promise.all([context.plan(date), context.hours()]);
    const day = plan.get(person.id);
    const cycleDeparture = day?.lastCycleId ? rules.cycles.get(day.lastCycleId)?.departure : null;
    return expectedDeparture(person.compensationMode, day?.lastEnd,
      cycleDeparture || context.settings.departureTime || DEFAULT_DEPARTURE);
  }

  /**
   * Every staff member working on `date` with the arrival deadline and the
   * departure the rules give them that day, for the register to show.
   */
  async expectedOn(date: string) {
    const context = await this.context();
    if (!context) return [];
    const people = await this.staff.getWorkingOn(date);
    return Promise.all(people.map(async (person) => ({
      staffId: person.id,
      arrival: await this.deadlineFor(context, person, date),
      departure: await this.departureFor(context, person, date),
    })));
  }

  private async context() {
    const settings = await this.settings.getStaffAttendanceDay();
    return settings ? new DayContext(this.academicYears, this.routines, this.staffHours, settings) : null;
  }

  /**
   * Judges the device's marks again after the hours changed: present or late
   * from the arrival already recorded, for `staffId` or everyone on the
   * device, from `from` to `to` (none: today), no further back than
   * REJUDGE_DAYS and never past today. A person's mark is left as it is.
   * Returns how many marks changed.
   */
  async rejudge(range: { staffId?: string; from?: string | null; to?: string | null }) {
    const context = await this.context();
    if (!context) return 0;
    const today = schoolClock(context.settings.timeZone, this.now(), getBusinessDateOverride()).date;
    const earliest = addDays(today, -REJUDGE_DAYS);
    const from = range.from && range.from > earliest ? range.from : earliest;
    const to = range.to && range.to < today ? range.to : today;
    const people = (await this.staff.getLinkedToDevice())
      .filter((person) => !person.attendanceExempt && (!range.staffId || person.id === range.staffId));
    if (!people.length) return 0;
    const byId = new Map(people.map((person) => [person.id, person]));
    let changed = 0;
    for (let date = from; date <= to; date = addDays(date, 1)) {
      for (const mark of await this.attendance.getStaffMarksOn([...byId.keys()], date)) {
        if (mark.source !== 'device' || !mark.arrivalTime || (mark.status !== 'present' && mark.status !== 'late')) continue;
        const deadline = await this.deadlineFor(context, byId.get(mark.staffId)!, date);
        const status = staffMarkFor(`${date} ${mark.arrivalTime}:00`, deadline);
        if (status !== mark.status && await this.attendance.replaceDeviceStaffMark(mark, { status, arrivalTime: mark.arrivalTime })) changed += 1;
      }
    }
    return changed;
  }

  private async countPunches(punches: Punch[]) {
    if (!punches.length) return;
    const context = await this.context();
    if (!context) return;
    const people = await this.staff.getByDeviceUserIds([...new Set(punches.map((punch) => punch.deviceUserId))]);
    const byPin = new Map(people.map((person) => [person.deviceUserId, person]));

    // Each person's first and last scan of each day in this upload.
    const days = new Map<string, { person: (typeof people)[number]; date: string; first: string; last: string }>();
    const idsByStaff = new Map<string, string[]>();
    for (const punch of punches) {
      const person = byPin.get(punch.deviceUserId);
      if (!person) continue;
      idsByStaff.set(person.id, [...(idsByStaff.get(person.id) ?? []), punch.id]);
      const date = dateOf(punch.punchedAt);
      const key = `${person.id}:${date}`;
      const known = days.get(key);
      if (!known) days.set(key, { person, date, first: punch.punchedAt, last: punch.punchedAt });
      else {
        if (punch.punchedAt < known.first) known.first = punch.punchedAt;
        if (punch.punchedAt > known.last) known.last = punch.punchedAt;
      }
    }
    for (const [staffId, ids] of idsByStaff) await this.devices.assignPunches(ids, staffId);
    for (const scan of days.values()) await this.applyScan(context, scan.person, scan.date, scan.first, scan.last);
  }

  private async applyScan(
    context: DayContext,
    person: { id: string; status: string; hireDate: string; endDate: string | null; compensationMode: string | null; attendanceExempt?: boolean },
    date: string,
    punchedAt: string,
    lastPunchedAt: string,
  ) {
    // Excluded from attendance: the scan is kept with the device, but marks nothing.
    if (person.attendanceExempt) return;
    const working = (person.status === 'active' || person.status === 'onLeave')
      && person.hireDate <= date && (!person.endDate || person.endDate >= date);
    if (!working) return;
    const year = await context.year(date);
    if (!year) return;
    const deadline = await this.deadlineFor(context, person, date);
    const status = staffMarkFor(punchedAt, deadline);
    const arrivalTime = arrivalTimeOf(punchedAt);

    const [mark] = await this.attendance.getStaffMarksOn([person.id], date);
    if (!mark) {
      await this.attendance.insertDeviceStaffMarks([{
        staffId: person.id, academicYearId: year.id, date, status, arrivalTime,
        departureTime: departureTimeOf(arrivalTime, lastPunchedAt), source: 'device',
      }]);
      return;
    }
    // A later scan the same day keeps the arrival; an earlier one (a delayed
    // upload) or a scan after the close's absence replaces it. A person's
    // mark keeps its status and arrival whatever the device sends.
    let arrived = mark.arrivalTime;
    const earlier = !(mark.source === 'device' && mark.arrivalTime && mark.arrivalTime <= arrivalTime);
    if (mark.source !== 'manual' && earlier && await this.attendance.replaceDeviceStaffMark(mark, { status, arrivalTime })) arrived = arrivalTime;
    // The last scan is when they left; a person's mark takes it only while it has none.
    const departure = departureTimeOf(arrived ?? arrivalTime, lastPunchedAt);
    if (departure && (!mark.departureTime || (mark.source !== 'manual' && departure > mark.departureTime))) {
      await this.attendance.setDeviceDeparture(mark.id, departure);
    }
  }

  // ---------- the end-of-day close ----------

  private async closeOwedDays(device: Device) {
    const context = await this.context();
    if (!context) return;
    const clock = schoolClock(context.settings.timeZone, new Date(), getBusinessDateOverride());
    const owed = (closingMinutes: number) => closableDates({
      closedThrough: device.closedThrough,
      firstDay: this.firstDay(device),
      today: clock.date,
      nowMinutes: clock.minutes,
      closingMinutes,
    });
    // The device polls every half minute. The day closes no earlier than the
    // staff departure time, so most polls stop here before reading the timetable.
    const departure = toMinutes(context.settings.departureTime ?? DEFAULT_DEPARTURE);
    if (!owed(departure).length) return;

    const [todayPlan, rules] = await Promise.all([context.plan(clock.date), context.hours()]);
    const lastEnds = [...todayPlan.values()].map((entry) => toMinutes(entry.lastEnd));
    const cycleDepartures = [...rules.cycles.values()].flatMap((hours) => (hours.departure ? [toMinutes(hours.departure)] : []));
    const closingMinutes = Math.max(departure, ...lastEnds, ...cycleDepartures);
    for (const date of owed(closingMinutes)) {
      if (await this.devices.hasPunchesOn(device.id, date)) await this.closeDay(context, date);
      await this.devices.setClosedThrough(device.id, date);
    }
  }

  private async closeDay(context: DayContext, date: string) {
    if (await this.events.isHolidayOn(date)) return;
    const year = await context.year(date);
    if (!year) return;
    const plan = await context.plan(date);
    const teachingDay = (context.settings.teachingDays ?? []).includes(weekdayOf(date));
    const expected = (await this.staff.getOnDeviceWorkingOn(date))
      .filter((person) => expectedOn(person.compensationMode, plan.has(person.id), teachingDay));
    if (!expected.length) return;
    const marked = new Set((await this.attendance.getStaffMarksOn(expected.map((person) => person.id), date)).map((mark) => mark.staffId));
    await this.attendance.insertDeviceStaffMarks(expected
      .filter((person) => !marked.has(person.id))
      .map((person) => ({ staffId: person.id, academicYearId: year.id, date, status: 'absent' as const, arrivalTime: null, source: 'auto' as const })));
  }
}
