<template>
  <div v-if="summary" class="accuracy-summary" role="status" :aria-busy="loading">
    <template v-if="loading">Checking past forecasts…</template>
    <template v-else-if="error">
      Couldn’t check past forecasts.
      <button type="button" @click="retry">Retry accuracy test</button>
    </template>
    <template v-else-if="test && !test.ok">
      Accuracy test needs {{ test.monthsRequired }} months. {{ test.monthsAvailable }} recorded.
    </template>
    <template v-else-if="test?.ok && results && overall">
      <div class="accuracy-comparison">
        <div class="accuracy-caption">
          <strong>Average error</strong>
          <span>{{ overall.forecasts }} {{ test.dataSource.usingSample ? 'sample' : 'past' }} {{ overall.forecasts === 1 ? 'forecast' : 'forecasts' }}</span>
        </div>
        <dl class="error-chart" aria-label="Average error by method">
          <div v-for="item in results.methods" :key="item.label" class="error-pair" :class="{ closer: item.closer }">
            <dt>{{ item.label }}</dt>
            <dd>
              <span class="error-track" aria-hidden="true">
                <span class="error-bar" :style="{ width: item.width }"></span>
              </span>
              <strong>{{ item.value }}</strong>
            </dd>
          </div>
        </dl>
        <p class="error-verdict"><span>Lower is better.</span> {{ results.verdict }}</p>
        <button type="button" aria-controls="forecast-details" @click="emit('show-test')">View test</button>
      </div>
    </template>
    <template v-else>Accuracy comparison unavailable.</template>
  </div>
  <section v-else class="details-block accuracy-block" aria-labelledby="accuracy-title" :aria-busy="loading">
    <div class="accuracy-head">
      <h3 id="accuracy-title" class="accuracy-heading" tabindex="-1">
        <UiIcon name="forecast" class="accuracy-mark" />
        Accuracy on months it had not seen
      </h3>
      <a v-if="test?.ok && !error && !loading && results" class="accuracy-download" :href="csvUrl" download>
        <UiIcon name="download" />
        Download the test as CSV
      </a>
    </div>

    <Skeleton v-if="loading" :rows="3" />

    <div v-else-if="error" class="accuracy-problem" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="secondary-button" @click="retry">Try again</button>
    </div>

    <p v-else-if="test && !test.ok" class="accuracy-lead">
      The test needs {{ test.monthsRequired }} recorded months: two years to learn from and at least one more to
      check. {{ test.monthsAvailable }} {{ test.monthsAvailable === 1 ? 'is' : 'are' }} recorded so far.
    </p>

    <template v-else-if="test?.ok && overall && results">
      <div class="accuracy-lead">
        <p>
          The forecast was rerun from each of {{ test.origins }} past {{ test.origins === 1 ? 'month' : 'months' }},
          using only the months before it, and checked against what was then recorded from
          {{ test.firstTestedMonth }} to {{ test.lastTestedMonth }}: {{ overall.forecasts }} forecasts in all.
        </p>
        <p>
          It missed by <strong class="model-figure">{{ results.model }}</strong> on average<template v-if="results.asPercent && Number.isFinite(overall.mae)"> (about {{ miss(overall.mae) }} a month)</template>,
          against <strong>{{ results.baseline }}</strong> for repeating the same month last year.
          {{ results.comparison }}
        </p>
        <p>
          The recorded figure fell inside the 80% range in {{ overall.insideRange }} of {{ overall.forecasts }} forecasts
          ({{ share(overall.coverage) }}). The range aims for about 8 in 10.
        </p>
      </div>

      <div class="table-scroll">
        <table class="dss-table accuracy-table">
          <caption class="sr-only">Average miss by how far ahead the forecast was made</caption>
          <thead>
            <tr>
              <th scope="col">Months ahead</th>
              <th scope="col" class="num">
                <span class="label-full">Holt-Winters miss</span>
                <span class="label-short">Forecast</span>
              </th>
              <th scope="col" class="num">
                <span class="label-full">Same month last year</span>
                <span class="label-short">Last year</span>
              </th>
              <th scope="col" class="num range-col">
                <span class="label-full">Inside the range</span>
                <span class="label-short">In range</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in test.byHorizon" :key="row.step">
              <th scope="row">{{ row.step }} {{ row.step === 1 ? 'month' : 'months' }}</th>
              <td class="num model-figure" :class="{ smaller: smaller(row.mape, row.seasonalNaiveMape) }">
                {{ percent(row.mape) }}
                <span class="fold-line">{{ row.insideRange }}&nbsp;of&nbsp;{{ row.forecasts }} in&nbsp;range</span>
              </td>
              <td class="num" :class="{ smaller: smaller(row.seasonalNaiveMape, row.mape) }">
                {{ percent(row.seasonalNaiveMape) }}
              </td>
              <td class="num range-col">{{ row.insideRange }} of {{ row.forecasts }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p class="accuracy-note">
        A miss is the absolute difference from the recorded figure. Percentage errors exclude months with zero
        recorded. These results describe past forecasts and may change as new bookings come in.
        <template v-if="test.dataSource.usingSample"> These are sample months, not recorded bookings.</template>
      </p>
    </template>
    <p v-else class="accuracy-lead">Accuracy comparison unavailable.</p>
  </section>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import type { ForecastMeasure } from '../../api';
import { useForecastEvaluation } from '../../composables/useForecast';
import { formatMiss } from '../../forecastUnits';
import Skeleton from '../Skeleton.vue';
import UiIcon from '../UiIcon.vue';

const props = defineProps<{ measure: ForecastMeasure; summary?: boolean }>();
const emit = defineEmits<{ 'show-test': [] }>();

const evaluation = useForecastEvaluation(() => props.measure);
const test = computed(() => evaluation.state.value.data);
const loading = computed(() => evaluation.state.value.loading);
const error = computed(() => evaluation.state.value.error);
const overall = computed(() => test.value?.overall ?? null);

const csvUrl = computed(() => `/api/export/forecast-test.csv?measure=${props.measure}`);

// Only the summary requests a test. The full table reads the same per-measure result.
if (props.summary) watch(() => props.measure, () => void evaluation.load(), { immediate: true });

function retry() {
  void evaluation.load(true);
}

// The API's skill score compares absolute errors. Compare like units at the precision shown
// here instead, since a percentage comparison can favour a different method.
const results = computed(() => {
  const row = overall.value;
  if (!row || row.forecasts <= 0 || !Number.isFinite(row.forecasts)) return null;
  const asPercent = Number.isFinite(row.mape) && Number.isFinite(row.seasonalNaiveMape);
  const modelError = asPercent ? row.mape! : row.mae;
  const baselineError = asPercent ? row.seasonalNaiveMape! : row.seasonalNaiveMae;
  if (![modelError, baselineError].every((value) => Number.isFinite(value) && value >= 0)) return null;
  // Bars start at zero and use the same scale. Equal displayed errors get equal lengths.
  const rounded = (value: number) => asPercent || props.measure !== 'revenue'
    ? Number(value.toFixed(1)) : Math.round(value);
  const model = rounded(modelError);
  const baseline = rounded(baselineError);
  const max = Math.max(model, baseline);
  const width = (value: number) => max > 0 ? `${(value / max) * 100}%` : '0%';
  const format = asPercent ? percent : miss;
  return {
    asPercent,
    model: format(model),
    baseline: format(baseline),
    methods: [
      { label: 'Holt-Winters', value: format(model), width: width(model), closer: model < baseline },
      { label: 'Repeat last year', value: format(baseline), width: width(baseline), closer: baseline < model },
    ],
    verdict: model === baseline ? 'About the same.'
      : model < baseline ? 'Holt-Winters was closer.' : 'Last year was closer.',
    comparison: model === baseline ? 'The two did about the same.'
      : model < baseline ? 'Holt-Winters missed less on these months.'
        : 'Repeating the same month last year missed less on these months.',
  };
});

function percent(value: number | null | undefined): string {
  return value == null ? 'Not available' : `${value.toFixed(1)}%`;
}

function share(coverage: number): string {
  return `${Math.round(coverage * 100)}%`;
}

function miss(value: number): string {
  return formatMiss(value, props.measure);
}

/** The smaller of two misses reads in a heavier weight; colour stays out of it. */
function smaller(value: number | null, other: number | null): boolean {
  return value != null && other != null && value < other;
}
</script>

<style scoped>
.accuracy-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 24px;
  padding: 12px 24px;
  border-top: 1px solid var(--color-border-subtle);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.accuracy-comparison {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content auto;
  align-items: center;
  gap: var(--space-6);
  width: 100%;
}

.accuracy-caption {
  display: grid;
  gap: 1px;
}

.accuracy-caption span {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.accuracy-summary strong {
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  font-size: var(--text-base);
}

.error-chart {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  gap: var(--space-1) var(--space-3);
  margin: 0;
}

.error-pair,
.error-pair dd {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: center;
}

.error-pair dd {
  grid-column: 2 / -1;
  margin: 0;
  text-align: right;
}

.error-track,
.error-bar {
  display: block;
  height: 7px;
  background: var(--color-surface-sunken);
  border-radius: 2px;
}

/* A longer bar means a larger error. Only the shorter one earns the teal accent. */
.error-bar {
  background: var(--color-text-muted);
}

.closer .error-bar {
  background: var(--color-model);
}

.closer strong {
  color: var(--color-model-ink);
}

.error-verdict {
  margin: 0;
  color: var(--color-primary);
  font-weight: 600;
}

.error-verdict span {
  display: block;
  color: var(--color-text-muted);
  font-weight: 400;
}

.accuracy-summary button {
  margin-left: auto;
  min-height: 40px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-model-ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}

@container overview (width < 740px) {
  .accuracy-summary {
    padding: 8px 14px 10px;
  }

  .accuracy-comparison {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-1) var(--space-2);
  }

  .accuracy-comparison button {
    grid-area: 1 / 2;
    min-height: 44px;
  }

  .error-chart {
    grid-column: 1 / -1;
    grid-template-columns: fit-content(42%) minmax(32px, 1fr) fit-content(40%);
    gap: 2px var(--space-2);
  }

  .error-chart strong {
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  .error-verdict {
    grid-column: 1 / -1;
    font-size: var(--text-xs);
  }

  .error-verdict span {
    display: inline;
  }
}

@container overview (width < 300px) {
  .error-chart {
    font-size: var(--text-xs);
  }
}

.accuracy-summary button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

.accuracy-heading {
  scroll-margin-top: 80px;
}

@media (max-width: 760px) {
  .accuracy-summary button {
    min-height: 44px;
  }
}

.accuracy-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2) var(--space-5);
}

