<template>
  <div class="attention-links" :class="{ standalone }" aria-live="polite" aria-atomic="true">
    <div v-if="state.clear || state.empty" class="queue-status">
      <UiIcon :name="state.empty ? 'calendar' : 'check'" :stroke-width="2.4" />
      <span v-if="state.empty">No bookings or packages yet</span>
      <span v-else>All clear<span class="clear-detail"> · No payment or slot alerts</span></span>
    </div>
    <nav v-if="unpaid || low" class="queue-actions" aria-label="Needs attention" :class="{ large: (unpaid ?? 0) > 99 || (low ?? 0) > 99 }">
      <RouterLink
        v-if="unpaid"
        :to="{ path: '/bookings', query: { payment: 'unpaid' } }"
        :aria-label="`Payment follow-up for ${count(unpaid)} unpaid ${unpaid === 1 ? 'booking' : 'bookings'}`"
      >
        <strong>{{ count(unpaid) }}</strong>
        <span>Payment <span class="keep-word">follow-up</span></span>
        <UiIcon name="chevron-right" />
      </RouterLink>
      <RouterLink v-if="low" :to="{ path: '/packages', query: { stock: 'low' } }">
        <strong>{{ count(low) }}</strong>
        <span>{{ low === 1 ? 'Package' : 'Packages' }} low on slots</span>
        <UiIcon name="chevron-right" />
      </RouterLink>
    </nav>
    <div v-if="state.warning" class="queue-status problem">
      <UiIcon name="alert" />
      <span>{{ state.warning }}</span>
      <button type="button" :disabled="busy" @click="$emit('retry')">{{ busy ? 'Checking…' : 'Retry' }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { count } from '../../format';
import UiIcon from '../UiIcon.vue';
import type { AttentionState } from './attention';

const props = defineProps<{ state: AttentionState; busy: boolean; standalone?: boolean }>();
defineEmits<{ retry: [] }>();
const unpaid = computed(() => props.state.unpaid?.count);
const low = computed(() => props.state.low?.length);
</script>

<style scoped>
.attention-links {
  display: grid;
  min-width: 0;
  align-items: center;
  gap: 4px;
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.3;
  color: var(--color-model-on-shell);
  --focus: var(--color-model-on-shell);
  overflow-wrap: anywhere;
}

.attention-links.standalone {
  color: var(--color-model-ink);
  --focus: var(--color-ring);
  justify-self: start;
  max-width: 100%;
}

.queue-status {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 32px;
}

.queue-status .ui-icon { flex: none; font-size: 18px; }
.problem { color: var(--color-on-shell-warning); }
.standalone .problem { color: var(--tone-warning-ink); }

.problem button {
  flex: none;
  min-height: 44px;
  white-space: nowrap;
  margin-left: auto;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.queue-actions {
  display: flex;
  align-items: stretch;
  background: #1C3458;
  border: 1px solid #405678;
  border-radius: var(--radius-md);
  color: var(--color-on-shell);
  font-variant-numeric: tabular-nums;
}

.queue-actions a {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 46px;
  padding: 9px 13px 9px 14px;
  border-radius: inherit;
  color: inherit;
  text-decoration: none;
  transition: background var(--transition-fast);
}

.queue-actions a:not(:last-child) { border-radius: var(--radius-md) 0 0 var(--radius-md); }
.queue-actions a + a { border-radius: 0 var(--radius-md) var(--radius-md) 0; }
.queue-actions a + a::before {
  content: '';
  position: absolute;
  inset: 9px auto 9px 0;
  border-left: 1px solid #496080;
}

.queue-actions strong {
  font-size: 21px;
  font-weight: 680;
  line-height: 1;
  color: var(--color-on-shell-warning);
}

.keep-word { white-space: nowrap; }

.queue-actions .ui-icon {
  margin-left: auto;
  flex: none;
  color: var(--color-on-shell-muted);
  font-size: 16px;
  transition: transform var(--transition-fast);
}

.queue-actions a:hover { background: #304D75; }
.queue-actions a:active { background: var(--color-shell); }
.queue-actions a:hover .ui-icon { transform: translateX(2px); color: var(--color-on-shell); }
.attention-links :is(a, button):focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  z-index: 1;
}

@container overview (width < 740px) {
  .queue-actions { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; }
  .queue-actions a { padding-inline: 12px; }
}

@container overview (width < 580px) {
  .queue-actions a { padding: 9px 10px; min-height: 52px; gap: 8px; font-size: var(--text-xs); }
  .queue-actions strong { font-size: 20px; }
  .queue-actions .ui-icon { font-size: 14px; }
}

@container overview (width < 310px) {
  .clear-detail { display: none; }
  .queue-actions:not(.large) a:not(:only-child) { display: grid; grid-template-columns: 1fr auto; align-content: start; gap: 5px; }
  .queue-actions:not(.large) a:not(:only-child) > span { grid-column: 1 / -1; grid-row: 2; }
}

@container overview (width < 410px) {
  .queue-actions.large { grid-auto-flow: row; grid-template-columns: minmax(0, 1fr); }
  .queue-actions.large a { min-height: 44px; border-radius: inherit; }
  .queue-actions.large a + a::before { inset: 0 10px auto; border: 0; border-top: 1px solid #496080; }
}

@media (max-width: 560px) {
  .attention-links.standalone { justify-self: stretch; }
  .standalone .queue-actions { flex-direction: column; }
  .standalone .queue-actions a { border-radius: inherit; }
  .standalone .queue-actions a + a::before { inset: 0 10px auto; border: 0; border-top: 1px solid #496080; }
}
</style>
