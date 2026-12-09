<template>
  <Drawer
    :open="open && pkg !== null"
    :title="pkg ? `Package ${pkg.id}` : 'Package'"
    :heading="pkg?.packageName"
    :subtitle="subtitle"
    @close="emit('close')"
  >
    <template v-if="pkg?.imageUrl" #lead>
      <button type="button" class="package-thumb" :aria-label="`View photo of ${pkg.packageName}`" @click="emit('view-photo')">
        <img :src="pkg.imageUrl" alt="" />
      </button>
    </template>

    <div v-if="pkg" class="record-detail">
      <div class="detail-summary">
        <dl class="detail-cells">
          <div class="detail-cell">
            <dt>Price</dt>
            <dd class="detail-cell-value">{{ peso(pkg.basePrice) }}</dd>
            <dd class="detail-cell-note">per passenger</dd>
          </div>
          <div class="detail-cell">
            <dt>Status</dt>
            <dd class="detail-cell-value is-state">
              <span class="record-badge" :class="badge(pkg.status)">{{ stateLabel(pkg.status) }}</span>
            </dd>
          </div>
        </dl>
        <div class="detail-band package-slots">
          <span class="slot-meter" aria-hidden="true">
            <span class="slot-sold" :style="{ width: share(pkg.soldCount) }"></span>
            <span class="slot-reserved" :style="{ width: share(pkg.reservedCount) }"></span>
          </span>
          <div class="seat-key">
            <ul class="seat-key-parts">
              <li v-for="part in seatParts" :key="part.label" :title="part.hint">
                <span class="seat-swatch" :class="part.tone" aria-hidden="true"></span>
                <span><strong :class="part.ink">{{ count(part.value) }}</strong> {{ part.label }}</span>
              </li>
            </ul>
            <p class="seat-key-total"><strong>{{ count(capacity) }}</strong> in all</p>
          </div>
        </div>
      </div>

      <div class="detail-actions">
        <RouterLink
          v-if="canBook && pkg.availableSlots > 0"
          class="secondary-button compact-button"
          :to="{ path: '/bookings', query: { new: '1', package: pkg.id } }"
        >
          <UiIcon name="plus" /> Book this package
        </RouterLink>
        <RouterLink class="secondary-button compact-button" :to="{ path: '/bookings', query: { pkg: pkg.id } }">
          See its bookings <UiIcon name="arrow-right" />
        </RouterLink>
      </div>

      <section class="who-booked" aria-labelledby="who-booked-title">
        <div class="detail-section-head">
          <h3 id="who-booked-title" class="detail-section-title">Who booked</h3>
          <p v-if="bookingsState === 'ready' && activeBookings.length > 0" class="detail-section-aside">
            {{ count(activeBookings.length) }} {{ activeBookings.length === 1 ? 'booking' : 'bookings' }} ·
            {{ count(passengerTotal) }} {{ passengerTotal === 1 ? 'passenger' : 'passengers' }} in all
          </p>
        </div>

        <Skeleton v-if="bookingsState === 'loading'" :rows="3" />

        <p v-else-if="bookingsState === 'error'" class="who-error" role="alert">
          We could not load the bookings.
          <button type="button" class="field-note-action" @click="emit('retry-bookings')">Try again</button>
        </p>

        <template v-else>
          <p v-if="activeBookings.length === 0" class="demand-text">No one has booked this package yet.</p>
          <template v-else>
            <!-- Two lines a booking: who, how many and how much; then which booking, its date and its
                 step. Its payment is a click away, on the booking itself. -->
            <ul class="who-list">
              <li v-for="b in shownBookings" :key="b.id" class="who-row">
                <div class="who-top">
                  <span class="who-name">
                    <RouterLink class="who-client" :to="{ path: '/bookings', query: { q: b.client } }">{{ b.client }}</RouterLink>
                    <span class="who-size">· {{ count(b.y) }} {{ b.y === 1 ? 'passenger' : 'passengers' }}</span>
                  </span>
                  <span class="who-amount">{{ peso(b.grossRevenue) }}</span>
                </div>
                <div class="who-meta">
                  <span class="who-facts">
                    <RouterLink class="who-open" :to="{ path: '/bookings', query: { open: b.id } }">
                      {{ b.id }}<span class="visually-hidden"> for {{ b.client }}, open this booking</span>
                    </RouterLink>
                    · {{ whenLabel(b) }}
                  </span>
                  <span class="record-badge" :class="badge(b.bookingStatus)">{{ stateLabel(b.bookingStatus) }}</span>
                </div>
              </li>
            </ul>
            <RouterLink
              v-if="activeBookings.length > shownBookings.length"
              class="detail-link who-all"
              :to="{ path: '/bookings', query: { pkg: pkg.id } }"
            >
              See all {{ count(activeBookings.length) }} bookings <UiIcon name="arrow-right" />
            </RouterLink>
          </template>
          <p v-if="setAsideCount > 0" class="demand-note">
            {{ count(setAsideCount) }} cancelled or removed {{ setAsideCount === 1 ? 'booking' : 'bookings' }} not counted.
          </p>
        </template>
      </section>

      <section v-if="demand" class="demand" aria-labelledby="demand-title">
        <h3 id="demand-title" class="detail-section-title">
          <UiIcon name="forecast" class="demand-mark" />
          Expected demand
        </h3>

        <p v-if="demand.status === 'no-history'" class="demand-text">
          No passengers were booked on this package<template v-if="basis"> from {{ basis.from }} to {{ basis.to }}</template>,
          so there is nothing to estimate its demand from.
        </p>

        <template v-else>
          <p class="demand-text">
            About <strong class="model-figure">{{ passengers(demand.expected.value) }}</strong> are expected
            {{ span }} ({{ whole(demand.expected.lower) }} to {{ whole(demand.expected.upper) }}), going by its
            {{ percent(demand.share) }} share of the passengers booked<template v-if="basis"> from {{ basis.from }} to {{ basis.to }}</template>.
          </p>
          <p class="demand-verdict" :class="demand.status">{{ verdict }}</p>

          <div v-if="demand.price" class="price-idea">
            <p class="price-line">
              {{ demand.price.kind === 'raise' ? 'Price to consider:' : 'A limited offer to consider:' }}
              <strong>{{ peso(demand.price.suggestedPrice) }}</strong> <span class="price-change">{{ signed(demand.price.changePercent) }}</span>
              instead of {{ peso(demand.price.currentPrice) }}.
            </p>
            <p class="price-note">Bookings already made keep their prices, and nothing changes until you save the package.</p>
            <button type="button" class="secondary-button price-use" @click="emit('use-price', demand.price.suggestedPrice)">
              Use this price
            </button>
          </div>

          <p class="demand-note">
            An estimate: packages have no travel dates, so this sets passengers booked by month against the slots open
            today.
          </p>
        </template>
      </section>

      <dl class="detail-list">
        <div>
          <dt>Inclusions</dt>
          <dd>{{ pkg.inclusions || 'Not listed' }}</dd>
        </div>
      </dl>

      <RecordHistory v-if="canSeeHistory" entity-type="TravelPackage" :code="pkg.id" :version="historyVersion" />
    </div>

    <template v-if="pkg && canEdit" #footer>
      <span class="footer-spacer"></span>
      <button class="primary-button" type="button" aria-keyshortcuts="E" @click="emit('edit')">
        <UiIcon name="pencil" />
        Edit package
      </button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Booking, PackageDemand, PackageRow } from '../api';
