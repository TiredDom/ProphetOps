<template>
  <ForecastBand
    v-if="visible || pending"
    title="Agency demand"
    help-topic="package-demand"
    :subtitle="pending ? 'Passengers expected over the coming months' : `Passengers expected, ${forecastSpan(forecast)}`"
    :summary="summary"
    :pending="pending"
  >
    <template #action>
      <RouterLink to="/home" class="band-link">
        See revenue forecast <UiIcon name="arrow-right" />
      </RouterLink>
    </template>

    <!-- The same layout without figures, so nothing below moves when they arrive. Phones fold the
         band, and the band holds that place itself. -->
    <template v-if="!compact" #pending>
      <div class="outlook-frame">
        <div class="outlook">
          <div class="outlook-facts">
            <span class="outlook-line">
              <span class="outlook-placeholder"></span>
            </span>
          </div>
          <ol class="outlook-months">
            <li v-for="n in 3" :key="n" class="outlook-month">
              <span class="outlook-value">&nbsp;</span>
              <span class="outlook-bar-wrap">
                <span class="outlook-bar is-placeholder" :style="{ height: `${40 + ((n * 37) % 50)}%` }"></span>
              </span>
              <span class="outlook-month-label">&nbsp;</span>
            </li>
          </ol>
          <p class="outlook-note">&nbsp;</p>
        </div>
      </div>
    </template>

    <div class="outlook-frame">
      <div class="outlook">
        <dl class="outlook-facts">
          <div class="outlook-line">
            <template v-if="peak">
              <dt class="outlook-label">Busiest month</dt>
              <dd class="outlook-figure band-model">{{ peak.monthLabel }}</dd>
              <dd class="outlook-detail">About {{ count(peak.value) }} passengers expected</dd>
            </template>
            <template v-else>
              <dt class="outlook-label">Passengers</dt>
              <dd class="outlook-figure band-model">About {{ count(level) }}</dd>
              <dd class="outlook-detail">Expected each month</dd>
            </template>
          </div>
        </dl>

        <!-- Forecast months as columns; the busiest is solid teal, this month is outlined. -->
        <ol class="outlook-months" :aria-label="`Forecast passengers by month, ${forecastSpan(forecast)}`">
          <li
            v-for="s in steps"
            :key="s.step"
            class="outlook-month"
            :class="{ peak: peak?.step === s.step, current: currentKey === monthKeyOfLabel(s.monthLabel) }"
          >
            <span class="outlook-value">{{ count(s.value) }}</span>
            <span class="outlook-bar-wrap" aria-hidden="true">
              <span class="outlook-bar" :style="{ height: barHeight(s.value) }"></span>
            </span>
            <span class="outlook-month-label">{{ shortLabel(s.monthLabel) }}</span>
          </li>
        </ol>

        <p class="outlook-note">
          Passenger estimates are for the whole agency.<template v-if="months.length">
          Each package’s share comes from the last 12 months of bookings. Open a package to compare demand with today’s slots.</template>
        </p>
      </div>
    </div>
  </ForecastBand>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useBusinessDate } from '../../composables/useBusinessDate';
import { useForecast } from '../../composables/useForecast';
import { useMediaQuery } from '../../composables/useMediaQuery';
import { forecastSpan, monthKeyOfLabel, peakStep, usableSteps } from '../../forecastFacts';
import { count } from '../../format';
import UiIcon from '../UiIcon.vue';
import ForecastBand from './ForecastBand.vue';

const props = defineProps<{ months: string[]; pendingOutlook: boolean }>();

// Packages are about people and seats, so this band reads the passenger forecast.
const { state, allowed, load } = useForecast('passengers');
const { today, load: loadToday } = useBusinessDate();
const compact = useMediaQuery('(max-width: 640px)');

// Align the bars and peak with the months used in the package-by-package capacity check.
const forecast = computed(() => {
  const data = state.data;
  if (!data || !props.months.length) return data;
  return { ...data, steps: usableSteps(data).filter((s) => props.months.includes(s.monthLabel)) };
});
const steps = computed(() => usableSteps(forecast.value));
const peak = computed(() => peakStep(forecast.value));
const level = computed(() => steps.value[0]?.value ?? 0);
const visible = computed(() => allowed.value && steps.value.length > 0);
const pending = computed(() => allowed.value && (props.pendingOutlook || (!state.data && !state.error)));
const currentKey = computed(() => today.value.slice(0, 7));
const top = computed(() => Math.max(...steps.value.map((s) => s.value), 1));

const summary = computed(() => peak.value
  ? `Peak ${peak.value.monthLabel}, about ${count(peak.value.value)} passengers`
  : `About ${count(level.value)} passengers each month`);

function barHeight(value: number): string {
  return `${Math.max(6, Math.round((value / top.value) * 100))}%`;
}

/** "December 2026" becomes "Dec"; January also carries its year so the turn of the year shows. */
function shortLabel(label: string): string {
  const [month, year] = label.split(' ');
  const short = month.slice(0, 3);
  return month === 'January' && year ? `${short} ${year.slice(2)}` : short;
}

onMounted(() => {
  void load();
  void loadToday();
});
</script>

<style scoped>
.outlook-frame {
  container: outlook / inline-size;
  min-width: 0;
}

.outlook {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 232px;
  grid-template-areas: 'facts months' 'note months';
  align-items: center;
  gap: 6px 24px;
}

.outlook-facts {
  grid-area: facts;
  margin: 0;
}

.outlook-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
}

.outlook-line dd {
  margin: 0;
}

.outlook-label,
.outlook-detail {
  color: var(--color-on-shell-soft);
  font-size: var(--text-base);
}

.outlook-figure {
  font-size: var(--text-md);
}

.outlook-note {
  grid-area: note;
  color: var(--color-on-shell-muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}

/* Forecast months as columns; the busiest is solid teal, this month is outlined. */
.outlook-months {
  grid-area: months;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.outlook-month {
  display: grid;
  grid-template-rows: auto 48px auto;
  justify-items: center;
  gap: 4px;
  min-width: 0;
}

.outlook-value {
  color: var(--color-on-shell-muted);
  font-size: var(--text-xs);
  font-variant-numeric: lining-nums tabular-nums;
  white-space: nowrap;
}

.outlook-bar-wrap {
  display: flex;
  align-items: flex-end;
  width: 100%;
  max-width: 30px;
  height: 100%;
}

.outlook-bar {
  width: 100%;
  border-radius: 3px 3px 0 0;
  background: rgba(134, 217, 197, 0.35);
}

.outlook-month.peak .outlook-bar {
  background: var(--color-model-on-shell);
}

.outlook-month.peak .outlook-value {
  color: var(--color-model-on-shell);
  font-weight: 650;
}

.outlook-month.current .outlook-bar {
  box-shadow: inset 0 0 0 2px var(--color-on-shell);
}

.outlook-month-label {
  color: var(--color-on-shell-soft);
  font-size: var(--text-xs);
  white-space: nowrap;
}

.outlook-month.current .outlook-month-label {
  color: var(--color-on-shell);
  font-weight: 650;
}

.outlook-placeholder {
  grid-column: 1 / -1;
  display: block;
  width: min(440px, 85%);
  height: 12px;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.1);
}

.outlook-bar.is-placeholder {
  background: rgba(255, 255, 255, 0.08);
}

/* On phones, keep the dates visible even when the shared band hides its subtitle. */
@container outlook (max-width: 559px) {
  .outlook {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'facts'
      'months'
      'note';
  }

  .outlook-months {
    gap: 4px;
  }

  .outlook-value {
    font-size: 12px;
  }
}
</style>
