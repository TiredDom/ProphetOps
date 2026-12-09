<template>
  <ForecastBand
    v-if="allowed"
    help-topic="forecast-decisions"
    title="What the forecast suggests for spending"
    subtitle="From the revenue forecast. The decision is yours."
    :summary="summary"
    :pending="pending"
    :sheet-open="sheetOpen"
  >
    <template #action>
      <RouterLink to="/home" class="band-link">See the forecast <UiIcon name="arrow-right" /></RouterLink>
    </template>

    <!-- On phones the band folds to its first suggestion. -->
    <template #summary>
      <div v-if="items.length" class="guide-peek" :class="`kind-${items[0].rec.kind}`">
        <span class="guide-mark" aria-hidden="true"><UiIcon :name="markIcon(items[0].rec.kind)" /></span>
        <p class="guide-action">{{ items[0].rec.action }}</p>
        <p class="guide-finding"><HighlightedText :text="items[0].rec.finding" /></p>
      </div>
      <p v-else class="guide-peek-text">{{ summary }}</p>
    </template>

    <!-- Rows of the size the suggestions will take, so nothing below moves when they arrive. -->
    <template #pending>
      <div class="guide-frame">
        <div class="guide-placeholder" :class="{ single: compact }">
          <span v-for="n in compact ? 1 : 4" :key="n" class="placeholder-row">
            <span class="placeholder-mark"></span>
            <span class="placeholder-line"></span>
          </span>
        </div>
      </div>
    </template>

    <div class="guide-frame">
      <div class="guide">
        <ul v-if="items.length" class="guide-list" aria-label="Suggestions">
          <li v-for="item in items" :key="item.rec.id" class="guide-item" :class="`kind-${item.rec.kind}`">
            <span class="guide-mark" aria-hidden="true"><UiIcon :name="markIcon(item.rec.kind)" /></span>
            <p class="guide-action">{{ item.rec.action }}</p>
            <p class="guide-finding"><HighlightedText :text="item.rec.finding" /></p>
            <button
              v-if="item.lastYear"
              type="button"
              class="guide-button"
              :title="`See what was spent in ${item.lastYear.label}, the same month a year earlier`"
              :aria-pressed="activeFrom === item.lastYear.from"
              @click="emit('show-month', item.lastYear.from, item.lastYear.to)"
            >
              {{ activeFrom === item.lastYear.from ? 'Showing' : 'Show' }} {{ item.lastYear.label }}
            </button>
          </li>
        </ul>

        <div v-else-if="state.error" class="guide-item guide-note">
          <span class="guide-mark" aria-hidden="true"><UiIcon name="alert" /></span>
          <p class="guide-action">The forecast could not be loaded, so there are no suggestions right now.</p>
          <button type="button" class="guide-button" @click="load(true)">Try again</button>
        </div>

        <!-- What the coming months could leave after costs: the estimate's figure, with its sheet below. -->
        <div class="guide-item guide-total" :class="{ loss: scenarioLoss }">
          <span class="guide-mark" aria-hidden="true"><UiIcon name="wallet" /></span>
          <p class="guide-action">
            <template v-if="scenario.status === 'ready' && scenario.amount !== undefined">
              <template v-if="scenarioLoss">
                About <strong class="total-figure">{{ pesoCompact(-scenario.amount) }}</strong> short after costs,
                {{ scenario.months }}
              </template>
              <template v-else>
                About <strong class="total-figure">{{ pesoCompact(scenario.amount) }}</strong> left after costs,
                {{ scenario.months }}
              </template>
            </template>
            <template v-else-if="scenario.status === 'unavailable'">No after-costs estimate yet</template>
            <template v-else-if="scenario.status === 'error'">The after-costs estimate could not be worked out</template>
            <template v-else>Working out the after-costs estimate…</template>
          </p>
          <p v-if="totalNote" class="guide-finding"><HighlightedText :text="totalNote" /></p>
          <button
            v-if="scenario.status === 'ready'"
            type="button"
            class="guide-button"
            :aria-expanded="sheetOpen ? 'true' : 'false'"
            :aria-controls="sheetId"
            @click="sheetOpen = !sheetOpen"
          >
            Adjust estimate
            <UiIcon name="chevron-down" class="guide-button-icon" />
          </button>
          <button v-else-if="scenario.status === 'error'" type="button" class="guide-button" @click="retryScenario">
            Try again
          </button>
        </div>
      </div>
    </div>

    <template #sheet>
      <div :id="sheetId">
        <CostScenario ref="scenarioSheet" embedded @summary="scenario = $event" />
      </div>
    </template>
  </ForecastBand>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useForecast } from '../../composables/useForecast';
