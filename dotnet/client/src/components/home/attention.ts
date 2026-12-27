import type { DashboardData, LowStockPackage, PendingPayments } from '../../api';

export interface AttentionState {
  unpaid: PendingPayments | null;
  low: LowStockPackage[] | null;
  empty: boolean;
  clear: boolean;
  warning: string;
}

// The header and the detailed inbox must agree. A missing queue has no known count.
export function attentionFor(data: DashboardData, stale: boolean): AttentionState {
  const payments = data.pendingPayments;
  const unpaid = Number.isSafeInteger(payments?.count) && payments.count >= 0 ? payments : null;
  const packages = data.lowStockPackages;
  const low = Array.isArray(packages) && packages.every((item) =>
    typeof item?.packageName === 'string' && Number.isSafeInteger(item.availableSlots)
  ) ? packages : null;

  let warning = '';
  if (stale) warning = 'Counts may be outdated';
  else if (!unpaid && !low) warning = 'Follow-up counts unavailable';
  else if (!unpaid) warning = 'Payment count unavailable';
  else if (!low) warning = 'Slot count unavailable';
  else if (unpaid.count > 0 && (!Number.isFinite(unpaid.amount) || unpaid.amount < 0)) warning = 'Booked value unavailable';

  const settled = !warning && unpaid?.count === 0 && low?.length === 0;
  const empty = settled && data.bookings === 0 && data.packages === 0 && data.expenses === 0;
  return { unpaid, low, empty, clear: settled && !empty, warning };
}
