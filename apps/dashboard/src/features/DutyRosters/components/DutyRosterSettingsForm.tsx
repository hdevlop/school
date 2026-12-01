'use client';

import { useFieldArray } from 'react-hook-form';
import { CalendarDays, CalendarRange, Columns3, Plus, Tag, Trash2 } from 'lucide-react';
import { FormInput, NButton, NForm, useNForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { MAX_DUTY_ROSTER_GROUPS } from '@sms/contracts/routines';
import { dutyRosterSettingsSchema, type DutyRosterSettingsValues } from '../config/dutyRosterSchemas';
import { dutyDayItems } from '../config/dutyRosterOptions';
import { newGroupId } from '../utils/dutyRosterDraft';
import type { DutyRosterDraft, DutyRosterSettings } from '../types';

export const DUTY_ROSTER_SETTINGS_FORM = 'duty-roster-settings-form';

interface Props {
  draft: DutyRosterDraft;
  onSubmit: (settings: DutyRosterSettings) => void;
  readOnly?: boolean;
}

export default function DutyRosterSettingsForm({ draft, onSubmit, readOnly = false }: Props) {
  const { t } = useTranslation();
  const schema = dutyRosterSettingsSchema(t);
  const form = useNForm({
    schema,
    defaultValues: {
      name: draft.name,
      rotationStartsOn: draft.rotationStartsOn ?? '',
      days: draft.days.map((day) => day.dayOfWeek),
      groups: draft.groups.length ? draft.groups : [{ id: newGroupId([]), label: '' }],
    },
  });
  // Each column keeps its own id, so renaming one keeps its staff.
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'groups', keyName: 'key' });

  const submit = (values: DutyRosterSettingsValues) => onSubmit({
    name: values.name.trim(),
    rotationStartsOn: values.rotationStartsOn ? String(values.rotationStartsOn).slice(0, 10) : null,
    days: values.days,
    groups: values.groups.map((group) => ({ id: group.id, label: group.label.trim() })),
  });

  return (
    <NForm id={DUTY_ROSTER_SETTINGS_FORM} schema={schema} form={form} onSubmit={submit}>
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4">
        <FormInput
          name="name"
          type="text"
          formLabel={t('dutyRosters.ui.fields.name')}
          placeholder={t('dutyRosters.ui.placeholders.name')}
          icon={Tag}
          required
        />

        <section className="flex flex-col gap-2" aria-labelledby="duty-roster-groups">
          <h3 id="duty-roster-groups" className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Columns3 className="h-4 w-4" aria-hidden="true" />
            {t('dutyRosters.ui.fields.groups')}
            <span className="ms-auto text-xs font-normal tabular-nums text-muted-foreground">{fields.length}/{MAX_DUTY_ROSTER_GROUPS}</span>
          </h3>
          <p className="text-xs text-muted-foreground">{t('dutyRosters.ui.hints.groups')}</p>
          {fields.map((field, index) => (
            <div key={field.key} className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1">
                <FormInput
                  name={`groups.${index}.label`}
                  type="text"
                  placeholder={t('dutyRosters.ui.placeholders.groupLabel')}
                  aria-label={t('dutyRosters.ui.fields.groupNumber', { number: index + 1 })}
                />
              </div>
              <NButton
                type="button"
                variant="ghost"
                className="mt-0.5 h-9 w-9 p-0 text-muted-foreground hover:text-destructive"
                disabled={fields.length <= 1}
                onClick={() => remove(index)}
                aria-label={t('dutyRosters.ui.actions.removeGroup', { number: index + 1 })}
                title={t('dutyRosters.ui.actions.removeGroup', { number: index + 1 })}
              >
                <Trash2 className="h-4 w-4" />
              </NButton>
            </div>
          ))}
          <NButton
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            leftIcon={<Plus className="h-4 w-4" />}
            disabled={fields.length >= MAX_DUTY_ROSTER_GROUPS}
            onClick={() => append({ id: newGroupId(form.getValues('groups').map((group) => group.id)), label: '' })}
          >
            {t('dutyRosters.ui.actions.addGroup')}
          </NButton>
        </section>

        <FormInput
          name="days"
          type="multiselect"
          formLabel={t('dutyRosters.ui.fields.days')}
          placeholder={t('dutyRosters.ui.placeholders.days')}
          icon={CalendarDays}
          items={dutyDayItems(t)}
          required
        />

        <div className="flex flex-col gap-1">
          <FormInput
            name="rotationStartsOn"
            type="date"
            formLabel={t('dutyRosters.ui.fields.rotationStartsOn')}
            icon={CalendarRange}
          />
          <p className="text-xs text-muted-foreground">{t('dutyRosters.ui.hints.rotation')}</p>
        </div>
      </fieldset>
    </NForm>
  );
}
