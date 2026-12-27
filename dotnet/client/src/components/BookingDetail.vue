<template>
  <Drawer
    :open="open && booking !== null"
    :title="booking ? `Booking ${booking.id}` : 'Booking'"
    :heading="booking?.client"
    :subtitle="subtitle"
    @close="emit('close')"
  >
    <div v-if="booking" class="record-detail">
      <div v-if="booking.voided" class="detail-voided" role="note">
        <UiIcon name="void" class="detail-voided-icon" />
        <div>
          <p class="detail-voided-title">Voided</p>
          <p v-if="booking.voidReason">{{ booking.voidReason }}</p>
          <p>Left out of every total and the forecast.<template v-if="canManage"> Restoring it puts it back as it was.</template></p>
        </div>
      </div>

      <div v-else-if="booking.closed" class="detail-closed" role="note">
        <p class="detail-voided-title">{{ booking.bookingStatus }}</p>
        <p v-if="booking.closeReason">{{ booking.closeReason }}</p>
        <p v-if="booking.rebookedTo">
          Replaced by
          <button class="table-link" type="button" @click="emit('open', booking.rebookedTo)">{{ booking.rebookedTo }}</button>
        </p>
        <p>Left out of every total and the forecast, and holding no seats.</p>
        <div v-if="canManage" class="detail-closed-actions">
          <button v-if="canRefund" class="secondary-button compact-button" type="button" :disabled="busy !== ''" @click="emit('refund')">
            <UiIcon name="wallet" />
            {{ busy === 'refund' ? 'Saving…' : 'Mark as refunded' }}
          </button>
        </div>
      </div>

      <div class="detail-summary">
        <dl class="detail-cells">
          <div class="detail-cell">
            <dt>Booked value</dt>
            <dd class="detail-cell-value">
              <span :class="{ struck: !isCounted(booking) }">{{ peso(booking.grossRevenue) }}</span>
            </dd>
            <dd class="detail-cell-note">
              {{ count(booking.y) }}
              <template v-if="booking.packageId && isCounted(booking) && ['Pending', 'Reserved'].includes(booking.bookingStatus)">
                {{ booking.y === 1 ? 'seat' : 'seats' }} on hold
              </template>
              <template v-else>{{ booking.y === 1 ? 'passenger' : 'passengers' }}</template>
            </dd>
          </div>
          <div class="detail-cell">
            <dt>Payment</dt>
            <dd class="detail-cell-value is-state">
              <span class="record-badge" :class="badge(booking.paymentStatus)">{{ stateLabel(booking.paymentStatus) }}</span>
            </dd>
          </div>
        </dl>
        <div v-if="!booking.voided && !booking.closed" class="detail-band">
          <BookingSteps :status="booking.bookingStatus" />
        </div>
      </div>

      <p v-if="booking.paymentStatus === 'Partially Paid'" class="detail-note">Partial amounts aren’t tracked. Check receipts for the balance.</p>

      <div v-if="!asking && isCounted(booking) && (canMarkPaid || next || canChangePlans)" ref="quickActions" class="detail-actions" role="group" aria-label="Quick updates">
        <button
          v-if="canMarkPaid"
          class="secondary-button compact-button"
          type="button"
          :disabled="busy !== ''"
          @click="emit('mark-paid')"
        >
          <UiIcon name="wallet" />
          {{ busy === 'paid' ? 'Saving…' : 'Mark as paid' }}
        </button>
        <button
          v-if="next"
          class="secondary-button compact-button"
          type="button"
          :disabled="busy !== '' || block !== ''"
          :aria-describedby="block ? 'complete-note' : undefined"
          @click="emit('advance')"
        >
          <UiIcon name="check" />
          {{ busy === 'advance' ? 'Saving…' : next.label }}
        </button>
        <!-- Keep the two changes of plan together and name them on the trigger. -->
        <ActionMenu v-if="canChangePlans" label="Rebook or cancel" :items="planItems" />
        <p v-if="block" id="complete-note" class="detail-note">
          <template v-if="block === 'no-date'">
            <button type="button" class="table-link" :disabled="busy !== ''" @click="emit('add-travel-date')">Add the travel date</button>
            before completing this booking.
          </template>
          <template v-else>{{ blockNote }}</template>
        </p>
      </div>

      <p v-if="actionError" class="drawer-form-error" role="alert">{{ actionError }}</p>

      <ChangePlanPanel
        v-if="(asking === 'cancel' || asking === 'rebook') && isCounted(booking)"
        :key="asking"
        :mode="asking"
        :booking="booking"
        :packages="packages"
        :today="today"
        :busy="busy === 'close'"
        :error="closeError"
        @cancel="(reason) => emit('cancel-booking', reason)"
        @rebook="(plan) => emit('rebook', plan)"
      />

      <VoidPanel
        v-if="asking === 'void' && !booking.voided"
        noun="booking"
        lead="Void a booking that was recorded by mistake. It keeps its history, but leaves every total and the forecast, and any seats it holds go back to the package. If the client's plans changed, use Cancel or Rebook instead."
        placeholder="Duplicate entry, recorded in error"
        :busy="busy === 'void'"
        :error="voidError"
        @cancel="asking = ''"
        @confirm="(reason) => emit('void', reason)"
      />

      <dl class="detail-list">
        <div>
          <dt>Booking date</dt>
          <dd>{{ formatDate(booking.ds) }}</dd>
        </div>
        <div>
          <dt>Travel date</dt>
          <dd>{{ booking.travelDate ? formatDate(booking.travelDate) : 'Not set' }}</dd>
        </div>
        <div v-if="booking.rebookedFrom">
          <dt>Rebooked from</dt>
          <dd><button class="table-link" type="button" @click="emit('open', booking.rebookedFrom)">{{ booking.rebookedFrom }}</button></dd>
        </div>
        <div>
          <dt>Trip</dt>
          <dd>{{ booking.packageId == null ? 'Tailored (custom) trip' : `Ready-made package ${booking.packageId}` }}</dd>
        </div>
        <div>
          <dt>Staff</dt>
          <dd>{{ booking.staffAssigned || 'Not recorded' }}</dd>
        </div>
        <div>
          <dt>Recorded from</dt>
          <dd>{{ booking.source }}</dd>
        </div>
        <div v-if="booking.notes">
          <dt>Notes</dt>
          <dd>{{ booking.notes }}</dd>
        </div>
      </dl>

      <RecordHistory v-if="canSeeHistory" entity-type="Booking" :code="booking.id" :version="historyVersion" />
    </div>

    <template v-if="booking" #footer>
      <template v-if="(asking === 'cancel' || asking === 'rebook') && isCounted(booking)">
        <button class="secondary-button" type="button" :disabled="busy !== ''" @click="keepPlans">Keep as is</button>
        <button
          :class="asking === 'rebook' ? 'primary-button' : 'danger-button'"
          type="submit"
          form="booking-plan"
          :disabled="busy !== ''"
        >
          {{ busy === 'close' ? 'Saving…' : asking === 'rebook' ? 'Rebook' : 'Cancel booking' }}
        </button>
      </template>
      <template v-else-if="booking.voided">
        <span class="footer-spacer"></span>
        <button v-if="canManage" class="primary-button" type="button" :disabled="busy !== ''" @click="emit('restore')">
          <UiIcon name="restore" />
          {{ busy === 'restore' ? 'Restoring…' : 'Restore booking' }}
        </button>
      </template>
      <template v-else-if="!asking">
        <button v-if="canManage" class="danger-outline-button" type="button" :disabled="busy !== ''" @click="asking = 'void'">
          <UiIcon name="void" />
          Void booking
        </button>
        <span class="footer-spacer"></span>
        <button v-if="booking.closed && canManage" class="primary-button" type="button" :disabled="busy !== ''" @click="emit('reopen')">
          <UiIcon name="restore" />
          {{ busy === 'reopen' ? 'Reopening…' : 'Reopen booking' }}
        </button>
        <button v-else-if="!booking.closed" class="primary-button" type="button" :disabled="busy !== ''" aria-keyshortcuts="E" @click="emit('edit')">
          <UiIcon name="pencil" />
          Edit booking
        </button>
      </template>
    </template>
  </Drawer>