import { count, peso, stateLabel } from '../format';
import { formatDate } from '../periods';
import Drawer from './Drawer.vue';
import Skeleton from './Skeleton.vue';
import RecordHistory from './RecordHistory.vue';
import UiIcon from './UiIcon.vue';

/**
 * `demand` is this package's part of the passenger forecast, for Owner and Admin; `demandMonths` the
 * months it covers and `basis` the twelve months its share comes from.
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    pkg: PackageRow | null;
    canSeeHistory: boolean;
    canBook: boolean;
    canEdit: boolean;
    historyVersion?: number;
    demand?: PackageDemand | null;
    demandMonths?: string[];
    basis?: { from: string; to: string } | null;
    /** Every booking on this package, voided and closed ones included; null until loaded. */
    bookings?: Booking[] | null;
    bookingsState?: 'loading' | 'ready' | 'error';
  }>(),
  { historyVersion: 0, demand: null, demandMonths: () => [], basis: null, bookings: null, bookingsState: 'ready' },
);

const emit = defineEmits<{ close: []; edit: []; 'view-photo': []; 'use-price': [price: number]; 'retry-bookings': [] }>();

const MAX_ROWS = 8;

const activeBookings = computed(() =>
  (props.bookings ?? [])
    .filter((b) => !b.voided && !b.closed)
    .sort((a, b) => b.ds.localeCompare(a.ds) || b.id.localeCompare(a.id, undefined, { numeric: true })),
);
const shownBookings = computed(() => activeBookings.value.slice(0, MAX_ROWS));
const passengerTotal = computed(() => activeBookings.value.reduce((sum, b) => sum + b.y, 0));
const setAsideCount = computed(() => (props.bookings ?? []).length - activeBookings.value.length);

