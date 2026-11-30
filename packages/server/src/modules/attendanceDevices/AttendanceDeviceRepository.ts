import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, max, sql } from 'drizzle-orm';
import { Repository } from '../../najm';
import { DB } from '../../database/db';
import { attendanceDevicePunches, attendanceDevices, attendanceDeviceUsers } from '../../database/schema';
import { addDays } from '../../shared/schoolClock';
import type { DevicePunch, DeviceUser } from './admsProtocol';

// A device polls about every half minute; five minutes of silence is offline.
const ONLINE_WITHIN = sql`interval '5 minutes'`;

/**
 * Data access for the fingerprint terminals' own tables: the devices, the
 * users they report and every scan they send. A device request carries no
 * session and no selected year, so nothing here is owned or year-scoped; only
 * the device service, after it has checked the serial number, calls in. The
 * marks, staff, calendar and timetable a scan touches are read through their
 * own modules' repositories.
 */
@Repository()
export class AttendanceDeviceRepository {
  declare db: DB;

  // ---------- devices ----------

  /** The device's row, created on its first contact; marks its contact time. */
  async touchDevice(serialNumber: string) {
    const [row] = await this.db.insert(attendanceDevices)
      .values({ serialNumber, lastSeenAt: sql`CURRENT_TIMESTAMP` })
      .onConflictDoUpdate({
        target: attendanceDevices.serialNumber,
        set: { lastSeenAt: sql`CURRENT_TIMESTAMP`, updatedAt: sql`CURRENT_TIMESTAMP` },
      })
      .returning();
    return row;
  }

  async setClosedThrough(deviceId: string, date: string) {
    await this.db.update(attendanceDevices)
      .set({ closedThrough: date })
      .where(eq(attendanceDevices.id, deviceId));
  }

  async listDevices() {
    const lastPunch = this.db.select({
      deviceId: attendanceDevicePunches.deviceId,
      lastPunchAt: max(attendanceDevicePunches.punchedAt).as('last_punch_at'),
    })
      .from(attendanceDevicePunches)
      .groupBy(attendanceDevicePunches.deviceId)
      .as('last_punch');
    return this.db.select({
      id: attendanceDevices.id,
      serialNumber: attendanceDevices.serialNumber,
      lastSeenAt: attendanceDevices.lastSeenAt,
      // Judged on the database's own clock, the one lastSeenAt was written with.
      online: sql<boolean>`coalesce(${attendanceDevices.lastSeenAt} > CURRENT_TIMESTAMP - ${ONLINE_WITHIN}, false)`,
      closedThrough: attendanceDevices.closedThrough,
      createdAt: attendanceDevices.createdAt,
      lastPunchAt: lastPunch.lastPunchAt,
      resendDate: attendanceDevices.resendDate,
      resendRequestedAt: attendanceDevices.resendRequestedAt,
      resendSentAt: attendanceDevices.resendSentAt,
      resendResult: attendanceDevices.resendResult,
      clockAheadMinutes: attendanceDevices.clockAheadMinutes,
    })
      .from(attendanceDevices)
      .leftJoin(lastPunch, eq(lastPunch.deviceId, attendanceDevices.id))
      .orderBy(asc(attendanceDevices.serialNumber));
  }

  /** Asks for `date`'s scans again, replacing an earlier request. Null when there is no such device. */
  async requestResend(deviceId: string, date: string) {
    const [row] = await this.db.update(attendanceDevices)
      .set({ resendDate: date, resendRequestedAt: sql`CURRENT_TIMESTAMP`, resendSentAt: null, resendCommandId: null, resendResult: null })
      .where(eq(attendanceDevices.id, deviceId))
      .returning({ id: attendanceDevices.id });
    return row ?? null;
  }

  async markResendSent(deviceId: string, commandId: number) {
    await this.db.update(attendanceDevices)
      .set({ resendSentAt: sql`CURRENT_TIMESTAMP`, resendCommandId: commandId })
      .where(eq(attendanceDevices.id, deviceId));
  }

  async setClockAhead(deviceId: string, minutes: number) {
    await this.db.update(attendanceDevices)
      .set({ clockAheadMinutes: minutes })
      .where(eq(attendanceDevices.id, deviceId));
  }

  /**
   * Forgets device IDs: the names the device sent and the scans no one was
   * linked to. Linked scans stay with the staff member they were counted for.
   */
  async removeDeviceUsers(deviceUserIds: string[]) {
    if (!deviceUserIds.length) return;
    await this.db.delete(attendanceDeviceUsers).where(inArray(attendanceDeviceUsers.deviceUserId, deviceUserIds));
    await this.db.delete(attendanceDevicePunches)
      .where(and(inArray(attendanceDevicePunches.deviceUserId, deviceUserIds), isNull(attendanceDevicePunches.staffId)));
  }

  async setResendResult(deviceId: string, result: number) {
    await this.db.update(attendanceDevices)
      .set({ resendResult: result })
      .where(eq(attendanceDevices.id, deviceId));
  }

  // ---------- users and scans ----------

