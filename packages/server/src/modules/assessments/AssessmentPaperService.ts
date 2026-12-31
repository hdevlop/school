import { examPaperStatus, examPaperStatusOn, examStatusOn, readsPapers, withExamFacts, type ExamPaper, type ExamPaperFacts, type ExamPaperRevision, type ExamPaperState, type ExamPaperVersion, type ExamStatus } from '@sms/contracts';
import { getBusinessDateOnly } from '../../shared/businessDate';
import { Err, I18n, Service, Transaction } from '../../najm';
import { env } from '../../env';
import { paperTestParts } from '../exams/ExamPaperService';
import { ExamPaperImportService } from '../exams/ExamPaperImportService';
import { nextPaperSave, paperRevisionFits } from '../exams/paperRevision';
import { PaperVersionService } from '../exams/PaperVersionService';
import { AssessmentRepository } from './AssessmentRepository';
import { AssessmentValidator } from './AssessmentValidator';

/**
 * An assessment's paper, written in the exam builder as an exam's is. It is
 * read and written through the assessment: the reader opens it as they open
 * the assessment (ownership and the selected year). One assessment is one
 * record for all its sections, so it has one paper. It sits in no Planning
 * Contrôle: a class test's session is typed on the paper.
 */
@Service()
export class AssessmentPaperService {
  @I18n('assessments.errors') private at!: (key: string) => string;

  constructor(
    private assessmentRepository: AssessmentRepository,
    private assessmentValidator: AssessmentValidator,
    private examPaperImportService: ExamPaperImportService,
    private paperVersionService: PaperVersionService,
  ) {}

  private async context(id: string) {
    const assessment = await this.assessmentValidator.ensureExists(id);
    const stored = await this.assessmentRepository.getPaper(id);
    if (!stored) Err(404, this.at('notFound'));
    const subjectNameAr = assessment.subject?.id ? await this.assessmentRepository.getSubjectNameAr(assessment.subject.id) : null;
    // What the paper prints of the assessment is the assessment's, whatever the body says.
    const facts: ExamPaperFacts = {
      title: assessment.title,
      subject: assessment.subject?.id ? { name: assessment.subject.name, nameAr: subjectNameAr } : null,
      className: assessment.class?.name ?? null,
      date: String(assessment.date),
      duration: Number(assessment.duration ?? 0),
      totalMarks: Number(assessment.totalMarks),
      control: null,
      planned: false,
    };
    return { assessment, stored, subjectNameAr, facts };
  }

  async get(id: string): Promise<ExamPaperState> {
    const { assessment, stored, subjectNameAr, facts } = await this.context(id);
    const scaled = (paper: ExamPaper | null) => (paper ? withExamFacts(paper, facts) : null);
    const today = getBusinessDateOnly();
    const status = assessment.status as ExamStatus;
    const date = String(assessment.date);
    const held = examStatusOn(status, date, today) === 'completed';
    const sections = (assessment.targetSections ?? []) as Array<{ id: string; name: string }>;

    return {
      exam: {
        id: assessment.id,
        title: assessment.title,
        date,
        duration: Number(assessment.duration ?? 0),
        totalMarks: Number(assessment.totalMarks),
        type: assessment.type,
        planned: false,
        control: null,
        controls: [],
        subject: assessment.subject?.id ? { id: assessment.subject.id, name: assessment.subject.name, nameAr: subjectNameAr } : null,
        class: assessment.class?.id ? { id: assessment.class.id, name: assessment.class.name } : null,
        teacher: assessment.teacher?.id ? { id: assessment.teacher.id, name: assessment.teacher.name } : null,
      },
      // Every section sits the one assessment: one paper, published once for all of them.
      targets: sections.length
        ? sections.map((section) => ({ id: assessment.id, section: { id: section.id, name: section.name } }))
        : [{ id: assessment.id, section: null }],
      // As the assessment is now: a subject, date or total changed since shows here.
      draft: scaled(stored.paper ?? stored.publishedPaper ?? null),
      // A held assessment's paper counts as published: staff print the draft it was written as.
      published: scaled(stored.publishedPaper ?? (held ? stored.paper ?? null : null)),
      status: examPaperStatusOn(examPaperStatus({
        hasDraft: Boolean(stored.paper),
        hasPublished: Boolean(stored.publishedPaper),
        updatedAt: stored.paperUpdatedAt ?? null,
        publishedAt: stored.paperPublishedAt ?? null,
      }), status, date, today),
      updatedAt: stored.paperUpdatedAt ?? null,
      saves: [{ id: assessment.id, updatedAt: stored.paperUpdatedAt ?? null }],
      publishedAt: stored.paperPublishedAt ?? null,
      newEditing: env.examPaper.newEditing,
      spellcheck: Boolean(env.spellcheck.url),
      paperImport: await this.examPaperImportService.available(),
    };
  }

