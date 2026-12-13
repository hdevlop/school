import { MAINTENANCE_OPERATION_VALUES, MAINTENANCE_PACKS } from '@sms/contracts';
import type { FleetReminderKind, MaintenanceOperation, MaintenancePack } from '@sms/contracts';

type Translate = (key: string, ...args: any[]) => string;

export const OPERATION_TRANSLATION_PREFIX = 'fleet.operations';

/** Every operation a garage visit may tick, in the contract's order. */
export const buildOperationOptions = (t: Translate) =>
  MAINTENANCE_OPERATION_VALUES.map((value) => ({ value, label: t(`${OPERATION_TRANSLATION_PREFIX}.${value}`) }));

/** "Oil change · Oil filter · Changement de retila": the listed ones, then the school's own. */
export function operationsLabel(t: Translate, operations: readonly MaintenanceOperation[] | null | undefined, customOperations?: readonly string[] | null) {
  return [...(operations ?? []).map((operation) => t(`${OPERATION_TRANSLATION_PREFIX}.${operation}`)), ...(customOperations ?? [])]
    .join(' · ');
}

/** The usual groups, each a one-click shortcut above the checkboxes. */
export const buildPackOptions = (t: Translate) =>
  (Object.keys(MAINTENANCE_PACKS) as MaintenancePack[]).map((pack) => ({ value: pack, label: t(`fleet.packs.${pack}`), operations: MAINTENANCE_PACKS[pack] }));

/** Ticks a pack, or unticks it when every one of its operations is ticked already. */
export function togglePack(selected: readonly MaintenanceOperation[], pack: readonly MaintenanceOperation[]): MaintenanceOperation[] {
  const complete = pack.every((operation) => selected.includes(operation));
  if (complete) return selected.filter((operation) => !pack.includes(operation));
  return [...selected, ...pack.filter((operation) => !selected.includes(operation))];
}

/**
 * The school's own operations to offer: those already used, most used first,
 * then any this visit names that the list lacks (spelled as the visit has it).
 */
export function customOperationChoices(used: readonly { name: string }[] | null | undefined, onVisit: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of [...(used ?? []).map((choice) => choice.name), ...onVisit]) {
    const key = name.toLocaleLowerCase();
    if (!seen.has(key)) { seen.add(key); result.push(name); }
  }
  return result;
}

export const reminderKindLabel = (t: Translate, kind: FleetReminderKind) => t(`fleet.reminders.kinds.${kind}`);

/** What a new oil change usually comes with, for the reminder's shortcut. */
export const OIL_CHANGE_VISIT: readonly MaintenanceOperation[] = MAINTENANCE_PACKS.oilChange;
