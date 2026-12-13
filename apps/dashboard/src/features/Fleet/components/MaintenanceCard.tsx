'use client'

import React from 'react';
import { Calendar, Coins, Gauge, Store, User, Wrench } from 'lucide-react';
import { Label, NBadge, NSectionInfo } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import type { MaintenanceRecord } from '@/services/maintenanceApi';
import { getMaintenanceReceiptBlobApi } from '@/services/maintenanceApi';
import { ReceiptLink } from './ReceiptLink';

/** One garage visit, as a phone shows it and as the view dialog opens it. */
const MaintenanceCard = ({ data: visit }: { data: MaintenanceRecord }) => {
  const { t } = useTranslation();
  const { majorMoney, displayDateOnly, number } = useSchoolFormat();
  return (
    <div className="flex items-start gap-4 p-4">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <Wrench className="h-6 w-6 text-primary" />
      </div>
      <div className="flex flex-1 flex-col gap-2 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pe-8">
          <Label className="text-md font-bold">{visit.vehicle?.name} <span className="font-normal text-muted-foreground">{visit.vehicle?.licensePlate}</span></Label>
          <span className="font-bold text-primary">{majorMoney(visit.cost)}</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {visit.operations.map((operation) => (
            <NBadge key={operation} look="outline" className="font-normal">{t(`fleet.operations.${operation}`)}</NBadge>
          ))}
          {visit.customOperations.map((name) => (
            <NBadge key={name} look="outline" className="font-normal">{name}</NBadge>
          ))}
        </div>
        <div className="space-y-2">
          <NSectionInfo icon={Calendar} iconColor="text-muted-foreground" label={t('fleet.table.date')} value={displayDateOnly(visit.serviceDate)} />
          {visit.driverName && <NSectionInfo icon={User} iconColor="text-muted-foreground" label={t('fleet.table.driver')} value={visit.driverName} />}
          {visit.mileage != null && <NSectionInfo icon={Gauge} iconColor="text-muted-foreground" label={t('fleet.table.mileage')} value={`${number(Number(visit.mileage))} km`} />}
          {visit.garage && <NSectionInfo icon={Store} iconColor="text-muted-foreground" label={t('fleet.table.garage')} value={visit.garage} />}
          {visit.expenseStatus && <NSectionInfo icon={Coins} iconColor="text-muted-foreground" label={t('fleet.table.inExpenses')} value={t(`status.${visit.expenseStatus}`)} />}
        </div>
        {visit.notes && <p className="text-sm text-muted-foreground whitespace-pre-line">{visit.notes}</p>}
        {visit.hasReceipt && <ReceiptLink fetchBlob={() => getMaintenanceReceiptBlobApi(visit.id)} />}
      </div>
    </div>
  );
};

export default MaintenanceCard;
