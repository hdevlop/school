import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, User, Validate } from '../../najm';
import { McpTool, ToolGroup } from 'najm-mcp';
import { ExamService } from './ExamService';
import { Exam, Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete } from './ExamGuards';
import { isAdmin, Can, CanSchoolWide } from '../../auth';
import { ExamPaperService } from './ExamPaperService';
import { keepExamPaperVersionDto, type KeepExamPaperVersionDto, paperVersionParam, publishExamPaperDto, type PublishExamPaperDto, saveExamPaperDto, type SaveExamPaperDto } from './ExamPaperDto';
import { ExamSpellcheckService } from './ExamSpellcheckService';
import { examSpellcheckDto, type ExamSpellcheckDto } from './ExamSpellcheckDto';
import { ExamPaperImportService } from './ExamPaperImportService';
import { examPaperImportDto, type ExamPaperImportDto } from './ExamPaperImportDto';
import { RateLimit } from 'najm-rate';
import type { ExamPaper } from '@sms/contracts';
import {
  createExamDto,
  deleteBulkExamDto,
  examIdParam,
  seedExamsBulkDto,
  sectionIdParam,
  subjectIdParam,
  teacherIdParam,
  type SeedExamDto,
  updateExamDto,
  type CreateExamDto,
  type UpdateExamDto,
  type DeleteBulkExamDto,
} from './ExamDto';

@ToolGroup('exams')
@Policy(Exam)
@Controller('/exams')
export class ExamController {
  constructor(
    private examService: ExamService,
    private examPaperService: ExamPaperService,
    private examSpellcheckService: ExamSpellcheckService,
    private examPaperImportService: ExamPaperImportService,
  ) { }

