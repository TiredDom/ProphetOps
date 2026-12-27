<template>
  <p v-if="compact && at >= 0" class="current-step" aria-current="step">Step {{ at + 1 }} of {{ BOOKING_STEPS.length }} · <strong>{{ status }}</strong></p>
  <ol v-else class="steps" aria-label="Booking progress">
    <li
      v-for="(step, index) in BOOKING_STEPS"
      :key="step"
      class="step"
      :class="{ done: index < at, now: index === at }"
      :aria-current="index === at ? 'step' : undefined"
    >
      <span class="step-mark" aria-hidden="true"><UiIcon v-if="index < at" name="check" :stroke-width="3" /></span>
      {{ step }}
    </li>
  </ol>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { BOOKING_STEPS } from '../bookingFlow';
import { useMediaQuery } from '../composables/useMediaQuery';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ status: string }>();
const compact = useMediaQuery('(max-width: 359px)');
const at = computed(() => BOOKING_STEPS.indexOf(props.status));
</script>

<style scoped>
.current-step {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.current-step strong {
  color: var(--color-primary);
}

.steps {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 6px;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 500;
}

.step + .step::before {
  content: '';
  position: absolute;
  top: 9px;
  right: calc(50% + 14px);
  left: calc(-50% + 14px);
  height: 2px;
  background: var(--color-border);
}

.step.done + .step::before {
  background: var(--color-primary);
}

.step-mark {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 2px solid var(--color-border-strong);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-surface);
  font-size: 11px;
}

.step.done .step-mark {
  border-color: var(--color-primary);
  background: var(--color-primary);
}

.step.now {
  color: var(--color-text-primary);
  font-weight: 600;
}

.step.now .step-mark {
  border-color: var(--color-primary);
  border-width: 6px;
}

</style>
