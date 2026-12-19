import { and, desc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import {
  EXAM_BANK_LIMITS,
  type ExamBankExercise, type ExamBankKind, type ExamBankSelection, type ExamBankSort, type ExamPaper, type ExamPaperLanguage, type ExamPaperQuestion, type ExamQuestionType,
} from '@sms/contracts';
import { Repository } from '../../najm';
import { DB } from '../../database/db';
import { staff, subjects } from '../../database/schema';
import { examQuestionBank, type NewExamQuestionBankRow } from './questionBankSchema';

/** A level (class name) matched without case or outer spaces, as subjects match them. */
const sameLevel = (level: string) => sql`lower(btrim(${examQuestionBank.level})) = lower(btrim(${level}))`;

/** `%` and `_` typed in a search are searched for, not wildcards. */
const containing = (words: string) => `%${words.replace(/[\\%_]/gu, (character) => `\\${character}`)}%`;

/** What was saved's questions, as one list: the question alone, the exercise's, every part's of a template; none for a selection. */
const questions = sql`coalesce(
  ${examQuestionBank.exercise}->'part'->'questions',
  case when ${examQuestionBank.question} is not null then jsonb_build_array(${examQuestionBank.question}) end,
  jsonb_path_query_array(${examQuestionBank.template}, '$.parts[*].questions[*]'),
  '[]'::jsonb)`;
/** Its free writing's blocks, as one list; none for a question, or an exercise saved without. */
const blocks = sql`coalesce(
  ${examQuestionBank.exercise}->'blocks', ${examQuestionBank.selection}->'blocks', ${examQuestionBank.template}->'freeBlocks', '[]'::jsonb)`;
/** The words of its free writing, paragraph by paragraph, then its tables' cells. */
const writtenWords = sql`(
  select word #>> '{}' as words, 1 as rank, place from jsonb_path_query(${blocks}, '$[*].paragraphs[*]') with ordinality as paragraph(word, place)
  union all
  select word #>> '{}', 2, place from jsonb_path_query(${blocks}, '$[*].rows[*][*]') with ordinality as cell(word, place))`;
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
  type: sql<ExamQuestionType | null>`${questions}->0->>'type'`,
  questionCount: sql<number>`jsonb_array_length(${questions})`,
  withText: sql<boolean>`(coalesce(jsonb_typeof(${examQuestionBank.exercise}->'text') = 'object', false)
    or coalesce(btrim(${examQuestionBank.template}->'text'->>'body') <> '' and ${examQuestionBank.template}->'text'->>'none' = 'false', false))`,
  uses: examQuestionBank.uses,
  language: examQuestionBank.language,
  level: examQuestionBank.level,
  // A question's points and a paragraph's are never the same ones: each counts once.
  points: sql<string>`((select coalesce(sum((q.value->>'points')::numeric), 0) from jsonb_array_elements(${questions}) as q(value))
    + (select coalesce(sum((mark #>> '{}')::numeric), 0) from jsonb_path_query(${blocks}, '$[*].layout[*].points') as given(mark)))`,
  excerpt: sql<string>`left(coalesce(nullif(btrim(${questions}->0->>'prompt'), ''),
    (select string_agg(written.words, E'\\n' order by written.rank, written.place) from ${writtenWords} as written where btrim(written.words) <> '')), ${EXAM_BANK_LIMITS.excerpt})`,
  hasPicture: sql<boolean>`(${anyQuestion(sql`q.value->'image' is not null or q.value->'shape' is not null`)}
    or jsonb_path_exists(${blocks}, '$[*] ? (@.kind == "image")'))`,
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
  type: ExamQuestionType | null;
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

export type BankEntryRow = BankSummaryRow & {
  question: ExamPaperQuestion | null;
  exercise: ExamBankExercise | null;
  selection: ExamBankSelection | null;
  template: ExamPaper | null;
};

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
        // A template replaces a paper, the rest goes on one: listed with them only when asked for.
        filters.kind ? eq(examQuestionBank.kind, filters.kind) : ne(examQuestionBank.kind, 'template'),
        filters.type ? anyQuestion(sql`q.value->>'type' = ${filters.type}`) : undefined,
        words ? or(
          ilike(examQuestionBank.title, containing(words)),
          sql`${examQuestionBank.exercise}->'part'->>'title' ilike ${containing(words)}`,
          anyQuestion(sql`q.value->>'prompt' ilike ${containing(words)}`),
          sql`exists (select 1 from ${writtenWords} as written where written.words ilike ${containing(words)})`,
        ) : undefined,
      ))
      .orderBy(...order)
      .limit(EXAM_BANK_LIMITS.list);
    return rows as BankSummaryRow[];
  }

  /** One saved question the user may use, with its content. */
  async getVisible(id: string, userId: string) {
    const [row] = await this.db
      .select({
        ...summarySelect,
        question: examQuestionBank.question, exercise: examQuestionBank.exercise, selection: examQuestionBank.selection, template: examQuestionBank.template,
      })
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
