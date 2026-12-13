"use client"
import { useParams } from 'next/navigation';
import VehicleFleetPage from '@/features/Fleet/components/VehicleFleetPage';

/** A bus's upkeep page; the vehicles layout already asks for its access. */
export default function VehicleFollowUpPage() {
  const { id } = useParams<{ id: string }>();
  return <VehicleFleetPage vehicleId={id} />;
}
