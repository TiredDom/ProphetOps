<template>
  <AppShell title="Reports">
    <section class="dss-page report-page">
      <p class="print-heading">
        ProphetOps<template v-if="businessName"> · {{ businessName }}</template> · Report for {{ periodLabel }}
      </p>

      <!-- The headline: the period in words, the controls, and the five figures the rest of the page explains -->
      <section ref="band" class="report-band" aria-label="Headline figures">
        <div class="band-head">
          <span class="band-mark" aria-hidden="true"><UiIcon name="table" /></span>
          <div class="band-heading">
            <p class="band-kicker">Report for</p>
            <p ref="reportHeading" class="report-period-text" tabindex="-1" aria-live="polite">
              <strong>{{ periodLabel }}</strong>
              <template v-if="data && previousLabel">, compared with {{ previousRelation }}<strong>{{ previousLabel }}</strong></template>
              <template v-else-if="data && data.totalsScope === 'lifetime'"> · every recorded month</template>
            </p>
          </div>
          <div class="band-controls">
            <PeriodSelect
              v-model:period="periodKey"
              v-model:from="filters.from"
              v-model:to="filters.to"
              :today="today"
              :earliest="knownRange.earliest"
              :latest="knownRange.latest"
              custom-dates-only
              @validity-change="datesValid = $event"
            />
            <!-- What can be done with the report on show: print it, or take its figures away as a file. -->
            <span class="band-actions">
              <button class="secondary-button" type="button" :disabled="!canUseReport" @click="printReport">
                <UiIcon name="printer" />
                Print
              </button>
              <a
                class="secondary-button"
                role="link"
                :href="exportHref"
                :aria-disabled="!canUseReport || undefined"
                title="Download the month-by-month figures for this period as a CSV file"
              >
                <UiIcon name="download" />
                Export CSV
              </a>
            </span>
          </div>
        </div>

        <ul v-if="data" class="band-tiles" aria-label="Headline figures">
          <li v-for="tile in tiles" :key="tile.key" class="band-tile" :class="[`tile-${tile.key}`, { 'is-loss': tile.loss }]">
            <span class="tile-label">{{ tile.label }}</span>
            <strong class="tile-value">
              <span class="figure-full">{{ tile.current }}</span><span class="figure-short">{{ tile.short }}</span>
            </strong>
            <span v-if="tile.note" class="tile-change" :class="`mood-${tile.mood}`">
              <UiIcon v-if="tile.icon" :name="tile.icon" class="tile-change-icon" />
              <span>{{ tile.note }}</span>
              <span v-if="tile.from" class="tile-from">from {{ tile.from }}</span>
            </span>
          </li>
        </ul>
        <p v-else-if="loading" class="band-wait" role="status">Getting the figures…</p>
        <p v-if="data" class="band-basis">Gross revenue uses full booking values, including unpaid amounts. Actual payments may differ.</p>
      </section>

      <div v-if="loading" class="content-panel">
        <Skeleton :rows="8" />
      </div>

      <div v-else-if="error" class="content-panel report-error" role="alert">
        <p class="report-error-title">The report could not be loaded</p>
        <p class="report-error-text">{{ error }}</p>
        <button class="secondary-button" type="button" @click="load">Try again</button>
      </div>

      <template v-else-if="data">
        <!-- 1. The period in one table, against the period before it -->
        <section class="content-panel" aria-labelledby="summary-title">
          <div class="panel-header">
            <div class="panel-title-group">
              <h2 id="summary-title">Summary</h2>
            </div>
          </div>

          <!-- The period in a few plain sentences, before the table that holds the figures -->
          <ul v-if="findings.length" class="report-findings" aria-label="In short">
            <li v-for="(finding, index) in findings" :key="index" :class="finding.tone">
              <span class="finding-mark" aria-hidden="true"><UiIcon :name="finding.icon" /></span>
              <span class="finding-text"><template v-for="(part, partIndex) in finding.parts" :key="partIndex"><strong v-if="part.strong" :class="part.tone">{{ part.text }}</strong><template v-else>{{ part.text }}</template></template></span>
            </li>
          </ul>

          <div class="table-scroll">
            <table class="dss-table statement-table">
              <thead>
                <tr>
                  <th scope="col"><span class="visually-hidden">Measure</span></th>
                  <th scope="col" class="num">
                    <span class="figure-full">{{ data.previous ? shortRange(data.period.from, data.period.through) : 'Total' }}</span>
                    <span class="figure-short">{{ data.previous ? 'This period' : 'Total' }}</span>
                  </th>
                  <th v-if="data.previous" scope="col" class="num previous-col">{{ shortRange(data.previous.from, data.previous.to) }}</th>
                  <th v-if="data.previous" scope="col" class="num change-col">Change</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in statement" :key="row.label" :class="{ 'is-total': row.total }">
                  <th scope="row">
                    {{ row.label }}
                    <span v-if="row.note" class="row-subtext">{{ row.note }}</span>
                  </th>
                  <td class="num" :class="{ 'is-loss': row.loss }">
                    <strong>{{ row.current }}</strong>
                    <span v-if="data.previous" class="change-inline">
                      <span class="change" :class="row.change.tone">
                        <UiIcon v-if="row.change.icon" :name="row.change.icon" class="change-icon" />
                        {{ row.change.text }}
                      </span>
                      <span class="change-from">from {{ row.previousShort }}</span>
                    </span>
                  </td>
                  <td v-if="data.previous" class="num previous-col">{{ row.previous }}</td>
                  <td v-if="data.previous" class="num change-col">
                    <span class="change" :class="row.change.tone">
                      <UiIcon v-if="row.change.icon" :name="row.change.icon" class="change-icon" />
                      {{ row.change.text }}
                    </span>
                    <span class="row-subtext previous-inline">from {{ row.previousShort }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 2. Month by month -->
        <section class="content-panel" aria-labelledby="months-title">
          <div class="panel-header">
            <div class="panel-title-group">
              <h2 id="months-title">Month by month</h2>
            </div>
            <span class="panel-meta chart-key" aria-hidden="true">
              <span><i class="key-revenue"></i>Revenue</span>
              <span><i class="key-costs"></i>Costs</span>
            </span>
          </div>

          <p v-if="data.monthly.length > 1" class="month-hint">Select a month in the chart or the table to see only that month.</p>

          <div v-if="data.monthly.length" ref="chartBox" class="month-chart-box">
            <svg
              class="month-chart"
              :class="{ 'is-pickable': data.monthly.length > 1 }"
              :viewBox="`0 0 ${chartWidth} ${chartHeight}`"
              role="img"
              :aria-label="chartLabel"
              :aria-description="data.monthly.length > 1 ? 'Use Left and Right Arrow to read a month, Enter to open it, or Escape to dismiss.' : undefined"
              tabindex="0"
              @pointerdown="pointAt"
              @pointermove="pointAt"
              @pointerleave="leaveChart"
              @click="pickMonth"
              @focus="focusChart"
              @blur="active = null"
              @keydown="stepMonth"
            >
              <rect
                v-if="activeBar"
                class="month-band"
                :x="activeBar.center - activeBar.band / 2"
                :y="plotTop"
                :width="activeBar.band"
                :height="plotBottom - plotTop"
              />
              <g v-for="line in gridLines" :key="line.value">
                <line class="grid-line" :class="{ base: line.value === 0 }" :x1="plotLeft" :x2="plotRight" :y1="line.y" :y2="line.y" />
                <text class="axis-label" :x="plotLeft - 8" :y="line.y" text-anchor="end" dominant-baseline="middle">{{ line.label }}</text>
              </g>
              <g v-for="bar in bars" :key="bar.month">
                <path class="bar-revenue" :d="column(bar.x, bar.revenueY, bar.width)" />
                <path class="bar-costs" :d="column(bar.x + bar.width + 2, bar.costsY, bar.width)" />
                <text v-if="bar.showLabel" class="axis-label" :x="bar.center" :y="plotBottom + 18" text-anchor="middle">{{ bar.short }}</text>
              </g>
            </svg>

            <!-- Keep the live region mounted so the first selection is announced too. -->
            <div role="status" aria-atomic="true">
              <div v-if="activeMonth" class="month-tip" :style="tipPosition">
                <p class="month-tip-title">{{ activeMonth.name }}</p>
                <p class="month-tip-row"><i class="tip-key key-revenue"></i>Revenue <strong>{{ peso(activeMonth.revenue) }}</strong></p>
                <p class="month-tip-row"><i class="tip-key key-costs"></i>Costs <strong>{{ peso(activeMonth.costs) }}</strong></p>
                <p class="month-tip-row month-tip-net" :class="{ 'is-loss': activeMonth.afterCosts < 0 }">
                  <i class="tip-key"></i>After costs <strong>{{ peso(activeMonth.afterCosts) }}</strong>
                </p>
              </div>
            </div>
          </div>

          <div v-if="data.monthly.length" class="table-scroll">
            <table class="dss-table month-table">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col" class="num count-col">Bookings</th>
                  <th scope="col" class="num count-col">Passengers</th>
                  <th scope="col" class="num">Revenue</th>
                  <th scope="col" class="num cost-col">Costs</th>
                  <th scope="col" class="num">After costs</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in data.monthly" :key="m.month">
                  <th scope="row">
                    <button type="button" class="month-link" :title="`Show only ${longMonth(m.month)}`" @click="showMonth(m.month)">{{ m.label }}</button>
                  </th>
                  <td class="num count-col">{{ count(m.bookings) }}</td>
                  <td class="num count-col">{{ count(m.passengers) }}</td>
                  <td class="num">
                    <span class="figure-full">{{ peso(m.revenue) }}</span><span class="figure-short">{{ pesoCompact(m.revenue) }}</span>
                    <span class="fold-line">costs {{ pesoCompact(m.costs) }}</span>
                  </td>
                  <td class="num cost-col"><span class="figure-full">{{ peso(m.costs) }}</span><span class="figure-short">{{ pesoCompact(m.costs) }}</span></td>
                  <td class="num" :class="{ 'is-loss': m.afterCosts < 0 }"><span class="figure-full">{{ peso(m.afterCosts) }}</span><span class="figure-short">{{ pesoCompact(m.afterCosts) }}</span></td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td class="num count-col">{{ count(data.counts.bookings) }}</td>
                  <td class="num count-col">{{ count(data.counts.passengers) }}</td>
                  <td class="num">
                    <span class="figure-full">{{ peso(data.revenue) }}</span><span class="figure-short">{{ pesoCompact(data.revenue) }}</span>
                    <span class="fold-line">costs {{ pesoCompact(data.costs) }}</span>
                  </td>
                  <td class="num cost-col"><span class="figure-full">{{ peso(data.costs) }}</span><span class="figure-short">{{ pesoCompact(data.costs) }}</span></td>
                  <td class="num" :class="{ 'is-loss': data.profit < 0 }"><span class="figure-full">{{ peso(data.profit) }}</span><span class="figure-short">{{ pesoCompact(data.profit) }}</span></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p v-else class="report-empty">Nothing is recorded in this period.</p>
        </section>

        <!-- 3. Where the money came from and where it went, side by side, then the bookings behind it -->
        <div class="report-grid">
          <section
            v-for="panel in breakdownPanels"
            :key="panel.id"
            class="content-panel"
            :class="{ 'report-wide': panel.wide }"
            :aria-labelledby="`${panel.id}-title`"
          >
            <div class="panel-header report-panel-header">
              <div class="panel-title-group">
                <h2 :id="`${panel.id}-title`">{{ panel.title }}</h2>
              </div>
              <div v-if="panel.id === 'sources'" class="report-switch" role="group" aria-label="Show revenue by">
                <button type="button" class="filter-chip" :aria-pressed="source === 'package'" @click="source = 'package'">Packages</button>
                <button type="button" class="filter-chip" :aria-pressed="source === 'destination'" @click="source = 'destination'">Destinations</button>
              </div>
            </div>
            <div class="report-groups">
              <div v-for="group in panel.groups" :key="group.key" class="report-group">
                <h3 v-if="group.heading" class="report-group-title">{{ group.heading }}</h3>
                <ul v-if="group.rows.length" :id="`breakdown-${group.key}`" class="report-bars" :class="group.tone">
                  <li
                    v-for="(row, rowIndex) in group.rows"
                    :key="row.label"
                    class="report-bar-row"
                    :class="{ 'is-hidden': rowIndex >= TOP_ROWS && !expanded.has(group.key) }"
                  >
                    <span class="report-bar-label">{{ row.label }}</span>
                    <span class="report-bar-track"><i :style="{ width: row.width }"></i></span>
                    <span class="report-bar-value">
                      <strong>{{ row.value }}</strong>
                      <span v-if="row.detail" class="report-bar-detail">{{ row.detail }}</span>
                    </span>
                  </li>
                </ul>
                <p v-else class="report-empty">{{ group.empty }}</p>
                <button
                  v-if="group.rows.length > TOP_ROWS"
                  type="button"
                  class="report-more"
                  :aria-expanded="expanded.has(group.key)"
                  :aria-controls="`breakdown-${group.key}`"
                  @click="toggleRows(group.key)"
                >
                  {{ expanded.has(group.key) ? 'Show the top five' : `Show all ${group.rows.length}` }}
                </button>
              </div>
            </div>
          </section>
        </div>

        <p class="report-foot">
          Generated {{ data.generatedAt }}. Revenue is gross booking revenue and leaves out voided, cancelled and rebooked bookings; costs leave
          out voided expenses. Revenue after costs is revenue less recorded expenses, not accounting profit.
          <button type="button" class="report-help" @click="openHelp('reports')">How these figures are worked out</button>
        </p>
      </template>
    </section>
  </AppShell>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import AppShell from '../components/AppShell.vue';
import PeriodSelect from '../components/PeriodSelect.vue';
import Skeleton from '../components/Skeleton.vue';
import UiIcon, { type UiIconName } from '../components/UiIcon.vue';
import { useBusinessDate } from '../composables/useBusinessDate';
import { useContentWidth } from '../composables/useContentWidth';
import { useQueryState } from '../composables/useQueryState';
import { openHelp } from '../composables/useHelp';
import { api, describeError, type ReportLine, type ReportsData } from '../api';
import { count, peso, pesoCompact, stateLabel } from '../format';
import { dayBefore, dayCount, describeRange, isIsoDate, isPeriodKey, resolvePeriod, wholeMonths, type PeriodKey } from '../periods';

const data = ref<ReportsData | null>(null);
const loading = ref(true);
const error = ref('');
const reportHeading = ref<HTMLElement | null>(null);
const datesValid = ref(true);
const canUseReport = computed(() => datesValid.value && data.value !== null);
const { today, businessName, load: loadToday } = useBusinessDate();

// A year to date is the usual report; any period can be chosen and kept in the address.
const filters = useQueryState(
  { period: 'year', from: '', to: '' },
  { period: isPeriodKey, from: isIsoDate, to: isIsoDate },
);

const periodKey = computed<PeriodKey>({
  get: () => (isPeriodKey(filters.period) ? filters.period : 'year'),
  set: (value) => {
    filters.period = value;
    if (value !== 'custom') {
      filters.from = '';
      filters.to = '';
    }
  },
});

const range = computed(() => resolvePeriod(periodKey.value, today.value, filters.from, filters.to));

const exportHref = computed(() => {
  if (!canUseReport.value || !data.value) return undefined;
  // The export must use the same period as the figures on screen, including the original end date.
  const { from, to } = data.value.period;
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const query = params.toString();
  return '/api/export/report.csv' + (query ? '?' + query : '');
});

function shortRange(from: string | null, to: string | null): string {
  if (!from && !to) return 'All records';
  return describeRange({ from: from ?? '', to: to ?? '' });
}

const periodLabel = computed(() => {
  const d = data.value;
  if (!d) return range.value ? describeRange(range.value) : 'all records';
  if (d.totalsScope === 'lifetime') return 'All records';
  return shortRange(d.period.from, d.period.through);
});

const previousLabel = computed(() => {
  const p = data.value?.previous;
  return p ? shortRange(p.from, p.to) : '';
});

/**
 * How many days a range of one's own is compared with, when they are the days just before it; 0 for
 * months and years, whose names already say what they are set against.
 */
function daysJustBefore(d: ReportsData): number {
  const p = d.previous;
  const { from, to } = d.period;
  if (!p?.from || !p.to || !from || !to) return 0;
  if (wholeMonths({ from, to }) > 0 || p.to !== dayBefore(from)) return 0;
  return dayCount({ from: p.from, to: p.to });
}

function daysBeforeWords(days: number): string {
  return days === 1 ? 'the day before' : `the ${count(days)} days before`;
}

/** "the day before, " ahead of the earlier dates: "compared with the day before, Dec 5, 2026". */
const previousRelation = computed(() => {
  const days = data.value ? daysJustBefore(data.value) : 0;
  return days ? `${daysBeforeWords(days)}, ` : '';
});

interface Change {
  text: string;
  tone: string;
  icon: UiIconName | null;
}

/** Change against the earlier period. Costs are shown without a good or bad colour. */
function change(current: number, previous: number, neutral = false): Change {
  if (current === previous) return { text: 'No change', tone: 'flat', icon: null };
  // Only the after-costs row can be negative. A percentage across a loss obscures the change.
  if (current < 0 || previous < 0) {
    const delta = current - previous;
    const direction = delta > 0 ? 'up' : 'down';
    return { text: (delta > 0 ? '+' : '') + peso(delta), tone: direction, icon: direction };
  }
  if (previous === 0) return { text: 'New this period', tone: neutral ? 'flat' : 'up', icon: null };
  const percent = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(percent) < 0.05) return { text: 'No change', tone: 'flat', icon: null };
  const text = `${percent > 0 ? '+' : '−'}${Math.abs(percent).toFixed(1)}%`;
  if (neutral) return { text, tone: 'flat', icon: percent > 0 ? 'up' : 'down' };
  return { text, tone: percent > 0 ? 'up' : 'down', icon: percent > 0 ? 'up' : 'down' };
}

