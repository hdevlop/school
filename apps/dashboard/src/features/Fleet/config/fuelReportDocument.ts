import {
  escapePrintHtml as e, schoolPrintAccentCss, schoolPrintLetterhead, SCHOOL_PRINT_LETTERHEAD_CSS, type SchoolPrintDocumentOptions,
} from '@/shared/schoolPrintDocument';
import { HIGH_CONSUMPTION_RATIO } from './fleetFigures';
import { percentChange, type FuelReport, type FuelReportFigures, type FuelReportRow } from './fuelReport';

export type FuelReportPrintOptions = SchoolPrintDocumentOptions & {
  t: (key: string, params?: Record<string, unknown>) => string;
  /** One bus: its fill-ups are listed instead of a row per bus. */
  singleBus: boolean;
  /** The month is not over, so comparing it would mislead. */
  inProgress: boolean;
  previousMonthLabel: string;
  number: (value: number, digits?: number) => string;
  /** Cents included, to compare with the station's invoice. */
  money: (value: number) => string;
  day: (value: string) => string;
};

const DASH = '<span class="muted">–</span>';

/**
 * The month's fuel on the school's A4 sheet: the figures, a row per bus (or
 * per fill-up for one bus), what deserves a look, and the signature. Every
 * value is escaped.
 */