function whenLabel(b: Booking): string {
  return b.travelDate ? `Travels ${formatDate(b.travelDate)}` : `Booked ${formatDate(b.ds)}`;
}

const span = computed(() => {
  const months = props.demandMonths;
  if (months.length === 0) return 'over the coming months';
  if (months.length === 1) return `in ${months[0]}`;
  return `from ${months[0]} to ${months[months.length - 1]}`;
});

const verdict = computed(() => {
  const d = props.demand;
  if (!d) return '';
  if (d.openSlots === 0) return 'It is full, so these passengers would need slots added.';
  const slots = `${count(d.openSlots)} open ${d.openSlots === 1 ? 'slot' : 'slots'}`;
  if (d.status === 'likely-short') return `That is more than its ${slots} even at the low end: likely to run short.`;
  if (d.status === 'could-short') return `The high end is more than its ${slots}: it could run short.`;
  // The verdict carries the reason for a suggested price, so the price box need not repeat it.
  if (d.price?.kind === 'offer') return `Even the high end would fill no more than half of its ${slots}.`;
  return `Its ${slots} cover even the high end.`;
});

function whole(value: number): string {
  return count(Math.round(value));
}

function passengers(value: number): string {
  const n = Math.round(value);
  return `${count(n)} ${n === 1 ? 'passenger' : 'passengers'}`;
}

function percent(share: number): string {
  const value = Math.round(share * 1000) / 10;
  return `${value.toFixed(value < 10 ? 1 : 0).replace(/\.0$/, '')}%`;
}

function signed(change: number): string {
  return `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(change % 1 === 0 ? 0 : 1)}%`;
}

const capacity = computed(() => {
  const p = props.pkg;
  return p ? p.availableSlots + p.soldCount + p.reservedCount : 0;
});

/**
 * The bar's key, in the bar's order: sold, on hold (only when there are some) and left. What is left
 * takes the status's colour when it runs low, so the key says why.
 */
const seatParts = computed(() => {
  const p = props.pkg;
  if (!p) return [];
  return [
    { label: 'sold', value: p.soldCount, tone: 'is-sold', ink: '', hint: undefined },
    ...(p.reservedCount > 0
      ? [{ label: 'on hold', value: p.reservedCount, tone: 'is-held', ink: '', hint: 'Seats of bookings not confirmed yet' }]
      : []),
    { label: 'left', value: p.availableSlots, tone: 'is-left', ink: tone.value, hint: undefined },
  ];
});

/** The code, then where and for how long: the heading is the package's name. */
const subtitle = computed(() => {
  const p = props.pkg;
  if (!p) return '';
  return [p.id, p.destination, p.duration].filter(Boolean).join(' · ');
});

const tone = computed(() => {
  const p = props.pkg;
  if (!p) return '';
  if (p.status === 'Critical' || p.availableSlots === 0) return 'tone-danger';
  if (p.status === 'Low') return 'tone-warning';
  return '';
});

function share(part: number): string {
  return capacity.value > 0 ? `${Math.min(100, (part / capacity.value) * 100)}%` : '0%';
}

