import { dutyTurnIndex, ROUTINE_DAYS, type RoutineDay } from '@sms/contracts/routines';
import { Service, Transaction } from '../../najm';
import { getBusinessDateOnly } from '../../shared/businessDate';
import { DutyRosterRepository, type DutyRosterDayRow, type DutyRosterTurnRow } from './DutyRosterRepository';
import { DutyRosterValidator } from './DutyRosterValidator';
import type { SaveDutyRosterDto } from './DutyRosterDto';
import type { DutyRosterGroup } from './dutyRosterSchema';

export type DutyRosterStaff = { id: string; name: string };
export type DutyRosterCell = {
  groupId: string;
  /** In turn order: the first holds the starting week. */
  staff: DutyRosterStaff[];
  /** Whose week the school's today falls in, when the cell has anyone. */
  onDutyThisWeek: DutyRosterStaff | null;
};
export type DutyRosterDayView = {
  dayOfWeek: RoutineDay;
  entryStart: string | null;
  entryEnd: string | null;
  exitStart: string | null;
  exitEnd: string | null;
  turns: DutyRosterCell[];
};
export type DutyRosterView = {
  id: string;
  name: string;
  sortOrder: number;
  groups: DutyRosterGroup[];
  /** The week the first staff member of each cell holds. */
  rotationStartsOn: string;
  /** False when the roster follows the year's first teaching day. */
  rotationStartSet: boolean;
  days: DutyRosterDayView[];
};

// A time column reads back with seconds; the roster speaks in HH:mm.
const clock = (value: string | null) => value ? value.slice(0, 5) : null;

type RosterRow = { id: string; name: string; sortOrder: number; groups: DutyRosterGroup[]; rotationStartsOn: string | null };
type DayRow = { rosterId: string; dayOfWeek: RoutineDay; entryStart: string | null; entryEnd: string | null; exitStart: string | null; exitEnd: string | null };
type TurnRow = { rosterId: string; dayOfWeek: RoutineDay; groupId: string; position: number; staffId: string; staffName: string };

/**
 * Stored rows as each roster reads: days in week order, cells in column order
 * with staff in turn order, and whose week `today` falls in.
 */
export function shapeRosters(rosters: readonly RosterRow[], days: readonly DayRow[], turns: readonly TurnRow[], yearStart: string, today: string): DutyRosterView[] {
  return rosters.map((roster) => {
    const startsOn = roster.rotationStartsOn ?? yearStart;
    const rosterDays = days
      .filter((day) => day.rosterId === roster.id)
      .sort((a, b) => ROUTINE_DAYS.indexOf(a.dayOfWeek) - ROUTINE_DAYS.indexOf(b.dayOfWeek));
    return {
      id: roster.id,
      name: roster.name,
      sortOrder: roster.sortOrder,
      groups: roster.groups,
      rotationStartsOn: startsOn,
      rotationStartSet: Boolean(roster.rotationStartsOn),
      days: rosterDays.map((day) => ({
        dayOfWeek: day.dayOfWeek,
        entryStart: clock(day.entryStart),
        entryEnd: clock(day.entryEnd),
        exitStart: clock(day.exitStart),
        exitEnd: clock(day.exitEnd),
        // Columns in the roster's order; a cell no column names any more is dropped.
        turns: roster.groups.flatMap((group) => {
          const staff = turns
            .filter((turn) => turn.rosterId === roster.id && turn.dayOfWeek === day.dayOfWeek && turn.groupId === group.id)
            .sort((a, b) => a.position - b.position)
            .map((turn) => ({ id: turn.staffId, name: turn.staffName }));
          if (!staff.length) return [];
          return [{ groupId: group.id, staff, onDutyThisWeek: staff[dutyTurnIndex(startsOn, today, staff.length)] ?? null }];
        }),
      })),
    };
  });
}

@Service()
export class DutyRosterService {
  constructor(
    private repository: DutyRosterRepository,
    private validator: DutyRosterValidator,
  ) {}

  /** Every roster of the selected year, each day in week order, with this week's turn in each cell. */
  async list(): Promise<DutyRosterView[]> {
    const rosters = await this.repository.list();
    const ids = rosters.map((roster) => roster.id);
    const [days, turns] = await Promise.all([this.repository.getDays(ids), this.repository.getTurns(ids)]);
    return shapeRosters(rosters, days, turns, this.repository.yearStartsOn(), getBusinessDateOnly());
  }

  async getById(id: string) {
    await this.validator.ensureRoster(id);
    return (await this.list()).find((roster) => roster.id === id)!;
  }

  @Transaction()
  async create(data: SaveDutyRosterDto) {
    await this.validate(data);
    const roster = await this.repository.create({
      name: data.name,
      groups: data.groups,
      rotationStartsOn: data.rotationStartsOn ?? null,
      sortOrder: data.sortOrder ?? await this.repository.nextSortOrder(),
    });
    await this.writeCells(roster.id, data);
    return this.getById(roster.id);
  }

  @Transaction()
  async update(id: string, data: SaveDutyRosterDto) {
    await this.validator.ensureRoster(id);
    await this.validate(data, id);
    await this.repository.update(id, {
      name: data.name,
      groups: data.groups,
      rotationStartsOn: data.rotationStartsOn ?? null,
      ...(data.sortOrder === undefined ? {} : { sortOrder: data.sortOrder }),
    });
    await this.writeCells(id, data);
    return this.getById(id);
  }

  async delete(id: string) {
    await this.validator.ensureRoster(id);
    await this.repository.delete(id);
    return { id };
  }

  private async validate(data: SaveDutyRosterDto, excludeId?: string) {
    this.validator.ensureCells(data);
    await this.validator.ensureNameFree(data.name, excludeId);
    await this.validator.ensureStaffExist(data.days.flatMap((day) => day.turns.flatMap((turn) => turn.staffIds)));
  }

  private async writeCells(rosterId: string, { days }: SaveDutyRosterDto) {
    const dayRows: DutyRosterDayRow[] = days.map((day) => ({
      rosterId,
      dayOfWeek: day.dayOfWeek,
      entryStart: day.entryStart,
      entryEnd: day.entryEnd,
      exitStart: day.exitStart,
      exitEnd: day.exitEnd,
    }));
    const turnRows: DutyRosterTurnRow[] = days.flatMap((day) => day.turns.flatMap((turn) =>
      turn.staffIds.map((staffId, position) => ({ rosterId, dayOfWeek: day.dayOfWeek, groupId: turn.groupId, position, staffId }))));
    await this.repository.replaceCells(rosterId, dayRows, turnRows);
  }
}
