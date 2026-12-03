import type { Booking, BookingAction } from './api';

/** A booking moves through these in order. Cancelled and Rebooked are the ways out before Completed. */
export const BOOKING_STEPS: readonly string[] = ['Pending', 'Reserved', 'Confirmed', 'Completed'];

const NEXT: Record<string, { action: BookingAction; label: string; done: string }> = {
  Pending: { action: 'reserve', label: 'Mark as reserved', done: 'reserved' },
  Reserved: { action: 'confirm', label: 'Confirm booking', done: 'confirmed' },
  Confirmed: { action: 'complete', label: 'Mark as completed', done: 'completed' },
};

export function nextStep(b: Booking) {
  return isCounted(b) ? NEXT[b.bookingStatus] ?? null : null;
}

/** Voided, cancelled and rebooked bookings stay on record but never count in a total. */
export function isCounted(b: Booking): boolean {
  return !b.voided && !b.closed;
}

/** Why a confirmed booking cannot be completed yet, or nothing when it can. */
export function completeBlock(b: Booking, today: string): 'no-date' | 'not-yet' | '' {
  if (b.bookingStatus !== 'Confirmed') return '';
  if (!b.travelDate) return 'no-date';
  return b.travelDate > today ? 'not-yet' : '';
}

/** Statuses the edit form offers: the booking's own, the next one, and for a manager the one before. */
export function statusChoices(current: string | null, canManage: boolean): string[] {
  if (current === null) return BOOKING_STEPS.slice(0, 3);
  const at = BOOKING_STEPS.indexOf(current);
  if (at < 0) return [current];
  return BOOKING_STEPS.slice(canManage ? Math.max(0, at - 1) : at, at + 2);
}

/** Once confirmed, what sets the price (package, passengers, price) is an Owner's or Admin's to change. */
export function isPriceLocked(status: string | undefined, canManage: boolean): boolean {
  return !canManage && (status === 'Confirmed' || status === 'Completed');
}
