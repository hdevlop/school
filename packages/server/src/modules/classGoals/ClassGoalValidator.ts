import { Err, I18n, Service } from '../../najm';
import { SCHOOL_WIDE_ROLES } from '../../auth';
import { MonitorScopeRepository } from '../staff/monitorScope';
import { SupervisorScopeRepository } from '../staff/supervisorScope';
import { ClassGoalRepository } from './ClassGoalRepository';

export type ClassGoalActor = { id: string; role?: string | null };

/** A monthly goal must fall in the year's instruction months; a semester or the year always does. */
export function periodInYear(period: string, months: { from: string; to: string }) {
  if (!period.startsWith('month:')) return true;
  const month = period.slice('month:'.length);
  return month >= months.from && month <= months.to;
}

@Service()
export class ClassGoalValidator {
  @I18n('classGoals.errors') private ct!: (key: string) => string;

  constructor(
    private classGoalRepository: ClassGoalRepository,
    private monitors: MonitorScopeRepository,
    private supervisors: SupervisorScopeRepository,
  ) {}

  async ensureExists(id: string) {
    const goal = await this.classGoalRepository.getById(id);
    if (!goal) Err(404, this.ct('notFound'));
    return goal!;
  }

  ensurePeriodInYear(period: string) {
    if (!periodInYear(period, this.classGoalRepository.instructionMonths())) Err(409, this.ct('periodOutsideYear'));
  }

  /**
   * The route's permission decides who sets goals; a teacher sets them for the
   * sections they teach, a monitor or supervisor for the classes they follow,
   * a school-wide role for any section. Any other role sets none.
   */
  async ensureCanSet(sectionId: string, actor: ClassGoalActor) {
    const section = await this.classGoalRepository.getSection(sectionId);
    if (!section) Err(404, this.ct('sectionNotFound'));
    const role = actor.role ?? '';
    if (SCHOOL_WIDE_ROLES.includes(role)) return;
    const allowed = role === 'teacher'
      ? await this.classGoalRepository.isTeacherAssignedToSection(actor.id, sectionId)
      : role === 'monitor'
        ? await this.monitors.managesSection(actor.id, sectionId)
        : role === 'supervisor'
          ? await this.supervisors.managesSection(actor.id, sectionId)
          : false;
    if (!allowed) Err(403, this.ct('sectionNotAssigned'));
  }
}
