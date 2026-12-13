"use client";

import React, { useState } from 'react';
import { cn } from 'najm-kit';
import { VEHICLE_TYPE_VALUES, type VehicleType } from '@sms/contracts';

/** The drawing shown for each vehicle type while it has no photo. */
export const vehicleDrawing = (type?: string | null) =>
  `/images/vehicles/vehicle_${VEHICLE_TYPE_VALUES.includes(type as VehicleType) ? type : 'fullbus'}.png`;

/**
 * The bus's photo, cropped to fill the frame. Without one, or when the file
 * fails to load, the drawing of its type is shown whole on a soft tint.
 */
export function VehiclePhoto({ src, type, className }: { src?: string | null; type?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = src && failed !== src;

  return (
    <div className={cn('relative overflow-hidden bg-muted', className)}>
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- a served upload of any size; the frame crops it
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(src)} />
      ) : (
        <div className="h-full w-full bg-linear-to-br from-primary/10 to-primary/3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static drawing */}
          <img src={vehicleDrawing(type)} alt="" loading="lazy" className="h-full w-full object-contain" />
        </div>
      )}
    </div>
  );
}
