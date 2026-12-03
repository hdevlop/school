import { describe, expect, it } from 'bun:test';
import { displayInstallmentStatus, hasReachedDueDate, isInstallmentDue } from '@/features/Financial/Installment/config/installmentStatus';
import { isInstallmentPayable, usePaymentStore } from '@/features/Financial/Payment/store/paymentStore';

const today = '2026-10-22';
const installment = (id: string, dueDate: string, status = 'pending') => ({
  id, feeId: 'tuition', number: 1, amount: 1000, paidAmount: 0, dueDate, status,
});

describe('installments due for payment', () => {
  it('selects pending installments more than the 10 grace days past due, keeping the rest for pay ahead', () => {
    const late = installment('late', '2026-10-11');
    const dueToday = installment('today', today);
    const future = installment('future', '2026-11-22');
    const due = [late, dueToday, future].filter((row) => isInstallmentDue(row, today) && isInstallmentPayable(row));
    expect(due.map((row) => row.id)).toEqual(['late']);
    usePaymentStore.getState().reset();
    try {
      usePaymentStore.getState().toggleAllFeeInstallments('tuition', [{ id: 'tuition', name: 'Tuition', installments: due }]);
      expect(Object.keys(usePaymentStore.getState().selectedInstallments)).toEqual(['late']);
      usePaymentStore.getState().clearAllSelections();
      usePaymentStore.getState().toggleInstallment(dueToday);
      expect(Object.keys(usePaymentStore.getState().selectedInstallments)).toEqual(['today']);
      expect(isInstallmentPayable(future)).toBe(true);
    } finally {
      usePaymentStore.getState().reset();
    }
  });

  it('owes an installment from the eleventh day after its due date, by the business day', () => {
    expect(isInstallmentDue(installment('day 11', '2026-10-11T00:00:00.000Z'), today)).toBe(true);
    expect(isInstallmentDue(installment('day 10', '2026-10-12'), today)).toBe(false);
    expect(isInstallmentDue(installment('today', today), today)).toBe(false);
  });

  it('shows in the payment dialog, unselected, once its due date has come', () => {
    expect(hasReachedDueDate(installment('today', '2026-10-22T00:00:00.000Z'), today)).toBe(true);
    expect(hasReachedDueDate(installment('tomorrow', '2026-10-23'), today)).toBe(false);
  });

  it('keeps paid, cancelled, and fully reserved installments out of selection', () => {
    for (const status of ['paid', 'cancelled']) {
      expect(isInstallmentDue(installment(status, today, status), today)).toBe(false);
    }
    expect(isInstallmentPayable({ ...installment('reserved', today), reservedAmount: 1000 })).toBe(false);
    expect(isInstallmentDue(installment('partial', '2026-10-01', 'partiallyPaid'), today)).toBe(true);
  });

  it('shows due dates consistently across payment and installment views', () => {
    // Within the 10 grace days it is still to come; afterwards it is late, even
    // when the stored status was not recalculated since.
    expect(displayInstallmentStatus('pending', today, today)).toBe('upcoming');
    expect(displayInstallmentStatus('pending', '2026-10-01', today)).toBe('overdue');
    expect(displayInstallmentStatus('pending', '2026-11-22', today)).toBe('upcoming');
    expect(displayInstallmentStatus('overdue', '2026-10-01', today)).toBe('overdue');
    expect(displayInstallmentStatus('overdue', '2026-10-15', today)).toBe('upcoming');
    expect(displayInstallmentStatus('paid', today, today)).toBe('paid');
    expect(displayInstallmentStatus('cancelled', today, today)).toBe('cancelled');
  });
});
