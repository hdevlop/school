import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, User, Validate } from '../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { AssessmentService } from './AssessmentService';
import type { AssessmentActor } from './AssessmentValidator';
import { Assessment, Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete } from './AssessmentGuards';
import { isAdmin, Can, CanSchoolWide } from '../../auth';
import { AssessmentPaperService } from './AssessmentPaperService';
import { keepExamPaperVersionDto, type KeepExamPaperVersionDto, paperVersionParam, publishExamPaperDto, type PublishExamPaperDto, saveExamPaperDto, type SaveExamPaperDto } from '../exams/ExamPaperDto';
import type { ExamPaper } from '@sms/contracts';
import {
  assessmentIdParam,
  classIdParam,
  createAssessmentDto,
  deleteBulkAssessmentDto,
  seedAssessmentsBulkDto,
  sectionIdParam,
  subjectIdParam,
  teacherIdParam,
  type SeedAssessmentDto,
  type DeleteBulkAssessmentDto,
  updateAssessmentDto,
  type CreateAssessmentDto,
  type UpdateAssessmentDto,
} from './AssessmentDto';

@ToolGroup('assessments')
@Policy(Assessment)
@Controller('/assessments')
export class AssessmentController {
  constructor(
    private assessmentService: AssessmentService,
    private assessmentPaperService: AssessmentPaperService,
  ) { }