export function buildFuelReportDocument(report: FuelReport, options: FuelReportPrintOptions): string {
  const { t, number, money, day, singleBus, inProgress } = options;
  const { totals, previous } = report;
  const ltr = (text: string) => `<bdi dir="ltr">${e(text)}</bdi>`;
  const show = (value: number | null, format: (value: number) => string) => value == null ? DASH : ltr(format(value));
  const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${number(Math.abs(value))}%`;
  const date = (row: FuelReportRow) => day(row.fill.datetime.slice(0, 10));
  const oneDecimal = (value: number) => number(value, 1);

  const tile = (label: string, value: string, key: keyof FuelReportFigures) => {
    const change = inProgress ? null : percentChange(totals[key], previous?.[key]);
    return `<div class="tile"><span>${e(label)}</span><b>${value}</b>${change == null ? '' : `<small>${ltr(signed(change))} ${e(t('fleet.report.versus', { month: options.previousMonthLabel }))}</small>`}</div>`;
  };
  const tiles = `<div class="tiles">${[
    tile(t('fleet.table.cost'), ltr(money(totals.cost)), 'cost'),
    tile(t('fleet.table.liters'), ltr(number(totals.liters)), 'liters'),
    tile(t('fleet.report.kilometres'), totals.kilometres > 0 ? ltr(number(totals.kilometres)) : DASH, 'kilometres'),
    tile(t('fleet.table.consumption'), show(totals.per100Km, oneDecimal), 'per100Km'),
    tile(t('fleet.kpis.costPerKm'), show(totals.costPerKm, money), 'costPerKm'),
  ].join('')}</div>`;

  const table = (columns: string[], body: string, foot: string) =>
    `<table><thead><tr>${columns.map((column) => `<th>${e(column)}</th>`).join('')}</tr></thead><tbody>${body}<tr class="total">${foot}</tr></tbody></table>`;
  const cells = (values: string[]) => values.map((value) => `<td>${value}</td>`).join('');
  const warn = ' <span class="warn">⚠</span>';
  const kilometres = (value: number) => value > 0 ? ltr(number(value)) : DASH;

  const buses = () => table(
    [t('fleet.table.vehicle'), t('fleet.report.fillUps'), t('fleet.table.liters'), t('fleet.table.cost'), t('fleet.report.kilometres'),
      t('fleet.table.consumption'), t('fleet.kpis.costPerKm'), ...(inProgress ? [] : [t('fleet.report.change')])],
    report.buses.map((bus) => `<tr>${cells([
      `<b><bdi>${e(bus.name)}</bdi></b>${bus.high ? warn : ''}${bus.plate ? ` <span class="muted">${ltr(bus.plate)}</span>` : ''}`,
      ltr(number(bus.fillUps)), ltr(number(bus.liters)), ltr(money(bus.cost)), kilometres(bus.kilometres),
      show(bus.per100Km, oneDecimal), show(bus.costPerKm, money), ...(inProgress ? [] : [show(bus.change, signed)]),
    ])}</tr>`).join(''),
    cells([e(options.totalLabel), ltr(number(totals.fillUps)), ltr(number(totals.liters)), ltr(money(totals.cost)), kilometres(totals.kilometres),
      show(totals.per100Km, oneDecimal), show(totals.costPerKm, money),
      ...(inProgress ? [] : [show(percentChange(totals.per100Km, previous?.per100Km), signed)])]),
  );

  const fillUps = () => table(
    [t('fleet.table.date'), t('fleet.table.driver'), t('fleet.table.voucher'), t('fleet.table.liters'), t('fleet.table.cost'),
      t('fleet.table.mileage'), t('fleet.report.kilometres'), t('fleet.table.consumption')],
    report.rows.map((row) => `<tr>${cells([
      ltr(date(row)), row.fill.driver?.name ? `<bdi>${e(row.fill.driver.name)}</bdi>` : DASH,
      row.fill.voucherNumber ? ltr(row.fill.voucherNumber) : DASH, ltr(number(row.liters)), show(row.cost, money),
      `${show(row.reading, number)}${row.lowerReading ? warn : ''}`, show(row.interval?.kilometres ?? null, number),
      `${show(row.per100Km, oneDecimal)}${row.high ? warn : ''}`,
    ])}</tr>`).join(''),
    cells([e(options.totalLabel), '', '', ltr(number(totals.liters)), ltr(money(totals.cost)), '', kilometres(totals.kilometres), show(totals.per100Km, oneDecimal)]),
  );

  // Each kind on one line, "Bus 1: 03/11, 10/11", so the month stays on one page.
  const places = (rows: readonly FuelReportRow[], detail?: (row: FuelReportRow) => string) => {
    const byBus = new Map<string, string[]>();
    for (const row of rows) {
      const name = row.fill.vehicle?.name ?? '';
      byBus.set(name, [...(byBus.get(name) ?? []), `${ltr(date(row))}${detail ? ` (${detail(row)})` : ''}`]);
    }
    return [...byBus].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
      .map(([name, days]) => `${singleBus ? '' : `<b><bdi>${e(name)}</bdi></b>: `}${days.join(', ')}`).join(' · ');
  };
  const checks = report.checks.map(({ kind, rows }) => `<li><strong>${e(t(`fleet.report.checks.${kind}`, { percent: Math.round((HIGH_CONSUMPTION_RATIO - 1) * 100) }))} (${number(rows.length)})</strong><span>${
    places(rows, kind === 'high' ? (row) => ltr(`${oneDecimal(row.per100Km!)} L/100 km`) : undefined)}</span></li>`).join('');

  const notes = [
    t('fleet.report.fullTankNote'),
    ...(totals.unmeasured ? [t('fleet.report.unmeasuredNote', { count: totals.unmeasured })] : []),
    ...(inProgress ? [t('fleet.report.inProgressNote')] : []),
  ];

  return `<!doctype html><html lang="${e(options.language)}" dir="${options.language === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${e(options.title)}</title><style>
    ${schoolPrintAccentCss(options.accent)}
    ${SCHOOL_PRINT_LETTERHEAD_CSS}
    .tiles{display:grid;grid-template-columns:repeat(5,1fr);gap:2mm;margin-bottom:4mm}
    .tile{display:flex;flex-direction:column;gap:.5mm;padding:2mm 2.5mm;border:.5pt solid #e2e8f0;border-radius:1.5mm;break-inside:avoid}
    .tile span,.tile small{font-size:7.5pt;color:#64748b}.tile b{font-size:12pt;line-height:1.2;color:#1f2937}.tile bdi{white-space:nowrap}
    .tile b .muted{font-size:12pt}
    table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{break-inside:avoid}
    th{background:var(--accent);color:var(--accent-foreground);font-size:8pt;font-weight:600;text-align:start;padding:1.6mm 2mm}
    td{padding:1.4mm 2mm;border-bottom:.5pt solid #e5e7eb;font-size:9pt;text-align:start}
    .total td{border-top:1pt solid #94a3b8;border-bottom:0;font-weight:700}
    .muted{color:#64748b;font-size:8pt}.warn{color:#b45309;font-weight:700}
    h3{margin:5mm 0 1.5mm;font-size:10.5pt;color:#334155;break-after:avoid}
    ul{margin:0;padding:0;list-style:none}li{display:flex;gap:3mm;padding:1.2mm 0;border-bottom:.5pt solid #e5e7eb;font-size:8.5pt;break-inside:avoid}
    li strong{flex:0 0 60mm;font-weight:600}li>span{flex:1;min-width:0}
    .notes{margin:4mm 0 0;font-size:7.5pt;color:#64748b}.notes p{margin:0 0 .6mm}
    footer{display:flex;justify-content:flex-end;margin-top:12mm;break-inside:avoid}
    .signature{min-width:55mm;border-top:.75pt solid #94a3b8;padding-top:1.2mm;text-align:center;font-size:8.5pt;color:#475569}
    @page{size:A4 portrait;margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  </style></head><body>
  ${schoolPrintLetterhead(options, '')}
  ${tiles}
  ${singleBus ? fillUps() : buses()}
  <section><h3>${e(t('fleet.report.toCheck'))}</h3>${checks ? `<ul>${checks}</ul>` : `<p>${e(t('fleet.report.nothingToCheck'))}</p>`}</section>
  <div class="notes">${notes.map((note) => `<p>${e(note)}</p>`).join('')}</div>
  <footer><span class="signature">${e(options.signature)}</span></footer>
  </body></html>`;
}
