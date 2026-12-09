<template>
  <div class="ledger-split is-levels" role="group" aria-label="Packages by slots left">
    <button
      v-for="level in levels"
      :key="level.status"
      type="button"
      class="split-card is-level"
      :class="[level.tone, { 'is-dim': active.length > 0 && !level.pressed, 'is-zero': level.packages === 0 }]"
      :aria-pressed="level.pressed"
      :disabled="level.packages === 0 && !level.pressed"
      :title="level.title"
      @click="emit('pick', level.status)"
    >
      <span class="split-name">{{ level.status }}</span>
      <span class="split-share">
        <span v-if="level.range" class="level-range">{{ level.range }}</span>
        <UiIcon v-if="level.pressed && active.length === 1" name="close" class="split-clear" />
      </span>
      <span class="split-amount">{{ count(level.packages) }} <span class="split-unit">{{ level.packages === 1 ? 'package' : 'packages' }}</span></span>
      <span class="split-track" aria-hidden="true">
        <span class="split-fill" :style="{ width: `${level.share}%` }"></span>
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PackageRow, SlotAlerts } from '../api';
import { count } from '../format';
import UiIcon from './UiIcon.vue';

/**
 * Critical, Low and Normal as three cards: what each means in slots left, how many of the packages
 * given are at that level, and their share as a bar in the level's colour. A card is also the filter.
 */
const props = defineProps<{
  packages: PackageRow[];
  alerts: SlotAlerts | null;
  active: string[];
}>();
const emit = defineEmits<{ pick: [string] }>();

const TONES: Record<string, string> = { Critical: 'is-critical', Low: 'is-low', Normal: 'is-normal' };

function between(from: number, to: number): string {
  return from === to ? `${count(from)} left` : `${count(from)}–${count(to)} left`;
}

function packagesLabel(n: number): string {
  return `${count(n)} ${n === 1 ? 'package' : 'packages'}`;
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
  const total = props.packages.length;
  return ['Critical', 'Low', 'Normal'].map((status) => {
    const packages = props.packages.filter((p) => p.status === status).length;
    const pressed = props.active.includes(status);
    const range = ranges[status];
    const name = status.toLowerCase();
    // "Low on slots", from Home and search, picks Critical and Low together: a click on either then
    // narrows to that one, so only a lone pick says a second click shows every level.
    const title = !pressed
      ? `${status}: ${packagesLabel(packages)}${range ? `, ${range}` : ''}`
      : props.active.length === 1
        ? `Showing ${name} packages only. Click again for every level.`
        : `Click to show ${name} packages only.`;
    return {
      status,
      range,
      packages,
      pressed,
      title,
      tone: TONES[status],
      share: total > 0 ? Math.round((packages / total) * 100) : 0,
    };
  });
});
</script>

<style scoped>
.ledger-split.is-levels {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

/* The amount is a count with its word, so its column is wider than a sum of money's. */
.split-card.is-level {
  grid-template-columns: 5.6rem minmax(0, 1fr) auto;
}

.split-card.is-level .split-share {
  gap: 5px;
}

.split-unit {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  letter-spacing: 0;
}

/* Each level's bar in the colour of its status dot in the list below. */
.split-card.is-critical .split-fill {
  background: var(--color-danger);
}

.split-card.is-low .split-fill {
  background: var(--color-warning);
}

.split-card.is-normal .split-fill {
  background: var(--color-success);
}

/* Narrow: the three levels still fit across, so they stay one row rather than scrolling. Each cell
   gives its name a line of its own, then the count with the range, then the bar. */
@container ledger-summary (max-width: 599px) {
  .ledger-split.is-levels {
    display: grid;
    overflow: visible;
    padding: 0;
    -webkit-mask-image: none;
    mask-image: none;
  }

  .split-card.is-level {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas:
      "name name"
      "amount share"
      "track track";
    gap: 2px 6px;
    padding: 8px 10px 10px 16px;
  }

  .split-card.is-level .split-share {
    justify-content: flex-end;
  }

  .split-card.is-level .split-track {
    margin-top: 4px;
  }

  .split-card.is-level .split-clear {
    display: none;
  }

  .split-unit {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}

/* The smallest phones: no room for the count and its range side by side, so each has its own line. */
@container ledger-summary (max-width: 289px) {
  .split-card.is-level {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "name"
      "amount"
      "share"
      "track";
  }

  .split-card.is-level .split-share {
    justify-content: flex-start;
  }
}
</style>