  async saveDeviceUsers(deviceId: string, users: DeviceUser[]) {
    if (!users.length) return;
    await this.db.insert(attendanceDeviceUsers)
      .values(users.map((user) => ({ deviceId, deviceUserId: user.deviceUserId, name: user.name })))
      .onConflictDoUpdate({
        target: [attendanceDeviceUsers.deviceId, attendanceDeviceUsers.deviceUserId],
        set: { name: sql`coalesce(excluded.name, ${attendanceDeviceUsers.name})`, updatedAt: sql`CURRENT_TIMESTAMP` },
      });
  }

  /** Stores the scans not seen before and returns only those. */
  async insertPunches(deviceId: string, punches: DevicePunch[]) {
    if (!punches.length) return [];
    return this.db.insert(attendanceDevicePunches)
      .values(punches.map((punch) => ({ deviceId, deviceUserId: punch.deviceUserId, punchedAt: punch.punchedAt })))
      .onConflictDoNothing()
      .returning({
        id: attendanceDevicePunches.id,
        deviceUserId: attendanceDevicePunches.deviceUserId,
        punchedAt: attendanceDevicePunches.punchedAt,
      });
  }

  async unassignedPunchesFor(deviceUserId: string) {
    return this.db.select({
      id: attendanceDevicePunches.id,
      deviceUserId: attendanceDevicePunches.deviceUserId,
      punchedAt: attendanceDevicePunches.punchedAt,
    })
      .from(attendanceDevicePunches)
      .where(and(eq(attendanceDevicePunches.deviceUserId, deviceUserId), isNull(attendanceDevicePunches.staffId)))
      .orderBy(asc(attendanceDevicePunches.punchedAt));
  }

  async assignPunches(ids: string[], staffId: string) {
    if (!ids.length) return;
    await this.db.update(attendanceDevicePunches)
      .set({ staffId })
      .where(inArray(attendanceDevicePunches.id, ids));
  }

  async findDevice(deviceId: string) {
    const [row] = await this.db.select({ id: attendanceDevices.id })
      .from(attendanceDevices).where(eq(attendanceDevices.id, deviceId)).limit(1);
    return row ?? null;
  }

  /** The device's scans School received since `since` (database time), with when. */
  async punchesReceivedSince(deviceId: string, since: string) {
    return this.db.select({
      id: attendanceDevicePunches.id,
      deviceUserId: attendanceDevicePunches.deviceUserId,
      staffId: attendanceDevicePunches.staffId,
      punchedAt: attendanceDevicePunches.punchedAt,
      receivedAt: attendanceDevicePunches.createdAt,
    })
      .from(attendanceDevicePunches)
      .where(and(eq(attendanceDevicePunches.deviceId, deviceId), gte(attendanceDevicePunches.createdAt, since)));
  }

  async movePunch(id: string, punchedAt: string) {
    await this.db.update(attendanceDevicePunches).set({ punchedAt }).where(eq(attendanceDevicePunches.id, id));
  }

  /** A staff member's scans on one day, earliest first. */
  async staffPunchesOn(staffId: string, date: string) {
    const rows = await this.db.select({ punchedAt: attendanceDevicePunches.punchedAt })
      .from(attendanceDevicePunches)
      .where(and(
        eq(attendanceDevicePunches.staffId, staffId),
        gte(attendanceDevicePunches.punchedAt, `${date} 00:00:00`),
        lt(attendanceDevicePunches.punchedAt, `${addDays(date, 1)} 00:00:00`),
      ))
      .orderBy(asc(attendanceDevicePunches.punchedAt));
    return rows.map((row) => row.punchedAt);
  }

  async hasPunchesOn(deviceId: string, date: string) {
    const [row] = await this.db.select({ id: attendanceDevicePunches.id })
      .from(attendanceDevicePunches)
      .where(and(
        eq(attendanceDevicePunches.deviceId, deviceId),
        // A range, not a cast, so the punched_at index serves it.
        gte(attendanceDevicePunches.punchedAt, `${date} 00:00:00`),
        lt(attendanceDevicePunches.punchedAt, `${addDays(date, 1)} 00:00:00`),
      ))
      .limit(1);
    return Boolean(row);
  }

  /** Each PIN's scan count and last scan, across every device. */
  async punchStatsByPin() {
    return this.db.select({
      deviceUserId: attendanceDevicePunches.deviceUserId,
      punchCount: count(),
      lastPunchAt: max(attendanceDevicePunches.punchedAt),
    })
      .from(attendanceDevicePunches)
      .groupBy(attendanceDevicePunches.deviceUserId);
  }

  /** The users the devices reported, the most recently named first. */
  async listDeviceUsers() {
    return this.db.select({
      deviceUserId: attendanceDeviceUsers.deviceUserId,
      name: attendanceDeviceUsers.name,
    })
      .from(attendanceDeviceUsers)
      .orderBy(desc(isNotNull(attendanceDeviceUsers.name)), desc(attendanceDeviceUsers.updatedAt));
  }
}