  @Get()
  @CanList()
  @McpTool({ description: 'List all assessments', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getAll() {
    return this.assessmentService.getAll();
  }

  @Get('/today')
  @CanList()
  @McpTool({ description: "List today's assessments: quizzes, assignments and projects. Class tests (forod lyom, فروض اليوم) are exams, read from today's exams. An empty result means no assessments in this account's selected-year scope today.", readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getTodayAssessments() {
    return this.assessmentService.getTodayAssessments();
  }

  @Get('/upcoming')
  @CanList()
  @McpTool({ description: 'List upcoming assessments', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getUpcomingAssessments() {
    return this.assessmentService.getUpcoming();
  }

  @Get('/due-this-week')
  @CanList()
  @McpTool({ description: 'List assessments due this week', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getDueThisWeek() {
    return this.assessmentService.getDueThisWeek();
  }

  @Get('/overdue')
  @CanList()
  @McpTool({ description: 'List overdue assessments', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getOverdue() {
    return this.assessmentService.getOverdue();
  }

  @Get('/class/:classId')
  @CanList()
  @Validate({ params: classIdParam })
  @McpTool({ description: 'Get assessments by class', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getByClass(@Params('classId') classId: string) {
    return this.assessmentService.getAll({ classId });
  }

  @Get('/section/:sectionId')
  @CanList()
  @Validate({ params: sectionIdParam })
  @McpTool({ description: "List one class section's quizzes, assignments and projects by sectionId: each one's id (assessmentId), title, date and marks out of. Class tests (contrôles, فروض) are the section's exams. Quiz et devoirs d'une classe.", readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getBySection(@Params('sectionId') sectionId: string) {
    return this.assessmentService.getAll({ sectionId });
  }

  @Get('/subject/:subjectId')
  @CanList()
  @Validate({ params: subjectIdParam })
  @McpTool({ description: 'Get assessments by subject', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getBySubject(@Params('subjectId') subjectId: string) {
    return this.assessmentService.getAll({ subjectId });
  }

  @Get('/teacher/:teacherId')
  @CanList()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Get assessments by teacher', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getByTeacher(@Params('teacherId') teacherId: string) {
    return this.assessmentService.getAll({ teacherId });
  }

  @Get('/:id')
  @CanRead()
  @Validate({ params: assessmentIdParam })
  @McpTool({ description: 'Get an assessment by ID', readOnly: true })
  @ResMsg('assessments.success.retrieved')
  async getById(@Params('id') id: string) {
    return this.assessmentService.getById(id);
  }

  // The assessment's paper, written in the exam builder with the exam papers'
  // permissions. Reading has its own, so the secretary opens and prints an assessment's
  // paper and no exam's. REST only: staff read it; pupils and families never do.
  // The builder's spelling check is the exams' (POST /exams/paper/spellcheck).
  @Get('/:id/paper')
  @Can('read:assessment-papers')
  @Validate({ params: assessmentIdParam })
  @ResMsg('assessments.success.paperRetrieved')
  async getPaper(@Params('id') id: string) {
    return this.assessmentPaperService.get(id);
  }

  @Put('/:id/paper')
  @Can('update:exam-papers')
  @Validate({ params: assessmentIdParam, body: saveExamPaperDto })
  @ResMsg('assessments.success.paperSaved')
  async savePaper(@Params('id') id: string, @Body() body: SaveExamPaperDto, @User() user: { id: string }) {
    // The DTO requires every field; the server's non-strict nulls only widen them to optional.
    return this.assessmentPaperService.save(id, body.paper as ExamPaper, user.id, { updatedAt: body.updatedAt, over: body.over, reads: body.reads, before: body.before });
  }

  // The paper's earlier versions (F12a), for whoever writes it: they hold the
  // answers, and what was taken out. One is restored by saving it as the draft.
  @Get('/:id/paper/versions')
  @Can('update:exam-papers')
  @Validate({ params: assessmentIdParam })
  @ResMsg('assessments.success.paperVersionsRetrieved')
  async getPaperVersions(@Params('id') id: string) {
    return this.assessmentPaperService.versions(id);
  }

  @Post('/:id/paper/versions')
  @Can('update:exam-papers')
  @Validate({ params: assessmentIdParam, body: keepExamPaperVersionDto })
  @ResMsg('assessments.success.paperVersionKept')
  async keepPaperVersion(@Params('id') id: string, @Body() body: KeepExamPaperVersionDto) {
    return this.assessmentPaperService.keepVersion(id, { updatedAt: body?.updatedAt, over: body?.over, reads: body?.reads });
  }

  @Get('/:id/paper/versions/:versionId')
  @Can('update:exam-papers')
  @Validate({ params: paperVersionParam })
  @ResMsg('assessments.success.paperVersionRetrieved')
  async getPaperVersion(@Params('id') id: string, @Params('versionId') versionId: string) {
    return this.assessmentPaperService.version(id, versionId);
  }

  // Publishing is an edit (0075_publish_is_edit): whoever writes the paper publishes it.
  @Post('/:id/paper/publish')
  @Can('update:exam-papers')
  @Validate({ params: assessmentIdParam, body: publishExamPaperDto })
  @ResMsg('assessments.success.paperPublished')
  async publishPaper(@Params('id') id: string, @Body() body: PublishExamPaperDto, @User() user: { id: string }) {
    return this.assessmentPaperService.publish(id, user.id, body?.supportsFreeText, { updatedAt: body?.updatedAt, over: body?.over, reads: body?.reads });
  }

  @Post()
  @CanCreate()
  @Validate(createAssessmentDto)
  @McpTool({ description: 'Create a new assessment', confirm: { level: 'warning', message: 'confirm.assessments.create' } })
  @ResMsg('assessments.success.created')
  async create(@Body() body: CreateAssessmentDto, @User() actor: AssessmentActor) {
    return this.assessmentService.create(body, actor);
  }

  @Post('/seed')
  @isAdmin()
  @Validate(seedAssessmentsBulkDto)
  @ResMsg('assessments.success.seeded')
  async seedDemoAssessments(@Body() body: SeedAssessmentDto[]) {
    return this.assessmentService.seedDemoAssessments(body);
  }

  @Put('/:id')
  @CanUpdate()
  @Validate({ params: assessmentIdParam, body: updateAssessmentDto })
  @McpTool({ description: 'Update an assessment by ID', confirm: { level: 'warning', message: 'confirm.assessments.update' } })
  @ResMsg('assessments.success.updated')
  async update(@Params('id') id: string, @Body() body: UpdateAssessmentDto, @User() actor: AssessmentActor) {
    return this.assessmentService.update(id, body, actor);
  }

  @Delete('/bulk')
  @CanSchoolWide('delete:assessments')
  @Validate(deleteBulkAssessmentDto)
  @McpTool('Delete multiple assessments by IDs')
  @ResMsg('assessments.success.bulkDeleted')
  async deleteBulk(@Body() body: DeleteBulkAssessmentDto) {
    return this.assessmentService.deleteBulk(body);
  }

  @Delete('/:id')
  @CanDelete()
  @Validate({ params: assessmentIdParam })
  @McpTool('Delete an assessment by ID')
  @ResMsg('assessments.success.deleted')
  async deleteById(@Params('id') id: string) {
    return this.assessmentService.delete(id);
  }

  @Delete()
  @isAdmin()
  @McpTool('Delete all assessments')
  @ResMsg('assessments.success.allDeleted')
  async deleteAll() {
    return this.assessmentService.deleteAll();
  }
}