const statement = computed(() => {
  const d = data.value;
  if (!d) return [];
  const p = d.previous;
  return [
    { label: 'Revenue', note: 'Gross booking revenue', current: peso(d.revenue), previous: p ? peso(p.revenue) : '', previousShort: p ? pesoCompact(p.revenue) : '', change: change(d.revenue, p?.revenue ?? 0), loss: false, total: false },
    { label: 'Costs', note: 'Recorded expenses', current: peso(d.costs), previous: p ? peso(p.costs) : '', previousShort: p ? pesoCompact(p.costs) : '', change: change(d.costs, p?.costs ?? 0, true), loss: false, total: false },
    { label: 'Revenue after costs', note: '', current: peso(d.profit), previous: p ? peso(p.profit) : '', previousShort: p ? pesoCompact(p.profit) : '', change: change(d.profit, p?.profit ?? 0), loss: d.profit < 0, total: true },
    { label: 'Bookings', note: '', current: count(d.counts.bookings), previous: p ? count(p.bookings) : '', previousShort: p ? count(p.bookings) : '', change: change(d.counts.bookings, p?.bookings ?? 0), loss: false, total: false },
    { label: 'Passengers', note: '', current: count(d.counts.passengers), previous: p ? count(p.passengers) : '', previousShort: p ? count(p.passengers) : '', change: change(d.counts.passengers, p?.passengers ?? 0), loss: false, total: false },
  ];
});

