import { Service } from '../../najm';
import type { ExamBankEntry, ExamBankSummary, ExamPaperQuestion } from '@sms/contracts';
import { SubjectValidator } from '../subjects/SubjectValidator';
import { QuestionBankRepository, type BankSummaryRow } from './QuestionBankRepository';
import { QuestionBankValidator, canChangeBankQuestion, type BankActor } from './QuestionBankValidator';
import type { BankFiltersDto, ChangeBankQuestionDto, SaveBankQuestionDto } from './QuestionBankDto';

/** A row as the list shows it to `actor`: theirs or a colleague's, and whether they may change it. */
function summary(row: BankSummaryRow, actor: BankActor): ExamBankSummary {
  const mine = row.authorId === actor.id;
  return {
    id: row.id,
    title: row.title,
    type: row.type,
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
    return { ...summary(row, actor), question: row.question };
  }

  async save(body: SaveBankQuestionDto, actor: BankActor): Promise<ExamBankEntry> {
    if (body.subjectId) await this.subjectValidator.ensureExists(body.subjectId);
    const { id } = await this.repository.create({
      authorId: actor.id,
      title: body.title,
      subjectId: body.subjectId,
      level: body.level,
      language: body.language,
      // The DTO checked it as a paper checks its questions; the server's non-strict nulls only widen it.
      question: body.question as ExamPaperQuestion,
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