import { useMediaQuery } from '../../composables/useMediaQuery';
import { buildForecastDecisions } from '../../forecastChart';
import { monthKeyOfLabel, sameMonthLastYear } from '../../forecastFacts';
import { pesoCompact } from '../../format';
import HighlightedText from '../HighlightedText.vue';
import UiIcon from '../UiIcon.vue';
import CostScenario, { type ScenarioSummary } from './CostScenario.vue';
import ForecastBand from './ForecastBand.vue';

// `activeFrom` is the start of the period the ledger is showing, so the matching button can say so.
defineProps<{ activeFrom: string }>();
const emit = defineEmits<{ 'show-month': [from: string, to: string] }>();

const { state, allowed, load } = useForecast();
const compact = useMediaQuery('(max-width: 640px)');

// The same decisions Home shows, each paired with the same month a year earlier: the season the
// forecast leans on, and the spending already on record for it. Two suggestions about the same
// month share one button, on the first of them.
const items = computed(() => {
  const data = state.data;
  if (!data?.ok || !data.steps?.length) return [];
  const offered = new Set<string>();
  return buildForecastDecisions({ steps: data.steps, history: data.history }).map((rec) => {
    const stepNumber = rec.stepNumbers[rec.stepNumbers.length - 1];
    const step = data.steps.find((s) => s.step === stepNumber);
    const key = step ? monthKeyOfLabel(step.monthLabel) : null;
    const month = key ? sameMonthLastYear(key) : null;
    const lastYear = month && !offered.has(month.from) ? month : null;
    if (month) offered.add(month.from);
    return { rec, lastYear };
  });
});

const pending = computed(() => allowed.value && !state.data && !state.error);

// The after-costs estimate, as the sheet below reports it.
const scenario = ref<ScenarioSummary>({ status: 'loading' });
const scenarioSheet = ref<InstanceType<typeof CostScenario> | null>(null);
const sheetOpen = ref(false);
const sheetId = `spending-estimate-${Math.random().toString(36).slice(2, 8)}`;

const scenarioLoss = computed(() => scenario.value.status === 'ready' && (scenario.value.amount ?? 0) < 0);

// The assumption behind the estimate, under its figure; or why there is no estimate.
const totalNote = computed(() => {
  const s = scenario.value;
  if (s.status === 'ready') return s.assumption ? s.assumption.charAt(0).toUpperCase() + s.assumption.slice(1) : '';
  if (s.status === 'unavailable') return s.reason ?? '';
  return '';
});

// The folded line on phones, when there is no suggestion to show in its place.
const summary = computed(() => {
  if (items.value.length) return items.value[0].rec.action;
  const s = scenario.value;
  if (s.status === 'ready' && s.amount !== undefined) {
    return s.amount < 0
      ? `About ${pesoCompact(-s.amount)} short after costs, ${s.months}`
      : `About ${pesoCompact(s.amount)} left after costs, ${s.months}`;
  }
  return 'Spending, from the forecast';
});

function markIcon(kind: string): 'up' | 'down' | 'alert' {
  if (kind === 'increase') return 'up';
  if (kind === 'decrease') return 'down';
  return 'alert';
}

function retryScenario() {
  scenarioSheet.value?.reload();
}

onMounted(() => {
  void load();
});
</script>

<style scoped>
/* The suggestions line up as one table: mark, what to do, why, and the month to check. Narrower
   bands put the reason under the suggestion, and phones put the button under both. */
.guide-frame {
  container: guide / inline-size;
  min-width: 0;
}

.guide {
  display: grid;
  grid-template-columns: 24px max-content minmax(0, 1fr) auto;
  column-gap: 14px;
}

