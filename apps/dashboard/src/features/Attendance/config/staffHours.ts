/** A level's hours as picked: both times, or none to keep the school's. */
export type LevelHours = { from?: string; to?: string };

/**
 * The levels whose hours changed, ready to save: a range with both times sets
 * them, anything else (a cleared range) goes back to the school's hours.
 */
export function changedCycleHours(
  cycles: readonly { id: string; staffArrivalTime: string | null; staffDepartureTime: string | null }[],
  draft: Readonly<Record<string, LevelHours>>,
) {
  return cycles.flatMap((cycle) => {
    if (!(cycle.id in draft)) return [];
    const range = draft[cycle.id];
    const complete = Boolean(range.from && range.to);
    const next = {
      cycleId: cycle.id,
      staffArrivalTime: complete ? range.from! : null,
      staffDepartureTime: complete ? range.to! : null,
    };
    const same = next.staffArrivalTime === (cycle.staffArrivalTime ?? null)
      && next.staffDepartureTime === (cycle.staffDepartureTime ?? null);
    return same ? [] : [next];
  });
}

/** True when a departure came before the time expected, both `HH:MM`. */
export const leftEarly = (departure: string | null | undefined, expected: string | null | undefined) =>
  Boolean(departure && expected && departure < expected);