// ----- Headline band: the five figures, each against the earlier period -----

interface Tile {
  key: string;
  label: string;
  current: string;
  short: string;
  loss: boolean;
  note: string;
  icon: UiIconName | null;
  /** 'good' and 'bad' colour the note; costs going up is bad. */
  mood: 'good' | 'bad' | 'flat';
  from: string;
}

const tiles = computed<Tile[]>(() => {
  const d = data.value;
  if (!d) return [];
  const p = d.previous;
  const money = (n: number) => pesoCompact(n);
  const defs = [
    { key: 'revenue', label: 'Gross revenue', cur: d.revenue, prev: p?.revenue ?? 0, isMoney: true, worseWhenUp: false },
    { key: 'costs', label: 'Recorded costs', cur: d.costs, prev: p?.costs ?? 0, isMoney: true, worseWhenUp: true },
    { key: 'left', label: 'After costs', cur: d.profit, prev: p?.profit ?? 0, isMoney: true, worseWhenUp: false },
    { key: 'bookings', label: 'Bookings', cur: d.counts.bookings, prev: p?.bookings ?? 0, isMoney: false, worseWhenUp: false },
    { key: 'passengers', label: 'Passengers', cur: d.counts.passengers, prev: p?.passengers ?? 0, isMoney: false, worseWhenUp: false },
  ];
  return defs.map((def) => {
    const shown = (n: number) => (def.isMoney ? peso(n) : count(n));
    const c = p ? change(def.cur, def.prev) : null;
    const rose = c?.tone === 'up';
    const mood = !c || c.tone === 'flat' ? 'flat' : rose === def.worseWhenUp ? 'bad' : 'good';
    return {
      key: def.key,
      label: def.label,
      current: shown(def.cur),
      short: def.isMoney ? money(def.cur) : count(def.cur),
      loss: def.key === 'left' && def.cur < 0,
      note: c ? c.text : '',
      icon: c?.icon ?? null,
      mood,
      from: c && c.tone !== 'flat' ? (def.isMoney ? money(def.prev) : count(def.prev)) : '',
    };
  });
});

