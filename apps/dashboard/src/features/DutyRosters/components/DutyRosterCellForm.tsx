'use client';

import { useWatch } from 'react-hook-form';
import { UserRound, X } from 'lucide-react';
import { FormInput, NButton, NForm, useNForm } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { MAX_DUTY_TURN_STAFF } from '@sms/contracts/routines';
import { useRoutineDutyCandidates } from '@/features/ClassRoutines/hooks/useClassRoutines';
import { dutyRosterCellSchema, NO_STAFF, type DutyRosterCellValues } from '../config/dutyRosterSchemas';
import { dutyStaffItems } from '../config/dutyRosterOptions';
import { chosenStaff, visibleTurns, withoutTurn } from '../utils/dutyRosterDraft';
import type { DutyRosterStaff } from '../types';

export const DUTY_ROSTER_CELL_FORM = 'duty-roster-cell-form';

interface Props {
  staff: readonly DutyRosterStaff[];
  onSubmit: (staffIds: string[]) => void;
  readOnly?: boolean;
}

export default function DutyRosterCellForm({ staff, onSubmit, readOnly = false }: Props) {
  const { t } = useTranslation();
  const schema = dutyRosterCellSchema(t);
  const { data: candidates = [], isPending } = useRoutineDutyCandidates();
  const form = useNForm({
    schema,
    defaultValues: {
      turns: Array.from({ length: MAX_DUTY_TURN_STAFF }, (_, index) => staff[index]?.id ?? NO_STAFF),
    },
  });
  const turns = useWatch({ control: form.control, name: 'turns' }) ?? [];
  const visible = visibleTurns(turns);
  const items = dutyStaffItems(t, candidates, staff);

  // An emptied week closes its gap: the ones after it move up a week.
  const submit = (values: DutyRosterCellValues) => onSubmit(values.turns.filter(chosenStaff));

  return (
    <NForm id={DUTY_ROSTER_CELL_FORM} schema={schema} form={form} onSubmit={submit}>
      <fieldset disabled={readOnly || isPending} className="flex min-w-0 flex-col gap-3">
        {Array.from({ length: visible }, (_, index) => {
          const chosen = turns[index];
          const name = chosenStaff(chosen) ? items.find((item) => item.value === chosen)?.label ?? '' : '';
          return (
            <div key={index} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <FormInput
                  name={`turns.${index}`}
                  type="select"
                  formLabel={visible > 1 ? t('dutyRosters.ui.fields.week', { number: index + 1 }) : t('dutyRosters.ui.fields.staff')}
                  icon={UserRound}
                  items={items}
                />
              </div>
              {/* Taking a person out moves the weeks after them up, as saving would. */}
              {chosenStaff(chosen) ? (
                <NButton
                  type="button"
                  variant="ghost"
                  className="h-10 w-10 shrink-0 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={t('dutyRosters.ui.actions.removeStaff', { name })}
                  title={t('dutyRosters.ui.actions.removeStaff', { name })}
                  onClick={() => form.setValue('turns', withoutTurn(turns, index), { shouldDirty: true, shouldValidate: true })}
                >
                  <X className="h-5 w-5" />
                </NButton>
              ) : <span className="w-10 shrink-0" aria-hidden="true" />}
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">{t('dutyRosters.ui.hints.turns')}</p>
      </fieldset>
    </NForm>
  );
}
