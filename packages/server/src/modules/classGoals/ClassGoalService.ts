import { Service } from '../../najm';
import type { SetClassGoalDto } from './ClassGoalDto';
import { ClassGoalRepository } from './ClassGoalRepository';
import { ClassGoalValidator, type ClassGoalActor } from './ClassGoalValidator';

@Service()
export class ClassGoalService {
  constructor(
    private classGoalRepository: ClassGoalRepository,
    private classGoalValidator: ClassGoalValidator,
  ) {}

  async list() {
    return this.classGoalRepository.getAll();
  }

  /** Sets the section's goal for the period, replacing the one already there. */
  async set(data: SetClassGoalDto, actor: ClassGoalActor) {
    this.classGoalValidator.ensurePeriodInYear(data.period);
    await this.classGoalValidator.ensureCanSet(data.sectionId, actor);
    const prizeIdea = data.prizeIdea ?? null;
    return this.classGoalRepository.upsert({
      sectionId: data.sectionId,
      period: data.period,
      goal: data.goal,
      prizeIdea,
      prize: prizeIdea ? null : data.prize?.trim() || null,
      setBy: actor.id,
    });
  }

  /** Removes a goal: the chart then prints without one. */
  async delete(id: string, actor: ClassGoalActor) {
    const goal = await this.classGoalValidator.ensureExists(id);
    await this.classGoalValidator.ensureCanSet(goal.sectionId, actor);
    return this.classGoalRepository.delete(id);
  }
}
