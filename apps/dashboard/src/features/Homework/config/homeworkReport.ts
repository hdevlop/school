import {
  HOMEWORK_MISSED_ALERT_THRESHOLD,
  type HomeworkReportCounts, type HomeworkReportPupil, type HomeworkReportSection, type HomeworkReportSubject,
} from '@sms/contracts';

/**
 * The class report's arithmetic, kept apart from its markup. A miss is a
 * follow-up recorded incomplete or not done; the rate is done out of what was
 * checked, so a homework nobody checked never counts against a pupil.
 */
export const missedCount = (counts: HomeworkReportCounts) => counts.incomplete + counts.notDone;

/** Done out of checked, 0–100, or null when nothing was checked. */
export const doneRate = (counts: HomeworkReportCounts) =>
  counts.checked ? Math.round((counts.done / counts.checked) * 100) : null;

/** Missed often enough over the period to be named on the summary: the monthly alert's threshold. */
export const PUPIL_AT_RISK_MISSES = HOMEWORK_MISSED_ALERT_THRESHOLD;
export const isAtRisk = (pupil: HomeworkReportPupil) => missedCount(pupil.counts) >= PUPIL_AT_RISK_MISSES;

/** A section's pupils who missed at least one homework: the most misses first, then as listed. */
export function pupilsWhoMissed(section: HomeworkReportSection) {
  return section.pupils
    .map((pupil, index) => ({ pupil, index, missed: missedCount(pupil.counts) }))
    .filter((entry) => entry.missed > 0)
    .sort((left, right) => right.missed - left.missed || left.index - right.index)
    .map((entry) => entry.pupil);
}

/** The subjects of a section's pupil grid, one column each, whoever taught them. */
export function sectionSubjects(section: HomeworkReportSection) {
  return Array.from(new Map(section.subjects.map((line) => [line.subject.id, line.subject])).values());
}

/** A teacher who gave homework that has no follow-up recorded yet. */
export const lacksFollowUp = (line: HomeworkReportSubject) => line.followedUp < line.given;

/** The report's place: every section, a class's sections, or one section. */
export type HomeworkReportScope = { classId?: string; sectionId?: string };

/** A day inside the table's period; an empty bound does not limit. */
export const inPeriod = (date: string, { from, to }: { from: string; to: string }) =>
  (!from || date >= from) && (!to || date <= to);

/**
 * The period the report prints: the table's bounds, an empty one being the
 * viewed year's start or end. Empty until the year's calendar is known.
 */
export function reportPeriod(
  { from, to }: { from: string; to: string },
  year: { reportingStartsOn: string; reportingEndsOn: string } | undefined,
) {
  return { from: from || year?.reportingStartsOn || '', to: to || year?.reportingEndsOn || '' };
}

type ScopeFilter = { name: string; options?: ReadonlyArray<{ value: string; label: string }> };

/** "CE2 - A" or "CE2": the place the table is filtered to, as its filters name it. */
export function scopeLabel(filters: readonly ScopeFilter[], classId: string, sectionId: string) {
  const name = (filter: string, value: string) => value
    ? filters.find((item) => item.name === filter)?.options?.find((option) => option.value === value)?.label
    : undefined;
  return [name('classScope', classId), name('sectionScope', sectionId)].filter(Boolean).join(' - ');
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

/** Names in a sentence: the first few, then how many more. */
function nameList(names: readonly string[], t: Translate, most = 6) {
  const listed = names.slice(0, most).join(', ');
  return names.length > most ? `${listed} ${t('homeworkReport.analysis.more', { count: names.length - most })}` : listed;
}

/**
 * The section's synthesis, one sentence a line, written from its figures
 * only: the homework given and followed up, the done rate, the subjects
 * missed most and least, then the pupils, naming those to watch. It says
 * nothing it cannot count.
 */
export function analyzeSection(section: HomeworkReportSection, t: Translate): string[] {
  const out: string[] = [];
  const teachers = new Set(section.subjects.map((line) => line.teacher?.id ?? `subject:${line.subject.id}`)).size;
  out.push(t('homeworkReport.analysis.homework', { given: section.given, teachers, followedUp: section.followedUp }));

  const unchecked = section.subjects.filter(lacksFollowUp);
  if (unchecked.length) {
    out.push(t('homeworkReport.analysis.missingFollowUp', {
      list: unchecked.map((line) => `${line.subject.name}${line.teacher ? ` (${line.teacher.name})` : ''} : ${line.given - line.followedUp}`).join(', '),
    }));
  }

  const rate = doneRate(section.counts);
  if (rate === null) {
    out.push(t('homeworkReport.analysis.noneChecked'));
    return out;
  }
  out.push(t('homeworkReport.analysis.rate', { rate, done: section.counts.done, checked: section.counts.checked }));

  const missed = missedCount(section.counts);
  if (!missed) {
    out.push(t('homeworkReport.analysis.allDone'));
    return out;
  }
  out.push(section.counts.notDone >= section.counts.incomplete
    ? t('homeworkReport.analysis.mostlyNotDone', { notDone: section.counts.notDone, incomplete: section.counts.incomplete })
    : t('homeworkReport.analysis.mostlyIncomplete', { notDone: section.counts.notDone, incomplete: section.counts.incomplete }));

  // By subject, whoever taught it: the most missed, and the best rate when it is another subject.
  const subjects = sectionSubjects(section).map((subject) => {
    const counts: HomeworkReportCounts = { checked: 0, done: 0, incomplete: 0, notDone: 0 };
    for (const line of section.subjects.filter((item) => item.subject.id === subject.id)) {
      counts.checked += line.counts.checked;
      counts.done += line.counts.done;
      counts.incomplete += line.counts.incomplete;
      counts.notDone += line.counts.notDone;
    }
    return { name: subject.name, counts, missed: missedCount(counts), rate: doneRate(counts) };
  }).filter((subject) => subject.rate !== null);
  const weakest = [...subjects].sort((left, right) => right.missed - left.missed || left.rate! - right.rate!)[0];
  if (weakest?.missed) out.push(t('homeworkReport.analysis.weakest', { subject: weakest.name, missed: weakest.missed, rate: weakest.rate }));
  const strongest = [...subjects].sort((left, right) => right.rate! - left.rate! || left.missed - right.missed)[0];
  if (subjects.length > 1 && strongest && strongest.name !== weakest?.name) {
    out.push(t('homeworkReport.analysis.strongest', { subject: strongest.name, rate: strongest.rate }));
  }

  const checkedPupils = section.pupils.filter((pupil) => pupil.counts.checked);
  const missing = pupilsWhoMissed(section);
  out.push(t('homeworkReport.analysis.pupils', {
    missed: missing.length, pupils: checkedPupils.length, complete: checkedPupils.length - missing.length,
  }));
  const atRisk = missing.filter(isAtRisk);
  out.push(atRisk.length
    ? t('homeworkReport.analysis.atRisk', { threshold: PUPIL_AT_RISK_MISSES, names: nameList(atRisk.map((pupil) => pupil.name), t) })
    : t('homeworkReport.analysis.noAtRisk', { threshold: PUPIL_AT_RISK_MISSES }));
  return out;
}
