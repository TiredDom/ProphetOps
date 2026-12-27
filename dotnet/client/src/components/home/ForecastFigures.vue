<template>
  <dl v-if="month" class="forecast-figures">
    <div class="forecast-total">
      <dt>{{ steps.length }}-month total</dt>
      <dd>{{ formatConcisePeso(total) }}</dd>
    </div>
    <div class="forecast-month">
      <dt>
        <span v-if="isPeak">Peak · </span><span class="full-month">{{ month.monthLabel }}</span><span class="short-month">{{ shortMonth }}</span>
      </dt>
      <dd>{{ formatConcisePeso(month.value) }}</dd>
    </div>
    <div v-if="bounds" class="forecast-range">
      <dt>80% range for {{ monthName(month) }}</dt>
      <dd>{{ bounds }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ForecastData } from '../../api';
import { forecastTotal, monthName, peakStep, usableSteps } from '../../forecastFacts';
import { formatConcisePeso } from '../../forecastChart';

const props = defineProps<{ data: ForecastData; selectedStep?: number }>();
const steps = computed(() => usableSteps(props.data));
const total = computed(() => forecastTotal(props.data));
const peak = computed(() => peakStep(props.data));

// Inspecting a forecast point replaces both month-specific values. A flat series has no peak.
const month = computed(() =>
  steps.value.find((step) => step.step === props.selectedStep) ?? peak.value ?? steps.value[0]);
const isPeak = computed(() => !!peak.value && peak.value.step === month.value?.step);
const shortMonth = computed(() => month.value?.monthLabel.replace(/^([a-z]{3})[a-z]+/i, '$1'));
const bounds = computed(() => {
  const step = month.value;
  if (!step || !Number.isFinite(step.lower) || !Number.isFinite(step.upper)) return '';
  return [Math.min(step.lower, step.upper), Math.max(step.lower, step.upper)].map(formatConcisePeso).join(' – ');
});
</script>

<style scoped>
.forecast-figures {
  display: grid;
  grid-template-columns: 1fr 1.12fr 1.4fr;
  margin: 0;
  font-variant-numeric: lining-nums tabular-nums;
}

.forecast-figures > div + div {
  border-left: 1px solid var(--tint-model-on-shell);
  padding-left: clamp(16px, 3cqi, 40px);
}

dt {
  font-size: var(--text-base);
  line-height: 1.4;
  font-weight: 500;
  color: var(--color-on-shell-soft);
}

dd {
  margin: 4px 0 0;
  font-size: clamp(24px, 3.5cqi, 34px);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.2;
}

.forecast-month dd {
  color: var(--color-model-on-shell);
}

.forecast-range dd {
  font-size: clamp(19px, 2.85cqi, 28px);
  line-height: 1.45;
  font-weight: 550;
}

.short-month { display: none; }

@container overview (width < 680px) {
  .forecast-figures { grid-template-columns: 1fr 1.1fr; }
  dt { font-size: var(--text-sm); }
  .forecast-figures > .forecast-range {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    justify-content: space-between;
    align-items: baseline;
    border: 0;
    padding: 0;
    margin-top: 10px;
  }

  .forecast-range dd {
    font-size: var(--text-base);
    margin: 0;
  }
}

@container overview (width < 380px) {
  dt { font-size: var(--text-xs); }
  dd { font-size: clamp(19px, 7.4cqi, 24px); }
  .forecast-range dd { font-size: var(--text-sm); }
  .full-month { display: none; }
  .short-month { display: inline; }
  .forecast-figures > .forecast-month { padding-left: 10px; }
}
</style>
