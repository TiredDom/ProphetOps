<template>
  <section v-if="allowed" class="forecast-band" aria-label="Spending plan">
    <div class="guide-total" :class="{ loss: (scenario.amount ?? 0) < 0 }">
      <div class="guide-summary" aria-live="polite">
        <h2 class="guide-action">
          <template v-if="scenario.status === 'ready' && scenario.amount !== undefined">
            Estimated revenue after costs
            <strong>{{ pesoCompact(scenario.amount) }}</strong> · {{ scenario.months }}
          </template>
          <template v-else-if="scenario.status === 'unavailable'">No after-costs estimate yet</template>
          <template v-else-if="scenario.status === 'error'">Could not load the spending estimate</template>
          <template v-else>Estimating revenue after costs…</template>
        </h2>
        <p v-if="assumption" class="guide-finding">{{ assumption }}</p>
      </div>
      <button
        v-if="expandable || sheetOpen"
        class="guide-toggle"
        type="button"
        :aria-expanded="sheetOpen"
        :aria-controls="sheetId"
        @click="sheetOpen = !sheetOpen"
      >
        {{ sheetOpen ? 'Hide details' : scenario.status === 'ready' || scenario.canAdjust ? 'Adjust estimate' : 'Show comparisons' }}
        <UiIcon name="chevron-down" />
      </button>
      <button v-else-if="scenario.status === 'error'" class="guide-toggle" type="button" @click="scenarioSheet?.reload()">
        Try again
      </button>
      <button class="guide-help" type="button" aria-label="How to use these suggestions" @click="openHelp('forecast-decisions')">
        <UiIcon name="help" />
      </button>
    </div>

    <!-- Keep the scenario mounted so its summary and in-progress edits survive closing the plan. -->
    <div v-show="sheetOpen" :id="sheetId" class="band-sheet">
      <CostScenario ref="scenarioSheet" embedded @summary="scenario = $event" />

      <div class="guide">
        <template v-if="items.length">
          <h3>Compare recorded expenses</h3>
          <p>Each forecast month below opens spending from the same month a year earlier.</p>
          <ul class="guide-list">
            <li v-for="item in items" :key="item.lastYear.key">
              <strong class="guide-action">{{ item.month }}</strong>
              <span>{{ item.finding }}</span>
              <button
                type="button"
                class="guide-button secondary-button"
                :aria-pressed="showing(item.lastYear)"
                @click="emit('show-month', item.lastYear.from, item.lastYear.to)"
              >
                {{ showing(item.lastYear) ? 'Showing' : 'Show' }} {{ item.lastYear.label }}
              </button>
            </li>
          </ul>
        </template>
        <p v-else-if="state.error" class="guide-note" role="status">
          Could not load the forecast for comparison.
          <button type="button" class="field-note-action" @click="load(true)">Try again</button>
        </p>
        <RouterLink to="/home" class="detail-link">See the forecast <UiIcon name="arrow-right" /></RouterLink>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue';
import { useForecast } from '../../composables/useForecast';
import { openHelp } from '../../composables/useHelp';
import { buildForecastDecisions } from '../../forecastChart';
import { monthKeyOfLabel, sameMonthLastYear } from '../../forecastFacts';
import { pesoCompact } from '../../format';
import UiIcon from '../UiIcon.vue';
import CostScenario, { type ScenarioSummary } from './CostScenario.vue';

const props = defineProps<{ activeFrom: string; activeTo: string }>();
const emit = defineEmits<{ 'show-month': [from: string, to: string] }>();
const { state, allowed, load } = useForecast();

function showing(month: { from: string; to: string }) {
  return props.activeFrom === month.from && props.activeTo === month.to;
}

