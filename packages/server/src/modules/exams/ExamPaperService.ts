import { examPaperStatus, TEST_PART_LIMITS, withExamScale, type ExamPaper, type ExamPaperState, type TestPart } from '@sms/contracts';
import { Err, I18n, Service } from '../../najm';
import { ExamRepository } from './ExamRepository';
import { ExamValidator } from './ExamValidator';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

/**
 * The paper's parts, as the exam's questions the class report counts after a
 * Contrôle. Each keeps the part's id, so a count entered stays on its part
 * when the paper is published again.
 */
export function paperTestParts(paper: ExamPaper): TestPart[] | undefined {
  const parts = paper.parts
    .filter((part) => part.questions.length > 0 || part.title.trim())
    .slice(0, TEST_PART_LIMITS.parts)
    .map((part, index) => ({
      id: part.id.slice(0, TEST_PART_LIMITS.id),
      label: (part.title.trim() || ROMAN[index] || String(index + 1)).slice(0, TEST_PART_LIMITS.label),
    }));
  return parts.length ? parts : undefined;
}

/**
 * The exam builder's paper. It is read and written through the exam: the
 * reader opens it as they open the exam (ownership and the selected year),
 * and one save writes every section's exam of the same Planning entry the
 * reader may open, so a paper prepared for CE6 A and B is one paper.
 */
@Service()
export class ExamPaperService {
  @I18n('exams.errors') private et!: (key: string) => string;

  constructor(
    private examRepository: ExamRepository,
    private examValidator: ExamValidator,
  ) {}

  private async context(id: string) {
    const exam = await this.examValidator.ensureExists(id);
    const targets = await this.examRepository.getPaperTargets(exam.id, exam.planningEntryId ?? null);
    // The opened exam's paper, else another section's: a paper begun for CE6 B opens for CE6 A.
    const source = targets.find((row) => row.id === exam.id && (row.paper || row.publishedPaper))
      ?? targets.find((row) => row.paper || row.publishedPaper)
      ?? targets.find((row) => row.id === exam.id);
    return { exam, targets, source };
  }

  async get(id: string): Promise<ExamPaperState> {
    const { exam, targets, source } = await this.context(id);
    const sectionIds = [...new Set(targets.flatMap((row) => row.sectionIds?.length ? row.sectionIds : row.section?.id ? [row.section.id] : []))];
    const names = new Map((await this.examRepository.getSectionNames(sectionIds)).map((row) => [row.id, row.name]));
    const subjectNameAr = exam.subject?.id ? await this.examRepository.getSubjectNameAr(exam.subject.id) : null;
    const scaled = (paper: ExamPaper | null) => (paper ? withExamScale(paper, Number(exam.totalMarks)) : null);

    return {
      exam: {
        id: exam.id,
        title: exam.title,
        date: exam.date,
        duration: exam.duration,
        totalMarks: Number(exam.totalMarks),
        type: exam.type,
        subject: exam.subject?.id ? { id: exam.subject.id, name: exam.subject.name, nameAr: subjectNameAr } : null,
        class: exam.class?.id ? { id: exam.class.id, name: exam.class.name } : null,
        teacher: exam.teacher?.id ? { id: exam.teacher.id, name: exam.teacher.name } : null,
      },
      targets: sectionIds.length
        ? sectionIds.map((sectionId) => ({
          id: targets.find((row) => (row.sectionIds ?? []).includes(sectionId) || row.section?.id === sectionId)?.id ?? exam.id,
          section: { id: sectionId, name: names.get(sectionId) ?? '' },
        })).sort((a, b) => a.section.name.localeCompare(b.section.name))
        : targets.map((row) => ({ id: row.id, section: null })),
      // On the exam's scale, as it is now: a total changed on the exam since shows here.
      draft: scaled(source?.paper ?? source?.publishedPaper ?? null),
      published: scaled(source?.publishedPaper ?? null),
      status: examPaperStatus({
        hasDraft: Boolean(source?.paper),
        hasPublished: Boolean(source?.publishedPaper),
        updatedAt: source?.paperUpdatedAt ?? null,
        publishedAt: source?.paperPublishedAt ?? null,
      }),
      updatedAt: source?.paperUpdatedAt ?? null,
      publishedAt: source?.paperPublishedAt ?? null,
    };
  }

  /** Saves the draft; what was published stays what the staff print until published again. */
  async save(id: string, paper: ExamPaper) {
    const { exam, targets } = await this.context(id);
    // The mark's scale is the exam's, whatever the body says.
    await this.examRepository.savePaper(targets.map((row) => row.id), withExamScale(paper, Number(exam.totalMarks)), new Date().toISOString());
    return this.get(id);
  }

  /** Publishes the saved draft for every section's exam it is written for. */
  async publish(id: string) {
    const { exam, targets, source } = await this.context(id);
    const saved = source?.paper ?? null;
    if (!saved) Err(409, this.et('paperEmpty'));
    const draft = withExamScale(saved, Number(exam.totalMarks));
    await this.examRepository.publishPaper(targets.map((row) => row.id), draft, paperTestParts(draft), new Date().toISOString());
    return this.get(id);
  }
}
