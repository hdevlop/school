import { describe, expect, it } from 'bun:test';
import type { HomeworkReport, HomeworkReportCounts, HomeworkReportSection } from '@sms/contracts';
import { translations } from '@sms/contracts/locales';
import {
  analyzeSection, doneRate, inPeriod, missedCount, pupilsWhoMissed, reportPeriod, scopeLabel,
} from '@/features/Homework/config/homeworkReport';
import { buildHomeworkReportDocument } from '@/features/Homework/config/homeworkReportDocument';

const echo = (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key);
const counts = (checked: number, done: number, incomplete = 0, notDone = 0): HomeworkReportCounts => ({ checked, done, incomplete, notDone });

function section(id: string, overrides: Partial<HomeworkReportSection> = {}): HomeworkReportSection {
  return {
    section: { id, name: id.slice(-1).toUpperCase() },
    class: { id: `class-${id}`, name: id.slice(0, -2).toUpperCase() },
    given: 4, followedUp: 4, counts: counts(40, 36, 2, 2),
    subjects: [
      { subject: { id: 'fr', name: 'Français' }, teacher: { id: 't-1', name: 'Mme Alaoui' }, given: 3, followedUp: 3, counts: counts(30, 26, 2, 2) },
      { subject: { id: 'ar', name: 'Arabe' }, teacher: { id: 't-2', name: 'Mme Idrissi' }, given: 1, followedUp: 0, counts: counts(0, 0) },
    ],
    pupils: [
      { id: 'p-1', name: 'Imane', counts: counts(3, 3), bySubject: { fr: counts(3, 3), ar: counts(0, 0) } },
      { id: 'p-2', name: 'Amine', counts: counts(3, 0, 1, 2), bySubject: { fr: counts(3, 0, 1, 2), ar: counts(0, 0) } },
      { id: 'p-3', name: 'Salma', counts: counts(3, 2, 0, 1), bySubject: { fr: counts(3, 2, 0, 1) } },
    ],
    ...overrides,
  };
}

const report = (sections: HomeworkReportSection[]): HomeworkReport => ({ from: '2026-11-01', to: '2026-11-28', sections });
const print = (value: HomeworkReport) => buildHomeworkReportDocument(value, {
  t: echo, language: 'fr', printedOn: '28/11/2026', period: '01/11/2026 → 28/11/2026', assetOrigin: 'https://school.test',
  yearLabel: '2026-2027', school: { name: 'École <Test>', logo: null },
});

describe('the report arithmetic', () => {
  it('counts incomplete and not done as missed, and rates done out of checked', () => {
    expect(missedCount(counts(10, 6, 1, 3))).toBe(4);
    expect(doneRate(counts(3, 2))).toBe(67);
    // Nothing checked is unknown, not 0 %.
    expect(doneRate(counts(0, 0))).toBeNull();
  });

  it('lists the pupils who missed, most misses first', () => {
    expect(pupilsWhoMissed(section('ce2-a')).map((pupil) => pupil.name)).toEqual(['Amine', 'Salma']);
  });

});

describe('the synthesis', () => {
  it('describes the homework, the follow-up still to record, the rate, the subjects and the pupils to watch', () => {
    const lines = analyzeSection(section('ce2-a'), echo);
    expect(lines.map((line) => line.split('{')[0])).toEqual([
      'homeworkReport.analysis.homework',
      'homeworkReport.analysis.missingFollowUp',
      'homeworkReport.analysis.rate',
      'homeworkReport.analysis.mostlyNotDone',
      'homeworkReport.analysis.weakest',
      'homeworkReport.analysis.pupils',
      'homeworkReport.analysis.atRisk',
    ]);
    expect(lines[0]).toContain('"given":4,"teachers":2,"followedUp":4');
    expect(lines[1]).toContain('Arabe (Mme Idrissi) : 1');
    expect(lines[2]).toContain('"rate":90,"done":36,"checked":40');
    expect(lines[4]).toContain('"subject":"Français","missed":4,"rate":87');
    // Imane did everything checked; Amine and Salma missed; Amine's 3 put him on the list.
    expect(lines[5]).toContain('"missed":2,"pupils":3,"complete":1');
    expect(lines[6]).toContain('"names":"Amine"');
  });

  it('says so when nothing was checked, and when every checked homework was done', () => {
    const unchecked = analyzeSection(section('ce2-a', { counts: counts(0, 0) }), echo);
    expect(unchecked.at(-1)).toBe('homeworkReport.analysis.noneChecked');
    const done = analyzeSection(section('ce2-a', { counts: counts(40, 40) }), echo);
    expect(done.at(-1)).toBe('homeworkReport.analysis.allDone');
  });

  it('names at most six pupils to watch, then how many more', () => {
    const pupils = Array.from({ length: 8 }, (_, index) => ({
      id: `p-${index}`, name: `Pupil ${index}`, counts: counts(4, 0, 0, 4), bySubject: { fr: counts(4, 0, 0, 4) },
    }));
    const lines = analyzeSection(section('ce2-a', { pupils }), echo);
    expect(lines.at(-1)).toContain('Pupil 5 homeworkReport.analysis.more{\\"count\\":2}');
  });
});