// Home may discuss both the peak and its uncertainty. Both lead to the same month's expenses.
const items = computed(() => {
  const data = state.data;
  if (!data?.ok || !data.steps?.length) return [];
  const offered = new Set<string>();
  return buildForecastDecisions({ steps: data.steps, history: data.history }).flatMap((rec) => {
    const step = data.steps.find((s) => s.step === rec.stepNumbers[rec.stepNumbers.length - 1]);
    const key = monthKeyOfLabel(step?.monthLabel);
    if (!step || !key || offered.has(key)) return [];
    offered.add(key);
    return [{ month: step.monthLabel, finding: rec.finding, lastYear: sameMonthLastYear(key) }];
  });
});

const scenario = ref<ScenarioSummary>({ status: 'loading' });
const scenarioSheet = ref<InstanceType<typeof CostScenario> | null>(null);
const sheetOpen = ref(false);
const sheetId = useId();
const expandable = computed(() => scenario.value.status === 'ready' || items.value.length > 0 || scenario.value.canAdjust);
const assumption = computed(() => {
  const value = scenario.value;
  if (value.status === 'unavailable') return value.reason;
  const note = value.assumption;
  return note ? note.charAt(0).toUpperCase() + note.slice(1) : '';
});

onMounted(() => void load());
</script>

<style scoped>
.forecast-band {
  container: spending / inline-size;
  min-width: 0;
  border-radius: var(--radius-lg);
  background: var(--color-shell);
  color: var(--color-on-shell);
}

.guide-total {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px 12px 24px;
}

.guide-summary {
  flex: 1;
  min-width: 0;
}

.guide-action,
.guide h3 {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.4;
}

.guide-action strong {
  margin-inline-start: 4px;
  color: var(--color-model-on-shell);
  font-variant-numeric: lining-nums tabular-nums;
}

.loss .guide-action strong {
  color: var(--color-on-shell-danger);
}

.guide-finding {
  margin: 2px 0 0;
  color: var(--color-on-shell-soft);
  font-size: var(--text-sm);
}

.guide-toggle,
.guide-help {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-height: 40px;
  gap: 8px;
  padding: 0 14px;
  border: 1px solid var(--color-model-on-shell);
  border-radius: var(--radius-pill);
  color: var(--color-model-on-shell);
  background: transparent;
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

.guide-help {
  width: 40px;
  padding: 0;
  border: 0;
  font-size: 18px;
  color: var(--color-on-shell-soft);
}

.guide-help:hover,
.guide-toggle:hover {
  background: var(--tint-model-on-shell);
}

.guide-help:focus-visible,
.guide-toggle:focus-visible {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 2px;
}

.guide-toggle[aria-expanded='true'] .ui-icon {
  transform: rotate(180deg);
}

.band-sheet {
  display: grid;
  gap: 20px;
  padding: 20px 24px;
  border: 1px solid var(--color-border);
  border-top: none;
  border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text-primary);
}

.guide {
  display: grid;
  gap: 8px;
  color: var(--color-text-secondary);
  font-size: var(--text-base);
}

.guide h3,
.guide-list .guide-action {
  color: var(--color-text-primary);
}

.guide-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.guide-list li {
  display: grid;
  grid-template-columns: 10em 1fr auto;
  align-items: center;
  gap: 8px 16px;
  border-top: 1px solid var(--color-border-subtle);
  padding: 10px 0;
}

.guide-button[aria-pressed='true'] {
  background: var(--color-model-wash);
  color: var(--color-model-ink);
  border-color: var(--color-model-border);
}

.guide .detail-link {
  justify-self: start;
}

@container spending (max-width: 680px) {
  .guide-total .guide-action {
    font-size: var(--text-base);
    text-wrap: balance;
  }

  .guide-total .guide-finding {
    text-wrap: pretty;
  }

  .guide-total {
    display: grid;
    grid-template-columns: 1fr auto;
    padding: 14px 16px;
    gap: 10px 4px;
  }

  .guide-help {
    grid-area: 1 / 2;
    align-self: start;
  }

  .guide-toggle {
    grid-column: 1 / -1;
    justify-self: start;
    min-height: 44px;
  }

  .band-sheet {
    padding: 16px;
  }

  .guide-list li {
    grid-template-columns: 1fr;
    justify-items: start;
  }
}
</style>
