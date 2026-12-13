'use client'

import React, { useMemo, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Plus, Wrench, Zap } from 'lucide-react';
import { Checkbox, Input, NButton, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import {
  CUSTOM_OPERATION_MAX_LENGTH, MAX_CUSTOM_OPERATIONS_PER_VISIT, normalizeCustomOperations, type MaintenanceOperation,
} from '@sms/contracts';
import { buildOperationOptions, buildPackOptions, customOperationChoices, togglePack } from '../config/fleetOptions';
import { useCustomOperationChoices } from '../hooks/useFleet';

const messageOf = (error: unknown) => (error as { message?: string } | undefined)?.message;

/**
 * What a visit did, ticked like the paper sheet's line: one-click packs, the
 * listed operations, and the school's own, which a name typed once adds for
 * every bus.
 */
const OperationsField = () => {
  const { t } = useTranslation();
  const { control, setValue, formState } = useFormContext();
  const selected = (useWatch({ control, name: 'operations' }) ?? []) as MaintenanceOperation[];
  const watchedCustom = useWatch({ control, name: 'customOperations' }) as string[] | undefined;
  const custom = useMemo(() => watchedCustom ?? [], [watchedCustom]);
  const { choices: used } = useCustomOperationChoices();
  // Names added in this form stay offered while it is open, even unticked.
  const [added, setAdded] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);

  const options = useMemo(() => buildOperationOptions(t), [t]);
  const packs = useMemo(() => buildPackOptions(t), [t]);
  const customChoices = useMemo(() => customOperationChoices(used, [...custom, ...added]), [used, custom, added]);
  const validate = { shouldDirty: true, shouldValidate: formState.isSubmitted };
  const error = messageOf(formState.errors.operations) ?? messageOf(formState.errors.customOperations);

  const setOperations = (next: MaintenanceOperation[]) => setValue('operations', next, validate);
  const setCustom = (next: string[]) => setValue('customOperations', normalizeCustomOperations(next), validate);
  const isTicked = (name: string) => custom.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase());

  const addDraft = () => {
    const [name] = normalizeCustomOperations([draft]);
    if (!name) return;
    if (name.length > CUSTOM_OPERATION_MAX_LENGTH) { setDraftError(t('fleet.errors.customOperationTooLong')); return; }
    // A listed operation typed by hand is ticked in the list instead.
    const listed = options.find((option) => option.label.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (listed) {
      if (!selected.includes(listed.value)) setOperations([...selected, listed.value]);
    } else if (!isTicked(name)) {
      if (custom.length >= MAX_CUSTOM_OPERATIONS_PER_VISIT) { setDraftError(t('fleet.errors.tooManyCustomOperations')); return; }
      // An existing choice in another case keeps its spelling.
      const existing = customChoices.find((choice) => choice.toLocaleLowerCase() === name.toLocaleLowerCase());
      setCustom([...custom, existing ?? name]);
      if (!existing) setAdded((list) => [...list, name]);
    }
    setDraft('');
    setDraftError(null);
  };

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 flex items-center gap-2 text-sm font-medium">
        <Wrench className="h-4 w-4 text-muted-foreground" aria-hidden />
        {t('fleet.form.operations')} <span className="text-destructive">*</span>
      </legend>

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-xs text-muted-foreground"><Zap className="h-3.5 w-3.5" aria-hidden />{t('fleet.form.packs')}</span>
        {packs.map((pack) => {
          const active = pack.operations.every((operation) => selected.includes(operation));
          return (
            <NButton
              key={pack.value}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={active}
              title={pack.operations.map((operation) => t(`fleet.operations.${operation}`)).join(' + ')}
              className={cn('h-7 rounded-full px-3 text-xs', active && 'border-primary bg-primary/10 text-primary')}
              onClick={() => setOperations(togglePack(selected, pack.operations))}
            >
              {pack.label}
            </NButton>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        {options.map((option) => (
          <label key={option.value} className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={selected.includes(option.value)}
              onCheckedChange={(checked) => setOperations(checked === true
                ? [...selected, option.value]
                : selected.filter((item) => item !== option.value))}
            />
            {option.label}
          </label>
        ))}
        {customChoices.map((name) => (
          <label key={name.toLocaleLowerCase()} className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={isTicked(name)}
              onCheckedChange={(checked) => setCustom(checked === true
                ? [...custom, name]
                : custom.filter((item) => item.toLocaleLowerCase() !== name.toLocaleLowerCase()))}
            />
            <span className="truncate" title={name}>{name}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex gap-2">
          <Input
            value={draft}
            maxLength={CUSTOM_OPERATION_MAX_LENGTH + 20}
            placeholder={t('fleet.form.newOperationPlaceholder')}
            aria-label={t('fleet.form.newOperation')}
            className="h-9"
            onChange={(event) => { setDraft(event.target.value); setDraftError(null); }}
            // Enter adds the name; it must not submit the visit.
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addDraft(); } }}
          />
          <NButton type="button" size="sm" variant="outline" className="h-9 shrink-0" disabled={!draft.trim()} onClick={addDraft}>
            <Plus className="h-4 w-4" />{t('fleet.form.addOperation')}
          </NButton>
        </div>
        <p className={cn('text-xs', draftError ? 'text-destructive' : 'text-muted-foreground')}>{draftError ?? t('fleet.form.newOperationHint')}</p>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  );
};

export default OperationsField;
