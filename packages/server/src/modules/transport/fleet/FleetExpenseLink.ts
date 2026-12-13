import { matchPermission } from 'najm-auth/client';
import { Err, I18n, Service } from '../../../najm';
import { SCHOOL_WIDE_ROLES } from '../../../auth';
import { ExpenseService } from '../../financial/expenses/ExpenseService';
import { ExpenseRepository } from '../../financial/expenses/ExpenseRepository';

/** Who records a visit or a fill-up: their role and grants decide the expense part. */
export type FleetActor = { id: string; role?: string | null; permissions?: string[] };

export type FleetExpenseInput = {
  title: string;
  amount: number;
  expenseDate: string;
  vendor: string | null;
  // Expense invoice numbers are unique school-wide; a voucher or invoice
  // number travels in the notes so it cannot collide with another bill.
  notes?: string | null;
};

/**
 * The pending expense a garage visit or a fill-up may create, so the bills
 * reach the accounts without being typed twice. The expense keeps its own
 * rules: only a school-wide role that may write expenses creates, changes or
 * removes it, and a paid one is never changed from here.
 */
@Service()
export class FleetExpenseLink {
  @I18n('fleet.errors') private t!: (key: string) => string;

  constructor(
    private expenseService: ExpenseService,
    private expenseRepository: ExpenseRepository,
  ) {}

  private may(actor: FleetActor | undefined, permission: string) {
    return !!actor?.role && SCHOOL_WIDE_ROLES.includes(actor.role) && matchPermission(actor.permissions ?? [], permission);
  }

  /**
   * Whether a new visit or fill-up goes to the expenses when its request does
   * not say: it does, for whoever may write expenses, once it has a price.
   */
  addsByDefault(actor: FleetActor | undefined, amount: number | string | null | undefined) {
    return Number(amount ?? 0) > 0 && this.may(actor, 'create:expenses');
  }

  async create(input: FleetExpenseInput, actor: FleetActor | undefined): Promise<string> {
    if (!this.may(actor, 'create:expenses')) Err(403, this.t('expenseNotAllowed'));
    const created = await this.expenseService.create({
      category: 'transport',
      title: input.title.slice(0, 200),
      amount: input.amount,
      expenseDate: input.expenseDate,
      vendor: input.vendor,
      notes: input.notes ?? null,
    }, actor!.id);
    return created.id;
  }

  /** Carries a changed amount, day or vendor over to the expense. */
  async sync(expenseId: string, input: FleetExpenseInput, actor: FleetActor | undefined) {
    const expense = await this.expenseRepository.getById(expenseId);
    if (!expense) return;
    if (expense.status === 'paid') Err(409, this.t('expenseLocked'));
    if (!this.may(actor, 'update:expenses')) Err(403, this.t('expenseNotAllowed'));
    await this.expenseService.update(expenseId, {
      amount: input.amount,
      expenseDate: input.expenseDate,
      vendor: input.vendor,
    }, actor!.id);
  }

  /**
   * Removes the expense. `required`: the user asked for it (unticked the
   * box), so a paid expense or a missing grant is refused. Otherwise (the
   * visit itself is deleted) the expense is kept when it cannot go: it is a
   * bill the accounts may already rely on.
   */
  async release(expenseId: string, actor: FleetActor | undefined, required: boolean) {
    const expense = await this.expenseRepository.getById(expenseId);
    if (!expense) return;
    if (expense.status === 'paid') {
      if (required) Err(409, this.t('expenseLocked'));
      return;
    }
    if (!this.may(actor, 'delete:expenses')) {
      if (required) Err(403, this.t('expenseNotAllowed'));
      return;
    }
    await this.expenseService.delete(expenseId, actor!.id);
  }
}
