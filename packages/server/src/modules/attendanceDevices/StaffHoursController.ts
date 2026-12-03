import { Body, Controller, Delete, Get, Params, Post, Put, Query, ResMsg, Validate } from '../../najm';
import { CanReadStaffAttendance, CanSchoolWide } from '../../auth';
import { StaffHoursService } from './StaffHoursService';
import {
  allowanceIdParam, createAllowanceDto, cycleHoursDto, exemptStaffDto, staffDayQuery,
  type CreateAllowanceDto, type CycleHoursDto, type ExemptStaffDto, type StaffDayQuery,
} from './StaffHoursDto';

/**
 * When staff are due: the school's arrival time (in the settings), each
 * cycle's own for permanent staff, and personal allowances.
 */
@Controller('/staff-hours')
export class StaffHoursController {
  constructor(private service: StaffHoursService) {}

  @Get()
  @CanReadStaffAttendance()
  @ResMsg('attendanceDevices.success.hoursRetrieved')
  async getHours() {
    return this.service.getHours();
  }

  /** Each staff member's expected arrival deadline and departure on one day. */
  @Get('/day')
  @CanReadStaffAttendance()
  @Validate({ query: staffDayQuery })
  @ResMsg('attendanceDevices.success.hoursRetrieved')
  async getDay(@Query() query: StaffDayQuery) {
    return this.service.getDay(query.date);
  }

  @Put('/cycles')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ body: cycleHoursDto })
  @ResMsg('attendanceDevices.success.cycleArrivalsSaved')
  async setCycleHours(@Body() body: CycleHoursDto) {
    return this.service.setCycleHours(body.cycles);
  }

  @Put('/exempt')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ body: exemptStaffDto })
  @ResMsg('attendanceDevices.success.exemptSaved')
  async setExempt(@Body() body: ExemptStaffDto) {
    return this.service.setExempt(body.staffIds);
  }

  @Post('/allowances')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ body: createAllowanceDto })
  @ResMsg('attendanceDevices.success.allowanceAdded')
  async addAllowance(@Body() body: CreateAllowanceDto) {
    return this.service.addAllowance(body);
  }

  @Delete('/allowances/:id')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ params: allowanceIdParam })
  @ResMsg('attendanceDevices.success.allowanceRemoved')
  async removeAllowance(@Params('id') id: string) {
    return this.service.removeAllowance(id);
  }
}
