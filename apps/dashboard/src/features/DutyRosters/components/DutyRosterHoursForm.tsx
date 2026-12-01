'use client';

import { DoorClosed, DoorOpen } from 'lucide-react';
import { FormInput, NForm, useNForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { dutyRosterHoursSchema, type DutyRosterHoursValues } from '../config/dutyRosterSchemas';
import type { DutyRosterHours } from '../types';

export const DUTY_ROSTER_HOURS_FORM = 'duty-roster-hours-form';

interface Props {
  hours: DutyRosterHours;
  onSubmit: (hours: DutyRosterHours, everyDay: boolean) => void;
  readOnly?: boolean;
}

const clock = (value: string) => value ? value.slice(0, 5) : null;

export default function DutyRosterHoursForm({ hours, onSubmit, readOnly = false }: Props) {
  const { t } = useTranslation();
  const schema = dutyRosterHoursSchema(t);
  const form = useNForm({
    schema,
    defaultValues: {
      entryStart: hours.entryStart ?? '',
      entryEnd: hours.entryEnd ?? '',
      exitStart: hours.exitStart ?? '',
      exitEnd: hours.exitEnd ?? '',
      everyDay: false,
    },
  });
  const submit = (values: DutyRosterHoursValues) => onSubmit({
    entryStart: clock(values.entryStart),
    entryEnd: clock(values.entryEnd),
    exitStart: clock(values.exitStart),
    exitEnd: clock(values.exitEnd),
  }, values.everyDay);

  return (
    <NForm id={DUTY_ROSTER_HOURS_FORM} schema={schema} form={form} onSubmit={submit}>
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-5">
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
            <DoorOpen className="h-4 w-4" aria-hidden="true" />{t('dutyRosters.ui.fields.entry')}
          </legend>
          <FormInput name="entryStart" type="time" formLabel={t('dutyRosters.ui.fields.from')} />
          <FormInput name="entryEnd" type="time" formLabel={t('dutyRosters.ui.fields.to')} />
        </fieldset>
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
            <DoorClosed className="h-4 w-4" aria-hidden="true" />{t('dutyRosters.ui.fields.exit')}
          </legend>
          <FormInput name="exitStart" type="time" formLabel={t('dutyRosters.ui.fields.from')} />
          <FormInput name="exitEnd" type="time" formLabel={t('dutyRosters.ui.fields.to')} />
        </fieldset>
        <p className="text-xs text-muted-foreground">{t('dutyRosters.ui.hints.hours')}</p>
        <FormInput name="everyDay" type="checkbox" formLabel={t('dutyRosters.ui.fields.everyDay')} />
      </fieldset>
    </NForm>
  );
}
