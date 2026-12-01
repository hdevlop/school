import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, User, Query, Validate } from '../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { AttendanceService, attendanceReadEvidence } from './AttendanceService';
import { Attendance, Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete } from './AttendanceGuards';
import { isAdmin, CanSchoolWide, CanReadStaffAttendance, CanNoteStaffAttendance } from '../../auth';
import {
  attendanceDateFilterDto,
  attendanceRangeDto,
  typeQueryParam,
  staffAttendanceReadQueryDto,
  attendanceDateParam,
  attendanceIdParam,
  createAttendanceDto,
  seedAttendanceBulkDto,
  sectionIdParam,
  staffIdParam,
  studentIdParam,
  teacherIdParam,
  type AttendanceDateFilterDto,
  type AttendanceRangeDto,
  type AttendanceTypeQueryDto,
  type StaffAttendanceReadQueryDto,
  type SeedAttendanceDto,
  updateAttendanceDto,
  updateAttendanceStatusDto,
  upsertStaffAttendanceRosterDto,
  staffAttendanceNotesDto,
  type StaffAttendanceNotesDto,
  type CreateAttendanceDto,
  type UpdateAttendanceDto,
  type UpdateAttendanceStatusDto,
  type UpsertStaffAttendanceRosterDto,
} from './AttendanceDto';

@ToolGroup('attendance')
@Policy(Attendance)
@Controller('/attendance')
export class AttendanceController {
  constructor(private attendanceService: AttendanceService) { }

  // Staff readers do not need student-attendance access. Fix the type here
  // so query parameters cannot widen this permission to student records.
  @Get('/staff/records')
  @CanReadStaffAttendance()
  @Validate({ query: staffAttendanceReadQueryDto })
  @ResMsg('attendance.success.retrieved')
  async listStaffRecords(@Query() query: StaffAttendanceReadQueryDto) {
    return this.attendanceService.getStaffRecords(query?.date);
  }

  @Get()
  @CanList()
  @Validate({ query: typeQueryParam })
  @ResMsg('attendance.success.retrieved')
  async listAll(@Query('type') type: AttendanceTypeQueryDto['type']) {
    return this.attendanceService.getAll({ type });
  }