  /**
   * The time of the save about to be made, once the record still holds what the
   * writer's page came from; else nothing is written. `held`: what it holds now,
   * read again when it was saved between its reading and its lock.
   */
  private async nextSave(id: string, stored: NonNullable<Awaited<ReturnType<AssessmentRepository['getPaper']>>>, revision: ExamPaperRevision) {
    const saves = await this.assessmentRepository.lockPaperSaves(id);
    if (!paperRevisionFits(saves, revision)) Err(409, this.at('paperConflict'));
    const now = saves[0]?.updatedAt === stored.paperUpdatedAt ? stored : await this.assessmentRepository.getPaper(id) ?? stored;
    // A page from an older build would lose what it does not know, or already shows the paper wrong.
    if (!readsPapers(revision.reads, [now.paper ?? now.publishedPaper])) Err(409, this.at('paperReload'));
    return { held: [{ ...now, id }], at: nextPaperSave(saves) };
  }

  /** Saves the draft; what was published stays what the staff print until published again. */
  @Transaction()
  async save(id: string, paper: ExamPaper, writer: string, revision: ExamPaperRevision = {}) {
    const { stored, facts } = await this.context(id);
    if (!paper.freeBlocks && (stored.paper ?? stored.publishedPaper)?.freeBlocks?.length) Err(409, this.at('paperReload'));
    const { held, at } = await this.nextSave(id, stored, revision);
    const since = await this.paperVersionService.beforeSave('assessment', held, writer, revision.before);
    await this.assessmentRepository.savePaper(id, withExamFacts(paper, facts), { at, by: writer, since });
    return this.get(id);
  }

  /** Publishes the saved draft; its parts become the assessment's questions for the class report. */
  @Transaction()
  async publish(id: string, writer: string, supportsFreeText = false, revision: ExamPaperRevision = {}) {
    const { stored, facts } = await this.context(id);
    const saved = stored.paper ?? null;
    if (!saved) Err(409, this.at('paperEmpty'));
    if (saved.freeBlocks?.length && !supportsFreeText) Err(409, this.at('paperReload'));
    const draft = withExamFacts(saved, facts);
    const { held, at } = await this.nextSave(id, stored, revision);
    await this.paperVersionService.keepPublished('assessment', held);
    await this.assessmentRepository.publishPaper(id, draft, paperTestParts(draft), { at, by: writer, since: at });
    await this.paperVersionService.keep({ owner: 'assessment', ids: [id] }, { paper: draft, savedAt: at, authorId: writer, reason: 'publish', published: true });
    return this.get(id);
  }

  /** The paper's earlier versions, the last first. */
  async versions(id: string): Promise<ExamPaperVersion[]> {
    await this.context(id);
    return this.paperVersionService.list({ owner: 'assessment', ids: [id] });
  }

  /** One of them as it was saved, with the assessment's name and marks of then: the page that restores it gives it those of now. */
  async version(id: string, versionId: string): Promise<ExamPaper> {
    await this.context(id);
    const paper = await this.paperVersionService.read({ owner: 'assessment', ids: [id] }, versionId);
    if (!paper) Err(404, this.at('paperVersionNotFound'));
    return paper;
  }

  /** Keeps the draft as its writer saved it by hand: refused once another save took its place. */
  @Transaction()
  async keepVersion(id: string, revision: ExamPaperRevision = {}): Promise<ExamPaperVersion[]> {
    const { stored } = await this.context(id);
    const { held } = await this.nextSave(id, stored, revision);
    await this.paperVersionService.keepSaved('assessment', held);
    return this.versions(id);
  }
}