</template>

<script lang="ts">
export type BookingBusy = '' | 'paid' | 'advance' | 'close' | 'reopen' | 'refund' | 'void' | 'restore';
</script>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { Booking, PackageOption } from '../api';
import { completeBlock, isCounted, nextStep } from '../bookingFlow';
import { count, peso, stateLabel } from '../format';
import { formatDate } from '../periods';
import ActionMenu, { type ActionMenuItem } from './ActionMenu.vue';
import BookingSteps from './BookingSteps.vue';
import ChangePlanPanel from './ChangePlanPanel.vue';
import Drawer from './Drawer.vue';
import RecordHistory from './RecordHistory.vue';
import UiIcon from './UiIcon.vue';
import VoidPanel from './VoidPanel.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    booking: Booking | null;
    packages: PackageOption[];
    today: string;
    canManage: boolean;
    canSeeHistory: boolean;
    historyVersion?: number;
    busy?: BookingBusy;
    voidError?: string;
    closeError?: string;
    actionError?: string;
  }>(),
  { historyVersion: 0, busy: '', voidError: '', closeError: '', actionError: '' },
);

const emit = defineEmits<{
  close: [];
  edit: [];
  'add-travel-date': [];
  'mark-paid': [];
  advance: [];
  open: [string];
  'cancel-booking': [string];
  rebook: [{ reason: string; travelDate: string; packageId: string | null }];
  reopen: [];
  refund: [];
  restore: [];
  void: [string];
}>();

