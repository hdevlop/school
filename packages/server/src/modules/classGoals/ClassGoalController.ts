import { Body, Controller, Delete, Get, Params, Put, ResMsg, User, Validate } from '../../najm';
import { ToolGroup } from 'najm-mcp';
import { Can } from '../../auth';
import { classGoalIdParam, setClassGoalDto, type SetClassGoalDto } from './ClassGoalDto';
import { ClassGoalService } from './ClassGoalService';
import type { ClassGoalActor } from './ClassGoalValidator';

/**
 * Class goals: whoever reads the rewards reads them, to print a section's
 * star chart with its goal; `update:class-goals` sets and removes them, for
 * the reader's own sections unless school-wide (the validator decides).
 */
@ToolGroup('class_goals')
@Controller('/class-goals')
export class ClassGoalController {
  constructor(private classGoalService: ClassGoalService) {}

  @Get()
  @Can('read:behavior-rewards')
  @ResMsg('classGoals.success.retrieved')
  async list() {
    return this.classGoalService.list();
  }

  @Put()
  @Can('update:class-goals')
  @Validate(setClassGoalDto)
  @ResMsg('classGoals.success.saved')
  async set(@Body() body: SetClassGoalDto, @User() actor: ClassGoalActor) {
    return this.classGoalService.set(body, actor);
  }

  @Delete('/:id')
  @Can('update:class-goals')
  @Validate({ params: classGoalIdParam })
  @ResMsg('classGoals.success.deleted')
  async delete(@Params('id') id: string, @User() actor: ClassGoalActor) {
    return this.classGoalService.delete(id, actor);
  }
}
