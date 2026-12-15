import { Service, Err, I18n } from '../../najm';
import { SCHOOL_WIDE_ROLES } from '../../auth';
import { QuestionBankRepository } from './QuestionBankRepository';
import type { ExamQuestionBankRow } from './questionBankSchema';

export type BankActor = { id: string; role?: string | null };

/** The school's management may take a shared question away; a question kept to oneself stays its author's alone. */
export function canChangeBankQuestion(row: Pick<ExamQuestionBankRow, 'authorId' | 'shared'>, actor: BankActor) {
  return row.authorId === actor.id || (row.shared && SCHOOL_WIDE_ROLES.includes(actor.role ?? ''));
}

@Service()
export class QuestionBankValidator {
  @I18n('questionBank.errors') private t!: (key: string) => string;

  constructor(private repository: QuestionBankRepository) {}

  /** A question the actor may use: one they never saw is not found, rather than refused. */
  async ensureVisible(id: string, actor: BankActor) {
    const row = await this.repository.getVisible(id, actor.id);
    if (!row) Err(404, this.t('notFound'));
    return row!;
  }

  /** Renaming, sharing or removing: the author's, or management's for a shared question. */
  async ensureChangeable(id: string, actor: BankActor) {
    const row = await this.repository.getById(id);
    if (!row || (row.authorId !== actor.id && !row.shared)) Err(404, this.t('notFound'));
    if (!canChangeBankQuestion(row!, actor)) Err(403, this.t('authorOnly'));
    return row!;
  }

  /** Only its author shares a question or keeps it back: management may rename or remove a shared one, not hide it. */
  ensureAuthorShares(row: ExamQuestionBankRow, actor: BankActor, shared: boolean | undefined) {
    if (shared !== undefined && shared !== row.shared && row.authorId !== actor.id) Err(403, this.t('authorOnly'));
  }
}
