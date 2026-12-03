<template>
  <div class="demo-switch" role="group" aria-label="Demo view">
    <button
      v-for="option in options"
      :key="option.label"
      type="button"
      class="demo-option"
      :aria-pressed="demoSeason === option.season"
      @click="chooseDemoSeason(option.season)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { chooseDemoSeason, demoSeason, type DemoSeason } from '../demoView';

const options: { season: DemoSeason | null; label: string }[] = [
  { season: null, label: 'Actual' },
  { season: 'good', label: 'Good months' },
  { season: 'slow', label: 'Slow months' },
];
</script>

<style scoped>
.demo-switch {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
}

.demo-option {
  min-height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.demo-option:hover {
  background: var(--color-surface-sunken);
}

.demo-option[aria-pressed='true'] {
  background: var(--color-primary);
  color: var(--color-on-shell);
}

.demo-option:focus-visible {
  outline: 2px solid var(--color-ring);
  outline-offset: 2px;
}

@media (max-width: 760px) {
  .demo-switch {
    display: flex;
    width: 100%;
  }

  .demo-option {
    flex: 1 1 auto;
    min-height: 40px;
    padding: 0 8px;
  }
}
</style>
