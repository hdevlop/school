'use client'

import React from 'react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { useTranslation } from 'najm-i18n/react';
import { CHART_AXIS_TICK, CHART_GRID_STROKE, CHART_TOOLTIP_CLASS, compactTick } from '@/shared/chartTheme';
import { DeferredChart } from '@/shared/DeferredChart';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import type { MonthCosts } from '../config/fleetFigures';
import { useMonthLabel } from '../hooks/useFleetTables';

// Checked for colour-blind separation and contrast on both surfaces; dark
// mode has its own steps. The legend, the tooltip and the history tables
// carry the same figures, so colour is never the only way to read them.
const SERIES_VARS = '[--fleet-maintenance:#257de0] [--fleet-fuel:#f47230] dark:[--fleet-maintenance:#338ced] dark:[--fleet-fuel:#e76624]';
const MAINTENANCE = 'var(--fleet-maintenance)';
const FUEL = 'var(--fleet-fuel)';

type TooltipProps = { active?: boolean; payload?: { payload: MonthCosts & { label: string } }[] };

/** Garage and fuel costs per month, stacked, for one bus or all of them. */
const FleetCostChart = ({ rows }: { rows: MonthCosts[] }) => {
  const { t } = useTranslation();
  const { majorMoney } = useSchoolFormat();
  const { shortMonth, displayMonth } = useMonthLabel();
  const data = rows.map((row) => ({ ...row, label: shortMonth(row.month) }));
  const maintenanceLabel = t('fleet.chart.maintenance');
  const fuelLabel = t('fleet.chart.fuel');

  const MonthTooltip = ({ active, payload }: TooltipProps) => {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload;
    return (
      <div className={CHART_TOOLTIP_CLASS}>
        <p className="text-sm font-semibold text-foreground">{displayMonth(row.month)}</p>
        <p className="flex items-center gap-2 text-sm text-foreground"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: MAINTENANCE }} />{maintenanceLabel}: <span className="font-bold">{majorMoney(row.maintenance)}</span></p>
        <p className="flex items-center gap-2 text-sm text-foreground"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: FUEL }} />{fuelLabel}: <span className="font-bold">{majorMoney(row.fuel)}</span></p>
        <p className="mt-1 border-t border-border pt-1 text-sm text-foreground">{t('fleet.chart.total')}: <span className="font-bold">{majorMoney(row.maintenance + row.fuel)}</span></p>
      </div>
    );
  };

  return (
    <div className={`flex flex-col gap-3 ${SERIES_VARS}`}>
      <div className="flex items-center gap-5 text-sm text-muted-foreground">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: MAINTENANCE }} />{maintenanceLabel}</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: FUEL }} />{fuelLabel}</span>
      </div>
      <div className="h-64" role="img" aria-label={t('fleet.chart.title')}>
        <DeferredChart>
          <BarChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }} barCategoryGap="30%">
            <CartesianGrid strokeDasharray="0" stroke={CHART_GRID_STROKE} vertical={false} />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={CHART_AXIS_TICK} dy={8} />
            <YAxis axisLine={false} tickLine={false} tick={CHART_AXIS_TICK} tickFormatter={compactTick} width={48} />
            <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.5 }} content={(props) => <MonthTooltip {...(props as unknown as TooltipProps)} />} />
            <Bar isAnimationActive={false} dataKey="maintenance" stackId="cost" name={maintenanceLabel} fill={MAINTENANCE} stroke="var(--card)" strokeWidth={2} maxBarSize={40} />
            <Bar isAnimationActive={false} dataKey="fuel" stackId="cost" name={fuelLabel} fill={FUEL} stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </DeferredChart>
      </div>
    </div>
  );
};

export default FleetCostChart;
