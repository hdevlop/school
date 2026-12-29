import { examControlChoices, examControlOf, examDaysOf, examPaperStatus, examPaperStatusOn, examStatusOn, TEST_PART_LIMITS, withExamFacts, yearExamControls, type ExamPaper, type ExamPaperFacts, type ExamPaperRevision, type ExamPaperState, type TestPart, type ExamStatus } from '@sms/contracts';
import { getBusinessDateOnly } from '../../shared/businessDate';
import { Err, I18n, Service, Transaction } from '../../najm';
import { env } from '../../env';
import { ExamRepository } from './ExamRepository';
import { ExamValidator } from './ExamValidator';
import { ExamPaperImportService } from './ExamPaperImportService';
import { nextPaperSave, paperRevisionFits } from './paperRevision';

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
    private examPaperImportService: ExamPaperImportService,
  ) {}

  private async context(id: string) {
    const exam = await this.examValidator.ensureExists(id);
    const targets = await this.examRepository.getPaperTargets(exam.id, exam.planningEntryId ?? null);
    // The opened exam's paper, else another section's: a paper begun for CE6 B opens for CE6 A.
    const source = targets.find((row) => row.id === exam.id && (row.paper || row.publishedPaper))
      ?? targets.find((row) => row.paper || row.publishedPaper)
      ?? targets.find((row) => row.id === exam.id);
    const subjectNameAr = exam.subject?.id ? await this.examRepository.getSubjectNameAr(exam.subject.id) : null;
    // A Planning test's Contrôle is Planning's: its paper prints it, whatever the body says.
    const { stored, plans, planned } = await this.examRepository.getControlInputs();
    const yearControls = yearExamControls(stored, plans);
    const placed = { classId: exam.class?.id ?? null, subjectId: exam.subject?.id ?? null, date: String(exam.date) };
    const days = examDaysOf(planned);
    const control = examControlOf(yearControls, placed, days);
    const controls = examControlChoices(yearControls, placed, days);
    // What the paper prints of the exam is the exam's, whatever the body says.
    const facts: ExamPaperFacts = {
      title: exam.title,
      subject: exam.subject?.id ? { name: exam.subject.name, nameAr: subjectNameAr } : null,
      className: exam.class?.name ?? null,
      date: exam.date,
      duration: Number(exam.duration),
      totalMarks: Number(exam.totalMarks),
      control,
      planned: Boolean(exam.planningEntryId),
    };
    return { exam, targets, source, subjectNameAr, facts, controls };
  }

  async get(id: string): Promise<ExamPaperState> {
    const { exam, targets, source, subjectNameAr, facts, controls } = await this.context(id);
    const sectionIds = [...new Set(targets.flatMap((row) => row.sectionIds?.length ? row.sectionIds : row.section?.id ? [row.section.id] : []))];
    const names = new Map((await this.examRepository.getSectionNames(sectionIds)).map((row) => [row.id, row.name]));
    const scaled = (paper: ExamPaper | null) => (paper ? withExamFacts(paper, facts) : null);
    const today = getBusinessDateOnly();
    const held = examStatusOn(exam.status as ExamStatus, exam.date, today) === 'completed';

    return {
      exam: {
        id: exam.id,
        title: exam.title,
        date: exam.date,
        duration: exam.duration,
        totalMarks: Number(exam.totalMarks),
        type: exam.type,
        planned: Boolean(exam.planningEntryId),
        control: facts.control,
        controls,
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
      // As the exam is now: a subject, date or total changed on the exam since shows here.
      draft: scaled(source?.paper ?? source?.publishedPaper ?? null),
      // A held exam's paper counts as published: staff print the draft it was written as.
      published: scaled(source?.publishedPaper ?? (held ? source?.paper ?? null : null)),
      status: examPaperStatusOn(examPaperStatus({
        hasDraft: Boolean(source?.paper),
        hasPublished: Boolean(source?.publishedPaper),
        updatedAt: source?.paperUpdatedAt ?? null,
        publishedAt: source?.paperPublishedAt ?? null,
      }), exam.status as ExamStatus, exam.date, today),
      updatedAt: source?.paperUpdatedAt ?? null,
      saves: targets.map((row) => ({ id: row.id, updatedAt: row.paperUpdatedAt ?? null })),
      publishedAt: source?.paperPublishedAt ?? null,
      spellcheck: Boolean(env.spellcheck.url),
      paperImport: await this.examPaperImportService.available(),
    };
  }

  /** The time of the save about to be made, once every section still holds what the writer's page came from; else nothing is written. */
  private async nextSave(ids: string[], revision: ExamPaperRevision) {
    const saves = await this.examRepository.lockPaperSaves(ids);
    if (!paperRevisionFits(saves, revision)) Err(409, this.et('paperConflict'));
    return nextPaperSave(saves);
  }

  /** Saves the draft; what was published stays what the staff print until published again. */
  @Transaction()
  async save(id: string, paper: ExamPaper, revision: ExamPaperRevision = {}) {
    const { targets, facts } = await this.context(id);
    if (!paper.freeBlocks && targets.some((row) => (row.paper ?? row.publishedPaper)?.freeBlocks?.length)) Err(409, this.et('paperReload'));
    const ids = targets.map((row) => row.id);
    await this.examRepository.savePaper(ids, withExamFacts(paper, facts), await this.nextSave(ids, revision));
    return this.get(id);
  }

  /**
   * Takes the paper away, its draft and what was published, from every
   * section's exam it is written for. The exams stay as they are: their date,
   * their marks, and the questions the class report counts.
   */
  async delete(id: string) {
    const exam = await this.examValidator.ensureExists(id);
    const targets = await this.examRepository.getPaperTargets(exam.id, exam.planningEntryId ?? null);
    const ids = targets.map((row) => row.id);
    await this.examRepository.deletePaper(ids);
    return { ids };
  }

  /** Publishes the saved draft for every section's exam it is written for. */
  @Transaction()
  async publish(id: string, supportsFreeText = false, revision: ExamPaperRevision = {}) {
    const { targets, source, facts } = await this.context(id);
    const saved = source?.paper ?? null;
    if (!saved) Err(409, this.et('paperEmpty'));
    if (saved.freeBlocks?.length && !supportsFreeText) Err(409, this.et('paperReload'));
    const draft = withExamFacts(saved, facts);
    const ids = targets.map((row) => row.id);
    await this.examRepository.publishPaper(ids, draft, paperTestParts(draft), await this.nextSave(ids, revision));
    return this.get(id);
  }
}
