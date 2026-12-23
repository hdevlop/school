import { nanoid } from 'nanoid';
import { StorageService } from 'najm-storage';
import { LESSON_EXTENSION, TEACHER_FILE_TYPES, isUploadedFile, type TeacherFile, type TeacherLesson, type UploadedFileExtension } from '@sms/contracts';
import { Inject, LoggerService, Service } from '../../najm';
import type { CreateLessonDto, SaveLessonDto } from './TeacherFileDto';
import { TeacherFileRepository } from './TeacherFileRepository';
import { TeacherFileValidator, type TeacherFileActor } from './TeacherFileValidator';

/** Private: the generic storage route refuses it (PrivateStorageGuard). */
export const TEACHER_FILES_NAMESPACE = 'teacher-files';
const storedPath = (file: { id: string; extension: UploadedFileExtension }) => `${file.id}.${file.extension}`;
const STORED_NAME = /^([A-Za-z0-9_-]{12})\.[a-z]+$/u;

const HOUR = 60 * 60 * 1000;

/** The files each member of staff keeps: read, added, renamed and removed through their row, which knows whose they are. */
@Service()
export class TeacherFileService {
  @Inject(LoggerService) private log!: LoggerService;
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private repository: TeacherFileRepository,
    private validator: TeacherFileValidator,
    private storage: StorageService,
  ) {}

  async onInit() {
    await this.sweep();
    this.timer = setInterval(() => { void this.sweep(); }, HOUR);
    this.timer.unref();
  }

  onDestroy() { clearInterval(this.timer); }

  async list(): Promise<TeacherFile[]> {
    return this.repository.list();
  }

  async add(files: File[], staffId: string | undefined, actor: TeacherFileActor): Promise<TeacherFile> {
    const owner = await this.validator.ensureOwner(actor, staffId);
    const upload = this.validator.ensureOneFile(files);
    this.validator.ensureSize(upload.size);
    const bytes = new Uint8Array(await upload.arrayBuffer());
    const extension = this.validator.ensureType(upload.name, bytes);
    const name = this.validator.ensureName(upload.name);
    await this.validator.ensureRoom(owner, bytes.length);

    const id = nanoid(12);
    // The file first: a row never names one that is not there. One left without its row goes with the sweep.
    await this.storage.save(TEACHER_FILES_NAMESPACE, storedPath({ id, extension }), Buffer.from(bytes), TEACHER_FILE_TYPES[extension].mimeType);
    return this.repository.create({ id, staffId: owner, name, extension, size: bytes.length });
  }

  /** A lesson written in the app: a new one, or a Word file opened in the editor as a copy. */
  async createLesson(lesson: CreateLessonDto, actor: TeacherFileActor): Promise<TeacherFile> {
    const owner = await this.validator.ensureOwner(actor, lesson.staffId);
    const name = this.validator.ensureName(lesson.name);
    const size = this.validator.ensureContent(lesson.content);
    await this.validator.ensureRoom(owner, size);
    return this.repository.create({ staffId: owner, name, extension: LESSON_EXTENSION, size, content: lesson.content });
  }

  async readLesson(id: string): Promise<TeacherLesson> {
    const file = this.validator.ensureLesson(await this.validator.ensureExists(id));
    return { ...file, content: await this.repository.contentOf(id) };
  }

  async saveLesson(id: string, { content, revision }: SaveLessonDto): Promise<TeacherFile> {
    const file = this.validator.ensureLesson(await this.validator.ensureExists(id));
    const size = this.validator.ensureContent(content);
    await this.validator.ensureRoom(file.staffId, size - file.size);
    return this.validator.ensureSaved(await this.repository.saveLesson(id, revision, content, size));
  }

  async read(id: string) {
    const file = this.validator.ensureUploaded(await this.validator.ensureExists(id));
    const bytes = this.validator.ensureStored(await this.storage.get(TEACHER_FILES_NAMESPACE, storedPath(file)));
    return { file, bytes };
  }

  async rename(id: string, name: string): Promise<TeacherFile> {
    await this.validator.ensureExists(id);
    return this.repository.rename(id, this.validator.ensureName(name));
  }

  async remove(id: string) {
    const file = await this.validator.ensureExists(id);
    await this.repository.delete(id);
    if (!isUploadedFile(file)) return { id };
    // The row is gone, so the file is no one's: the sweep takes it if this fails.
    await this.storage.delete(TEACHER_FILES_NAMESPACE, storedPath(file)).catch((error) => {
      this.log.error('Teacher file removal failed; the next sweep will retry', error);
    });
    return { id };
  }

  /** Deletes the stored files with no row: a deleted teacher's, or an upload cut short. */
  async cleanup(now = new Date()) {
    // The hour protects an upload whose row is not written yet.
    const stored = (await this.storage.list(TEACHER_FILES_NAMESPACE)).flatMap((file) => {
      const id = STORED_NAME.exec(file.filePath)?.[1];
      return id && Date.parse(file.updatedAt) <= now.getTime() - HOUR ? [{ id, path: file.filePath }] : [];
    });
    const kept = await this.repository.existingAmong(stored.map(({ id }) => id));
    for (const { id, path } of stored) if (!kept.has(id)) await this.storage.delete(TEACHER_FILES_NAMESPACE, path);
  }

  private async sweep() {
    try { await this.cleanup(); }
    catch (error) { this.log.error('Teacher files cleanup failed; the next sweep will retry', error); }
  }
}
