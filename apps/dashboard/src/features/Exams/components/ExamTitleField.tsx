'use client';

import { useMemo, useRef, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { Check, ChevronsUpDown, GraduationCap } from 'lucide-react';
import { Command as CommandPrimitive } from 'cmdk';
import {
  BaseInput, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem,
  FormControl, FormField, FormItem, FormLabel, FormMessage, NIcon,
  Popover, PopoverContent, PopoverTrigger, cn, useVariantPreset,
} from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { searchExamTitles, type ExamTitleGroup } from '../config/examTitleOptions';

/** Each subject's heading stays at the top of the list while its names scroll under it. */
const STICKY_HEADING = '[&_[cmdk-group-heading]]:sticky [&_[cmdk-group-heading]]:top-0 [&_[cmdk-group-heading]]:z-10 [&_[cmdk-group-heading]]:bg-popover [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-foreground';

/**
 * The exam's name, grouped under its subject and searched as typed (see
 * `searchExamTitles`). Kit's combobox lists one flat group and matches
 * accents and diacritics exactly, so this one is built from the same Kit
 * parts. Choosing a name under a subject sets the subject when none is chosen.
 */
export function ExamTitleField({ groups, disabled, onSubject, label: ownLabel }: {
  groups: readonly ExamTitleGroup[];
  disabled: boolean;
  onSubject: (subjectId: string) => void;
  /** The field's label: an exam's name by default. */
  label?: string;
}) {
  const { t } = useTranslation();
  const { control } = useFormContext();
  const preset = useVariantPreset();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const triggerRef = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => searchExamTitles(groups, search), [groups, search]);
  const label = ownLabel ?? t('exams.form.title');

  return (
    <FormField control={control} name="title" render={({ field, fieldState }) => {
      const pick = (group: ExamTitleGroup, name: string) => {
        field.onChange(name);
        if (group.subjectId) onSubject(group.subjectId);
        setOpen(false);
      };
      return (
        <FormItem className={preset.item}>
          <FormLabel className={preset.label}>
            <NIcon icon={GraduationCap} size={16} className="shrink-0 text-muted-foreground" />
            {label}
            {!disabled && <span className="ms-1 text-destructive">*</span>}
          </FormLabel>
          <Popover modal open={open} onOpenChange={(next) => { setOpen(next); if (!next) setSearch(''); }}>
            <FormControl>
              <PopoverTrigger asChild disabled={disabled}>
                <BaseInput
                  ref={triggerRef}
                  status={fieldState.error ? 'error' : 'default'}
                  role="combobox"
                  aria-label={label}
                  aria-expanded={open}
                  aria-disabled={disabled}
                  tabIndex={disabled ? -1 : 0}
                  onKeyDown={(event) => {
                    if (disabled || (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'ArrowDown')) return;
                    event.preventDefault();
                    setOpen(true);
                  }}
                  className={cn(preset.input, 'cursor-pointer outline-none data-[state=open]:border-ring', disabled && 'cursor-not-allowed opacity-60')}
                >
                  <span className={cn('min-w-0 flex-1 truncate text-sm', !field.value && 'text-muted-foreground')}>
                    {field.value ? <bdi>{field.value}</bdi> : t('exams.form.titlePlaceholder')}
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
                </BaseInput>
              </PopoverTrigger>
            </FormControl>
            <PopoverContent className="w-(--radix-popover-trigger-width) min-w-[min(20rem,calc(100vw-2rem))] p-0" align="start">
              <Command shouldFilter={false} loop>
                <CommandInput className="h-9" value={search} onValueChange={setSearch} placeholder={t('exams.form.titleSearch')} />
                {/* cmdk's own list: Kit's CommandList moves the rows out of the element cmdk navigates. */}
                <CommandPrimitive.List data-slot="command-list" className="max-h-80 overflow-x-hidden overflow-y-auto">
                  <CommandEmpty>{t('exams.form.titleEmpty')}</CommandEmpty>
                  {shown.map((group) => (
                    <CommandGroup key={group.key} heading={group.heading ?? t('exams.form.titleCurrent')} className={cn('overflow-visible pt-0', STICKY_HEADING)}>
                      {group.names.map((name) => (
                        <CommandItem key={`${group.key}:${name}`} value={`${group.key}:${name}`} onSelect={() => pick(group, name)}
                          className="cursor-pointer gap-2">
                          <Check className={cn('size-4 shrink-0', field.value === name ? 'opacity-100' : 'opacity-0')} aria-hidden />
                          <bdi className="min-w-0 flex-1 truncate">{name}</bdi>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ))}
                </CommandPrimitive.List>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage className={preset.error} />
        </FormItem>
      );
    }} />
  );
}
