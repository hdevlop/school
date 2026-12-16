import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import {
  EXAM_BANK_LIMITS, type ExamBankExercise, type ExamBankKind, type ExamBankSort, type ExamPaperLanguage, type ExamPaperQuestion, type ExamQuestionType,
} from '@sms/contracts';
import { Repository } from '../../najm';
import { DB } from '../../database/db';
import { staff, subjects } from '../../database/schema';
import { examQuestionBank, type NewExamQuestionBankRow } from './questionBankSchema';

/** A level (class name) matched without case or outer spaces, as subjects match them. */
const sameLevel = (level: string) => sql`lower(btrim(${examQuestionBank.level})) = lower(btrim(${level}))`;

/** `%` and `_` typed in a search are searched for, not wildcards. */
const containing = (words: string) => `%${words.replace(/[\\%_]/gu, (character) => `\\${character}`)}%`;

/** A saved question's questions, as one list: the question alone, or the exercise's. */
const questions = sql`coalesce(${examQuestionBank.exercise}->'part'->'questions', jsonb_build_array(${examQuestionBank.question}))`;
/** True when one of them matches `condition`, written over \`q.value\`. */
const anyQuestion = (condition: SQL) => sql`exists (select 1 from jsonb_array_elements(${questions}) as q(value) where ${condition})`;

export type BankQueryFilters = {
  subjectId?: string;
  level?: string;
  language?: ExamPaperLanguage;
  type?: ExamQuestionType;
  kind?: ExamBankKind;
  q?: string;
  mine?: boolean;
  sort?: ExamBankSort;
};

/** What the list reads of a saved question: never its pictures, which only the content itself carries. */
const summarySelect = {
  id: examQuestionBank.id,
  kind: examQuestionBank.kind,
  authorId: examQuestionBank.authorId,
  title: examQuestionBank.title,
  type: sql<ExamQuestionType>`${questions}->0->>'type'`,
  questionCount: sql<number>`jsonb_array_length(${questions})`,
  withText: sql<boolean>`coalesce(jsonb_typeof(${examQuestionBank.exercise}->'text') = 'object', false)`,
  uses: examQuestionBank.uses,
  language: examQuestionBank.language,
  level: examQuestionBank.level,
  points: sql<string>`(select coalesce(sum((q.value->>'points')::numeric), 0) from jsonb_array_elements(${questions}) as q(value))`,
  excerpt: sql<string>`left(${questions}->0->>'prompt', ${EXAM_BANK_LIMITS.excerpt})`,
  hasPicture: sql<boolean>`${anyQuestion(sql`q.value->'image' is not null or q.value->'shape' is not null`)}`,
  shared: examQuestionBank.shared,
  updatedAt: examQuestionBank.updatedAt,
  subject: { id: subjects.id, name: subjects.name, nameAr: subjects.nameAr },
  authorName: staff.name,
};

export type BankSummaryRow = {
  id: string;
  kind: ExamBankKind;
  authorId: string | null;
  title: string;
  type: ExamQuestionType;
  questionCount: number | string;
  withText: boolean;
  uses: number;
  language: ExamPaperLanguage;
  level: string;
  points: string | null;
  excerpt: string | null;
  hasPicture: boolean;
  shared: boolean;
  updatedAt: string | null;
  subject: { id: string; name: string; nameAr: string | null } | null;
  authorName: string | null;
};

export type BankEntryRow = BankSummaryRow & { question: ExamPaperQuestion | null; exercise: ExamBankExercise | null };

@Repository()
export class QuestionBankRepository {
  declare db: DB;

  /**
   * Who may use a saved question: its author, and everyone once it is shared.
   * The same for every role: a question kept to oneself is no one else's,
   * the school's management included.
   */
  private visibleTo(userId: string): SQL {
    return or(eq(examQuestionBank.authorId, userId), eq(examQuestionBank.shared, true))!;
  }

  private summaries() {
    return this.db
      .select(summarySelect)
      .from(examQuestionBank)
      .leftJoin(subjects, eq(examQuestionBank.subjectId, subjects.id))
      .leftJoin(staff, eq(staff.userId, examQuestionBank.authorId));
  }

  /** The questions a user may use, newest (or most used) first, narrowed by the filters. */
  async list(userId: string, filters: BankQueryFilters): Promise<BankSummaryRow[]> {
    const words = filters.q?.trim();
    const order = filters.sort === 'used'
      ? [desc(examQuestionBank.uses), desc(examQuestionBank.updatedAt), desc(examQuestionBank.id)]
      : [desc(examQuestionBank.updatedAt), desc(examQuestionBank.id)];
    const rows = await this.summaries()
      .where(and(
        this.visibleTo(userId),
        filters.mine ? eq(examQuestionBank.authorId, userId) : undefined,
        filters.subjectId ? eq(examQuestionBank.subjectId, filters.subjectId) : undefined,
        filters.level?.trim() ? sameLevel(filters.level) : undefined,
        filters.language ? eq(examQuestionBank.language, filters.language) : undefined,
        filters.kind ? eq(examQuestionBank.kind, filters.kind) : undefined,
        filters.type ? anyQuestion(sql`q.value->>'type' = ${filters.type}`) : undefined,
        words ? or(
          ilike(examQuestionBank.title, containing(words)),
          sql`${examQuestionBank.exercise}->'part'->>'title' ilike ${containing(words)}`,
          anyQuestion(sql`q.value->>'prompt' ilike ${containing(words)}`),
        ) : undefined,
      ))
      .orderBy(...order)
      .limit(EXAM_BANK_LIMITS.list);
    return rows as BankSummaryRow[];
  }

  /** One saved question the user may use, with its content. */
  async getVisible(id: string, userId: string) {
    const [row] = await this.db
      .select({ ...summarySelect, question: examQuestionBank.question, exercise: examQuestionBank.exercise })
      .from(examQuestionBank)
      .leftJoin(subjects, eq(examQuestionBank.subjectId, subjects.id))
      .leftJoin(staff, eq(staff.userId, examQuestionBank.authorId))
      .where(and(eq(examQuestionBank.id, id), this.visibleTo(userId)));
    return row as BankEntryRow | undefined;
  }

  /** A saved question as stored, whoever may use it: for the validator's checks before a change. */
  async getById(id: string) {
    const [row] = await this.db.select().from(examQuestionBank).where(eq(examQuestionBank.id, id));
    return row;
  }

  async create(values: NewExamQuestionBankRow) {
    const [row] = await this.db.insert(examQuestionBank).values(values).returning({ id: examQuestionBank.id });
    return row;
  }

  async update(id: string, values: Partial<Pick<NewExamQuestionBankRow, 'title' | 'shared'>>) {
    await this.db.update(examQuestionBank).set(values).where(eq(examQuestionBank.id, id));
  }

  /** One more paper it was put on. Its date stays: the list's newest are the newest saved or changed. */
  async countUse(id: string) {
    await this.db.update(examQuestionBank)
      .set({ uses: sql`${examQuestionBank.uses} + 1`, updatedAt: sql`${examQuestionBank.updatedAt}` })
      .where(eq(examQuestionBank.id, id));
  }

  async delete(id: string) {
    await this.db.delete(examQuestionBank).where(eq(examQuestionBank.id, id));
  }
}
