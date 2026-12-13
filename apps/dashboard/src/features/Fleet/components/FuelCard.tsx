'use client'

import React from 'react';
import { Calendar, Coins, Droplet, Fuel, Gauge, Hash, User } from 'lucide-react';
import { Label, NSectionInfo } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import type { RefuelRecord } from '@/services/refuelApi';
import { getRefuelReceiptBlobApi } from '@/services/refuelApi';
import { ReceiptLink } from './ReceiptLink';

/** One fill-up, as a phone shows it and as the view dialog opens it. */
const FuelCard = ({ data: fill }: { data: RefuelRecord }) => {
  const { t } = useTranslation();
  const { majorMoney, displayDateOnly, number } = useSchoolFormat();
  return (
    <div className="flex items-start gap-4 p-4">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <Fuel className="h-6 w-6 text-primary" />
      </div>
      <div className="flex flex-1 flex-col gap-2 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pe-8">
          <Label className="text-md font-bold">{fill.vehicle?.name} <span className="font-normal text-muted-foreground">{fill.vehicle?.licensePlate}</span></Label>
          {fill.totalCost != null && <span className="font-bold text-primary">{majorMoney(fill.totalCost)}</span>}
        </div>
        <div className="space-y-2">
          <NSectionInfo icon={Calendar} iconColor="text-muted-foreground" label={t('fleet.table.date')} value={displayDateOnly(fill.datetime.slice(0, 10))} />
          <NSectionInfo icon={Droplet} iconColor="text-muted-foreground" label={t('fleet.table.liters')} value={`${number(Number(fill.liters))} L`} />
          {fill.driver?.name && <NSectionInfo icon={User} iconColor="text-muted-foreground" label={t('fleet.table.driver')} value={fill.driver.name} />}
          {fill.mileageAtRefuel != null && <NSectionInfo icon={Gauge} iconColor="text-muted-foreground" label={t('fleet.table.mileage')} value={`${number(Number(fill.mileageAtRefuel))} km`} />}
          {fill.voucherNumber && <NSectionInfo icon={Hash} iconColor="text-muted-foreground" label={t('fleet.table.voucher')} value={fill.voucherNumber} />}
          {fill.station && <NSectionInfo icon={Fuel} iconColor="text-muted-foreground" label={t('fleet.form.station')} value={fill.station} />}
          {fill.expenseStatus && <NSectionInfo icon={Coins} iconColor="text-muted-foreground" label={t('fleet.table.inExpenses')} value={t(`status.${fill.expenseStatus}`)} />}
        </div>
        {fill.notes && <p className="text-sm text-muted-foreground whitespace-pre-line">{fill.notes}</p>}
        {fill.hasReceipt && <ReceiptLink fetchBlob={() => getRefuelReceiptBlobApi(fill.id)} />}
      </div>
    </div>
  );
};

export default FuelCard;
