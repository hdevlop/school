import type { HomeworkReport, HomeworkReportCounts, HomeworkReportSection } from '@sms/contracts';
import { escapeHtml as e, massarFontFaces, safeUrl } from '@/features/Massar/config/massarDocument';
import { SHEET_STYLES } from '@/features/Competencies/config/classReportDocument';
import { num, titled } from '@/features/Competencies/config/followUpDocument';
import {
  analyzeSection, doneRate, isAtRisk, lacksFollowUp, missedCount, PUPIL_AT_RISK_MISSES, pupilsWhoMissed, sectionSubjects,
} from './homeworkReport';

type Translate = (key: string, params?: Record<string, unknown>) => string;

export type HomeworkReportPrintOptions = {
  t: Translate;
  language: string;
  school: { name: string; logo?: string | null };
  assetOrigin: string;
  /** The viewed school year, as its label reads ("2026-2027"). */
  yearLabel: string;
  /** The day it is printed and the period, both already formatted. */
  printedOn: string;
  period: string;
};

type Images = { logo: string; ministry: string };

const rate = (counts: HomeworkReportCounts) => {
  const value = doneRate(counts);
  return value === null ? '<span class="muted">–</span>' : num(`${value}%`);
};
// Red under 60 %, amber under 80 %: colour only adds to the printed number.
const rateTone = (counts: HomeworkReportCounts) => {
  const value = doneRate(counts);
  return value === null ? '' : value < 60 ? 'down' : value < 80 ? 'warn' : 'up';
};
const rateCell = (counts: HomeworkReportCounts) => `<td class="rate ${rateTone(counts)}"><b>${rate(counts)}</b></td>`;
const sectionLabel = (section: HomeworkReportSection) => `${section.class.name} - ${section.section.name}`;
const followUpCell = (given: number, followedUp: number) =>
  `<td>${num(`${followedUp}/${given}`)}${followedUp < given ? ' <span class="warn">⚠</span>' : ''}</td>`;
const countCells = (counts: HomeworkReportCounts) =>
  `<td>${num(counts.done)}</td><td class="${counts.incomplete ? 'warn' : 'muted'}">${num(counts.incomplete)}</td><td class="${counts.notDone ? 'down' : 'muted'}">${num(counts.notDone)}</td>${rateCell(counts)}`;
const head = (cells: string[]) => `<thead><tr>${cells.map((cell) => `<th>${e(cell)}</th>`).join('')}</tr></thead>`;

/** The Ministry's emblem and the school's logo around the title, as on the Competencies and Massar sheets. */
function header(title: string, options: HomeworkReportPrintOptions, images: Images) {
  const { t } = options;
  return `<header class="head">
      <div class="emblem">${images.ministry ? `<img src="${e(images.ministry)}" alt="">` : ''}</div>
      <div class="title"><h1><bdi>${e(title)}</bdi></h1><p>${e(t('homeworkReport.year'))} ${num(options.yearLabel)}</p></div>
      <div class="emblem">${images.logo ? `<img src="${e(images.logo)}" alt="">` : `<b>${e(options.school.name)}</b>`}</div>
    </header>`;
}

function info(items: Array<[string, string]>) {
  return `<dl class="info">${items.map(([label, value]) => `<div><dt>${e(label)}</dt><dd><bdi>${e(value)}</bdi></dd></div>`).join('')}</dl>`;
}

function tiles(t: Translate, counts: HomeworkReportCounts, given: number, followedUp: number, atRisk: number) {
  const tile = (value: string, label: string, tone = '') => `<div class="tile ${tone}"><b>${value}</b><span>${e(label)}</span></div>`;
  return `<div class="tiles">
      ${tile(num(given), t('homeworkReport.given'))}
      ${tile(num(`${followedUp}/${given}`), t('homeworkReport.followedUp'), followedUp < given ? 'warn' : '')}
      ${tile(rate(counts), t('homeworkReport.rate'), 'accent')}
      ${tile(num(counts.notDone), t('homeworkReport.notDone'), counts.notDone ? 'down' : '')}
      ${tile(num(counts.incomplete), t('homeworkReport.incomplete'))}
      ${tile(num(atRisk), t('homeworkReport.atRisk', { count: PUPIL_AT_RISK_MISSES }), atRisk ? 'down' : '')}
    </div>`;
}

