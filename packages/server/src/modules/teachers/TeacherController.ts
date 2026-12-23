import { Body, Controller, Delete, Get, Params, Post, Put, Query, ResMsg, User, Validate } from '../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { TeacherService } from './TeacherService';
import { Teacher, Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete } from './TeacherGuards';
import { Can, isAdmin, CanSchoolWide } from '../../auth';
import {
  assignClassDto,
  assignSubjectDto,
  changeTeacherJobTitleDto,
  createTeacherDto,
  createTeachersBulkDto,
  deleteBulkTeacherDto,
  teacherCinParam,
  teacherEmailParam,
  teacherIdParam,
  teacherPhoneParam,
  teacherStudentsQuery,
  unassignClassDto,
  unassignSubjectDto,
  updateOwnTeacherProfileDto,
  updateTeacherDto,
  type AssignClassDto,
  type ChangeTeacherJobTitleDto,
  type CreateTeachersBulkDto,
  type CreateTeacherDto,
  type DeleteBulkTeacherDto,
  type UnassignClassDto,
  type UpdateOwnTeacherProfileDto,
  type UpdateTeacherDto,
  type TeacherStudentsQuery,
} from './TeacherDto';

@ToolGroup('teachers')
@Policy(Teacher)
@Controller('/teachers')
export class TeacherController {
  constructor(private teacherService: TeacherService) { }

