import { Body, Controller, Get, Params, Post, Put, ResMsg, Validate } from '../../najm';
import { CanReadStaffAttendance, CanSchoolWide } from '../../auth';
import { AttendanceDeviceService } from './AttendanceDeviceService';
import {
  deviceIdParam, deviceUserIdParam, linkDeviceUserDto, linkDeviceUsersDto, removeDeviceUsersDto,
  type LinkDeviceUserDto, type LinkDeviceUsersDto, type RemoveDeviceUsersDto,
} from './AttendanceDeviceDto';

/**
 * The staff-attendance screen's view of the fingerprint terminals: which ones
 * have connected, and which device PIN belongs to which staff member.
 */
@Controller('/attendance-devices')
export class AttendanceDeviceController {
  constructor(private service: AttendanceDeviceService) {}

  @Get()
  @CanReadStaffAttendance()
  @ResMsg('attendanceDevices.success.retrieved')
  async listDevices() {
    return this.service.listDevices();
  }

  @Get('/people')
  @CanReadStaffAttendance()
  @ResMsg('attendanceDevices.success.retrieved')
  async listPeople() {
    return this.service.listPeople();
  }

  @Post('/:deviceId/resend')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ params: deviceIdParam })
  @ResMsg('attendanceDevices.success.resendRequested')
  async requestResend(@Params('deviceId') deviceId: string) {
    return this.service.requestResend(deviceId);
  }

  @Post('/people/remove')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ body: removeDeviceUsersDto })
  @ResMsg('attendanceDevices.success.removed')
  async removePeople(@Body() body: RemoveDeviceUsersDto) {
    return this.service.removePeople(body.deviceUserIds);
  }

  @Post('/:deviceId/repair-clock')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ params: deviceIdParam })
  @ResMsg('attendanceDevices.success.clockRepaired')
  async repairClock(@Params('deviceId') deviceId: string) {
    return this.service.repairClock(deviceId);
  }

  @Put('/people')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ body: linkDeviceUsersDto })
  @ResMsg('attendanceDevices.success.linkedMany')
  async linkMany(@Body() body: LinkDeviceUsersDto) {
    return this.service.linkMany(body.links);
  }

  @Put('/people/:deviceUserId')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ params: deviceUserIdParam, body: linkDeviceUserDto })
  @ResMsg('attendanceDevices.success.linked')
  async link(@Params('deviceUserId') deviceUserId: string, @Body() body: LinkDeviceUserDto) {
    return this.service.link(deviceUserId, body.staffId);
  }
}
