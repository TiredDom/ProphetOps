// Plain facts read off a Holt-Winters forecast for the places outside the chart that show it:
// which month is which, the peak, and whether recent months are missing from
// the records. Nothing here forecasts anything; it only describes the forecast it is given.
import type { ForecastData, ForecastStepView } from './api';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "October 2026" becomes "2026-10"; anything else gives null. */
export function monthKeyOfLabel(label: string | null | undefined): string | null {
  const match = /^([A-Za-z]+)\s+(\d{4})$/.exec((label ?? '').trim());
  if (!match) return null;
  const index = MONTHS.findIndex((name) => name.toLowerCase() === match[1].toLowerCase());
  return index < 0 ? null : `${match[2]}-${String(index + 1).padStart(2, '0')}`;
}

/** "2026-10" becomes "October 2026". */
export function labelOfMonthKey(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return MONTHS[month - 1] ? `${MONTHS[month - 1]} ${year}` : key;
}

function shiftMonthKey(key: string, months: number): string {
  const [year, month] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** The same month one year earlier: the seasonal match Holt-Winters itself leans on. */
export function sameMonthLastYear(key: string): { key: string; label: string; from: string; to: string } {
  const previous = shiftMonthKey(key, -12);
  const [year, month] = previous.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    key: previous,
    label: labelOfMonthKey(previous),
    from: `${previous}-01`,
    to: `${previous}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function monthName(step: ForecastStepView): string {
  return step.monthLabel.split(' ')[0] ?? step.monthLabel;
}

export function usableSteps(data: ForecastData | null | undefined): ForecastStepView[] {
  if (!data?.ok || !Array.isArray(data.steps)) return [];
  return data.steps.filter((s) => Number.isFinite(s.value));
}

export function stepForMonth(data: ForecastData | null | undefined, key: string): ForecastStepView | null {
  return usableSteps(data).find((s) => monthKeyOfLabel(s.monthLabel) === key) ?? null;
}

/** The highest month, or null when the six months are effectively level. */
export function peakStep(data: ForecastData | null | undefined): ForecastStepView | null {
  const steps = usableSteps(data);
  if (steps.length === 0) return null;
  const values = steps.map((s) => s.value);
  if (Math.max(...values) - Math.min(...values) < 1e-4) return null;
  return steps.reduce((best, s) => (s.value > best.value ? s : best), steps[0]);
}

export function forecastTotal(data: ForecastData | null | undefined): number {
  return usableSteps(data).reduce((sum, s) => sum + s.value, 0);
}

export function forecastSpan(data: ForecastData | null | undefined): string {
  const steps = usableSteps(data);
  return steps.length ? `${steps[0].monthLabel} – ${steps[steps.length - 1].monthLabel}` : '';
}

/**
 * Months between the last month with bookings and the last complete month. The forecast
 * starts after the last month with bookings, so these are months it is not using.
 */
export function unrecordedMonths(
  data: ForecastData | null | undefined,
  today: string,
): { first: string; last: string; count: number; lastRecorded: string } | null {
  const lastRecorded = monthKeyOfLabel(data?.dataSource?.lastRecordedMonth);
  if (!data?.ok || !lastRecorded || !/^\d{4}-\d{2}/.test(today)) return null;
  const lastComplete = shiftMonthKey(today.slice(0, 7), -1);
  if (lastRecorded >= lastComplete) return null;

  const first = shiftMonthKey(lastRecorded, 1);
  let count = 0;
  for (let key = first; key <= lastComplete; key = shiftMonthKey(key, 1)) count += 1;
  return {
    first: labelOfMonthKey(first),
    last: labelOfMonthKey(lastComplete),
    count,
    lastRecorded: labelOfMonthKey(lastRecorded),
  };
}

export function describeMonths(gap: { first: string; last: string; count: number }): string {
  if (gap.count === 1) return gap.first;
  const [firstMonth, firstYear] = gap.first.split(' ');
  const [lastMonth, lastYear] = gap.last.split(' ');
  return firstYear === lastYear ? `${firstMonth}–${lastMonth} ${lastYear}` : `${gap.first} – ${gap.last}`;
}
