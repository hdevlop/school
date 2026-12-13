import { resolveClientAddress, UNRESOLVED_CLIENT_ADDRESS } from 'najm-rate';
import { Err, I18n, Service } from '../../najm';
import { env } from '../../env';
import { inNetworks } from '../../shared/networks';
import { StaffRepository } from '../staff/StaffRepository';

@Service()
export class AttendanceDeviceValidator {
  @I18n('attendanceDevices.errors') private t!: (key: string, params?: Record<string, unknown>) => string;

  constructor(private staff: StaffRepository) {}

  /**
   * A device is known only by the serial number it sends, so only a serial
   * listed in ATTENDANCE_DEVICE_SERIALS is answered; the rest are refused
   * before anything is stored.
   */
  ensureAllowedDevice(serialNumber: string | undefined): string {
    const serial = serialNumber?.trim() ?? '';
    if (!serial || !env.attendance.deviceSerials.includes(serial)) Err(403, this.t('deviceNotAllowed'));
    return serial;
  }

  /**
   * With ATTENDANCE_DEVICE_NETWORKS set, a terminal is answered only from
   * those networks, by the client address SCHOOL_TRUSTED_PROXY_HOPS resolves
   * (the address rate limits use). One that cannot be resolved is refused.
   */
  ensureDeviceNetwork(forwardedFor: string | undefined) {
    const networks = env.attendance.deviceNetworks;
    if (!networks.length) return;
    const address = resolveClientAddress({ 'x-forwarded-for': forwardedFor }, env.app.trustedProxyHops);
    if (address === UNRESOLVED_CLIENT_ADDRESS || !inNetworks(address, networks)) Err(403, this.t('deviceNotAllowed'));
  }

  ensureDeviceFound<T>(row: T | null): T {
    if (!row) Err(404, this.t('deviceNotFound'));
    return row!;
  }

  async ensureStaffExists(staffId: string) {
    const row = await this.staff.findNameById(staffId);
    if (!row) Err(404, this.t('staffNotFound'));
    return row!;
  }

  ensureCycleFound(found: boolean) {
    if (!found) Err(404, this.t('cycleNotFound'));
  }

  ensureAllowanceFound<T>(row: T | null): T {
    if (!row) Err(404, this.t('allowanceNotFound'));
    return row!;
  }

  /** A linked device ID is unlinked before it can be removed from the list. */
  async ensureNoneLinked(deviceUserIds: string[]) {
    for (const deviceUserId of deviceUserIds) {
      const holder = await this.staff.findNameByDeviceUserId(deviceUserId);
      if (holder) Err(409, this.t('deviceUserIdLinked', { id: deviceUserId, name: holder.name }));
    }
  }

  /** A PIN belongs to one staff member; linking it elsewhere first needs it unlinked. */
  async ensureDeviceUserIdFree(deviceUserId: string, staffId: string) {
    const holder = await this.staff.findNameByDeviceUserId(deviceUserId);
    if (holder && holder.id !== staffId) Err(409, this.t('deviceUserIdTaken', { name: holder.name }));
  }
}
