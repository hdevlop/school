/**
 * The files a teacher, or another member of staff, keeps in their « Divers »
 * folder: lessons, worksheets, photos, and the lessons written in the app.
 * They belong to the person, not to a school year.
 */

const MB = 1024 * 1024;

export const TEACHER_FILE_LIMITS = {
  name: 150,
  /** One file, as sent and as stored. */
  fileBytes: 10 * MB,
  /** A lesson written in the app, its pictures included. */
  lessonBytes: 10 * MB,
  /** Everything one person keeps. */
  ownerBytes: 500 * MB,
} as const;

export const TEACHER_FILE_ICON_VALUES = ['word', 'pdf', 'sheet', 'slides', 'image'] as const;
export type TeacherFileIcon = (typeof TEACHER_FILE_ICON_VALUES)[number];

/** What may be kept, by extension. The server checks the bytes too. */
export const TEACHER_FILE_TYPES = {
  pdf: { mimeType: 'application/pdf', icon: 'pdf' },
  doc: { mimeType: 'application/msword', icon: 'word' },
  docx: { mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', icon: 'word' },
  odt: { mimeType: 'application/vnd.oasis.opendocument.text', icon: 'word' },
  xls: { mimeType: 'application/vnd.ms-excel', icon: 'sheet' },
  xlsx: { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', icon: 'sheet' },
  ods: { mimeType: 'application/vnd.oasis.opendocument.spreadsheet', icon: 'sheet' },
  ppt: { mimeType: 'application/vnd.ms-powerpoint', icon: 'slides' },
  pptx: { mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', icon: 'slides' },
  jpg: { mimeType: 'image/jpeg', icon: 'image' },
  jpeg: { mimeType: 'image/jpeg', icon: 'image' },
  png: { mimeType: 'image/png', icon: 'image' },
  webp: { mimeType: 'image/webp', icon: 'image' },
} as const satisfies Record<string, { mimeType: string; icon: TeacherFileIcon }>;
export type UploadedFileExtension = keyof typeof TEACHER_FILE_TYPES;
/** A lesson written in the app: a document of the editor, kept in the database and never uploaded. */
export const LESSON_EXTENSION = 'lesson';
export type TeacherFileExtension = UploadedFileExtension | typeof LESSON_EXTENSION;

/** What the file input offers. */
export const TEACHER_FILE_ACCEPT = Object.keys(TEACHER_FILE_TYPES).map((extension) => `.${extension}`).join(',');

/** The extension of a file that may be kept, by its name; null for any other. */
export function teacherFileExtension(name: string): UploadedFileExtension | null {
  const extension = /\.([a-z0-9]+)$/iu.exec(name.trim())?.[1].toLowerCase() ?? '';
  return Object.hasOwn(TEACHER_FILE_TYPES, extension) ? extension as UploadedFileExtension : null;
}

/** A browser shows these itself; the others are downloaded. */
export const opensInBrowser = (extension: UploadedFileExtension) =>
  TEACHER_FILE_TYPES[extension].icon === 'pdf' || TEACHER_FILE_TYPES[extension].icon === 'image';

/**
 * The name a file is kept under, without its extension: what no file system
 * accepts is left out, and what is too long is cut. Empty when nothing is left.
 */
export function teacherFileName(name: string): string {
  const extension = teacherFileExtension(name);
  const base = extension ? name.trim().slice(0, -(extension.length + 1)) : name;
  return base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, TEACHER_FILE_LIMITS.name).trim();
}

export interface TeacherFile {
  id: string;
  /** Whose it is: the member of staff, a teacher or another. */
  staffId: string;
  ownerName: string;
  /** Without its extension. */
  name: string;
  extension: TeacherFileExtension;
  size: number;
  /** How many times a lesson was saved: a save names the one it was written over. */
  revision: number;
  createdAt: string | null;
}

/** A lesson with its document, as the editor reads it (`openDocument`). */
export interface TeacherLesson extends TeacherFile {
  content: unknown;
}

/** An uploaded file: anything but a lesson. */
export type UploadedTeacherFile = TeacherFile & { extension: UploadedFileExtension };
export const isUploadedFile = (file: TeacherFile): file is UploadedTeacherFile => file.extension !== LESSON_EXTENSION;
