<template>
  <ForecastBand
    v-if="visible || pending"
    :title="`How ${monthName} is going`"
    :subtitle="subtitle"
    :summary="summary"
    :pending="pending"
  >
    <template #action>
      <RouterLink to="/home" class="band-link">See the forecast <UiIcon name="arrow-right" /></RouterLink>
    </template>

    <!-- A line the size of the figures to come, so nothing below moves when they arrive. Phones
         fold the band, and the band holds that place itself. -->
    <template v-if="!compact" #pending>
      <span class="pace-placeholder"></span>
    </template>

    <template v-if="step">
      <!-- Phones drop the subtitle, so the day of the month comes with the figures. -->
      <p class="pace-day">{{ subtitle }}</p>

      <!-- Two short statements that read as sentences, side by side: what has come in so far, then
           what the forecast expects for the whole month. Phones stack them. -->
      <div class="pace-frame">
        <dl class="pace">
          <div class="pace-row">
            <dt class="pace-label">So far</dt>
            <dd class="pace-figure band-figure">{{ recordedText }}</dd>
            <dd class="pace-detail">{{ recordedDetail }}</dd>
          </div>
          <div class="pace-row">
            <dt class="pace-label">Expected this month</dt>
            <dd class="pace-figure band-model">{{ expectedText }}</dd>
            <dd class="pace-detail">{{ expectedDetail }}</dd>
          </div>
        </dl>
      </div>
    </template>

    <p v-else class="band-muted">
      The forecast only covers {{ forecastSpan(forecast) }}, so there is nothing for {{ monthLabel }} yet.
    </p>

    <p v-if="gap" class="band-warning">
      <UiIcon name="alert" />
      <span>
        No bookings are recorded for {{ describeMonths(gap) }}, so the forecast is based on bookings up to
        {{ gap.lastRecorded }}.
      </span>
    </p>
  </ForecastBand>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useForecast } from '../../composables/useForecast';
import { useMediaQuery } from '../../composables/useMediaQuery';
import { formatConcisePeso } from '../../forecastChart';
import {
  describeMonths,
  forecastSpan,
  labelOfMonthKey,
  stepForMonth,
  unrecordedMonths,
} from '../../forecastFacts';
import { count } from '../../format';
import UiIcon from '../UiIcon.vue';
import ForecastBand from './ForecastBand.vue';

// `recorded` is this month's booking revenue so far and `recordedBookings` the number of bookings,
// voided bookings left out of both.
const props = withDefaults(defineProps<{ recorded: number; today: string; recordedBookings?: number }>(), {
  recordedBookings: 0,
});

const { state, allowed, load } = useForecast();
const bookingForecast = useForecast('bookings');
const forecast = computed(() => state.data);
const compact = useMediaQuery('(max-width: 640px)');

const monthKey = computed(() => props.today.slice(0, 7));
const monthLabel = computed(() => (monthKey.value ? labelOfMonthKey(monthKey.value) : 'this month'));
// "December": the title needs no year, as it is always this month.
const monthName = computed(() => (monthKey.value ? monthLabel.value.split(' ')[0] : 'this month'));
const step = computed(() => stepForMonth(forecast.value, monthKey.value));
const bookingStep = computed(() => stepForMonth(bookingForecast.state.data, monthKey.value));
const gap = computed(() => unrecordedMonths(forecast.value, props.today));
const visible = computed(() => allowed.value && !!forecast.value?.ok && !!props.today);
const pending = computed(() => allowed.value && !state.data && !state.error);

const day = computed(() => Number(props.today.slice(8, 10)) || 1);
const daysInMonth = computed(() => {
  const [year, month] = monthKey.value.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
});

// Shown while the forecast loads too, so the heading keeps its height.
const subtitle = computed(() => (pending.value || step.value ? `Day ${day.value} of ${daysInMonth.value}` : ''));

function bookingsText(value: number): string {
  const n = Math.round(value);
  return `${count(n)} ${n === 1 ? 'booking' : 'bookings'}`;
}

// Short pesos on both lines, so what has come in and what is expected compare at a glance.
const recordedText = computed(() => formatConcisePeso(props.recorded));
const expectedText = computed(() => (step.value ? formatConcisePeso(step.value.value) : ''));

const recordedDetail = computed(() => {
  const from = `from ${bookingsText(props.recordedBookings)}`;
  const expected = step.value?.value ?? 0;
  return expected > 0 && props.recorded > expected ? `${from}, already more than expected for the month` : from;
});

const expectedDetail = computed(() =>
  bookingStep.value ? `from about ${bookingsText(bookingStep.value.value)}` : 'for the whole month');

// The line a phone folds the band to.
const summary = computed(() => {
  if (!step.value) return 'The forecast does not cover this month yet.';
  const line = `${recordedText.value} so far · ${expectedText.value} expected this month`;
  return gap.value ? `${line} · recent months not recorded` : line;
});

onMounted(() => {
  void load();
  void bookingForecast.load();
});
</script>

<style scoped>
.pace-day {
  display: none;
  color: var(--color-on-shell-muted);
  font-size: var(--text-sm);
}

.pace-frame {
  container: pace / inline-size;
  min-width: 0;
}

/* One line: each statement reads straight through, the amount in bold between its words, with
   space rather than a rule between the two. A narrower band wraps the second under the first. */
.pace {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 48px;
  margin: 0;
}

.pace-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.pace-row dd {
  margin: 0;
  min-width: 0;
}

.pace-label,
.pace-detail {
  color: var(--color-on-shell-soft);
  font-size: var(--text-base);
}

.pace-figure {
  font-size: var(--text-md);
  white-space: nowrap;
}

/* Phones: the name and amount on one line, what it comes from under them. */
@container pace (max-width: 559px) {
  .pace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    row-gap: 12px;
  }

  .pace-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'label figure'
      'detail detail';
    column-gap: 12px;
    row-gap: 2px;
  }

  .pace-label {
    grid-area: label;
    color: var(--color-on-shell-muted);
    font-size: var(--text-sm);
  }

  .pace-figure {
    grid-area: figure;
    justify-self: end;
  }

  .pace-detail {
    grid-area: detail;
    font-size: var(--text-sm);
    line-height: 1.45;
  }
}

.pace-placeholder {
  display: block;
  width: min(600px, 85%);
  height: 12px;
  margin: 6px 0;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.1);
}

@media (max-width: 640px) {
  .pace-day {
    display: block;
  }
}
</style>