function sectionPage(section: HomeworkReportSection, options: HomeworkReportPrintOptions, images: Images) {
  const { t } = options;
  const teachers = section.subjects.map((line) => `<tr>
      <td class="name"><bdi>${e(line.subject.name)}</bdi></td><td class="name"><bdi>${e(line.teacher?.name ?? '–')}</bdi></td>
      <td>${num(line.given)}</td>${followUpCell(line.given, line.followedUp)}${countCells(line.counts)}
    </tr>`).join('');

  const subjects = sectionSubjects(section);
  const missed = pupilsWhoMissed(section);
  // A subject the pupil was never checked in reads "–", not 0: nothing is known.
  const pupils = missed.map((pupil, index) => `<tr>
      <td class="rank">${num(index + 1)}</td>
      <td class="name pupil"><bdi>${e(pupil.name)}</bdi>${isAtRisk(pupil) ? ' <span class="dot" aria-hidden="true">●</span>' : ''}</td>
      ${subjects.map((subject) => {
    const counts = pupil.bySubject[subject.id];
    if (!counts?.checked) return '<td class="muted">–</td>';
    const value = missedCount(counts);
    return value ? `<td class="down"><b>${num(value)}</b></td>` : `<td class="muted">${num(0)}</td>`;
  }).join('')}
      <td><b>${num(missedCount(pupil.counts))}</b></td>${rateCell(pupil.counts)}
    </tr>`).join('');

  return `<section class="sheet" dir="${options.language === 'ar' ? 'rtl' : 'ltr'}">
    ${header(t('homeworkReport.sectionTitle', { name: sectionLabel(section) }), options, images)}
    ${info([
      [t('homeworkReport.class'), sectionLabel(section)],
      [t('homeworkReport.pupils'), String(section.pupils.length)],
      [t('homeworkReport.period'), options.period],
      [t('homeworkReport.printedOn'), options.printedOn],
    ])}
    ${tiles(t, section.counts, section.given, section.followedUp, section.pupils.filter(isAtRisk).length)}
    <div class="panel">${titled(1, t('homeworkReport.byTeacher'), section.subjects.some(lacksFollowUp) ? `⚠ ${t('homeworkReport.flagHint')}` : '')}
      <table class="grid">${head([t('homeworkReport.subject'), t('homeworkReport.teacher'), t('homeworkReport.given'), t('homeworkReport.followedUp'),
        t('homeworkReport.done'), t('homeworkReport.incomplete'), t('homeworkReport.notDone'), t('homeworkReport.rate')])}<tbody>${teachers}</tbody></table></div>
    <div class="panel">${titled(2, t('homeworkReport.pupilsWhoMissed'), '')}
      ${missed.length
    ? `<table class="grid">${head(['#', t('homeworkReport.pupil'), ...subjects.map((subject) => subject.name), t('homeworkReport.total'), t('homeworkReport.rate')])}<tbody>${pupils}</tbody></table>
        <small class="key">${e(t('homeworkReport.pupilsHint', { count: PUPIL_AT_RISK_MISSES }))}</small>`
    : `<p class="empty">${e(t('homeworkReport.noPupilMissed'))}</p>`}</div>
    <div class="panel">${titled(3, t('homeworkReport.analysis.title'), t('homeworkReport.analysis.caption'))}
      <ul class="analysis">${analyzeSection(section, t).map((line) => `<li dir="auto">${e(line)}</li>`).join('')}</ul></div>
  </section>`;
}

