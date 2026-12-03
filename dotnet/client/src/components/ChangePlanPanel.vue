<template>
  <div ref="root" class="plan-panel" role="group" :aria-label="rebooking ? 'Rebook this booking' : 'Cancel this booking'">
    <p class="plan-lead">
      {{
        rebooking
          ? 'This closes the booking and makes a new one in its place, with the same client and passengers. The two stay linked.'
          : 'The booking stays on record as cancelled. Its seats go back to the package, and it leaves every total and the forecast.'
      }}
    </p>

    <FormField id="plan-reason" label="What happened?" v-slot="f">
      <select :id="f.id" ref="firstInput" v-model="reason">
        <option value="" disabled>Choose a reason</option>
        <option v-for="option in reasons" :key="option" :value="option">{{ option }}</option>
      </select>
    </FormField>

    <FormField id="plan-details" label="Details" :optional="reason !== OTHER" v-slot="f">
      <input :id="f.id" v-model.trim="details" maxlength="120" placeholder="e.g. Typhoon warning, ferries stopped" />
    </FormField>

    <template v-if="rebooking">
      <FormField id="plan-date" label="New travel date" v-slot="f">
        <input :id="f.id" v-model="travelDate" type="date" :min="today" />
      </FormField>

      <FormField id="plan-package" label="Package" :hint="priceHint" v-slot="f">
        <select :id="f.id" v-model="packageId" :aria-describedby="f.describedBy">
          <option v-if="booking.packageId == null" :value="null">{{ booking.package }} (same trip)</option>
          <option v-for="choice in choices" :key="choice.id" :value="choice.id" :disabled="choice.full">{{ choice.label }}</option>
        </select>
      </FormField>
    </template>

    <p v-if="error" class="drawer-form-error" role="alert">{{ error }}</p>

    <div class="void-actions">
      <button class="secondary-button" type="button" :disabled="busy" @click="emit('back')">Keep as is</button>
      <button :class="rebooking ? 'primary-button' : 'danger-button'" type="button" :disabled="busy || !ready" @click="submit">
        {{ busy ? 'Saving…' : rebooking ? 'Rebook' : 'Cancel booking' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import type { Booking, PackageOption } from '../api';
import { count, peso } from '../format';
import FormField from './FormField.vue';

/** Asks why a booking's plans changed, and for a rebooking, when and on which package it goes instead. */
const props = defineProps<{
  mode: 'cancel' | 'rebook';
  booking: Booking;
  packages: PackageOption[];
  today: string;
  busy: boolean;
  error?: string;
}>();
const emit = defineEmits<{
  back: [];
  cancel: [string];
  rebook: [{ reason: string; travelDate: string; packageId: string | null }];
}>();

const OTHER = 'Other';
const rebooking = computed(() => props.mode === 'rebook');
const reasons = computed(() => [
  rebooking.value ? 'Client asked to move' : 'Client cancelled',
  'Bad weather or disaster',
  'Supplier or airline problem',
  OTHER,
]);

const root = ref<HTMLElement | null>(null);
const firstInput = ref<HTMLSelectElement | null>(null);
const reason = ref('');
const details = ref('');
const travelDate = ref('');
const packageId = ref<string | null>(props.booking.packageId);

const choices = computed(() =>
  props.packages.map((p) => {
    // The booking's own seats are free again once it closes.
    const free = p.availableSlots + (p.id === props.booking.packageId ? props.booking.y : 0);
    return {
      id: p.id,
      full: free < props.booking.y,
      label: `${p.packageName} · ${free <= 0 ? 'full' : `${count(free)} ${free === 1 ? 'slot' : 'slots'} left`}`,
    };
  }),
);

const priceHint = computed(() => {
  const p = props.packages.find((option) => option.id === packageId.value);
  if (!p || p.id === props.booking.packageId) return `The price stays ${peso(props.booking.grossRevenue)}.`;
  return `The price becomes ${peso(p.basePrice * props.booking.y)} (${count(props.booking.y)} × ${peso(p.basePrice)}).`;
});

const ready = computed(
  () => reason.value !== '' && (reason.value !== OTHER || details.value !== '') && (!rebooking.value || travelDate.value !== ''),
);

function submit() {
  if (!ready.value) return;
  const why = reason.value === OTHER ? details.value : [reason.value, details.value].filter(Boolean).join(': ');
  if (rebooking.value) emit('rebook', { reason: why, travelDate: travelDate.value, packageId: packageId.value });
  else emit('cancel', why);
}

onMounted(async () => {
  await nextTick();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.value?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  firstInput.value?.focus({ preventScroll: true });
});
</script>

<style scoped>
.plan-panel {
  display: grid;
  gap: 12px;
  padding: var(--space-4);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
}

.plan-lead {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.plan-panel .drawer-form-error {
  margin: 0;
}
</style>
