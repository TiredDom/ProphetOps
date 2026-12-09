// Calendar periods for filtering records. Dates are business dates written yyyy-MM-dd, which
// compare correctly as strings, so no time zone is involved anywhere here.

export type PeriodKey = 'all' | 'month' | 'last-month' | 'quarter' | 'year' | 'custom';

export interface DateRange {
  /** Inclusive start, or '' for no lower bound. */
  from: string;
  /** Inclusive end, or '' for no upper bound. */
  to: string;
}

export const periodOptions: { key: PeriodKey; label: string }[] = [
  { key: 'all', label: 'Any time' },
  { key: 'month', label: 'This month' },
  { key: 'last-month', label: 'Last month' },
  { key: 'quarter', label: 'Last 3 months' },
  { key: 'year', label: 'This year' },
  { key: 'custom', label: 'Custom range' },
];

export function isPeriodKey(value: string): value is PeriodKey {
  return periodOptions.some((option) => option.key === value);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = parts(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
}

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m, d];
}

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function iso(year: number, month: number, day: number): string {
  // Month arithmetic can run past either end of the year; Date.UTC folds it back.
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10);
}

function monthStart(year: number, month: number): string {
  return iso(year, month, 1);
}

function monthEnd(year: number, month: number): string {
  return iso(year, month + 1, 0);
}

/** The range a period covers, or null when it does not restrict anything. */
export function resolvePeriod(key: PeriodKey, today: string, from = '', to = ''): DateRange | null {
  if (key === 'custom') {
    const start = isIsoDate(from) ? from : '';
    const end = isIsoDate(to) ? to : '';
    if (!start && !end) return null;
    // Dates written the wrong way round (an address edited by hand) still mean the days between them.
    return start && end && start > end ? { from: end, to: start } : { from: start, to: end };
  }
  if (key === 'all' || !isIsoDate(today)) return null;

  const [y, m] = parts(today);
  switch (key) {
    case 'month':
      return { from: monthStart(y, m), to: monthEnd(y, m) };
    case 'last-month':
      return { from: monthStart(y, m - 1), to: monthEnd(y, m - 1) };
    case 'quarter':
      return { from: monthStart(y, m - 2), to: monthEnd(y, m) };
    case 'year':
      return { from: iso(y, 1, 1), to: iso(y, 12, 31) };
    default:
      return null;
  }
}

