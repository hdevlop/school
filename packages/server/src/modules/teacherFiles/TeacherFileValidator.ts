import { openDocument } from 'najm-editor';
import { LESSON_EXTENSION, TEACHER_FILE_LIMITS as limits, isUploadedFile, teacherFileExtension, teacherFileName, type TeacherFile, type UploadedFileExtension } from '@sms/contracts';
import { Err, I18n, Service } from '../../najm';
import { ADMINISTRATOR_ROLES } from '../../auth';
import { TeacherFileRepository } from './TeacherFileRepository';

export type TeacherFileActor = { id: string; role?: string | null };

const startsWith = (...bytes: number[]) => (file: Uint8Array) => bytes.every((byte, index) => file[index] === byte);
const isZip = startsWith(0x50, 0x4b, 0x03, 0x04);
const isOle = startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
// Office protects a new-format file with a password by wrapping it in the old container.
const isNewOffice = (file: Uint8Array) => isZip(file) || isOle(file);
const isJpeg = startsWith(0xff, 0xd8, 0xff);

/** How each kind of file begins: a renamed program is none of them. */
const BEGINS: Record<UploadedFileExtension, (file: Uint8Array) => boolean> = {
  pdf: startsWith(0x25, 0x50, 0x44, 0x46, 0x2d),
  doc: isOle, xls: isOle, ppt: isOle,
  docx: isNewOffice, xlsx: isNewOffice, pptx: isNewOffice,
  odt: isZip, ods: isZip,
  jpg: isJpeg, jpeg: isJpeg,
  png: startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  webp: (file) => startsWith(0x52, 0x49, 0x46, 0x46)(file) && startsWith(0x57, 0x45, 0x42, 0x50)(file.subarray(8)),
};

@Service()
export class TeacherFileValidator {
  @I18n('teacherFiles.errors') private t!: (key: string, params?: Record<string, unknown>) => string;

  constructor(private repository: TeacherFileRepository) {}

  /** Another person's file is not found, rather than refused. */
  async ensureExists(id: string) {
    const row = await this.repository.getById(id);
    if (!row) Err(404, this.t('notFound'));
    return row!;
  }

  /**
   * Whose folder a file goes in. The principal and the administrator name the
   * person; anyone else has their own alone, whatever they name.
   */
  async ensureOwner(actor: TeacherFileActor, staffId: string | undefined) {
    if (!ADMINISTRATOR_ROLES.includes(actor.role ?? '')) {
      const own = await this.repository.staffOfUser(actor.id);
      if (!own || (staffId && staffId !== own)) Err(403, this.t('ownFolderOnly'));
      return own!;
    }
    if (!staffId || !(await this.repository.staffExists(staffId))) Err(404, this.t('teacherNotFound'));
    return staffId!;
  }

  /** An uploaded file: a lesson has no bytes of its own. */
  ensureUploaded(file: TeacherFile) {
    if (!isUploadedFile(file)) return Err(404, this.t('notFound'));
    return file;
  }

  ensureLesson(file: TeacherFile) {
    if (file.extension !== LESSON_EXTENSION) Err(404, this.t('notFound'));
    return file;
  }

  /** A document the editor can open again, with nothing in it that it does not know. Its size in bytes. */
  ensureContent(content: unknown) {
    const text = JSON.stringify(content);
    const size = Buffer.byteLength(text);
    if (size > limits.lessonBytes) Err(413, this.t('tooLarge', { max: limits.lessonBytes / 1024 / 1024 }));
    const opened = openDocument(content);
    // A database text holds no NUL.
    if (opened.status !== 'ready' || opened.locked.length || text.includes('\\u0000')) Err(400, this.t('lesson'));
    return size;
  }

  ensureSaved<T>(saved: T | undefined): T {
    if (!saved) Err(409, this.t('lessonChanged'));
    return saved!;
  }

  ensureOneFile(files: File[]) {
    if (files.length !== 1) Err(400, this.t('noFile'));
    return files[0];
  }

  /** Checked before the bytes are read. */
  ensureSize(size: number) {
    if (size === 0) Err(400, this.t('empty'));
    if (size > limits.fileBytes) Err(413, this.t('tooLarge', { max: limits.fileBytes / 1024 / 1024 }));
  }

  ensureType(name: string, bytes: Uint8Array): UploadedFileExtension {
    const extension = teacherFileExtension(name);
    if (!extension || !BEGINS[extension](bytes)) Err(415, this.t('type'));
    return extension!;
  }

  ensureName(name: string) {
    const kept = teacherFileName(name);
    if (!kept) Err(400, this.t('name'));
    return kept;
  }

  async ensureRoom(staffId: string, size: number) {
    if ((await this.repository.bytesOf(staffId)) + size > limits.ownerBytes) {
      Err(413, this.t('full', { max: limits.ownerBytes / 1024 / 1024 }));
    }
  }

  ensureStored<T>(bytes: T | null | undefined): T {
    if (!bytes) Err(404, this.t('notFound'));
    return bytes!;
  }
}
