'use client';

import { ListFilter } from 'lucide-react';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

/**
 * Which subjects the A4 prints: each one ticked until unticked. Unticking
 * changes only the preview and the printout, never the saved Planning. The
 * menu stays open so several subjects can be left out in one go.
 */
export function PlanningPrintedSubjects({ choices, excluded, onChange }: {
  choices: ReadonlyArray<{ key: string; label: string }>;
  excluded: readonly string[];
  onChange: (excluded: string[]) => void;
}) {
  const { t } = useTranslation();
  const left = choices.filter(choice => excluded.includes(choice.key)).length;
  const title = t('examPlanning.printedSubjects.title');
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <NButton variant="outline" size="icon" className="relative" aria-label={title} title={title} disabled={!choices.length}>
        <ListFilter className="size-4" aria-hidden="true" />
        {left > 0 && <span className="absolute -end-1.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-[10px] font-medium leading-4 tabular-nums text-primary-foreground">{left}</span>}
      </NButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-h-[60dvh] w-64 overflow-y-auto">
      <DropdownMenuLabel>{title}</DropdownMenuLabel>
      <p className="px-2 pb-1.5 text-xs text-muted-foreground">{t('examPlanning.printedSubjects.hint')}</p>
      {choices.map(choice => <DropdownMenuCheckboxItem key={choice.key} checked={!excluded.includes(choice.key)} onSelect={event => event.preventDefault()}
        onCheckedChange={checked => onChange(checked ? excluded.filter(key => key !== choice.key) : [...excluded, choice.key])}>
        <bdi dir="auto" className="truncate">{choice.label}</bdi>
      </DropdownMenuCheckboxItem>)}
      {left > 0 && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => onChange([])}>{t('examPlanning.printedSubjects.all')}</DropdownMenuItem></>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
