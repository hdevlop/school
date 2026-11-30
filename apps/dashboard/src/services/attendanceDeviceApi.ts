import { api } from './http';

export type AttendanceDevice = {
  id: string;
  serialNumber: string;
  lastSeenAt: string | null;
  /** Contacted within the last five minutes, judged on the server's clock. */
  online: boolean;
  lastPunchAt: string | null;
  closedThrough: string | null;
  createdAt: string | null;
  /** A request to send a day's scans again: the day, when asked, when the device was told, and its answer (0 = done). */
  resendDate: string | null;
  resendRequestedAt: string | null;
  resendSentAt: string | null;
  resendResult: number | null;
  /** How many minutes ahead of the school clock the device stamps its scans; 0 when right. */
  clockAheadMinutes: number | null;
};

export type AttendanceDevicePerson = {
  deviceUserId: string;
  deviceName: string | null;
  staffId: string | null;
  staffName: string | null;
  staffRole: string | null;
  /** `hourly`: a vacataire, late after their first lesson minus the lead minutes; else permanent, fixed hours. */
  staffCompensationMode: string | null;
  /** The device's local clock, `YYYY-MM-DD HH:MM:SS`: the school's own time. */
  lastPunchAt: string | null;
  punchCount: number;
};

export const getAttendanceDevicesApi = async () => {
  const res = await api.get('/attendance-devices');
  return res.data;
};

export const getAttendanceDevicePeopleApi = async () => {
  const res = await api.get('/attendance-devices/people');
  return res.data;
};

export const linkAttendanceDeviceUserApi = async ({ deviceUserId, staffId }: { deviceUserId: string; staffId: string | null }) => {
  const res = await api.put(`/attendance-devices/people/${encodeURIComponent(deviceUserId)}`, { staffId });
  return res.data;
};

/** Forgets device IDs deleted on the device, which never says so; linked ones are refused. */
export const removeAttendanceDeviceUsersApi = async (deviceUserIds: string[]) => {
  const res = await api.post('/attendance-devices/people/remove', { deviceUserIds });
  return res.data;
};

/** Gives scans stamped ahead of time over the last week the time they were received. */
export const repairAttendanceDeviceClockApi = async (deviceId: string) => {
  const res = await api.post(`/attendance-devices/${encodeURIComponent(deviceId)}/repair-clock`);
  return res.data;
};

/** Asks the device to send today's scans again at its next contact. */
export const requestAttendanceDeviceResendApi = async (deviceId: string) => {
  const res = await api.post(`/attendance-devices/${encodeURIComponent(deviceId)}/resend`);
  return res.data;
};

/** Several device IDs linked at once, all or none: the accepted suggestions. */
export const linkAttendanceDeviceUsersApi = async (links: Array<{ deviceUserId: string; staffId: string }>) => {
  const res = await api.put('/attendance-devices/people', { links });
  return res.data;
};