  @Post('/mcp/all')
  @CanList()
  @Validate({ body: attendanceRangeDto })
  @McpTool({ description: 'List attendance evidence: records and recordState, optionally from and to dates (YYYY-MM-DD, inclusive), e.g. last week or this month from the context school date. no_records means attendance is unknown, not zero absentees. Absences d’une période, الغياب خلال فترة.', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getAll(@Body() body: AttendanceRangeDto) {
    return attendanceReadEvidence(await this.attendanceService.getAll({ type: body?.type, from: body?.from, to: body?.to }));
  }

  @Get('/today')
  @CanList()
  @Validate({ query: typeQueryParam })
  @ResMsg('attendance.success.retrieved')
  async listToday(@Query('type') type: AttendanceTypeQueryDto['type']) {
    return this.attendanceService.getToday(type);
  }

  @Post('/mcp/today')
  @CanList()
  @Validate({ body: typeQueryParam })
  @McpTool({ description: "List today's attendance evidence: records and recordState. no_records means attendance is unknown, not zero absentees.", readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getTodayAll(@Body() body: AttendanceTypeQueryDto) {
    return attendanceReadEvidence(await this.attendanceService.getToday(body?.type));
  }

  @Post('/mcp/today/students')
  @CanList()
  @McpTool({ description: "List today's student attendance records. Présences et absences des élèves aujourd'hui. حضور وغياب التلاميذ اليوم.", readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getTodayStudents() {
    return attendanceReadEvidence(await this.attendanceService.getToday('student'));
  }

  @Post('/mcp/today/staff')
  @CanList()
  @McpTool({ description: "List today's staff attendance records", readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getTodayStaff() {
    return attendanceReadEvidence(await this.attendanceService.getToday('staff'));
  }

  @Get('/date/:date')
  @CanList()
  @Validate({ params: attendanceDateParam, query: typeQueryParam })
  @ResMsg('attendance.success.retrieved')
  async listByDate(@Params('date') date: string, @Query() query: AttendanceTypeQueryDto) {
    return this.attendanceService.getByDate(date, query?.type);
  }

  @Post('/mcp/date')
  @CanList()
  @Validate({ body: attendanceDateFilterDto })
  @McpTool({ description: 'Get attendance records for a specific date. Présences et absences à une date donnée, par exemple hier. الحضور والغياب في تاريخ معين، مثل أمس.', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getByDate(@Body() body: AttendanceDateFilterDto) {
    return attendanceReadEvidence(await this.attendanceService.getByDate(body.date, body.type));
  }

  @Get('/section/:sectionId')
  @CanList()
  @Validate({ params: sectionIdParam })
  @McpTool({ description: 'Get attendance records for a section. Présences d’une section, par exemple 2B. حضور قسم معين مثل 2B.', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getBySection(@Params('sectionId') sectionId: string) {
    return this.attendanceService.getAll({ sectionId });
  }

  @Get('/student/:studentId')
  @CanList()
  @Validate({ params: studentIdParam })
  @McpTool({ description: 'Get attendance records for a student. Présences et absences d’un élève. حضور وغياب تلميذ.', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getByStudent(@Params('studentId') studentId: string) {
    return this.attendanceService.getAll({ studentId });
  }

  @Get('/staff/:staffId')
  @CanList()
  @Validate({ params: staffIdParam })
  @McpTool({ description: 'Get attendance records for a staff member', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getByStaff(@Params('staffId') staffId: string) {
    return this.attendanceService.getAll({ staffId });
  }

  @Get('/teacher/:teacherId')
  @CanList()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Get attendance records for a teacher through their staff profile', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getByTeacher(@Params('teacherId') teacherId: string) {
    return this.attendanceService.getByTeacher(teacherId);
  }

  @Get('/:id')
  @CanRead()
  @Validate({ params: attendanceIdParam })
  @McpTool({ description: 'Get an attendance record by ID', readOnly: true })
  @ResMsg('attendance.success.retrieved')
  async getById(@Params('id') id: string, @User() user: { role?: string }) {
    return this.attendanceService.getById(id, user.role);
  }

  @Post()
  @CanCreate()
  @Validate(createAttendanceDto)
  @McpTool({ description: 'Mark attendance for a student or staff member', confirm: { level: 'warning', message: 'confirm.attendance.mark' } })
  @ResMsg('attendance.success.marked')
  async mark(@Body() body: CreateAttendanceDto, @User() user: { id: string; role?: string; teacherId?: string; permissions?: string[] }) {
    return this.attendanceService.mark(body, user);
  }

  @Put('/staff/:id/notes')
  @CanNoteStaffAttendance()
  @Validate({ params: attendanceIdParam, body: staffAttendanceNotesDto })
  @ResMsg('attendance.success.notesSaved')
  async setStaffNotes(@Params('id') id: string, @Body() body: StaffAttendanceNotesDto, @User() user: { id: string }) {
    return this.attendanceService.setStaffNotes(id, body.notes, body.justified, user);
  }

  @Post('/staff/bulk')
  @CanSchoolWide('update:staff-attendance')
  @Validate({ body: upsertStaffAttendanceRosterDto })
  @ResMsg('attendance.success.marked')
  async upsertStaffRoster(
    @Body() body: UpsertStaffAttendanceRosterDto,
    @User() user: { id: string; role?: string },
  ) {
    return this.attendanceService.upsertStaffRoster(body, user);
  }

  @Post('/seed')
  @isAdmin()
  @Validate(seedAttendanceBulkDto)
  @McpTool({ description: 'Seed attendance demo data', confirm: { level: 'danger', message: 'confirm.attendance.seed' } })
  @ResMsg('attendance.success.seeded')
  async seedAttendanceDemo(@Body() body: SeedAttendanceDto[]) {
    return this.attendanceService.seedDemo(body);
  }

  // Daily-mode correction: a later teacher of the same section updates the
  // status of an existing same-day record (e.g. absent → late). Must be
  // declared before @Put('/:id') so the literal route wins over the dynamic
  // one.
  @Put('/status')
  @CanUpdate()
  @Validate({ body: updateAttendanceStatusDto })
  @McpTool({ description: 'Update attendance status', confirm: { level: 'warning', message: 'confirm.attendance.updateStatus' } })
  @ResMsg('attendance.success.updated')
  async updateStatus(@Body() body: UpdateAttendanceStatusDto, @User() user: { id: string; role?: string; teacherId?: string }) {
    return this.attendanceService.updateStatus(body, user);
  }

  @Get('/:id/history')
  @CanRead()
  @Validate({ params: attendanceIdParam })
  @ResMsg('attendance.success.retrieved')
  async getHistory(@Params('id') id: string, @User() user: { role?: string }) {
    return this.attendanceService.getHistory(id, user.role);
  }

  @Put('/:id')
  @CanUpdate()
  @Validate({ params: attendanceIdParam, body: updateAttendanceDto })
  @McpTool({ description: 'Update an attendance record by ID', confirm: { level: 'warning', message: 'confirm.attendance.update' } })
  @ResMsg('attendance.success.updated')
  async updateById(@Params('id') id: string, @Body() body: UpdateAttendanceDto, @User() user: { id: string; role?: string; teacherId?: string }) {
    return this.attendanceService.update(id, body, user);
  }

  @Delete('/:id')
  @CanDelete()
  @Validate({ params: attendanceIdParam })
  @McpTool({ description: 'Delete an attendance record by ID', confirm: { level: 'danger', message: 'confirm.attendance.delete' } })
  @ResMsg('attendance.success.deleted')
  async deleteById(@Params('id') id: string, @User() user: { role?: string }) {
    return this.attendanceService.delete(id, user.role);
  }

  @Delete()
  @isAdmin()
  @McpTool({ description: 'Delete all attendance records', confirm: { level: 'danger', message: 'confirm.attendance.deleteAll' } })
  @ResMsg('attendance.success.allDeleted')
  async deleteAll() {
    return this.attendanceService.deleteAll();
  }
}
