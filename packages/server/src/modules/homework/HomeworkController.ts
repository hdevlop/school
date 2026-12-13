import { McpTool, ToolGroup } from 'najm-mcp';
import type { HomeworkCompletionEntry } from '@sms/contracts';
import { Body, Controller, Delete, Get, Params, Post, Put, Query, ResMsg, User, Validate } from '../../najm';
import { Can } from '../../auth';
import { Homework, Policy, CanCreate, CanDelete, CanList, CanRead, CanUpdate } from './HomeworkGuards';
import { HomeworkService } from './HomeworkService';
import type { HomeworkActor } from './HomeworkValidator';
import {
  acknowledgeHomeworkDto, createHomeworkDto, homeworkAttachmentParams, homeworkIdParam, homeworkMissedQuery, homeworkPartsQuery,
  homeworkReportQuery, homeworkSectionParam, homeworkStudentParam, homeworkUploadDto, saveHomeworkCompletionsDto, updateHomeworkDto,
  type AcknowledgeHomeworkDto, type CreateHomeworkDto, type HomeworkMissedQuery, type HomeworkPartsQuery, type HomeworkReportQuery,
  type SaveHomeworkCompletionsDto, type UpdateHomeworkDto,
} from './HomeworkDto';

/** Every File in a multipart body, whatever its field is called. */
const uploadedFiles = (body: Record<string, unknown>) => Object.values(body).flatMap((value) =>
  value instanceof File ? [value] : Array.isArray(value) ? value.filter((file): file is File => file instanceof File) : []);

