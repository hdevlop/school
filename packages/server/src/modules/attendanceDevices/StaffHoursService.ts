import { Injectable, Transaction } from '../../najm';
import { SettingsRepository } from '../settings/SettingsRepository';
import { AttendanceDeviceService } from './AttendanceDeviceService';
import { AttendanceDeviceValidator } from './AttendanceDeviceValidator';
import type { CreateAllowanceDto, CycleHoursDto } from './StaffHoursDto';
import { StaffHoursRepository } from './StaffHoursRepository';

/**
 * When staff are due, beyond the school's one arrival time: a cycle may set
 * its own for permanent staff whose first lesson that day is in it, and a
 * staff member may hold extra minutes between two dates. A change judges the
 * fingerprint device's marks of the last month again, so the register agrees
 * with the new rule at once; a mark a person saved is never touched.
 */
@Injectable()
export class StaffHoursService {
  constructor(
    private hours: StaffHoursRepository,
    private validator: AttendanceDeviceValidator,
    private settings: SettingsRepository,
    private devices: AttendanceDeviceService,
  ) {}

  async getHours() {
    const [day, cycles, allowances, staff] = await Promise.all([
      this.settings.getStaffAttendanceDay(),
      this.hours.listCycles(),
      this.hours.listAllowances(),
      this.hours.listStaffChoices(),
    ]);
    return {
      arrivalTime: day?.arrivalTime ?? '08:15',
      departureTime: day?.departureTime ?? '15:45',
      hourlyLeadMinutes: day?.hourlyLeadMinutes ?? 5,
      cycles,
      allowances,
      staff,
    };
  }

  /**
   * Who is excluded from staff attendance (the director, a driver who never
   * comes in...): off the register, never marked absent, their scans mark
   * nothing. Marks already recorded stay as they are.
   */
  @Transaction()
  async setExempt(staffIds: string[]) {
    const ids = [...new Set(staffIds)];
    const known = await this.hours.existingStaffIds(ids);
    for (const id of ids) if (!known.has(id)) await this.validator.ensureStaffExists(id);
    await this.hours.setExempt(ids);
    return { exempt: ids.length };
  }

  /** Each working staff member's expected arrival deadline and departure on `date`. */
  async getDay(date: string) {
    return this.devices.expectedOn(date);
  }

  @Transaction()
  async setCycleHours(list: CycleHoursDto['cycles']) {
    const known = await this.hours.existingCycleIds(list.map((cycle) => cycle.cycleId));
    for (const cycle of list) this.validator.ensureCycleFound(known.has(cycle.cycleId));
    for (const cycle of list) {
      await this.hours.setCycleHours(cycle.cycleId, {
        staffArrivalTime: cycle.staffArrivalTime,
        staffDepartureTime: cycle.staffDepartureTime,
      });
    }
    const rejudged = await this.devices.rejudge({});
    return { saved: list.length, rejudged };
  }

  @Transaction()
  async addAllowance(data: CreateAllowanceDto) {
    await this.validator.ensureStaffExists(data.staffId);
    const startDate = data.startDate ?? null;
    const endDate = data.endDate ?? null;
    const saved = await this.hours.addAllowance({
      staffId: data.staffId,
      minutes: data.minutes,
      startDate,
      endDate,
      reason: data.reason || null,
    });
    const rejudged = await this.devices.rejudge({ staffId: data.staffId, from: startDate, to: endDate });
    return { id: saved.id, rejudged };
  }

  @Transaction()
  async removeAllowance(id: string) {
    const removed = this.validator.ensureAllowanceFound(await this.hours.removeAllowance(id));
    const rejudged = await this.devices.rejudge({ staffId: removed.staffId, from: removed.startDate, to: removed.endDate });
    return { id, rejudged };
  }
}
