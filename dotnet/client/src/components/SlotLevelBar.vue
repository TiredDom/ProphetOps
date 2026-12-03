<template>
  <div class="level-bar" role="group" aria-label="Filter packages by slots left">
    <button
      v-for="level in levels"
      :key="level.status"
      type="button"
      class="level"
      :aria-pressed="active.includes(level.status)"
      @click="emit('pick', level.status)"
    >
      <span class="level-top">
        <span class="record-badge" :class="'status-' + level.status.toLowerCase()">{{ level.status }}</span>
        <span class="level-count">{{ count(level.packages) }}</span>
      </span>
      <span v-if="level.range" class="level-range">{{ level.range }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PackageRow, SlotAlerts } from '../api';
import { count } from '../format';

/** What Critical, Low and Normal mean, how many packages are in each, and a filter for them. */
const props = defineProps<{
  packages: PackageRow[];
  alerts: SlotAlerts | null;
  active: string[];
}>();
const emit = defineEmits<{ pick: [string] }>();

function between(from: number, to: number): string {
  return from === to ? `${count(from)} left` : `${count(from)}–${count(to)} left`;
}

const levels = computed(() => {
  const a = props.alerts;
  const ranges: Record<string, string> = a
    ? {
        Critical: between(0, a.critical),
        Low: between(a.critical + 1, a.low),
        Normal: `${count(a.low + 1)}+ left`,
      }
    : {};
  return ['Critical', 'Low', 'Normal'].map((status) => ({
    status,
    range: ranges[status],
    packages: props.packages.filter((p) => p.status === status).length,
  }));
});
</script>

<style scoped>
.level-bar {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  overflow: hidden;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
}

.level {
  display: grid;
  align-content: center;
  gap: 3px;
  min-height: 56px;
  padding: 8px;
  border: 0;
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--transition-fast);
}

.level + .level {
  border-left: 1px solid var(--color-border);
}

.level:hover {
  background: var(--color-surface-hover);
}

.level:focus-visible {
  outline-offset: -3px;
}

.level[aria-pressed='true'] {
  background: var(--color-primary-soft);
}

.level-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.level-top .record-badge {
  gap: 5px;
  color: var(--color-text-primary);
}

.level-count {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 650;
  font-variant-numeric: lining-nums tabular-nums;
}

.level-range {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: lining-nums tabular-nums;
  white-space: nowrap;
}

.level[aria-pressed='true'] .level-range {
  color: var(--color-text-secondary);
}

@media (max-width: 359px) {
  .level {
    padding-inline: 6px;
  }
}

@media (min-width: 641px) {
  .level-bar {
    max-width: 520px;
  }

  .level {
    padding: 8px 14px;
  }
}
</style>