  @Get('/my-identity')
  @CanList()
  @McpTool({ description: 'Get the signed-in teacher account identity for my/own requests. Returns only its teacher ID and name; no ID input. Identité de mon compte. هوية حسابي.', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getMyIdentity(@User('id') userId: string) {
    return this.teacherService.getMyIdentity(userId);
  }

  // The caller's own record, found by their account and never by an ID they
  // send. `update:teachers` stays the whole record, pay and classes included.
  @Get('/my-profile')
  @Can('update:own-profile')
  @ResMsg('teachers.success.retrieved')
  async getOwnProfile(@User('id') userId: string) {
    return this.teacherService.getOwnProfile(userId);
  }

  @Put('/my-profile')
  @Can('update:own-profile')
  @Validate(updateOwnTeacherProfileDto)
  @ResMsg('teachers.success.ownProfileUpdated')
  async updateOwnProfile(@User('id') userId: string, @Body() body: UpdateOwnTeacherProfileDto) {
    return this.teacherService.updateOwnProfile(userId, body);
  }

  @Get()
  @CanList()
  @McpTool({ description: 'List all teachers. Liste des enseignants. لائحة الأساتذة.', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getTeachers() {
    return this.teacherService.getAll();
  }

  @Get('/count')
  @CanList()
  @McpTool({ description: 'Get the exact total number of teachers, limited to records this account can read. Nombre total d’enseignants de l’école. العدد الإجمالي للأساتذة في المدرسة.', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getTeacherCount() {
    return this.teacherService.getOwnedCount();
  }

  @Get('/:id')
  @CanRead()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Get a teacher by ID', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getTeacherById(@Params('id') id: string) {
    return this.teacherService.getById(id);
  }

  @Get('/cin/:cin')
  @CanSchoolWide('read:teachers')
  @Validate({ params: teacherCinParam })
  @McpTool({ description: 'Get a teacher by CIN', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getByCin(@Params('cin') cin: string) {
    return this.teacherService.getByCin(cin);
  }

  @Get('/email/:email')
  @CanSchoolWide('read:teachers')
  @Validate({ params: teacherEmailParam })
  @McpTool({ description: 'Get a teacher by email', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getByEmail(@Params('email') email: string) {
    return this.teacherService.getByEmail(email);
  }

  @Get('/phone/:phone')
  @CanSchoolWide('read:teachers')
  @Validate({ params: teacherPhoneParam })
  @McpTool({ description: 'Get a teacher by phone number', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getByPhone(@Params('phone') phone: string) {
    return this.teacherService.getByPhone(phone);
  }

  @Get('/:id/classes')
  @CanRead()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Get classes assigned to a teacher', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getClasses(@Params('id') id: string) {
    return this.teacherService.getClasses(id);
  }

  @Get('/:id/students')
  @CanRead()
  @Validate({ params: teacherIdParam, query: teacherStudentsQuery })
  @McpTool({ description: 'Get students taught by a teacher', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getStudents(
    @Params('id') id: string,
    @Query('onDate') onDate: TeacherStudentsQuery['onDate'],
    @User() user: { role?: string },
  ) {
    return this.teacherService.getStudents(id, onDate, user.role);
  }

  @Post('/assign-subject')
  @CanCreate()
  @Validate(assignSubjectDto)
  @McpTool({ description: 'Assign a subject to a teacher in a section', confirm: { level: 'warning', message: 'confirm.teachers.assignSubject' } })
  @ResMsg('teachers.success.assigned')
  async assignSubject(@Body() body: { teacherId: string; classId: string; sectionId: string; subjectId: string }) {
    return this.teacherService.assignSubject(body);
  }

  @Post('/unassign-subject')
  @CanUpdate()
  @Validate(unassignSubjectDto)
  @McpTool({ description: 'Unassign a subject from a teacher in a section', confirm: { level: 'warning', message: 'confirm.teachers.unassignSubject' } })
  @ResMsg('teachers.success.unassigned')
  async unassignSubject(@Body() body: { teacherId: string; sectionId: string; subjectId: string }) {
    return this.teacherService.unassignSubject(body);
  }

  @Post('/assign-class')
  @CanCreate()
  @Validate(assignClassDto)
  @McpTool({ description: 'Assign a teacher to all sections in a class for a subject', confirm: { level: 'warning', message: 'confirm.teachers.assignClass' } })
  @ResMsg('teachers.success.assigned')
  async assignClass(@Body() body: AssignClassDto) {
    return this.teacherService.assignClass(body);
  }

  @Post('/unassign-class')
  @CanUpdate()
  @Validate(unassignClassDto)
  @McpTool({ description: 'Unassign a teacher from a class', confirm: { level: 'warning', message: 'confirm.teachers.unassignClass' } })
  @ResMsg('teachers.success.unassigned')
  async unassignClass(@Body() body: UnassignClassDto) {
    return this.teacherService.unassignClass(body);
  }

  @Post()
  @CanCreate()
  @Validate(createTeacherDto)
  @McpTool({ description: 'Create a new teacher', confirm: { level: 'warning', message: 'confirm.teachers.create' } })
  @ResMsg('teachers.success.created')
  async create(@Body() body: CreateTeacherDto) {
    return this.teacherService.create(body);
  }

  @Post('/seed')
  @isAdmin()
  @Validate(createTeachersBulkDto)
  @ResMsg('teachers.success.seeded')
  async createBulk(@Body() body: CreateTeachersBulkDto) {
    return this.teacherService.createBulk(body);
  }

  @Put('/:id')
  @CanUpdate()
  @Validate({ params: teacherIdParam, body: updateTeacherDto })
  @McpTool({ description: 'Update a teacher by ID', confirm: { level: 'warning', message: 'confirm.teachers.update' } })
  @ResMsg('teachers.success.updated')
  async update(@Params('id') id: string, @Body() body: UpdateTeacherDto, @User() user: { role?: string }) {
    // An administrator may take a subject on which records were kept; see replaceTeacherAssignments.
    return this.teacherService.update(id, body, user?.role);
  }

  // Removes the teacher record, hence the delete permission. The staff side is
  // the admin's alone and never on their own record (StaffValidator.ensureCanChangeJobTitle).
  @Put('/:id/job-title')
  @CanDelete()
  @Validate({ params: teacherIdParam, body: changeTeacherJobTitleDto })
  @McpTool({
    description: 'Move someone added as a teacher by mistake to another staff job title (role code). Removes the teacher record and keeps the staff member with their history, on the Staff page. Refused for a teacher who has classes or took attendance in any school year. A job title with no app access needs removeLogin: true, which deletes their login.',
    confirm: { level: 'danger', message: 'confirm.teachers.changeJobTitle' },
  })
  @ResMsg('teachers.success.jobTitleChanged')
  async changeJobTitle(
    @Params('id') id: string,
    @Body() body: ChangeTeacherJobTitleDto,
    @User('permissions') permissions?: string[],
    @User('role') role?: string,
    @User('id') actorId?: string,
  ) {
    return this.teacherService.changeJobTitle(id, body, { permissions: permissions ?? [], role, id: actorId });
  }

  @Get('/:id/deletion-impact')
  @CanDelete()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Count what deleting a teacher would erase with them in every year: exams, assessments, student grades, attendance records and timetable lessons', readOnly: true })
  @ResMsg('teachers.success.retrieved')
  async getDeletionImpact(@Params('id') id: string) {
    return this.teacherService.deletionImpact(id);
  }

  @Delete('/bulk')
  @CanDelete()
  @Validate(deleteBulkTeacherDto)
  @McpTool({ description: 'Delete multiple teachers by IDs', confirm: { level: 'danger', message: 'confirm.teachers.bulkDelete' } })
  @ResMsg('teachers.success.bulkDeleted')
  async deleteBulk(@Body() body: DeleteBulkTeacherDto, @User() user: { role?: string }) {
    return this.teacherService.deleteBulk(body, user?.role);
  }

  @Delete('/:id')
  @CanDelete()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Delete a teacher by ID', confirm: { level: 'danger', message: 'confirm.teachers.delete' } })
  @ResMsg('teachers.success.deleted')
  async deleteById(@Params('id') id: string, @User() user: { role?: string }) {
    return this.teacherService.delete(id, user?.role);
  }

  @Delete()
  @CanDelete()
  @McpTool({ description: 'Delete all teachers', confirm: { level: 'danger', message: 'confirm.teachers.deleteAll' } })
  @ResMsg('teachers.success.allDeleted')
  async deleteAll() {
    return this.teacherService.deleteAll();
  }
}