const asking = ref<'' | 'cancel' | 'rebook' | 'void'>('');
const quickActions = ref<HTMLElement | null>(null);

async function keepPlans() {
  asking.value = '';
  await nextTick();
  quickActions.value?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.focus();
}

/** The code, then the trip: the heading is the client's name. */
const subtitle = computed(() => {
  const b = props.booking;
  if (!b) return '';
  return [b.id, b.package, b.destination].filter(Boolean).join(' · ');
});

const canMarkPaid = computed(() => props.booking !== null && props.booking.paymentStatus !== 'Paid');
const canChangePlans = computed(() => props.booking !== null && props.booking.bookingStatus !== 'Completed');
const planItems = computed<ActionMenuItem[]>(() => [
  { label: 'Rebook', hint: 'New date or package', icon: 'calendar', run: () => (asking.value = 'rebook') },
  { label: 'Cancel booking', hint: 'The client is not going', icon: 'close', run: () => (asking.value = 'cancel') },
]);
const canRefund = computed(
  () => props.booking?.bookingStatus === 'Cancelled' && ['Paid', 'Partially Paid'].includes(props.booking.paymentStatus),
);
const next = computed(() => (props.booking ? nextStep(props.booking) : null));
const block = computed(() => (props.booking ? completeBlock(props.booking, props.today) : ''));
const blockNote = computed(() => {
  if (block.value === 'unpaid') return 'It can be completed once it is fully paid.';
  return `It can be completed from ${formatDate(props.booking?.travelDate ?? '')}, the travel date.`;
});

// A different booking, or the panel reopening, starts without a half-finished question.
watch(
  () => [props.open, props.booking?.id, props.booking?.closed, props.booking?.voided],
  () => {
    asking.value = '';
  },
);

function badge(value: string): string {
  return 'status-' + value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
</script>

<style scoped>
@media (max-width: 400px) {
  .detail-actions > button {
    flex: 1 1 auto;
    padding-inline: 8px;
  }

  .detail-actions > button .ui-icon {
    display: none;
  }
}

@media (max-width: 359px) {
  .detail-cell {
    padding-inline: 10px;
  }

  .detail-cell-value {
    font-size: var(--text-md);
  }

  .detail-cell-value .record-badge {
    white-space: normal;
  }
}

.detail-closed {
  display: grid;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.detail-closed-actions:not(:empty) {
  margin-top: 6px;
}
</style>
