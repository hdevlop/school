import { Service } from '../../najm';
import type { ExamBankEntry, ExamBankExercise, ExamBankSelection, ExamBankSummary, ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { SubjectValidator } from '../subjects/SubjectValidator';
import { QuestionBankRepository, type BankSummaryRow } from './QuestionBankRepository';
import { QuestionBankValidator, canChangeBankQuestion, type BankActor } from './QuestionBankValidator';
import type { NewExamQuestionBankRow } from './questionBankSchema';
import type { BankFiltersDto, ChangeBankQuestionDto, SaveBankQuestionDto } from './QuestionBankDto';

/** What a save brings, under its kind. The DTO checked it as a paper checks its own content; the server's non-strict nulls only widen it. */
function content(body: SaveBankQuestionDto): Pick<NewExamQuestionBankRow, 'kind' | 'question' | 'exercise' | 'selection' | 'template'> {
  if (body.exercise) return { kind: 'exercise', exercise: body.exercise as ExamBankExercise };
  if (body.selection) return { kind: 'selection', selection: body.selection as ExamBankSelection };
  if (body.template) return { kind: 'template', template: body.template as ExamPaper };
  return { kind: 'question', question: body.question as ExamPaperQuestion };
}

/** A row as the list shows it to `actor`: theirs or a colleague's, and whether they may change it. */
function summary(row: BankSummaryRow, actor: BankActor): ExamBankSummary {
  const mine = row.authorId === actor.id;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    type: row.type ?? null,
    questionCount: Number(row.questionCount),
    withText: row.withText,
    uses: row.uses,
    language: row.language,
    subject: row.subject?.id ? row.subject : null,
    level: row.level,
    points: Number(row.points ?? 0),
    excerpt: (row.excerpt ?? '').replace(/[{}]/gu, ''),
    hasPicture: row.hasPicture,
    shared: row.shared,
    mine,
    canChange: canChangeBankQuestion(row, actor),
    author: mine ? null : row.authorName ?? null,
    updatedAt: row.updatedAt ?? '',
  };
}

@Service()
export class QuestionBankService {
  constructor(
    private repository: QuestionBankRepository,
    private validator: QuestionBankValidator,
    private subjectValidator: SubjectValidator,
  ) {}

  async list(filters: BankFiltersDto, actor: BankActor): Promise<ExamBankSummary[]> {
    const rows = await this.repository.list(actor.id, { ...filters, mine: filters.mine === 'true' });
    return rows.map((row) => summary(row, actor));
  }

  async get(id: string, actor: BankActor): Promise<ExamBankEntry> {
    const row = await this.validator.ensureVisible(id, actor);
    return {
      ...summary(row, actor),
      question: row.question ?? null, exercise: row.exercise ?? null, selection: row.selection ?? null, template: row.template ?? null,
    };
  }

  /** Put on a paper once more: what « most used » counts. */
  async countUse(id: string, actor: BankActor) {
    await this.validator.ensureVisible(id, actor);
    await this.repository.countUse(id);
    return { id };
  }

  async save(body: SaveBankQuestionDto, actor: BankActor): Promise<ExamBankEntry> {
    if (body.subjectId) await this.subjectValidator.ensureExists(body.subjectId);
    const { id } = await this.repository.create({
      authorId: actor.id,
      title: body.title,
      subjectId: body.subjectId,
      level: body.level,
      language: body.language,
      ...content(body),
      shared: body.shared,
    });
    return this.get(id, actor);
  }

  async change(id: string, body: ChangeBankQuestionDto, actor: BankActor): Promise<ExamBankEntry> {
    const row = await this.validator.ensureChangeable(id, actor);
    this.validator.ensureAuthorShares(row, actor, body.shared);
    await this.repository.update(id, {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.shared !== undefined ? { shared: body.shared } : {}),
    });
    return this.get(id, actor);
  }

  async remove(id: string, actor: BankActor) {
    await this.validator.ensureChangeable(id, actor);
    await this.repository.delete(id);
    return { id };
  }
}