/**
 * The homework follow-up report on the school's A4 sheet, as the Competencies
 * class report prints: the Ministry's emblem and the school's logo around the
 * title, the details, the figures, then numbered panels. One sheet per
 * section: each teacher's homework, the pupils who missed some, and a
 * synthesis written from those figures. Every value is escaped.
 */
export function buildHomeworkReportDocument(report: HomeworkReport, options: HomeworkReportPrintOptions) {
  const { t } = options;
  const origin = options.assetOrigin;
  const images = { logo: safeUrl(options.school.logo, origin), ministry: safeUrl('/images/massar/ministry.png', origin) };
  const dir = options.language === 'ar' ? 'rtl' : 'ltr';
  const pages = report.sections.map((section) => sectionPage(section, options, images));
  return `<!doctype html><html lang="${e(options.language)}" dir="${dir}"><head><meta charset="utf-8"><title>${e(t('homeworkReport.title'))}</title><style>
    ${massarFontFaces(origin)}
    ${SHEET_STYLES}
    .sheet{gap:2.2mm}
    .tiles{display:grid;grid-template-columns:repeat(6,1fr);gap:2mm}
    .tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4mm;min-height:13mm;padding:1mm;border:.5pt solid #e2e8f0;border-radius:1.5mm;text-align:center}
    .tile b{font:700 14pt MassarLatin,sans-serif;color:#1f2a3a}.tile>span{font-size:7.6pt;line-height:1.2;color:#475569}
    .tile.accent{background:#fef2f2;border-color:#fecaca}.tile.accent b{color:#be123c}.tile.down b{color:#be123c}.tile.warn b{color:#b45309}
    .panel{display:flex;flex-direction:column;gap:1.6mm;min-width:0;border:.6pt solid #cfd8e3;border-radius:2mm;padding:2.4mm 3mm;background:#fff}
    .section-title{display:flex;justify-content:space-between;align-items:baseline;gap:3mm}
    .section-title h3{display:flex;align-items:center;gap:1.5mm;margin:0;font-size:11pt;white-space:nowrap}.section-title small{font:7.6pt MassarLatin,MassarArabic,sans-serif;color:#94a3b8;text-align:end}
    .n{display:inline-flex;align-items:center;justify-content:center;width:4.8mm;height:4.8mm;border-radius:1mm;background:#fee2e2;color:#be123c;font:700 8.5pt MassarLatin,sans-serif}
    table{width:100%;border-collapse:collapse}th,td{border:.4pt solid #e2e8f0;padding:.8mm 1mm;text-align:center;vertical-align:middle}
    .grid thead th{background:#fff1f2;font-size:8.4pt;font-weight:700;color:#475569}
    .grid tbody td{font:9pt/1.25 MassarLatin,MassarArabic,sans-serif}.grid tbody tr:nth-child(even) td{background:#fbfcfe}
    .grid td.name{text-align:start;font-family:MassarArabic,MassarLatin,serif}.grid td.pupil{white-space:nowrap}.grid td.rank{font-weight:700;color:#64748b}
    .up{color:#15803d}.down{color:#be123c}.warn{color:#b45309}.muted{color:#94a3b8}.dot{color:#dc2626;font-size:7pt}
    .key{font-size:7.4pt;color:#64748b}.empty{margin:0;padding:3mm;border:.5pt dashed #cbd5e1;border-radius:1.5mm;color:#64748b;text-align:center}
    .analysis{margin:0;padding-inline-start:5mm;display:flex;flex-direction:column;gap:1mm;font-size:9.6pt;line-height:1.45;break-inside:avoid}
    @page{size:A4 portrait;margin:6mm 7mm}
    @media print{
      body{background:#fff}.sheet{width:auto;min-height:calc(297mm - 12mm);margin:0;padding:0;box-shadow:none}
      .grid thead{display:table-header-group}.grid tr{break-inside:avoid}
      .sheet+.sheet{break-before:page}
    }
  </style></head><body>${pages.join('')}</body></html>`;
}
