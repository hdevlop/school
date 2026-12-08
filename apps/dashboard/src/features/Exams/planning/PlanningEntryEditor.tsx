'use client';

import { CalendarCheck, CalendarDays, Check } from 'lucide-react';
import { ComboboxInput, DateInput, NButton, Textarea, TimeRangeInput } from 'najm-kit';
import { parseISO } from 'date-fns';
import { useTranslation } from 'najm-i18n/react';
import { PLANNING_DEFAULT_DURATION, type ExamPlanningEntry } from '@sms/contracts';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { planningMonthRange, planningTextLanguage } from './examPlanningModel';
import { planningSubjectPicker } from './PlanningSubjects';
import styles from './ExamPlanning.module.css';

export function PlanningEntryEditor({ entry, subjects, taken, className, month, dateRange: allowedDates, disabled, locked = false, scheduleLocked = false, bare = false, dirty, valid, onChange, onCancel, onSave }: {
  /** Inside a sheet (phones): no frame, heading or buttons, which the sheet has its own of. */
  bare?: boolean;
  /** The school plans the exam (subject, day, time); a teacher writes its lessons only (ExamPlanningValidator). */
  scheduleLocked?: boolean;
  entry: ExamPlanningEntry; subjects: Parameters<typeof planningSubjectPicker>[0];
  /** The names the class already has an exam of in the Contrôle, not offered again. */
  taken?: ReadonlySet<string>;
  className: string; month: string; disabled: boolean; dirty: boolean; valid: boolean;
  /** The days the date may take: the Contrôle's, for the school and teachers alike; the entry's month without one. */
  dateRange?: { from: string; to: string };
  /** Another subject's entry, shown to a teacher who cannot change it. */
  locked?: boolean;
  onChange: (patch: Partial<ExamPlanningEntry>) => void; onCancel: () => void; onSave: () => void;
}) {
  const { t } = useTranslation();
  const { displayDate } = useSchoolFormat();
  const dateRange = allowedDates ?? planningMonthRange(month);
  const headerDate = `${displayDate(entry.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${className}`;
  const lessonsLanguage = planningTextLanguage(entry.lessons);
  const fieldsOff = disabled || locked;
  const subjectOff = fieldsOff || scheduleLocked;
  // Picked from Subjects: a subject, then one of its sub-subjects (off when it has none).
  const picker = planningSubjectPicker(subjects, entry.subject, { notInSubjects: t('examPlanning.notInSubjects'), wholeSubject: t('examPlanning.wholeSubject') }, taken);
  return <aside className={bare ? styles.sheetEditor : styles.editPanel} aria-label={t('examPlanning.editLessons')}>
    {!bare && <div className={styles.editHeading}>
      <p className={styles.editDate} title={headerDate}><CalendarDays aria-hidden="true" /><span>{headerDate}</span></p>
      <h3 className={styles.editSubject} lang={planningTextLanguage(entry.subject)} dir="auto" title={entry.subject}>{entry.subject || t('examPlanning.newEntry')}</h3>
    </div>}
    {locked && <p className={`${styles.secondary} ${styles.note}`} role="note">{t('examPlanning.otherSubject')}</p>}
    {/* When it takes place: the school's to set. A teacher reads it; the school places a teacher's new exam. */}
    {scheduleLocked && <p className={`${styles.secondary} ${styles.note}`} role="status">{entry.toPlace ? t('examPlanning.toPlaceBySchool')
      : [displayDate(entry.date, { weekday: 'long', day: 'numeric', month: 'long' }), entry.startTime && entry.endTime ? `${entry.startTime} – ${entry.endTime}` : null].filter(Boolean).join(' · ')}</p>}
    {!scheduleLocked && entry.toPlace && <div className={styles.toPlace} role="status">
      <span>{t('examPlanning.toPlace')}</span>
      <NButton type="button" size="sm" variant="outline" disabled={fieldsOff} leftIcon={<CalendarCheck className="size-4" />} onClick={() => onChange({ toPlace: undefined })}>{t('examPlanning.keepDay')}</NButton>
    </div>}
    {/* What and when first, then the lessons. */}
    <div className={styles.details}>
      <div className={styles.detailFields}>
        <div><span className={styles.fieldLabel}>{t('assessments.form.subject')}</span><ComboboxInput ariaLabel={t('assessments.form.subject')} placeholder={t('examPlanning.chooseSubject')} disabled={subjectOff} items={picker.subjectItems} value={picker.subjectValue} onChange={value => { const name = picker.subjectName(value); if (name) onChange({ subject: name }); }} showIcon={false} className="w-full" /></div>
        <div><span className={styles.fieldLabel}>{t('examPlanning.subSubject')}</span><ComboboxInput ariaLabel={t('examPlanning.subSubject')} placeholder={t(picker.subjectValue && !picker.partItems.length ? 'examPlanning.noSubSubjects' : 'examPlanning.chooseSubSubject')} disabled={subjectOff || !picker.partItems.length} items={picker.partItems} value={picker.partValue} onChange={value => { const name = picker.partName(value); if (name) onChange({ subject: name }); }} showIcon={false} className="w-full" /></div>
        {/* The school sets the day and time: a teacher does not see the fields at all. */}
        {!scheduleLocked && <div><span className={styles.fieldLabel}>{t('assessments.form.date')}</span><fieldset className="m-0 min-w-0 border-0 p-0" disabled={fieldsOff}><DateInput ariaLabel={t('assessments.form.date')} value={entry.date ? parseISO(entry.date) : undefined} min={dateRange.from} max={dateRange.to} onChange={value => { if (value) onChange({ date: value, toPlace: undefined }); }} /></fieldset></div>}
        {/* One field, from and to: a new start keeps a later end or ends an hour after. */}
        {!scheduleLocked && <div><span className={styles.fieldLabel}>{t('examPlanning.time')}</span><TimeRangeInput ariaLabel={t('examPlanning.time')} disabled={fieldsOff} defaultDuration={PLANNING_DEFAULT_DURATION} value={{ from: entry.startTime, to: entry.endTime }}
          onChange={range => onChange({ startTime: range.from, endTime: range.to, ...(range.from ? { toPlace: undefined } : {}) })} /></div>}
      </div>
    </div>
    <label className={styles.fieldLabel} htmlFor="planning-lessons">{t('assessmentPlanning.lessons')}{lessonsLanguage !== 'ar' && <span lang="ar" dir="rtl">· الدروس المستهدفة</span>}<span className={styles.labelNote}>· {t('examPlanning.oneLessonPerLine')}</span></label>
    <Textarea className={styles.lessonsInput} id="planning-lessons" disabled={fieldsOff} dir={lessonsLanguage === 'ar' ? 'rtl' : 'ltr'} lang={lessonsLanguage} value={entry.lessons.join('\n')} onChange={event => onChange({ lessons: event.target.value.split('\n') })} />
    {/* Only a change needs a button; the A4 preview has its own tab. */}
    {!bare && dirty && <div className={styles.editorActions}>
      <NButton variant="outline" type="button" disabled={disabled} onClick={onCancel}>{t('common.cancel')}</NButton>
      <NButton className={styles.applyButton} type="button" disabled={disabled || !valid} loading={disabled} onClick={onSave} leftIcon={<Check />}>{t('common.save')}</NButton>
    </div>}
    {!bare && dirty && <p className={styles.editorStatus} role="status">{t('examPlanning.unsaved')}</p>}
  </aside>;
}
