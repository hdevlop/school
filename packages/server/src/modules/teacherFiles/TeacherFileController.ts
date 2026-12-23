import { TEACHER_FILE_TYPES, opensInBrowser } from '@sms/contracts';
import { Body, Controller, Delete, Get, Params, Post, Put, ResMsg, User, Validate } from '../../najm';
import { Can } from '../../auth';
import { TeacherFileService } from './TeacherFileService';
import type { TeacherFileActor } from './TeacherFileValidator';
import { addTeacherFileDto, createLessonDto, renameTeacherFileDto, saveLessonDto, teacherFileIdParam, type CreateLessonDto, type RenameTeacherFileDto, type SaveLessonDto } from './TeacherFileDto';

const uploadedFiles = (body: Record<string, unknown>) => Object.values(body).flat().filter((value): value is File => value instanceof File);

/**
 * The « Divers » folder of each member of staff: uploaded files, and lessons
 * written in the app. Each reaches their own, the principal and the
 * administrator everyone's (OwnTeacherFile). REST only, and not tied to a
 * school year.
 */
@Controller('/teacher-files')
export class TeacherFileController {
  constructor(private service: TeacherFileService) {}

  @Get()
  @Can('read:teacher-files')
  @ResMsg('teacherFiles.success.retrieved')
  async list() {
    return this.service.list();
  }

  @Get('/:id/content')
  @Can('read:teacher-files')
  @Validate({ params: teacherFileIdParam })
  async content(@Params('id') id: string) {
    const { file, bytes } = await this.service.read(id);
    const { mimeType } = TEACHER_FILE_TYPES[file.extension];
    return new Response(new Blob([new Uint8Array(bytes)], { type: mimeType }), {
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `${opensInBrowser(file.extension) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(`${file.name}.${file.extension}`)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  @Post()
  @Can('create:teacher-files')
  @Validate(addTeacherFileDto)
  @ResMsg({ message: 'teacherFiles.success.added', status: 201 })
  async add(@Body() body: Record<string, unknown>, @User() actor: TeacherFileActor) {
    return this.service.add(uploadedFiles(body), body.staffId as string | undefined, actor);
  }

  @Post('/lessons')
  @Can('create:teacher-files')
  @Validate(createLessonDto)
  @ResMsg({ message: 'teacherFiles.success.added', status: 201 })
  async createLesson(@Body() body: CreateLessonDto, @User() actor: TeacherFileActor) {
    return this.service.createLesson(body, actor);
  }

  @Get('/:id/lesson')
  @Can('read:teacher-files')
  @Validate({ params: teacherFileIdParam })
  @ResMsg('teacherFiles.success.retrieved')
  async readLesson(@Params('id') id: string) {
    return this.service.readLesson(id);
  }

  @Put('/:id/lesson')
  @Can('update:teacher-files')
  @Validate({ params: teacherFileIdParam, body: saveLessonDto })
  @ResMsg('teacherFiles.success.saved')
  async saveLesson(@Params('id') id: string, @Body() body: SaveLessonDto) {
    return this.service.saveLesson(id, body);
  }

  @Put('/:id')
  @Can('update:teacher-files')
  @Validate({ params: teacherFileIdParam, body: renameTeacherFileDto })
  @ResMsg('teacherFiles.success.renamed')
  async rename(@Params('id') id: string, @Body() body: RenameTeacherFileDto) {
    return this.service.rename(id, body.name);
  }

  @Delete('/:id')
  @Can('delete:teacher-files')
  @Validate({ params: teacherFileIdParam })
  @ResMsg('teacherFiles.success.removed')
  async remove(@Params('id') id: string) {
    return this.service.remove(id);
  }
}