  @Get()
  @CanList()
  @McpTool({ description: "List the selected year's exams", readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getAll() {
    return this.examService.getAll();
  }

  @Get('/today')
  @CanList()
  @McpTool({ description: "List today's class tests and exams (forod lyom). Contrôles et examens d’aujourd’hui. فروض وامتحانات اليوم.", readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getTodayExams() {
    return this.examService.getTodayExams();
  }

  @Get('/upcoming')
  @CanList()
  @McpTool({ description: 'List upcoming class tests and exams. Prochains contrôles et examens. الفروض والامتحانات القادمة.', readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getUpcomingExams() {
    return this.examService.getUpcomingExams();
  }

  @Get('/section/:sectionId')
  @CanList()
  @Validate({ params: sectionIdParam })
  @McpTool({ description: "List one class section's exams by sectionId, class tests included: each one's id (examId), title (the subject or the part of a test), type, subject, date and marks out of. No marks: a test's or exam's marks are the exam results read, which takes the examId found here. Examens d'une classe, امتحانات القسم.", readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getBySection(@Params('sectionId') sectionId: string) {
    return this.examService.getAll({ sectionId });
  }

  @Get('/subject/:subjectId')
  @CanList()
  @Validate({ params: subjectIdParam })
  @McpTool({ description: 'Get exams by subject', readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getBySubject(@Params('subjectId') subjectId: string) {
    return this.examService.getAll({ subjectId });
  }

  @Get('/teacher/:teacherId')
  @CanList()
  @Validate({ params: teacherIdParam })
  @McpTool({ description: 'Get exams by teacher', readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getByTeacher(@Params('teacherId') teacherId: string) {
    return this.examService.getAll({ teacherId });
  }

  @Get('/:id')
  @CanRead()
  @Validate({ params: examIdParam })
  @McpTool({ description: 'Get an exam by ID', readOnly: true })
  @ResMsg('exams.success.retrieved')
  async getById(@Params('id') id: string) {
    return this.examService.getById(id);
  }

  // The exam builder's paper. REST only: a paper is written in the builder,
  // and the staff print it from there; pupils and families never read it.
  @Get('/:id/paper')
  @Can('read:exam-papers')
  @Validate({ params: examIdParam })
  @ResMsg('exams.success.paperRetrieved')
  async getPaper(@Params('id') id: string) {
    return this.examPaperService.get(id);
  }

  // Taking the paper away is an edit of it, as emptying it in the builder is; the exam stays.
  @Delete('/:id/paper')
  @Can('update:exam-papers')
  @Validate({ params: examIdParam })
  @ResMsg('exams.success.paperDeleted')
  async deletePaper(@Params('id') id: string) {
    return this.examPaperService.delete(id);
  }

  @Put('/:id/paper')
  @Can('update:exam-papers')
  @Validate({ params: examIdParam, body: saveExamPaperDto })
  @ResMsg('exams.success.paperSaved')
  async savePaper(@Params('id') id: string, @Body() body: SaveExamPaperDto, @User() user: { id: string }) {
    // The DTO requires every field; the server's non-strict nulls only widen them to optional.
    return this.examPaperService.save(id, body.paper as ExamPaper, user.id, { updatedAt: body.updatedAt, over: body.over, reads: body.reads, before: body.before });
  }

  // The paper's earlier versions (F12a), for whoever writes it: they hold the
  // answers, and what was taken out. One is restored by saving it as the draft.
  @Get('/:id/paper/versions')
  @Can('update:exam-papers')
  @Validate({ params: examIdParam })
  @ResMsg('exams.success.paperVersionsRetrieved')
  async getPaperVersions(@Params('id') id: string) {
    return this.examPaperService.versions(id);
  }

  @Post('/:id/paper/versions')
  @Can('update:exam-papers')
  @Validate({ params: examIdParam, body: keepExamPaperVersionDto })
  @ResMsg('exams.success.paperVersionKept')
  async keepPaperVersion(@Params('id') id: string, @Body() body: KeepExamPaperVersionDto) {
    return this.examPaperService.keepVersion(id, { updatedAt: body?.updatedAt, over: body?.over, reads: body?.reads });
  }

  @Get('/:id/paper/versions/:versionId')
  @Can('update:exam-papers')
  @Validate({ params: paperVersionParam })
  @ResMsg('exams.success.paperVersionRetrieved')
  async getPaperVersion(@Params('id') id: string, @Params('versionId') versionId: string) {
    return this.examPaperService.version(id, versionId);
  }

  // The builder's spelling and grammar check: whoever writes a paper checks it.
  // It reads the texts sent and nothing of the school's.
  @Post('/paper/spellcheck')
  @Can('update:exam-papers')
  @Validate({ body: examSpellcheckDto })
  @ResMsg('exams.success.spellchecked')
  async spellcheck(@Body() body: ExamSpellcheckDto) {
    return this.examSpellcheckService.check(body.texts);
  }

  // The builder's import: a paper read from a PDF, photos or a Word file's text
  // by an AI model (EXAM_IMPORT_MODEL). Whoever writes a paper imports one; it
  // reads the files sent and nothing of the school's, and keeps no file: only
  // the reading, in memory for a few days, so the same file costs nothing again.
  // Each read is paid for: thirty an hour per user is far more than a teacher needs.
  @Post('/paper/import')
  @Can('update:exam-papers')
  @RateLimit({ limit: 30, window: '1h', key: 'user' })
  @Validate({ body: examPaperImportDto })
  @ResMsg('exams.success.paperImported')
  async importPaper(@Body() body: ExamPaperImportDto) {
    return this.examPaperImportService.read(body);
  }

  // Publishing is an edit (0075_publish_is_edit): whoever writes the paper publishes it.
  @Post('/:id/paper/publish')
  @Can('update:exam-papers')
  @Validate({ params: examIdParam, body: publishExamPaperDto })
  @ResMsg('exams.success.paperPublished')
  async publishPaper(@Params('id') id: string, @Body() body: PublishExamPaperDto, @User() user: { id: string }) {
    return this.examPaperService.publish(id, user.id, body?.supportsFreeText, { updatedAt: body?.updatedAt, over: body?.over, reads: body?.reads });
  }

  @Post()
  @CanCreate()
  @Validate(createExamDto)
  @McpTool({ description: 'Create a new exam', confirm: { level: 'warning', message: 'confirm.exams.create' } })
  @ResMsg('exams.success.created')
  async create(@Body() body: CreateExamDto) {
    return this.examService.create(body);
  }

  @Post('/seed')
  @isAdmin()
  @Validate(seedExamsBulkDto)
  @McpTool({ description: 'Seed exams demo data', confirm: { level: 'danger', message: 'confirm.exams.seed' } })
  @ResMsg('exams.success.seeded')
  async seedDemoExams(@Body() body: SeedExamDto[]) {
    return this.examService.seedDemoExams(body);
  }

  @Put('/:id')
  @CanUpdate()
  @Validate({ params: examIdParam, body: updateExamDto })
  @McpTool({ description: 'Update an exam by ID', confirm: { level: 'warning', message: 'confirm.exams.update' } })
  @ResMsg('exams.success.updated')
  async update(@Params('id') id: string, @Body() body: UpdateExamDto) {
    return this.examService.update(id, body);
  }

  @Delete('/bulk')
  @CanSchoolWide('delete:exams')
  @Validate(deleteBulkExamDto)
  @McpTool({ description: 'Delete multiple exams by IDs', confirm: { level: 'danger', message: 'confirm.exams.bulkDelete' } })
  @ResMsg('exams.success.bulkDeleted')
  async deleteBulk(@Body() body: DeleteBulkExamDto) {
    return this.examService.deleteBulk(body);
  }

  @Delete('/:id')
  @CanDelete()
  @Validate({ params: examIdParam })
  @McpTool({ description: 'Delete an exam by ID', confirm: { level: 'danger', message: 'confirm.exams.delete' } })
  @ResMsg('exams.success.deleted')
  async deleteById(@Params('id') id: string) {
    return this.examService.delete(id);
  }

  @Delete()
  @isAdmin()
  @McpTool({ description: 'Delete all exams', confirm: { level: 'danger', message: 'confirm.exams.deleteAll' } })
  @ResMsg('exams.success.allDeleted')
  async deleteAll() {
    return this.examService.deleteAll();
  }
}
