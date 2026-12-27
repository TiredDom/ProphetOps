<template>
  <nav v-if="unpaid || low" class="attention-links" aria-label="Needs attention">
    <RouterLink v-if="unpaid" :to="{ path: '/bookings', query: { payment: 'unpaid' } }">
      <UiIcon name="wallet" />
      <span>{{ unpaid }} unpaid {{ unpaid === 1 ? 'booking' : 'bookings' }}</span>
    </RouterLink>
    <RouterLink v-if="low" :to="{ path: '/packages', query: { stock: 'low' } }">
      <UiIcon name="ticket" />
      <span>{{ low }} {{ low === 1 ? 'package' : 'packages' }} low on slots</span>
    </RouterLink>
  </nav>
</template>

<script setup lang="ts">
import UiIcon from '../UiIcon.vue';

defineProps<{ unpaid: number; low: number }>();
</script>

<style scoped>
.attention-links {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: var(--text-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.attention-links a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  color: inherit;
  text-underline-offset: 4px;
  text-decoration-color: color-mix(in srgb, currentColor 50%, transparent);
}

.attention-links a:hover {
  text-decoration-color: currentColor;
}

.attention-links a:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.attention-links .ui-icon {
  flex: none;
  font-size: 16px;
}

@media (max-width: 480px) {
  .attention-links {
    gap: 12px;
    line-height: 1.4;
  }

  .attention-links a {
    min-height: 44px;
    text-wrap: balance;
  }
}
</style>
