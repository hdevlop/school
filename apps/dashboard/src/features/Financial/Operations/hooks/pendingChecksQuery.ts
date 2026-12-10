import { getPendingChecksApi } from '@/services/paymentApi';

/** The checks waiting for a step: the operations page's list, and what the page warm-up reads. */
export const pendingChecksQuery = { queryKey: ['payments', 'pending-checks'], queryFn: getPendingChecksApi };