/** Days between two dates, end minus start. */
function dayNumber(value: string): number {
  const [y, m, d] = parts(value);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function addDays(value: string, days: number): string {
  const [y, m, d] = parts(value);
  return iso(y, m, d + days);
}

/** The day before a date. */
export function dayBefore(value: string): string {
  return isIsoDate(value) ? addDays(value, -1) : '';
}

/** How many days a closed range covers, both ends counted; 0 when it is open or runs backwards. */
export function dayCount(range: DateRange): number {
  if (!isIsoDate(range.from) || !isIsoDate(range.to) || range.from > range.to) return 0;
  return dayNumber(range.to) - dayNumber(range.from) + 1;
}

/** The number of whole calendar months a range covers, or 0 when it starts or ends mid-month. */
export function wholeMonths(range: DateRange): number {
  if (!isIsoDate(range.from) || !isIsoDate(range.to) || range.from > range.to) return 0;
  const [fy, fm, fd] = parts(range.from);
  const [ty, tm, td] = parts(range.to);
  if (fd !== 1 || td !== daysIn(ty, tm)) return 0;
  return (ty - fy) * 12 + (tm - fm) + 1;
}

/**
 * The same length of time just before (-1) or after (+1) a range: a month steps a month, three
 * months step three, a year steps a year, and any other closed range steps by its own number of
 * days. A range open at either end has nothing to step by, so it gives null.
 */
export function shiftRange(range: DateRange | null, direction: -1 | 1): DateRange | null {
  if (!range || !isIsoDate(range.from) || !isIsoDate(range.to) || range.from > range.to) return null;
  const months = wholeMonths(range);
  if (months > 0) {
    const [fy, fm] = parts(range.from);
    const start = fm + direction * months;
    return { from: monthStart(fy, start), to: monthEnd(fy, start + months - 1) };
  }
  const days = dayNumber(range.to) - dayNumber(range.from) + 1;
  return { from: addDays(range.from, direction * days), to: addDays(range.to, direction * days) };
}

/** The named period a range is exactly equal to today, if any, so a stepped range reads as "This month". */
export function matchingPeriod(range: DateRange, today: string): PeriodKey | null {
  for (const key of ['month', 'last-month', 'quarter', 'year'] as const) {
    const named = resolvePeriod(key, today);
    if (named && named.from === range.from && named.to === range.to) return key;
  }
  return null;
}

/** Words for a step: "month", "3 months", "year", "7 days". */
export function stepName(range: DateRange): string {
  const months = wholeMonths(range);
  if (months === 1) return 'month';
  if (months === 12 && range.from.endsWith('-01-01')) return 'year';
  if (months > 1) return `${months} months`;
  const days = dayNumber(range.to) - dayNumber(range.from) + 1;
  return days === 1 ? 'day' : `${days} days`;
}

export function inRange(date: string, range: DateRange | null): boolean {
  if (!range) return true;
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fullMonthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "Oct 13, 2026" */
export function formatDate(value: string): string {
  if (!isIsoDate(value)) return value;
  const [y, m, d] = parts(value);
  return `${monthNames[m - 1]} ${d}, ${y}`;
}

/** "Oct 13" */
export function formatDay(value: string): string {
  if (!isIsoDate(value)) return value;
  const [, m, d] = parts(value);
  return `${monthNames[m - 1]} ${d}`;
}

/** "2026-10" for grouping records by month. */
export function monthKey(value: string): string {
  return value.slice(0, 7);
}

/** "October 2026" from "2026-10". */
export function monthTitle(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${fullMonthNames[m - 1]} ${y}` : key;
}

/** A short, readable name for a range: "October 2026", "Aug 1 – Oct 31, 2026", "From Oct 1, 2026". */
export function describeRange(range: DateRange | null): string {
  if (!range) return 'Any time';
  const { from, to } = range;
  if (from && !to) return `From ${formatDate(from)}`;
  if (!from && to) return `Until ${formatDate(to)}`;
  // A single day is that day, not "Dec 6–6, 2026".
  if (from === to) return formatDate(from);

  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  const wholeMonths = fd === 1 && td === daysIn(ty, tm);

  if (wholeMonths && fy === ty && fm === tm) return `${fullMonthNames[fm - 1]} ${fy}`;
  if (wholeMonths && fy === ty && fm === 1 && tm === 12) return String(fy);
  if (fy === ty) {
    if (fm === tm) return `${monthNames[fm - 1]} ${fd}–${td}, ${fy}`;
    return `${monthNames[fm - 1]} ${fd} – ${monthNames[tm - 1]} ${td}, ${fy}`;
  }
  return `${formatDate(from)} – ${formatDate(to)}`;
}

/**
 * A closed range by its exact days, for the line beside a named period: "Dec 1–31, 2026",
 * "Oct 1 – Dec 31, 2026", "Jul 5, 2023 – Jun 12, 2026". An open or unreadable range gives ''.
 */
export function spellRange(range: DateRange | null): string {
  if (!range || !isIsoDate(range.from) || !isIsoDate(range.to)) return '';
  if (range.from === range.to) return formatDate(range.from);
  const [fy, fm, fd] = parts(range.from);
  const [ty, tm, td] = parts(range.to);
  if (fy === ty) {
    if (fm === tm) return `${monthNames[fm - 1]} ${fd}–${td}, ${fy}`;
    return `${monthNames[fm - 1]} ${fd} – ${monthNames[tm - 1]} ${td}, ${fy}`;
  }
  return `${formatDate(range.from)} – ${formatDate(range.to)}`;
}

/** The whole month a date falls in. */
export function monthOf(value: string): DateRange | null {
  if (!isIsoDate(value)) return null;
  const [y, m] = parts(value);
  return { from: monthStart(y, m), to: monthEnd(y, m) };
}
