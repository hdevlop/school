import type { MaintenanceOperation, FleetReminder } from '@sms/contracts';
import { api, fileRequest, formApi } from './http';

/** One garage visit as the server lists it. */
export type MaintenanceRecord = {
  id: string;
  vehicleId: string;
  driverId: string | null;
  serviceDate: string;
  mileage: string | null;
  operations: MaintenanceOperation[];
  customOperations: string[];
  cost: string;
  garage: string | null;
  hasReceipt: boolean;
  expenseId: string | null;
  expenseStatus: string | null;
  notes: string | null;
  vehicle: { id: string; name: string; licensePlate: string } | null;
  driverName: string | null;
};

export type MaintenancePayload = {
  id?: string;
  vehicleId: string;
  driverId?: string | null;
  serviceDate: string;
  mileage?: number | null;
  operations: MaintenanceOperation[];
  customOperations?: string[];
  cost: number;
  garage?: string | null;
  notes?: string | null;
  addToExpenses?: boolean;
};

export type VehicleReminders = {
  vehicle: { id: string; name: string; licensePlate: string; status: string; currentMileage: number | null; driverName: string | null };
  reminders: FleetReminder[];
};

export const getMaintenanceApi = async () => {
  const res = await api.get('/maintenance');
  return res.data;
};

export const getMaintenanceByVehicleApi = async (vehicleId: string) => {
  const res = await api.get(`/maintenance/vehicle/${vehicleId}`);
  return res.data;
};

/** The school's own operations, most used first: the form's extra choices. */
export type CustomOperationChoice = { name: string; uses: number };

export const getCustomOperationChoicesApi = async () => {
  const res = await api.get('/maintenance/custom-operations');
  return res.data;
};

export const getFleetRemindersApi = async () => {
  const res = await api.get('/maintenance/reminders');
  return res.data;
};

export const createMaintenanceApi = async (data: MaintenancePayload) => {
  const res = await api.post('/maintenance', data);
  return res.data;
};

export const updateMaintenanceApi = async ({ id, ...data }: MaintenancePayload & { id: string }) => {
  const res = await api.put(`/maintenance/${id}`, data);
  return res.data;
};

export const deleteMaintenanceApi = async (id: string) => {
  const res = await api.delete(`/maintenance/${id}`);
  return res.data;
};

export const attachMaintenanceReceiptApi = async (id: string, file: File) => {
  const res = await formApi.post(`/maintenance/${id}/receipt`, { file });
  return res.data;
};

export const removeMaintenanceReceiptApi = async (id: string) => {
  const res = await api.delete(`/maintenance/${id}/receipt`);
  return res.data;
};

/** Read through the HTTP client: the route asks for the token and the selected year. */
export const getMaintenanceReceiptBlobApi = async (id: string): Promise<Blob> => {
  const response = await fileRequest('GET', `/maintenance/${id}/receipt`);
  return response.blob();
};