.accuracy-heading {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: 600;
}

.accuracy-mark {
  color: var(--color-model);
  font-size: 18px;
}

.accuracy-download {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
}

.accuracy-download:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.accuracy-download:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.accuracy-lead {
  display: grid;
  gap: var(--space-2);
  max-width: 75ch;
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-base);
  line-height: 1.55;
}

.accuracy-lead p {
  margin: 0;
}

.accuracy-lead strong {
  color: var(--color-text-primary);
  font-weight: 600;
  font-variant-numeric: lining-nums tabular-nums;
}

.accuracy-lead strong.model-figure {
  color: var(--color-model-ink);
}

.accuracy-problem {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3) var(--space-4);
  color: var(--color-text-secondary);
  font-size: var(--text-base);
}

.accuracy-problem p {
  margin: 0;
}

/* Four short columns fit any width, so the shared table minimum does not apply. */
.accuracy-table {
  min-width: 0;
}

.accuracy-table tbody th {
  color: var(--color-text-primary);
  font-size: var(--text-base);
  font-weight: 500;
  border-bottom: 1px solid var(--color-border-subtle);
}

.accuracy-table td.model-figure {
  color: var(--color-model-ink);
}

.accuracy-table td.smaller {
  font-weight: 600;
}

.label-short,
.fold-line {
  display: none;
}

.accuracy-note {
  max-width: 75ch;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

@media (max-width: 640px) {
  .label-full {
    display: none;
  }

  .label-short {
    display: inline;
  }

  .accuracy-table th,
  .accuracy-table td {
    padding: 10px 6px;
  }

  .accuracy-table th:first-child {
    padding-left: 0;
  }

  .accuracy-table th:last-child,
  .accuracy-table td:last-child {
    padding-right: 0;
  }

  .accuracy-lead {
    font-size: var(--text-sm);
  }
}

/* The narrowest phones: how often the figure landed in the range goes under the forecast's miss. */
@media (max-width: 380px) {
  .accuracy-table .range-col {
    display: none;
  }

  .accuracy-table th:nth-child(3),
  .accuracy-table td:nth-child(3) {
    padding-right: 0;
  }

  .fold-line {
    display: block;
    margin-top: 1px;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-weight: 400;
  }
}
</style>