function badge(value: string): string {
  return 'status-' + value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
</script>

<style scoped>
/* The package's photo before its name, as in the list: a small square that opens the photo. */
.package-thumb {
  flex: none;
  width: 44px;
  height: 44px;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
  cursor: zoom-in;
}

.package-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.package-slots {
  display: grid;
  gap: 8px;
}

.package-slots .slot-meter {
  max-width: none;
  height: 8px;
}

/* The bar's key: a square of each colour with its count, in the bar's order, and the total at the
   bar's end. */
.seat-key {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 20px;
  font-variant-numeric: lining-nums tabular-nums;
}

.seat-key-parts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.seat-key-parts li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.seat-key strong {
  color: var(--color-text-primary);
  font-weight: 600;
}

.seat-key strong.tone-warning {
  color: var(--color-warning-ink);
}

.seat-key strong.tone-danger {
  color: var(--color-danger-ink);
}

.seat-key-total {
  margin: 0 0 0 auto;
  white-space: nowrap;
}

.seat-swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.seat-swatch.is-sold {
  background: var(--color-primary);
}

.seat-swatch.is-held {
  background: var(--color-warning);
}

.seat-swatch.is-left {
  background: var(--color-track);
}

.demand,
.who-booked {
  display: grid;
  gap: 8px;
}

.demand-mark {
  color: var(--color-model);
  font-size: 17px;
}

.demand-text,
.demand-verdict,
.price-line {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-base);
  line-height: 1.5;
}

.demand-text strong.model-figure {
  color: var(--color-model-ink);
  font-weight: 600;
}

.demand-verdict {
  font-weight: 600;
}

.demand-verdict.likely-short {
  color: var(--color-danger-ink);
}

.demand-verdict.could-short {
  color: var(--color-warning-ink);
}

.demand-verdict.enough {
  color: var(--color-success-ink);
}

.price-idea {
  display: grid;
  gap: 6px;
  justify-items: start;
  margin-top: 4px;
  padding: 12px 14px;
  border: 1px solid var(--color-model-border);
  border-radius: var(--radius-md);
  background: var(--color-model-wash);
}

.price-line strong {
  color: var(--color-text-primary);
  font-weight: 650;
  font-variant-numeric: lining-nums tabular-nums;
}

.price-change {
  color: var(--color-model-ink);
  font-weight: 600;
  font-variant-numeric: lining-nums tabular-nums;
}

.price-note,
.demand-note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.price-use {
  margin-top: 4px;
}

.who-error {
  margin: 0;
  color: var(--color-danger-ink);
  font-size: var(--text-base);
}

/* Who booked: a small table in a frame, two lines a booking. The whole row opens the booking; the
   client's name, above that, finds all of the client's bookings. */
.who-list {
  container: who-list / inline-size;
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.who-row {
  position: relative;
  display: grid;
  gap: 2px;
  padding: 8px 12px;
  border-top: 1px solid var(--color-border-subtle);
  line-height: 20px;
}

.who-row:first-child {
  border-top: 0;
}

.who-row:hover {
  background: var(--color-surface-hover);
}

.who-top,
.who-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.who-name {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.who-size {
  flex: none;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: lining-nums tabular-nums;
}

.who-client {
  position: relative;
  z-index: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-primary);
  font-size: var(--text-base);
  font-weight: 600;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.who-client:hover {
  text-decoration: underline;
}

.who-amount {
  flex: none;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 500;
  font-variant-numeric: lining-nums tabular-nums;
}

.who-meta {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.who-facts {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: lining-nums tabular-nums;
}

.who-meta .record-badge {
  flex: none;
  font-size: var(--text-sm);
}

/* The booking's own link stretches over the whole row. */
.who-open {
  color: var(--color-text-secondary);
  text-decoration: none;
}

.who-open::after {
  content: '';
  position: absolute;
  inset: 0;
}

.who-all {
  justify-self: start;
}

/* On a phone the row has room for a whole name or the party's size, not both: the name stays, and
   the size is a tap away, on the booking. */
@container who-list (max-width: 370px) {
  .who-size {
    display: none;
  }
}
</style>
