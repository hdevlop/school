import { api, fileRequest, formApi } from './http';

/** One fill-up as the server lists it. */
export type RefuelRecord = {
  id: string;
  vehicleId: string;
  driverId: string | null;
  datetime: string;
  liters: string;
  costPerLiter: string | null;
  totalCost: string | null;
  voucherNumber: string | null;
  mileageAtRefuel: string | null;
  previousMileage: string | null;
  station: string | null;
  hasReceipt: boolean;
  expenseId: string | null;
  expenseStatus: string | null;
  notes: string | null;
  vehicle: { id: string; name: string; licensePlate: string } | null;
  driver: { id: string | null; name: string | null } | null;
};

export type RefuelPayload = {
  id?: string;
  vehicleId: string;
  driverId?: string | null;
  datetime: string;
  liters: number;
  totalCost?: number | null;
  costPerLiter?: number | null;
  voucherNumber?: string | null;
  mileageAtRefuel?: number | null;
  station?: string | null;
  notes?: string | null;
  addToExpenses?: boolean;
};

export const getRefuelsApi = async () => {
  const res = await api.get('/refuels');
  return res.data;
};

export const getRefuelsByVehicleApi = async (vehicleId: string) => {
  const res = await api.get(`/refuels/vehicle/${vehicleId}`);
  return res.data;
};

export const createRefuelApi = async (data: RefuelPayload) => {
  const res = await api.post('/refuels', data);
  return res.data;
};

export const updateRefuelApi = async ({ id, ...data }: RefuelPayload & { id: string }) => {
  const res = await api.put(`/refuels/${id}`, data);
  return res.data;
};

export const deleteRefuelApi = async (id: string) => {
  const res = await api.delete(`/refuels/${id}`);
  return res.data;
};

export const attachRefuelReceiptApi = async (id: string, file: File) => {
  const res = await formApi.post(`/refuels/${id}/receipt`, { file });
  return res.data;
};

export const removeRefuelReceiptApi = async (id: string) => {
  const res = await api.delete(`/refuels/${id}/receipt`);
  return res.data;
};

/** Read through the HTTP client: the route asks for the token and the selected year. */
export const getRefuelReceiptBlobApi = async (id: string): Promise<Blob> => {
  const response = await fileRequest('GET', `/refuels/${id}/receipt`);
  return response.blob();
};
