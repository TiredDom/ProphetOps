<template>
  <div ref="readout" class="month-readout" role="status" aria-atomic="true">
    <p class="month-line">
      <strong>{{ entry.fullDate }}</strong>
      <span v-if="change" class="month-change">{{ change }}</span>
    </p>
    <dl>
      <div class="month-line">
        <dt>{{ sample ? 'Sample ' : '' }}{{ entry.isForecast ? 'Forecast' : 'Recorded' }} {{ noun }}</dt>
        <dd><strong>{{ amount }}</strong></dd>
      </div>
      <div v-if="entry.isForecast" class="month-line">
        <dt>80% range</dt>
        <dd>{{ range }}</dd>
      </div>
      <template v-else-if="expenses">
        <div class="month-line">
          <dt>Recorded expenses</dt>
          <dd><strong>{{ peso(expenses.total) }}</strong></dd>
        </div>
        <div v-for="category in expenses.categories" :key="category.name" class="month-line expense-category">
          <dt>{{ category.name }}</dt>
          <dd>{{ peso(category.amount) }}</dd>
        </div>
      </template>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type { OverviewChartEntry } from '../../forecastChart';
import { peso } from '../../format';

const props = defineProps<{
  entry: OverviewChartEntry;
  selectedMonth: number;
  sample: boolean;
  noun: string;
  amount: string;
  change: string;
  range: string;
  expenses: { total: number; categories: { name: string; amount: number }[] } | null;
}>();

const readout = ref<HTMLElement | null>(null);

// Keep a committed selection clear of the phone's tab bar without scrolling on hover.
watch(() => props.selectedMonth, (index) => {
  if (index === props.entry.index) readout.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}, { flush: 'post' });
</script>

<style scoped>
.month-readout {
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border-subtle);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-variant-numeric: lining-nums tabular-nums;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.month-readout dl,
.month-readout dd {
  margin: 0;
}

.month-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
}

.month-line strong {
  color: var(--color-primary);
  font-weight: 650;
}

.month-line dd {
  margin-left: auto;
  color: var(--color-text-primary);
  text-align: right;
}

.month-change {
  color: var(--color-model-ink);
  font-size: var(--text-xs);
  font-weight: 600;
}

.month-readout.with-arrows {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}

.with-arrows > .month-line {
  min-height: 44px;
  margin: 0 48px var(--space-2);
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
}

.with-arrows > .month-line strong {
  font-size: var(--text-base);
}

.expense-category {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

@media (max-width: 1024px) {
  .month-readout {
    scroll-margin-bottom: calc(var(--tab-bar-height) + env(safe-area-inset-bottom, 0px) + var(--space-3));
  }
}
</style>
