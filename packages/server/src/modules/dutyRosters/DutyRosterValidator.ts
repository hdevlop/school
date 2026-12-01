import { Err, Service, t } from '../../najm';
import { DutyRosterRepository } from './DutyRosterRepository';
import type { SaveDutyRosterDto } from './DutyRosterDto';

type Watch = readonly [start: string | null, end: string | null];

@Service()
export class DutyRosterValidator {
  constructor(private repository: DutyRosterRepository) {}

  // The selected year's roster; another year's reads as not found.
  async ensureRoster(id: string) {
    const roster = await this.repository.findById(id);
    if (!roster) Err(404, t('dutyRosters.errors.notFound'));
    return roster;
  }

  async ensureNameFree(name: string, excludeId?: string) {
    if (await this.repository.findByName(name, excludeId)) Err(409, t('dutyRosters.errors.nameTaken'));
  }

  /** A watch is a start and an end, the end later, or neither. */
  ensureWatch([start, end]: Watch) {
    if (!start && !end) return;
    if (!start || !end || end <= start) Err(400, t('dutyRosters.errors.invalidTimes'));
  }

  /** The shape the DTO cannot express: one row per day, cells in known columns, no one twice in a cell. */
  ensureCells({ groups, days }: Pick<SaveDutyRosterDto, 'groups' | 'days'>) {
    const groupIds = new Set(groups.map((group) => group.id));
    if (groupIds.size !== groups.length) Err(400, t('dutyRosters.errors.duplicateGroup'));
    if (new Set(days.map((day) => day.dayOfWeek)).size !== days.length) Err(400, t('dutyRosters.errors.duplicateDay'));
    for (const day of days) {
      this.ensureWatch([day.entryStart, day.entryEnd]);
      this.ensureWatch([day.exitStart, day.exitEnd]);
      const cells = new Set<string>();
      for (const turn of day.turns) {
        if (!groupIds.has(turn.groupId)) Err(400, t('dutyRosters.errors.unknownGroup'));
        if (cells.has(turn.groupId)) Err(400, t('dutyRosters.errors.duplicateGroup'));
        cells.add(turn.groupId);
        if (new Set(turn.staffIds).size !== turn.staffIds.length) Err(400, t('dutyRosters.errors.duplicateStaff'));
      }
    }
  }

  async ensureStaffExist(ids: readonly string[]) {
    const wanted = [...new Set(ids)];
    const found = new Set(await this.repository.findStaffIds(wanted));
    if (wanted.some((id) => !found.has(id))) Err(404, t('dutyRosters.errors.staffNotFound'));
  }
}
