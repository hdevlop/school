import { api } from './http';

export type StaffHoursCycle = {
  id: string;
  name: string;
  labels: Record<string, string> | null;
  active: boolean;
  /** Permanent staff hours in this cycle, `HH:MM`: arrival when their first lesson is in it, departure when their last is. Null keeps the school's. */
  staffArrivalTime: string | null;
  staffDepartureTime: string | null;
};

export type CycleHoursChange = { cycleId: string; staffArrivalTime: string | null; staffDepartureTime: string | null };

/** One staff member's expected times on a day: arrive by, and leave at; null when nothing is expected. */
export type StaffDayHours = { staffId: string; arrival: string | null; departure: string | null };

export type StaffAllowance = {
  id: string;
  staffId: string;
  staffName: string;
  /** Extra minutes each morning, every day until removed. */
  minutes: number;
};

export type StaffHours = {
  /** The school's staff hours, from the settings. */
  arrivalTime: string;
  departureTime: string;
  hourlyLeadMinutes: number;
  cycles: StaffHoursCycle[];
  allowances: StaffAllowance[];
  /** Everyone who works here; `attendanceExempt` marks who is left out of attendance. */
  staff: { id: string; name: string; role: string | null; attendanceExempt: boolean }[];
};

export type NewStaffAllowance = { staffId: string; minutes: number };

export const getStaffHoursApi = async () => {
  const res = await api.get('/staff-hours');
  return res.data;
};

export const getStaffDayHoursApi = async (date: string) => {
  const res = await api.get('/staff-hours/day', { params: { date } });
  return res.data;
};

export const saveCycleHoursApi = async (cycles: CycleHoursChange[]) => {
  const res = await api.put('/staff-hours/cycles', { cycles });
  return res.data;
};

/** Exactly these staff are excluded from attendance. */
export const saveExemptStaffApi = async (staffIds: string[]) => {
  const res = await api.put('/staff-hours/exempt', { staffIds });
  return res.data;
};

export const addStaffAllowanceApi = async (allowance: NewStaffAllowance) => {
  const res = await api.post('/staff-hours/allowances', allowance);
  return res.data;
};

export const removeStaffAllowanceApi = async (id: string) => {
  const res = await api.delete(`/staff-hours/allowances/${encodeURIComponent(id)}`);
  return res.data;
};