describe('the report period and place', () => {
  it('filters the table by its bounds, an empty bound not limiting', () => {
    expect(inPeriod('2026-11-10', { from: '2026-11-01', to: '2026-11-30' })).toBe(true);
    expect(inPeriod('2026-10-31', { from: '2026-11-01', to: '' })).toBe(false);
    expect(inPeriod('2026-12-01', { from: '', to: '2026-11-30' })).toBe(false);
    expect(inPeriod('2027-06-01', { from: '', to: '' })).toBe(true);
  });

  it('prints the viewed year for an empty bound', () => {
    const year = { reportingStartsOn: '2026-09-01', reportingEndsOn: '2027-08-31' };
    expect(reportPeriod({ from: '', to: '' }, year)).toEqual({ from: '2026-09-01', to: '2027-08-31' });
    expect(reportPeriod({ from: '2026-11-01', to: '' }, year)).toEqual({ from: '2026-11-01', to: '2027-08-31' });
    // Until the calendar loads there is no period, and the menu stays disabled.
    expect(reportPeriod({ from: '', to: '' }, undefined)).toEqual({ from: '', to: '' });
  });

  it('names the place as the table filters do', () => {
    const filters = [
      { name: 'classScope', options: [{ value: '__clear__', label: 'Tous' }, { value: 'ce2', label: 'CE2' }] },
      { name: 'sectionScope', options: [{ value: 'ce2-a', label: 'A' }] },
    ];
    expect(scopeLabel(filters, 'ce2', 'ce2-a')).toBe('CE2 - A');
    expect(scopeLabel(filters, 'ce2', '')).toBe('CE2');
    expect(scopeLabel(filters, '', '')).toBe('');
  });
});

describe('the printed report', () => {
  it('prints one sheet per section, with no summary page and no signature boxes', () => {
    const all = print(report([section('cp-a'), section('ce2-a')]));
    expect(all.match(/<section class="sheet"/g)).toHaveLength(2);
    expect(all).not.toContain('visa');
    expect(all).not.toContain('observation');
  });

  it('flags homework given without a follow-up and ends with the synthesis', () => {
    const html = print(report([section('ce2-a')]));
    expect(html).toContain('<span class="warn">⚠</span>');
    expect(html).toContain('homeworkReport.analysis.title');
    expect(html.indexOf('homeworkReport.analysis.title')).toBeGreaterThan(html.indexOf('homeworkReport.pupilsWhoMissed'));
    expect(html).toContain('<li dir="auto">homeworkReport.analysis.homework');
    expect(html).toContain('homeworkReport.flagHint');
    // Every homework followed up: no warning caption.
    expect(print(report([section('ce2-a', { subjects: [section('ce2-a').subjects[0]] })]))).not.toContain('homeworkReport.flagHint');
  });

  it('shows "–" for a subject the pupil was never checked in, and escapes every value', () => {
    const html = print(report([section('ce2-a', {
      pupils: [{ id: 'p-9', name: '<img src=x onerror=alert(1)>', counts: counts(3, 0, 0, 3), bySubject: { fr: counts(3, 0, 0, 3) } }],
    })]));
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('École &lt;Test&gt;');
    expect(html).toContain('<td class="muted">–</td>');
  });

  it('opens each sheet with the Ministry emblem, the title and year, and the school logo, as the Competencies report', () => {
    const html = buildHomeworkReportDocument(report([section('ce2-a')]), {
      t: echo, language: 'ar', printedOn: '', period: '', assetOrigin: 'https://school.test', yearLabel: '2026-2027',
      school: { name: 'x', logo: '/uploads/logo.png' },
    });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<header class="head">');
    expect(html).toContain('src="https://school.test/images/massar/ministry.png"');
    expect(html).toContain('src="https://school.test/uploads/logo.png"');
    expect(html).toContain('homeworkReport.year <bdi dir="ltr">2026-2027</bdi>');
    expect(html).toContain('@page{size:A4 portrait');
  });

  it('uses only keys every catalog has', () => {
    for (const [language, catalog] of Object.entries(translations)) {
      const report = (catalog as Record<string, any>).homeworkReport;
      expect(report?.analysis?.homework, language).toContain('{{given}}');
      expect(report?.menu?.class, language).toContain('{{name}}');
      expect((catalog as Record<string, any>).homework.errors.reportPeriod, language).toBeString();
    }
  });
});