// The first and last months the records cover, so the dates stay where there is something to report.
// Every report says which days its records span; a report of every record also says it in its months.
const knownMonths = ref<{ first: string; last: string } | null>(null);

watch(data, (d) => {
  if (d?.records?.first && d.records.last) {
    knownMonths.value = { first: d.records.first.slice(0, 7), last: d.records.last.slice(0, 7) };
    return;
  }
  if (d?.totalsScope !== 'lifetime' || !d.monthly.length) return;
  knownMonths.value = { first: d.monthly[0].month, last: d.monthly[d.monthly.length - 1].month };
});

const knownRange = computed(() => {
  const known = knownMonths.value;
  if (!known) return { earliest: '', latest: '' };
  return { earliest: monthFirstDay(known.first), latest: monthLastDay(known.last) };
});

function monthFirstDay(month: string): string {
  return `${month}-01`;
}

function monthLastDay(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, '0')}`;
}

const band = ref<HTMLElement | null>(null);

/** Switch the whole report to one month, the way a custom range is set from the period controls. */
async function showMonth(month: string) {
  filters.period = 'custom';
  filters.from = monthFirstDay(month);
  filters.to = monthLastDay(month);
  await nextTick();
  reportHeading.value?.focus({ preventScroll: true });
  band.value?.scrollIntoView({ block: 'start' });
}

// ----- In short: the period in a few plain sentences -----

interface Part {
  text: string;
  strong?: boolean;
  tone?: string;
}

const longMonthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "2026-03" reads "March 2026". */
function longMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return longMonthFormat.format(new Date(Date.UTC(year, number - 1, 1)));
}

/** The same day some months earlier, held inside a shorter month the way the server holds it. */
function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
}

/** What follows "than": "the same days last year", "in 2025", or the earlier period's dates. */
function earlierPeriod(d: ReportsData): string {
  const p = d.previous;
  if (!p?.from || !p.to) return 'the earlier period';
  const days = daysJustBefore(d);
  if (days) return daysBeforeWords(days);
  const { from, to, through } = d.period;
  if (from && through && through !== to) {
    if (p.from === monthsBefore(from, 12) && p.to === monthsBefore(through, 12)) return 'the same days last year';
    if (p.from === monthsBefore(from, 1) && p.to === monthsBefore(through, 1)) return 'the same days last month';
  }
  const label = describeRange({ from: p.from, to: p.to });
  return /^(\d{4}|[A-Z][a-z]+ \d{4})$/.test(label) ? `in ${label}` : label;
}

/** "45.7% more than the same days last year", the change coloured as the summary table colours it. */
function against(current: number, previous: number, than: string): Part[] {
  const percent = ((current - previous) / previous) * 100;
  if (Math.abs(percent) < 0.05) return [{ text: `level with ${than.replace(/^in /, '')}.` }];
  return [
    { text: `${Math.abs(percent).toFixed(1)}% ${percent > 0 ? 'more' : 'less'}`, strong: true, tone: percent > 0 ? 'up' : 'down' },
    { text: ` than ${than}.` },
  ];
}

/** "March", "March and June", "March, June and July". */
function listOf(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function plural(n: number, word: string): string {
  return `${count(n)} ${word}${n === 1 ? '' : 's'}`;
}

interface Finding {
  icon: UiIconName;
  /** 'good', 'bad' or '' - tints the marker beside the sentence. */
  tone: string;
  parts: Part[];
}

/** Explain exceptions and the main contributors. The band already shows the totals. */
const findings = computed<Finding[]>(() => {
  const d = data.value;
  if (!d) return [];
  if (!d.revenue && !d.costs && !d.counts.bookings) {
    return [{ icon: 'alert', tone: '', parts: [{ text: 'No bookings or expenses were recorded in this period.' }] }];
  }

  const lines: Finding[] = [];
  const losses = d.monthly.filter((m) => m.afterCosts < 0);
  if (losses.length || d.profit < 0) {
    const single = losses.length === 1 ? losses[0] : null;
    const parts: Part[] = [{ text: 'Costs exceeded revenue' }];
    if (single || d.profit < 0) {
      parts.push({ text: ' by ' }, { text: peso(-(single?.afterCosts ?? d.profit)), strong: true, tone: 'down' });
      if (!single && losses.length > 1) parts.push({ text: ' overall' });
    }
    if (d.monthly.length > 1 && losses.length) {
      const months = losses.length <= 3
        ? listOf(losses.map((m) => longMonth(m.month)))
        : plural(losses.length, 'month');
      if (d.profit < 0 && !single) parts.push({ text: '. Costs exceeded revenue in ' });
      else parts.push({ text: ' in ' });
      parts.push({ text: months, strong: true });
    }
    parts.push({ text: '.' });
    lines.push({ icon: 'alert', tone: 'bad', parts });
  }

  // Give short reports a comparison in words when there is no monthly trend to explain.
  if (d.monthly.length <= 1 && d.revenue > 0 && d.previous && d.previous.revenue > 0) {
    lines.push({ icon: 'wallet', tone: '', parts: [{ text: 'Revenue was ' }, ...against(d.revenue, d.previous.revenue, earlierPeriod(d))] });
  } else if (d.revenue === 0) {
    lines.push({ icon: 'wallet', tone: '', parts: [{ text: 'No booking revenue was recorded in this period.' }] });
  }

  const top = d.revenueByPackage[0];
  if (top && d.revenue > 0) {
    lines.push({
      icon: 'ticket',
      tone: '',
      parts: d.revenueByPackage.length === 1
        ? [{ text: 'All revenue came from ' }, { text: top.label, strong: true }, { text: '.' }]
        : [{ text: top.label, strong: true }, { text: ` led with ${peso(top.value)}, ${share(top.value, d.revenue)} of revenue.` }],
    });
  }
  if (d.monthly.length > 1 && d.revenue > 0) {
    const best = d.monthly.reduce((a, b) => (b.revenue > a.revenue ? b : a));
    lines.push({ icon: 'calendar', tone: '', parts: [{ text: 'Revenue was highest in ' }, { text: longMonth(best.month), strong: true }, { text: `, at ${peso(best.revenue)}.` }] });
  }
  return lines;
});

// ----- Month by month chart -----

const chartBox = ref<HTMLElement | null>(null);
const { width: chartWidth, attach: attachChart } = useContentWidth(chartBox, 640);
const chartHeight = 230;
const plotLeft = 64;
const plotTop = 14;
const plotBottom = 196;
const plotRight = computed(() => chartWidth.value - 8);

function niceStep(peak: number): number {
  if (peak <= 0) return 1;
  const rough = peak / 4;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / power;
  const factor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return factor * power;
}

const scale = computed(() => {
  const months = data.value?.monthly ?? [];
  const peak = Math.max(0, ...months.map((m) => Math.max(m.revenue, m.costs)));
  const step = niceStep(peak);
  return { step, max: Math.max(step, Math.ceil(peak / step) * step) };
});

const gridLines = computed(() => {
  const { step, max } = scale.value;
  const lines: { value: number; y: number; label: string }[] = [];
  for (let value = 0; value <= max + step / 2; value += step) {
    lines.push({ value, y: plotBottom - (value / max) * (plotBottom - plotTop), label: pesoCompact(value) });
  }
  return lines;
});

const bars = computed(() => {
  const months = data.value?.monthly ?? [];
  const band = months.length ? (plotRight.value - plotLeft) / months.length : 0;
  const width = Math.max(2, Math.min(18, (band - 6) / 2));
  const stride = band > 0 ? Math.max(1, Math.ceil(44 / band)) : 1;
  const { max } = scale.value;
  const height = (value: number) => (max > 0 ? (Math.max(0, value) / max) * (plotBottom - plotTop) : 0);
  return months.map((m, i) => {
    const center = plotLeft + band * i + band / 2;
    const [year, month] = m.month.split('-');
    const short = new Date(Date.UTC(Number(year), Number(month) - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    return {
      month: m.month,
      short: month === '01' || i === 0 ? `${short} ${year.slice(2)}` : short,
      center,
      band,
      x: center - width - 1,
      width,
      revenueY: plotBottom - height(m.revenue),
      costsY: plotBottom - height(m.costs),
      showLabel: i % stride === 0,
    };
  });
});

/** A column with a 4px rounded top, square where it stands on the baseline. */
function column(x: number, y: number, width: number): string {
  const height = plotBottom - y;
  if (height <= 0) return '';
  const r = Math.min(4, width / 2, height);
  return `M${x},${plotBottom}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + width - r}A${r},${r} 0 0 1 ${x + width},${y + r}V${plotBottom}Z`;
}

const chartLabel = computed(() => {
  const months = data.value?.monthly ?? [];
  if (!months.length) return 'Monthly revenue and costs. Nothing recorded.';
  return 'Monthly revenue and costs, oldest first: '
    + months.map((m) => `${m.label} revenue ${peso(m.revenue)}, costs ${peso(m.costs)}`).join('; ');
});

// The month being read: under the pointer, under a finger (a tap, or a slide across the chart),
// or stepped to with the arrow keys. Null while no month is being read.
const active = ref<number | null>(null);

const activeBar = computed(() => (active.value === null ? null : bars.value[active.value] ?? null));

const activeMonth = computed(() => {
  const m = active.value === null ? null : data.value?.monthly[active.value];
  return m ? { ...m, name: longMonth(m.month) } : null;
});

/** Anchor to the side with more space. On narrow plots the readout flows below the chart. */
const tipPosition = computed(() => {
  const bar = activeBar.value;
  if (!bar) return {};
  const gap = bar.width + 1 + 8;
  const side = bar.center <= chartWidth.value / 2
    ? { left: `${bar.center + gap}px` }
    : { right: `${chartWidth.value - bar.center + gap}px` };
  return { ...side, top: `${plotTop}px` };
});

watch(data, () => {
  active.value = null;
});

function pointAt(event: PointerEvent) {
  const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
  const months = bars.value.length;
  if (!months || !box.width) return;
  const x = ((event.clientX - box.left) / box.width) * chartWidth.value;
  const band = (plotRight.value - plotLeft) / months;
  active.value = Math.max(0, Math.min(months - 1, Math.floor((x - plotLeft) / band)));
}

/** A click with a mouse opens the month under it; a finger only reads it, and Enter opens the one being read. */
function pickMonth(event: MouseEvent) {
  if ((event as PointerEvent).pointerType !== 'mouse' || bars.value.length < 2) return;
  const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
  if (!box.width) return;
  const x = ((event.clientX - box.left) / box.width) * chartWidth.value;
  const band = (plotRight.value - plotLeft) / bars.value.length;
  const index = Math.floor((x - plotLeft) / band);
  const month = data.value?.monthly[index]?.month;
  if (month) showMonth(month);
}

function leaveChart(event: PointerEvent) {
  // A lifted finger also "leaves"; a tapped month stays open until a tap somewhere else.
  if (event.pointerType === 'mouse') active.value = null;
}

function focusChart() {
  if (active.value === null) active.value = 0;
}

function stepMonth(event: KeyboardEvent) {
  const last = bars.value.length - 1;
  const moves: Record<string, number> = {
    ArrowRight: (active.value ?? -1) + 1,
    ArrowLeft: (active.value ?? last + 1) - 1,
    Home: 0,
    End: last,
  };
  if (event.key === 'Escape') active.value = null;
  else if (event.key === 'Enter' || event.key === ' ') {
    if (last > 0 && activeMonth.value) void showMonth(activeMonth.value.month);
  } else if (event.key in moves) active.value = Math.max(0, Math.min(last, moves[event.key]));
  else return;
  event.preventDefault();
}

function closeOnTapElsewhere(event: PointerEvent) {
  if (active.value !== null && !chartBox.value?.contains(event.target as Node)) active.value = null;
}

onMounted(() => document.addEventListener('pointerdown', closeOnTapElsewhere));
onBeforeUnmount(() => document.removeEventListener('pointerdown', closeOnTapElsewhere));

// ----- Breakdowns -----

/** A bar fills its share of the whole, so a line marked 26% fills a quarter of its track. */
function shareWidth(value: number, total: number): string {
  if (value <= 0 || total <= 0) return '0%';
  return `${Math.max(1.5, Math.min(100, (value / total) * 100))}%`;
}

/** A line's share of its total, as a whole percentage. */
function share(value: number, total: number): string {
  if (total <= 0) return '';
  const percent = (value / total) * 100;
  return percent > 0 && percent < 1 ? 'under 1%' : `${Math.round(percent)}%`;
}

function barRows(
  lines: ReportLine[],
  total: number,
  value: (line: ReportLine) => string,
  detail: (line: ReportLine) => string,
  label: (line: ReportLine) => string = (line) => line.label,
) {
  return lines.map((line) => ({ label: label(line), value: value(line), detail: detail(line), width: shareWidth(line.value, total) }));
}

// Each list shows its top five; the rest are a click away on screen, and always printed.
const TOP_ROWS = 5;
const expanded = reactive(new Set<string>());

function toggleRows(key: string) {
  if (expanded.has(key)) expanded.delete(key);
  else expanded.add(key);
}

// Revenue reads by package first, as the agency sells it, or by destination.
const source = ref<'package' | 'destination'>('package');

const breakdownPanels = computed(() => {
  const d = data.value;
  if (!d) return [];
  const byPackage = source.value === 'package';
  const noBookings = 'No bookings in this period.';
  const shareOf = (line: ReportLine, total: number, word: string) =>
    [share(line.value, total), plural(line.count ?? 0, word)].filter(Boolean).join(' · ');
  return [
    {
      id: 'sources',
      title: 'Where revenue came from',
      wide: false,
      groups: [{
        key: byPackage ? 'packages' : 'destinations',
        heading: '',
        tone: 'tone-primary',
        empty: noBookings,
        rows: barRows(byPackage ? d.revenueByPackage : d.revenueByDestination, d.revenue, (line) => peso(line.value),
          (line) => shareOf(line, d.revenue, 'booking')),
      }],
    },
    {
      id: 'spending',
      title: 'Spending by category',
      wide: false,
      groups: [{
        key: 'categories',
        heading: '',
        tone: 'tone-data',
        empty: 'No expenses in this period.',
        rows: barRows(d.expensesByCategory, d.costs, (line) => peso(line.value),
          (line) => shareOf(line, d.costs, 'expense')),
      }],
    },
    {
      id: 'bookings',
      title: 'Bookings',
      wide: true,
      groups: d.counts.bookings
        ? [
            { key: 'payment', heading: 'Payment status', tone: 'tone-data', empty: noBookings,
              rows: barRows(d.bookingsByPayment, d.counts.bookings, (line) => count(line.value),
                (line) => `${share(line.value, d.counts.bookings)} · worth ${peso(line.revenue ?? 0)}`, (line) => stateLabel(line.label)) },
            { key: 'stage', heading: 'Booking status', tone: 'tone-data', empty: noBookings,
              rows: barRows(d.bookingsByStatus, d.counts.bookings, (line) => count(line.value),
                (line) => share(line.value, d.counts.bookings), (line) => stateLabel(line.label)) },
          ]
        : [{ key: 'payment', heading: '', tone: 'tone-data', empty: noBookings, rows: [] }],
    },
  ];
});

// ----- Loading, print -----

// Only the newest request's answer is shown, and the same dates are not asked for twice at once
// (opening the page learns today and sets the period in the same moment).
let newest = 0;
let newestDates = '';
let waiting = false;

async function load() {
  if (!today.value) await loadToday();
  const r = range.value;
  const dates = `${r?.from ?? ''}|${r?.to ?? ''}`;
  if (waiting && dates === newestDates) return;
  const id = ++newest;
  newestDates = dates;
  waiting = true;
  data.value = null;
  loading.value = true;
  error.value = '';
  try {
    const result = await api.reports(r?.from ?? '', r?.to ?? '');
    if (id === newest) data.value = result;
  } catch (err: unknown) {
    if (id === newest) error.value = describeError(err, 'Check the connection, then try again.');
  } finally {
    if (id === newest) {
      waiting = false;
      loading.value = false;
      await nextTick();
      attachChart();
    }
  }
}

function printReport() {
  window.print();
}

watch(() => `${range.value?.from ?? ''}|${range.value?.to ?? ''}`, () => void load());

onMounted(load);
</script>

<style scoped>
/* The picker's "From" and "To" are grey on white pages; on the navy band they need to be light to read. */
.report-band :deep(.period-date) {
  color: rgba(255, 255, 255, 0.82);
}

/* The date boxes show only for a custom range, as on Expenses. A named period's days are already in
   the heading beside the picker ("Report for December 2026"), so the picker's own line of dates
   would only say it twice. */
.report-band :deep(.period-caption) {
  display: none;
}

/* Leave room for the hint before the action row, even when both dates stack. */
.report-band :deep(.period-range-wrap) {
  flex-direction: column;
  gap: 6px;
}

.report-band :deep(.period-message) {
  position: static;
  width: auto;
  max-width: 100%;
  box-shadow: none;
}

/* Headline band: the same navy as the forecast pages, with the period and the five figures. */
.report-band {
  container: report-band / inline-size;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 24px 20px;
  border-radius: var(--radius-lg);
  background: var(--color-shell);
  color: var(--color-on-shell);
  scroll-margin-top: 12px;
}

.band-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
}

.band-mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--tint-model-on-shell);
  color: var(--color-model-on-shell);
  font-size: 20px;
}

.band-heading {
  display: grid;
  flex: 1 1 260px;
  gap: 2px;
  min-width: 0;
}

.band-kicker {
  margin: 0;
  color: var(--color-on-shell-muted);
  font-size: var(--text-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.report-period-text {
  margin: 0;
  color: var(--color-on-shell-soft);
  font-size: var(--text-sm);
}

.report-period-text strong {
  color: var(--color-on-shell);
  font-size: var(--text-md);
  font-weight: 600;
}

.report-period-text:focus-visible {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 3px;
  border-radius: var(--radius-sm);
}

.band-controls {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
}

.band-actions {
  display: flex;
  gap: 8px;
}

.band-actions [aria-disabled="true"] {
  opacity: 0.55;
  cursor: default;
}

.band-wait {
  margin: 0;
  color: var(--color-on-shell-muted);
  font-size: var(--text-sm);
}

.band-basis {
  margin: 0;
  color: var(--color-on-shell-soft);
  font-size: var(--text-sm);
}

/* Money values take priority over the shorter counts. */
.band-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1.35fr)) repeat(2, minmax(0, 1fr));
  gap: 14px 0;
  margin: 0;
  padding: 14px 0 0;
  list-style: none;
  border-top: 1px solid var(--color-shell-muted);
}

@container report-band (min-width: 820px) {
  .band-tile + .band-tile {
    padding-left: 16px;
    border-left: 1px solid var(--color-shell-muted);
  }
}

/* A narrower band: the three money figures on the first row, the two counts sharing the second, so
   no row is left with a gap. */
@container report-band (width < 820px) {
  .band-tiles {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .band-tile {
    grid-column: span 2;
  }

  .band-tile.tile-bookings,
  .band-tile.tile-passengers {
    grid-column: span 3;
  }
}

/* Phones: two across, with revenue on a row of its own. */
@container report-band (max-width: 559px) {
  .band-tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .band-tile,
  .band-tile.tile-bookings,
  .band-tile.tile-passengers {
    grid-column: auto;
  }

  .band-tile.tile-revenue {
    grid-column: 1 / -1;
  }
}

/* Each tile is a size container, so its figure can step down a little in a narrow tile rather than
   break inside the number. */
.band-tile {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding-right: 6px;
}

.tile-label {
  color: var(--color-on-shell-soft);
  font-size: var(--text-sm);
}

/* A figure is never split across two lines: "₱53,987,400" takes about 6.9 times its type size, so
   14% of the tile's width keeps it whole down to the narrowest tile. */
.tile-value {
  color: var(--color-on-shell);
  font-size: clamp(16px, 14cqi, var(--text-xl));
  font-variant-numeric: lining-nums tabular-nums;
  font-weight: 650;
  line-height: 1.2;
  white-space: nowrap;
}

.band-tile.is-loss .tile-value {
  color: var(--color-on-shell-danger);
}

.tile-change {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 5px;
  color: var(--color-on-shell-muted);
  font-size: var(--text-xs);
  font-weight: 600;
}

.tile-change.mood-good {
  color: var(--color-model-on-shell);
}

.tile-change.mood-bad {
  color: var(--color-on-shell-danger);
}

.tile-change-icon {
  flex: none;
  width: 14px;
  height: 14px;
}

.tile-from {
  color: var(--color-on-shell-muted);
  font-weight: 400;
}

.band-tile .figure-short {
  display: none;
}

@container (width < 138px) {
  .band-tile .figure-full { display: none; }
  .band-tile .figure-short { display: inline; }
  .band-tile .tile-from { display: none; }
}

/* In short: the centrepiece of the summary. */
.report-findings {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  max-width: 80ch;
  margin: 0 0 22px;
  padding: 0;
  list-style: none;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
  line-height: 1.6;
  text-wrap: pretty;
}

.report-findings li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.finding-mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: 16px;
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}

.report-findings li.good .finding-mark {
  background: var(--color-model-soft);
  color: var(--color-success-ink);
}

.report-findings li.bad .finding-mark {
  background: var(--color-accent-soft);
  color: var(--color-danger-ink);
}

.finding-text {
  min-width: 0;
  padding-top: 2px;
  overflow-wrap: anywhere;
}

.report-findings strong {
  color: var(--color-text-primary);
  font-weight: 700;
  font-variant-numeric: lining-nums tabular-nums;
}

.report-findings strong.up {
  color: var(--color-success-ink);
}

.report-findings strong.down {
  color: var(--color-danger-ink);
}

.month-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-primary);
  font: inherit;
  font-weight: 600;
  text-align: left;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  cursor: pointer;
}

.month-link:hover,
.month-link:focus-visible {
  text-decoration-color: currentColor;
}

.month-hint {
  margin: 0 0 8px;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.month-chart.is-pickable {
  cursor: pointer;
}

@media (max-width: 860px) {
  .band-head {
    flex-direction: column;
    align-items: stretch;
  }

  /* Stacked, the heading is as tall as its text: the 260px it asks for beside the picker would
     otherwise become empty space above and below it. */
  .band-heading {
    flex: none;
  }

  .band-controls {
    justify-content: flex-start;
  }

  .band-mark {
    display: none;
  }
}

@media (max-width: 640px) {
  .report-band {
    gap: 12px;
    padding: 16px;
  }

  /* Print and Export share a row of their own under the period. */
  .band-actions {
    flex: 1 1 100%;
  }

  .band-actions > * {
    flex: 1 1 0;
    justify-content: center;
  }

  .tile-value {
    font-size: var(--text-lg);
  }

  .band-tile .figure-full {
    display: none;
  }

  .band-tile .figure-short {
    display: inline;
  }

  .tile-from {
    display: none;
  }
}

/* These tables are sized for phones too, so the shared 720px minimum does not apply. */
.statement-table,
.month-table {
  min-width: 0;
}

.statement-table th .row-subtext {
  display: block;
  margin-top: 1px;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 400;
}

/* Row labels are header cells; they share the rows' light rule and the body text size. */
.statement-table tbody th,
.month-table tbody th {
  border-bottom-color: var(--color-border-subtle);
  color: var(--color-text-primary);
  font-size: var(--text-base);
  font-weight: 500;
  text-align: left;
}

.statement-table tr.is-total th,
.statement-table tr.is-total td {
  border-top: 1px solid var(--color-border-strong);
}

.statement-table td strong {
  display: inline;
}

.dss-table .is-loss,
.dss-table .is-loss strong {
  color: var(--color-danger-ink);
}

.change {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  font-weight: 600;
  white-space: nowrap;
}

.change-icon {
  font-size: 10px;
}

.change.up {
  color: var(--color-success-ink);
}

.change.down {
  color: var(--color-danger-ink);
}

.change.flat {
  color: var(--color-text-secondary);
}

.statement-table .previous-inline {
  display: none;
}

.chart-key {
  display: inline-flex;
  gap: 16px;
}

.chart-key span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.chart-key i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.key-revenue,
.bar-revenue {
  background: var(--color-primary);
  fill: var(--color-primary);
}

.key-costs,
.bar-costs {
  background: var(--color-costs);
  fill: var(--color-costs);
}

.month-chart-box {
  position: relative;
  container: month-plot / inline-size;
  margin: 4px 0 16px;
}

/* A finger sliding sideways reads month after month; sliding up and down still scrolls the page. */
.month-chart {
  display: block;
  width: 100%;
  height: auto;
  border-radius: var(--radius-sm);
  touch-action: pan-y;
  -webkit-tap-highlight-color: transparent;
}

.month-chart:focus {
  outline: none;
}

.month-chart:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 4px;
}

.month-band {
  fill: var(--color-primary-soft);
}

/* One set of columns for every line, so the figures line up under each other. */
.month-tip {
  position: absolute;
  z-index: 2;
  display: grid;
  grid-template-columns: 12px auto minmax(0, 1fr);
  gap: 4px 8px;
  padding: 10px 12px;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  box-shadow: var(--shadow-lg);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
  pointer-events: none;
}

.month-tip-title {
  grid-column: 1 / -1;
  margin-bottom: 2px;
  color: var(--color-text-primary);
  font-weight: 600;
}

.month-tip-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  color: var(--color-text-muted);
}

.month-tip-row strong {
  color: var(--color-text-primary);
  font-weight: 650;
  text-align: right;
  font-variant-numeric: lining-nums tabular-nums;
}

/* Series keys are short strokes in the series colour; the text keeps its own ink. */
.tip-key {
  height: 3px;
  border-radius: 2px;
}

.month-tip-net {
  margin-top: 2px;
  padding-top: 6px;
  border-top: 1px solid var(--color-border-subtle);
}

.month-tip-net.is-loss strong {
  color: var(--color-danger-ink);
}

@container month-plot (max-width: 520px) {
  .month-tip {
    position: static;
    margin-top: 10px;
    padding: 10px 0 0;
    border: 0;
    border-top: 1px solid var(--color-border-subtle);
    border-radius: 0;
    box-shadow: none;
  }
}

.grid-line {
  stroke: var(--color-border-subtle);
  stroke-width: 1;
}

.grid-line.base {
  stroke: var(--color-border-strong);
}

.axis-label {
  fill: var(--color-text-muted);
  font-family: var(--font-family);
  font-size: 11px;
  font-variant-numeric: lining-nums tabular-nums;
}

.month-table tbody th,
.month-table tfoot th {
  white-space: nowrap;
}

.month-table tfoot th {
  font-size: var(--text-base);
  text-align: left;
}

.month-table tfoot th,
.month-table tfoot td {
  border-top: 1px solid var(--color-border-strong);
  /* The same soft blue as the month totals on Bookings and Expenses, so a total looks like a total everywhere. */
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-weight: 650;
}

/* Revenue and spending sit side by side; the bookings panel spans both, its two lists in columns. */
.report-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.report-grid > .content-panel {
  min-width: 0;
}

.report-wide {
  grid-column: 1 / -1;
}

.report-groups {
  display: grid;
  gap: 24px;
}

.report-wide .report-groups {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 40px;
}

.report-group-title {
  margin-bottom: 12px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: 600;
}

@media (max-width: 1100px) {
  .report-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.report-panel-header {
  flex-wrap: wrap;
  align-items: center;
  row-gap: 10px;
}

.report-switch {
  display: flex;
  gap: 6px;
}

/* The name sits above its bar, so a long package name reads in full at any width; the figure
   lines up with the name and its detail with the bar. The rows share one pair of columns, so
   every bar in a list has the same full length and the bars compare fairly. */
.report-bars {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 14px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report-bar-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  row-gap: 6px;
}

.report-bar-row.is-hidden {
  display: none;
}

.report-more {
  justify-self: start;
  min-height: 32px;
  margin-top: 10px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

.report-more:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.report-bar-label {
  grid-column: 1;
  grid-row: 1;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.report-bar-track {
  grid-column: 1;
  grid-row: 2;
  position: relative;
  height: 8px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--color-surface-sunken);
}

.report-bar-track i {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}

.tone-data .report-bar-track i {
  background: var(--color-costs-ink);
}

.report-bar-value {
  display: contents;
}

.report-bar-value strong {
  grid-column: 2;
  grid-row: 1;
  justify-self: end;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 650;
  white-space: nowrap;
  font-variant-numeric: lining-nums tabular-nums;
}

.report-bar-detail {
  grid-column: 2;
  grid-row: 2;
  justify-self: end;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  white-space: nowrap;
  font-variant-numeric: lining-nums tabular-nums;
}

.report-empty {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.report-error {
  display: grid;
  gap: 8px;
  justify-items: start;
}

.report-error-title {
  color: var(--color-text-primary);
  font-weight: 600;
}

.report-error-text {
  color: var(--color-danger-ink);
  font-size: var(--text-sm);
}

.report-foot {
  /* Inter's average letter is narrower than the 0 that "ch" measures, so 60ch holds about 75. */
  max-width: 60ch;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.report-help {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-primary);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.print-heading {
  display: none;
}

.figure-short {
  display: none;
}

@media (max-width: 640px) {
  .previous-col,
  .count-col {
    display: none;
  }

  .statement-table .previous-inline {
    display: block;
  }

  .month-table .figure-full,
  .statement-table .figure-full {
    display: none;
  }

  .month-table .figure-short,
  .statement-table .figure-short {
    display: inline;
  }

  .statement-table th,
  .statement-table td,
  .month-table th,
  .month-table td {
    padding: 9px 5px;
    font-size: var(--text-sm);
  }

  .statement-table th:first-child,
  .month-table th:first-child {
    padding-left: 0;
  }

  .statement-table td:last-child,
  .month-table td:last-child,
  .statement-table th:last-child,
  .month-table th:last-child {
    padding-right: 0;
  }

  .report-wide .report-groups {
    grid-template-columns: minmax(0, 1fr);
  }

  .report-switch {
    width: 100%;
  }

  .report-switch .filter-chip {
    flex: 1;
    justify-content: center;
    min-height: 40px;
  }
}

.change-inline,
.fold-line {
  display: none;
}

/* Narrow phones: the change moves under the period's figure instead of needing a column of its own. */
@media (max-width: 420px) {
  .statement-table .change-col {
    display: none;
  }

  .statement-table th:nth-child(2),
  .statement-table td:nth-child(2) {
    padding-right: 0;
  }

  .statement-table .change-inline {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0 6px;
    margin-top: 2px;
    font-size: var(--text-xs);
  }

  .change-from {
    color: var(--color-text-muted);
    font-weight: 400;
    white-space: nowrap;
  }
}

/* The narrowest phones: costs go under revenue, so the month, revenue and what is left fit. */
@media (max-width: 380px) {
  .month-table .cost-col {
    display: none;
  }

  .month-table .fold-line {
    display: block;
    margin-top: 1px;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-weight: 400;
  }
}

/* Printing: the report on paper, without the app around it. */
@media print {
  .band-controls,
  .band-mark,
  .month-hint {
    display: none;
  }

  .report-band {
    border: 1px solid #000;
    background: #fff;
    color: #000;
  }

  .band-kicker,
  .band-basis,
  .report-period-text,
  .report-period-text strong,
  .tile-label,
  .tile-value,
  .tile-from,
  .band-tile.is-loss .tile-value,
  .band-tile .tile-change {
    color: #000;
  }

  .band-tile {
    border-color: #999;
    background: #fff;
  }

  .month-link {
    color: #000;
    text-decoration: none;
  }

  .print-heading {
    display: block;
    color: #000;
    font-size: 12px;
  }

  .month-chart path {
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .month-band,
  .month-tip {
    display: none;
  }

  /* An A4 page is narrower than the screen breakpoint; the breakdowns keep their two columns
     there, so the report prints on fewer pages, and no panel splits across a page break. */
  .report-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 12px;
  }

  .report-grid > .content-panel {
    break-inside: avoid;
  }

  /* On paper the switch only names the list that is shown. */
  .report-switch .filter-chip[aria-pressed='false'] {
    display: none;
  }

  .report-bar-row.is-hidden {
    display: grid;
  }

  .report-more {
    display: none;
  }
}
</style>
