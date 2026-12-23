import { TEACHER_FILE_LIMITS, compareClassNames, teacherFileExtension, type TeacherFile } from '@sms/contracts';
import { NO_FOLDER, type FolderLevel, type FolderRef } from '@/shared/folderTree';
import { groupPlannedExams, type ExamRow } from '@/features/Exams/hooks/useExamsTableColumns';
import { isExamFile } from '@/features/Exams/hooks/useExamFiles';

/** The three folders everyone has, in this order. */
export const DOCUMENT_KINDS = ['exams', 'assessments', 'other'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export type PaperRow = ExamRow & { members?: ExamRow[] };
type Entry<Kind extends DocumentKind, Content> = { id: string; kind: Kind; ownerId: string } & Content;
/** A file of someone's documents: the paper of an exam or of an assessment, or a file they keep. */
export type DocumentEntry =
  | Entry<'exams' | 'assessments', { paper: PaperRow }>
  | Entry<'other', { file: TeacherFile }>;

const teacherIdOf = (row: ExamRow) => (row.teacher as { id?: string | null } | null | undefined)?.id ?? null;

/** Everyone's documents name each teacher by their staff record, whose the kept files are too. */
export type StaffOfTeacher = ReadonlyMap<string, string>;

/** Papers latest first. A Planning exam is one paper for all its sections, in the folder of each of their teachers. */
function paperEntries(kind: 'exams' | 'assessments', rows: readonly ExamRow[], canReadPaper: boolean, staffOf: StaffOfTeacher | null): DocumentEntry[] {
  const byOwner = new Map<string, ExamRow[]>();
  for (const row of rows) {
    // In one's own documents, every paper one may see; in everyone's, an exam still waiting for its teacher is in no folder.
    const ownerId = staffOf ? staffOf.get(teacherIdOf(row) ?? '') : '';
    if (ownerId !== undefined) byOwner.set(ownerId, [...(byOwner.get(ownerId) ?? []), row]);
  }
  return [...byOwner].flatMap(([ownerId, own]) => (groupPlannedExams(own) as PaperRow[])
    .filter((paper) => isExamFile(paper, canReadPaper))
    .sort((left, right) => (right.date ?? '').localeCompare(left.date ?? ''))
    .map((paper) => ({ id: `${kind}:${paper.id}`, kind, ownerId, paper })));
}

export function documentEntries({ exams, assessments, files, canReadAssessmentPapers, staffOf }: {
  exams: readonly ExamRow[];
  assessments: readonly ExamRow[];
  files: readonly TeacherFile[];
  canReadAssessmentPapers: boolean;
  /** For whoever opens everyone's documents; null in one's own. */
  staffOf: StaffOfTeacher | null;
}): DocumentEntry[] {
  return [
    ...paperEntries('exams', exams, true, staffOf),
    ...paperEntries('assessments', assessments, canReadAssessmentPapers, staffOf),
    ...files.map((file) => ({ id: `other:${file.id}`, kind: 'other' as const, ownerId: file.staffId, file })),
  ];
}

/**
 * The folders: each person's (for whoever reads everyone's documents; anyone
 * else starts inside their own), the three kinds, then a class for papers. A
 * teacher always has a folder, another member of staff once they keep a file.
 */
export function documentLevels({ teachers, kinds }: { teachers: readonly FolderRef[] | null; kinds: readonly FolderRef[] }): FolderLevel<DocumentEntry>[] {
  return [
    ...(teachers ? [{
      of: (entry: DocumentEntry) => teachers.find(({ key }) => key === entry.ownerId)
        ?? (entry.kind === 'other' ? { key: entry.ownerId, label: entry.file.ownerName } : null),
      always: teachers,
    }] : []),
    { of: (entry) => kinds.find(({ key }) => key === entry.kind) ?? null, always: kinds },
    {
      // A kept file is in Divers itself.
      of: (entry) => {
        if (entry.kind === 'other') return undefined;
        const { class: schoolClass } = entry.paper;
        return schoolClass?.id && schoolClass.name ? { key: schoolClass.id, label: schoolClass.name } : null;
      },
      compare: compareClassNames,
    },
  ];
}

/** Which folder a path opens: whose, of what kind, and for which class. */
export function documentFolder(path: readonly string[], byOwner: boolean) {
  const [kind, classId] = byOwner ? path.slice(1) : path;
  return {
    ownerId: byOwner ? path[0] : undefined,
    kind: DOCUMENT_KINDS.find((value) => value === kind),
    classId: classId === NO_FOLDER ? undefined : classId,
  };
}

/** Why a file would be refused, known before it is sent; the server decides. */
export function fileRefusal({ name, size }: { name: string; size: number }): 'type' | 'empty' | 'tooLarge' | null {
  if (!teacherFileExtension(name)) return 'type';
  if (size === 0) return 'empty';
  return size > TEACHER_FILE_LIMITS.fileBytes ? 'tooLarge' : null;
}
