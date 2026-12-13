/** What the transport forms need of a bus, as GET /vehicles lists it. */
export type FleetVehicle = {
  id: string;
  name: string;
  licensePlate: string;
  status?: string;
  currentMileage?: string | number | null;
  driver?: { id: string; name: string } | null;
};

/** What the transport forms need of a driver, as GET /drivers lists it. */
export type FleetDriver = { id: string; name: string };
