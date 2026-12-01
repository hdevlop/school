'use client';

import { useMemo } from 'react';
import { Clock3, FileText, LogOut } from 'lucide-react';
import { FormInput, NButton, NForm, cn, inputBorderClasses } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { z } from 'zod';
import { useDialog } from '@/shared/useDialog';
import type { StaffAttendanceDetails as Details } from '../config/staffAttendanceDetails';

function DetailsForm({ details, noteOnly, absence, justified }: { details: Details; noteOnly: boolean; absence: boolean; justified: boolean }) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => z.object({
    arrivalTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, t('validationMessages.arrivalTimeInvalid')).or(z.literal('')),
    departureTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, t('validationMessages.departureTimeInvalid')).or(z.literal('')),
    notes: z.string().max(500, t('validationMessages.notesTooLong')),
    justified: z.boolean(),
  }), [t]);
  return (
    <NForm id="staff-attendance-details" schema={schema} defaultValues={{ ...details, justified }} onSubmit={async values => { await pop(values); }}>
      {/* An absence has no arrival or departure: only its note (a justification). */}
      {!noteOnly && (
        <div className="grid grid-cols-2 gap-3">
          <FormInput name="arrivalTime" type="time" formLabel={t('attendance.roster.arrivalTime')} icon={Clock3} />
          <FormInput name="departureTime" type="time" formLabel={t('attendance.roster.departureTime')} icon={LogOut} />
        </div>
      )}
      <FormInput name="notes" type="textarea" formLabel={t('attendance.form.notes')} icon={FileText} rows={3} />
      {absence && <FormInput name="justified" type="checkbox" label={t('attendance.roster.justified')} variant="ghost" bordered={false} className="h-auto px-0" />}
      <p className="text-sm text-muted-foreground">{t('attendance.roster.detailsSaveHint')}</p>
    </NForm>
  );
}

export default function StaffAttendanceDetails({
  name, details, disabled, onChange, compact = false, iconOnly = false, noteOnly = false, absence = false, justified = false, onJustify,
}: {
  name: string; details: Details; disabled?: boolean; onChange: (details: Details) => void; compact?: boolean; iconOnly?: boolean;
  /** The note alone, no times. */
  noteOnly?: boolean;
  /** An absence: the note offers "justified", which `onJustify` records. */
  absence?: boolean;
  justified?: boolean;
  onJustify?: (justified: boolean) => void;
}) {
  const { t } = useTranslation();
  const { openDialog } = useDialog();
  const heading = noteOnly ? t('attendance.form.notes') : t('attendance.roster.details');
  const hasDetails = Boolean((!noteOnly && (details.arrivalTime || details.departureTime)) || details.notes);
  const title = [heading, ...(noteOnly ? [] : [details.arrivalTime, details.departureTime]), details.notes].filter(Boolean).join(' · ');
  return (
    <div className={cn('flex min-w-0 items-center', iconOnly ? 'shrink-0' : compact ? 'justify-end gap-2' : 'flex-col gap-1')} onClick={event => event.stopPropagation()}
      title={disabled ? t('attendance.roster.markBeforeDetails') : undefined}>
      <NButton type="button" size="sm" variant="outline" disabled={disabled}
        className={cn(iconOnly ? 'relative size-8 shrink-0 rounded-lg p-0' : compact ? 'order-last h-7 shrink-0 gap-1.5 px-2 text-xs' : undefined,
          inputBorderClasses(), 'text-foreground hover:text-foreground',
          iconOnly && hasDetails && 'bg-primary/10')}
        aria-label={`${heading} — ${name}`}
        title={title}
        onClick={() => openDialog({
          title: `${heading} — ${name}`,
          children: <DetailsForm details={details} noteOnly={noteOnly} absence={absence && Boolean(onJustify)} justified={justified} />,
          primaryButton: {
            form: 'staff-attendance-details', text: t('attendance.roster.applyDetails'),
            onClick: ({ justified: ticked, ...values }: Details & { justified?: boolean }) => {
              onChange(values);
              if (absence && onJustify && ticked !== undefined && ticked !== justified) onJustify(ticked);
            },
          },
        })}>
        {iconOnly ? <FileText aria-hidden="true" className="h-3.5 w-3.5 text-foreground" /> : noteOnly ? <><FileText className="h-4 w-4" />{heading}</> : <><Clock3 className="h-4 w-4" />{heading}</>}
        {iconOnly && hasDetails && <span aria-hidden="true" className="absolute end-1 top-1 size-1.5 rounded-full bg-primary" />}
      </NButton>
      {!iconOnly && (disabled ? (!compact && <span className="text-xs text-muted-foreground">{t('attendance.roster.markBeforeDetails')}</span>) : (
        <>
          {details.notes && <span className={cn('truncate text-xs text-muted-foreground', compact ? 'min-w-0 flex-1' : 'max-w-48')} title={details.notes}>{details.notes}</span>}
        </>
      ))}
    </div>
  );
}