.guide-list {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.guide-item {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  min-height: 46px;
  padding: 7px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.guide-list > .guide-item:first-child {
  padding-top: 0;
  border-top: 0;
}

/* The estimate closes the list, a step apart from the suggestions. */
.guide-total {
  margin-top: 4px;
  padding-top: 11px;
  border-top-color: rgba(255, 255, 255, 0.18);
}

.guide-list + .guide-total,
.guide-note + .guide-total {
  margin-top: 4px;
}

.guide > .guide-total:first-child,
.guide > .guide-note:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}

.guide-mark {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  font-size: 11px;
}

.kind-increase .guide-mark {
  background: rgba(134, 217, 197, 0.16);
  color: var(--color-model-on-shell);
}

.kind-decrease .guide-mark {
  background: rgba(244, 163, 160, 0.16);
  color: var(--color-on-shell-danger);
}

.kind-uncertainty .guide-mark,
.guide-note .guide-mark {
  background: rgba(243, 207, 134, 0.16);
  color: var(--color-on-shell-warning);
  font-size: 14px;
}

.guide-total .guide-mark {
  background: rgba(255, 255, 255, 0.1);
  color: var(--color-on-shell);
  font-size: 14px;
}

.guide-action {
  grid-column: 2;
  min-width: 0;
  color: var(--color-on-shell);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}

.guide-finding {
  grid-column: 3;
  min-width: 0;
  color: var(--color-on-shell-soft);
  font-size: var(--text-base);
  line-height: 1.45;
  overflow-wrap: break-word;
}

.guide-button {
  grid-column: 4;
  display: inline-flex;
  align-items: center;
  justify-self: end;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-on-shell);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}

.guide-button:hover {
  border-color: rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.08);
}

.guide-button[aria-pressed='true'] {
  border-color: var(--color-model-on-shell);
  background: rgba(134, 217, 197, 0.16);
  color: var(--color-model-on-shell);
}

.guide-button:focus-visible {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 2px;
}

.guide-button-icon {
  font-size: 14px;
  transition: transform var(--transition-normal);
}

.guide-button[aria-expanded='true'] .guide-button-icon {
  transform: rotate(180deg);
}

/* Figures in the sentence are bold and take the tone of the decision, in tints that stay bright on navy. */
.kind-increase .guide-finding :deep(.hl) {
  color: var(--color-model-on-shell);
}

.kind-decrease .guide-finding :deep(.hl) {
  color: var(--color-on-shell-danger);
}

.kind-uncertainty .guide-finding :deep(.hl) {
  color: var(--color-on-shell-warning);
}

.guide-total .guide-finding :deep(.hl) {
  color: var(--color-on-shell);
}

/* The estimate is the model's figure, in its teal; a loss turns it red. */
.total-figure {
  color: var(--color-model-on-shell);
  font-weight: 700;
  font-variant-numeric: lining-nums tabular-nums;
}

.guide-total.loss .total-figure {
  color: var(--color-on-shell-danger);
}

.guide-note .guide-action {
  grid-column: 2 / 4;
  color: var(--color-on-shell-soft);
  font-weight: 500;
}

/* The first suggestion, standing in for the band on a phone until it is opened. */
.guide-peek {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  column-gap: 12px;
  row-gap: 2px;
  flex: 1 1 100%;
  min-width: 0;
}

.guide-peek .guide-mark {
  grid-row: 1 / span 2;
}

.guide-peek .guide-action,
.guide-peek .guide-finding {
  grid-column: 2;
}

.guide-peek-text {
  flex: 1 1 180px;
  color: var(--color-on-shell-soft);
  font-size: var(--text-base);
}

.guide-placeholder {
  display: grid;
}

.placeholder-row {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 46px;
}

.placeholder-row:last-child:not(:first-child) {
  margin-top: 4px;
}

/* A phone shows the first suggestion and the button that opens the rest. */
.guide-placeholder.single .placeholder-row {
  align-items: flex-start;
  min-height: 108px;
}

.placeholder-mark {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
}

.placeholder-line {
  display: block;
  width: min(560px, 75%);
  height: 12px;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.1);
}

@container guide (max-width: 959px) {
  .guide {
    grid-template-columns: 24px minmax(0, 1fr) auto;
    row-gap: 0;
  }

  .guide-item {
    align-items: start;
    row-gap: 2px;
  }

  .guide-mark {
    grid-row: 1 / span 2;
    margin-top: 1px;
  }

  .guide-action {
    grid-column: 2;
    grid-row: 1;
  }

  .guide-finding {
    grid-column: 2;
    grid-row: 2;
  }

  .guide-button {
    grid-column: 3;
    grid-row: 1 / span 2;
    align-self: center;
  }

  .guide-note .guide-action {
    grid-column: 2;
  }

  .placeholder-row {
    min-height: 57px;
  }
}

@container guide (max-width: 479px) {
  .guide {
    grid-template-columns: 24px minmax(0, 1fr);
  }

  .guide-button {
    grid-column: 2;
    grid-row: 3;
    justify-self: start;
    margin-top: 8px;
  }
}
</style>