// Homework photos can show pupils' faces and names. Like every personal file
// School serves, neither a shared cache nor the browser of a shared school
// computer may keep one (tests/security/StorageCaching.test.ts).
function fileResponse(bytes: Uint8Array, mimeType: string) {
  return new Response(new Blob([new Uint8Array(bytes)], { type: mimeType }), {
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

@ToolGroup('homework')
@Policy(Homework)
@Controller('/homework')
export class HomeworkController {
  constructor(private service: HomeworkService) {}

  @Get()
  @CanList()
  @McpTool({ description: "List the selected year's homework (devoirs · الواجبات المنزلية) the current account may read, newest first. Homework is not an assessment: it has no marks.", readOnly: true })
  @ResMsg('homework.success.retrieved')
  getAll(@User() actor: HomeworkActor) {
    return this.service.getAll({}, actor);
  }

  @Get('/section/:sectionId')
  @CanList()
  @Validate({ params: homeworkSectionParam })
  @McpTool({ description: 'List the homework given to one section', readOnly: true })
  @ResMsg('homework.success.retrieved')
  getBySection(@Params('sectionId') sectionId: string, @User() actor: HomeworkActor) {
    return this.service.getAll({ sectionId }, actor);
  }

  @Get('/student/:studentId')
  @CanList()
  @Validate({ params: homeworkStudentParam })
  @McpTool({ description: 'List the homework given to one student: that of the sections they sat in on each date', readOnly: true })
  @ResMsg('homework.success.retrieved')
  getByStudent(@Params('studentId') studentId: string, @User() actor: HomeworkActor) {
    return this.service.getAll({ studentId }, actor);
  }

  // What the post form offers under a subject: the class's Massar parts that
  // year, or the subject's own sub-subjects. Names only, no pupil data.
  @Get('/parts')
  @Can('read:homework')
  @Validate({ query: homeworkPartsQuery })
  @ResMsg('homework.success.retrieved')
  parts(@Query() query: HomeworkPartsQuery) {
    return this.service.parts(query);
  }

  // Missed homework (incomplete or not done) by pupil, for the Conduite
  // follow-up page and a pupil's profile. Read through the follow-up's own
  // ownership: a family sees its child's records only.
  @Get('/missed')
  @Can('read:homework')
  @Validate({ query: homeworkMissedQuery })
  @McpTool({ description: "List the selected year's missed homework (devoirs non faits · الواجبات غير المنجزة): each pupil's homework recorded incomplete or not done, newest first; studentId narrows to one pupil.", readOnly: true })
  @ResMsg('homework.success.retrieved')
  missed(@Query() query: HomeworkMissedQuery) {
    return this.service.missed(query);
  }

  // The class report: each section's follow-up over a period, by teacher and
  // by pupil. Read through each homework's staff ownership: a teacher gets
  // their own subjects, school-wide staff every teacher's; families none.
  @Get('/report')
  @Can('read:homework')
  @Validate({ query: homeworkReportQuery })
  @McpTool({ description: "Report the selected year's homework follow-up (suivi des devoirs · تتبع الواجبات) by section over a period (from, to): for each teacher and subject the homework given and followed up, and for each pupil how many were done, incomplete or not done. classId or sectionId narrows it.", readOnly: true })
  @ResMsg('homework.success.retrieved')
  report(@Query() query: HomeworkReportQuery, @User() actor: HomeworkActor) {
    return this.service.report(query, actor);
  }

  @Get('/:id/completions')
  @Can('read:homework')
  @Validate({ params: homeworkIdParam })
  @McpTool({ description: "Read one homework's follow-up (suivi): the pupils it was given to, each with done, incomplete, not done, or not checked yet", readOnly: true })
  @ResMsg('homework.success.retrieved')
  roster(@Params('id') id: string, @User() actor: HomeworkActor) {
    return this.service.roster(id, actor);
  }

  @Put('/:id/completions')
  @Can('update:homework')
  @Validate({ params: homeworkIdParam, body: saveHomeworkCompletionsDto })
  @McpTool({ description: "Record one homework's follow-up: for each pupil listed, done, incomplete or not done, with an optional remark", confirm: { level: 'warning', message: 'confirm.homework.completions' } })
  @ResMsg('homework.success.completionsSaved')
  saveCompletions(@Params('id') id: string, @Body() body: SaveHomeworkCompletionsDto, @User() actor: HomeworkActor) {
    // The DTO requires each pupil's id; Zod's inferred type here leaves it optional.
    return this.service.saveCompletions(id, body.entries as HomeworkCompletionEntry[], actor);
  }

  @Get('/:id')
  @CanRead()
  @Validate({ params: homeworkIdParam })
  @McpTool({ description: 'Get one homework by ID', readOnly: true })
  @ResMsg('homework.success.retrieved')
  getById(@Params('id') id: string, @User() actor: HomeworkActor) {
    return this.service.getById(id, actor);
  }

  // The file itself. It is never a generic storage URL: the homework is read
  // through ownership first, so only its class and its teacher can open it.
  @Get('/:id/attachments/:attachmentId')
  @Can('read:homework')
  @Validate({ params: homeworkAttachmentParams })
  async readAttachment(@Params('id') id: string, @Params('attachmentId') attachmentId: string) {
    const file = await this.service.readAttachment(id, attachmentId);
    return fileResponse(file.bytes, file.mimeType);
  }

  @Post()
  @CanCreate()
  @Validate(createHomeworkDto)
  @McpTool({ description: 'Post homework for one or more sections of a class', confirm: { level: 'warning', message: 'confirm.homework.create' } })
  @ResMsg('homework.success.created')
  create(@Body() body: CreateHomeworkDto, @User() actor: HomeworkActor) {
    return this.service.create(body, actor);
  }

  @Post('/:id/attachments')
  @Can('update:homework')
  @Validate({ params: homeworkIdParam, body: homeworkUploadDto })
  @ResMsg('homework.success.attached')
  addAttachments(@Params('id') id: string, @Body() body: Record<string, unknown>, @User() actor: HomeworkActor) {
    return this.service.addAttachments(id, uploadedFiles(body), actor);
  }

  @Post('/:id/acknowledge')
  @Can('read:homework')
  @Validate({ params: homeworkIdParam, body: acknowledgeHomeworkDto })
  @ResMsg('homework.success.acknowledged')
  acknowledge(@Params('id') id: string, @Body() body: AcknowledgeHomeworkDto, @User() actor: HomeworkActor) {
    return this.service.acknowledge(id, body.studentId, actor);
  }

  @Put('/:id')
  @CanUpdate()
  @Validate({ params: homeworkIdParam, body: updateHomeworkDto })
  @McpTool({ description: 'Update one homework by ID', confirm: { level: 'warning', message: 'confirm.homework.update' } })
  @ResMsg('homework.success.updated')
  update(@Params('id') id: string, @Body() body: UpdateHomeworkDto, @User() actor: HomeworkActor) {
    return this.service.update(id, body, actor);
  }

  @Delete('/:id/attachments/:attachmentId')
  @Can('update:homework')
  @Validate({ params: homeworkAttachmentParams })
  @ResMsg('homework.success.detached')
  removeAttachment(@Params('id') id: string, @Params('attachmentId') attachmentId: string, @User() actor: HomeworkActor) {
    return this.service.removeAttachment(id, attachmentId, actor);
  }

  @Delete('/:id')
  @CanDelete()
  @Validate({ params: homeworkIdParam })
  @McpTool('Delete one homework by ID')
  @ResMsg('homework.success.deleted')
  deleteById(@Params('id') id: string, @User() actor: HomeworkActor) {
    return this.service.delete(id, actor);
  }
}
