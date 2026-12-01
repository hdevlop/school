import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, Validate } from '../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { Can } from '../../auth';
import { DutyRosterService } from './DutyRosterService';
import { dutyRosterIdParam, saveDutyRosterDto, type SaveDutyRosterDto } from './DutyRosterDto';

// Gate duty is part of the timetable: whoever plans timetables plans it, and
// whoever reads them reads it.
@ToolGroup('duty-rosters')
@Controller('/duty-rosters')
export class DutyRosterController {
  constructor(private service: DutyRosterService) {}

  @Get()
  @Can('read:class-routines')
  @McpTool({
    description: 'List the gate-duty rosters of the selected year: who watches pupils arrive and leave each day, per group of levels, and whose week it is when staff take turns. Gardes des entrées et sorties. مناوبة الدخول والخروج.',
    readOnly: true,
  })
  @ResMsg('dutyRosters.success.retrieved')
  async list() { return this.service.list(); }

  @Post()
  @Can('create:class-routines')
  @Validate(saveDutyRosterDto)
  @ResMsg('dutyRosters.success.created')
  async create(@Body() body: SaveDutyRosterDto) { return this.service.create(body); }

  @Put('/:id')
  @Can('update:class-routines')
  @Validate({ params: dutyRosterIdParam, body: saveDutyRosterDto })
  @ResMsg('dutyRosters.success.updated')
  async update(@Params('id') id: string, @Body() body: SaveDutyRosterDto) { return this.service.update(id, body); }

  @Delete('/:id')
  @Can('delete:class-routines')
  @Validate({ params: dutyRosterIdParam })
  @ResMsg('dutyRosters.success.deleted')
  async delete(@Params('id') id: string) { return this.service.delete(id); }
}
