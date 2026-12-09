<template>
  <ForecastBand
    v-if="visible || pending"
    title="Demand outlook"
    help-topic="package-demand"
    :subtitle="pending ? 'Passengers expected over the coming months' : `Passengers expected, ${forecastSpan(forecast)}`"
    :summary="summary"
    :pending="pending"
  >
    <template #action>
      <RouterLink :to="{ path: '/home', query: { measure: 'passengers' } }" class="band-link">
        See the forecast <UiIcon name="arrow-right" />
      </RouterLink>
    </template>

    <!-- The same layout without figures, so nothing below moves when they arrive. Phones fold the
         band, and the band holds that place itself. -->
    <template v-if="!compact" #pending>
      <div class="outlook-frame">
        <div class="outlook">
          <div class="outlook-facts">
            <span v-for="n in 3" :key="n" class="outlook-line">
              <span class="outlook-placeholder"></span>
            </span>
          </div>
          <ol class="outlook-months">
            <li v-for="n in 6" :key="n" class="outlook-month">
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
        <!-- What the forecast means for the catalog, one fact a line: the name, the figure, what it
             means, and a way to list the packages concerned. -->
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
              <dd class="outlook-detail">Expected each month, steady for the next six months</dd>
            </template>
          </div>

          <div class="outlook-line">
            <dt class="outlook-label">Open slots</dt>
            <dd class="outlook-figure band-figure">{{ count(openSlots) }}</dd>
            <dd class="outlook-detail">
              Across every package today<template v-if="peak && peak.value > openSlots">, fewer than the
              passengers expected in the busiest month</template>
            </dd>
          </div>

          <div v-if="shortCount !== null || shortPending" class="outlook-line" :class="{ 'has-action': !!shortCount }">
            <dt class="outlook-label">May run short</dt>
            <template v-if="shortCount === null">
              <dd class="outlook-figure band-muted">–</dd>
              <dd class="outlook-detail band-muted">Checking each package…</dd>
            </template>
            <template v-else>
              <dd class="outlook-figure" :class="shortCount > 0 ? 'band-model' : 'band-figure'">
                {{ shortCount > 0 ? `${count(shortCount)} ${shortCount === 1 ? 'package' : 'packages'}` : 'None' }}
              </dd>
              <dd class="outlook-detail">{{ shortDetail }}</dd>
              <dd v-if="shortCount > 0" class="outlook-action">
                <button
                  type="button"
                  class="outlook-button"
                  :aria-pressed="shortActive ? 'true' : 'false'"
                  @click="emit('toggle-short')"
                >
                  {{ shortActive ? 'Show all' : `Show ${shortCount === 1 ? 'it' : 'them'}` }}
                </button>
              </dd>
            </template>
          </div>
        </dl>

        <!-- Six forecast months as columns; the busiest is solid teal, this month is outlined. -->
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
          Passenger numbers are for the whole agency, not each package.<template v-if="shortCount !== null">
          Each package gets its usual share, going by its bookings over the last 12 months.</template>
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

/**
 * `shortCount` is how many packages may run short over the coming months (null until the package
 * outlook is in, while `shortPending` says it is still on its way), `likelyCount` how many of them
 * even at the low end of the forecast, and `shortBy` the last of those months.
 */
const props = withDefaults(
  defineProps<{
    openSlots: number;
    shortCount?: number | null;
    shortPending?: boolean;
    likelyCount?: number;
    shortActive?: boolean;
    shortBy?: string;
  }>(),
  { shortCount: null, shortPending: false, likelyCount: 0, shortActive: false, shortBy: '' },
);
const emit = defineEmits<{ 'toggle-short': [] }>();

// Packages are about people and seats, so this band reads the passenger forecast.
const { state, allowed, load } = useForecast('passengers');
const { today, load: loadToday } = useBusinessDate();
const compact = useMediaQuery('(max-width: 640px)');

const forecast = computed(() => state.data);
const steps = computed(() => usableSteps(forecast.value));
const peak = computed(() => peakStep(forecast.value));
const level = computed(() => steps.value[0]?.value ?? 0);
const visible = computed(() => allowed.value && steps.value.length > 0);
const pending = computed(() => allowed.value && !state.data && !state.error);
const currentKey = computed(() => today.value.slice(0, 7));
const top = computed(() => Math.max(...steps.value.map((s) => s.value), 1));

const shortDetail = computed(() => {
  const short = props.shortCount ?? 0;
  const likely = props.likelyCount;
  if (short === 0) return `Enough slots through ${props.shortBy}, even if it's busier than expected`;
  if (likely === 0) return `By ${props.shortBy}, if it's busier than expected`;
  if (likely === short) return `Likely by ${props.shortBy}`;
  return `${count(likely)} likely by ${props.shortBy}, ${count(short - likely)} more if it's busier than expected`;
});

const summary = computed(() => {
  const open = `${count(props.openSlots)} slots open`;
  return peak.value ? `Peak ${peak.value.monthLabel}, about ${count(peak.value.value)} passengers · ${open}` : open;
});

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

/* Wide bands: the facts with the six months beside them, the note under both. Narrower bands put
   the months beside the note, and phones stack all three. */
.outlook {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 252px;
  grid-template-areas:
    'facts months'
    'note note';
  align-items: center;
  gap: 12px 40px;
}

/* One table: name, figure, what it means, and its button. */
.outlook-facts {
  grid-area: facts;
  display: grid;
  grid-template-columns: max-content max-content minmax(0, 1fr) auto;
  column-gap: 18px;
  min-width: 0;
  margin: 0;
}

.outlook-line {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  min-height: 44px;
  padding: 6px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.outlook-line:first-child {
  padding-top: 0;
  border-top: 0;
}

.outlook-line:last-child {
  padding-bottom: 0;
}

.outlook-line dd {
  margin: 0;
  min-width: 0;
}

.outlook-label {
  color: var(--color-on-shell);
  font-size: 15px;
  font-weight: 600;
}

.outlook-figure {
  font-size: var(--text-md);
  white-space: nowrap;
}

.outlook-detail {
  color: var(--color-on-shell-soft);
  font-size: var(--text-base);
  line-height: 1.45;
}

.outlook-action {
  grid-column: 4;
  justify-self: end;
}

.outlook-button {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-on-shell);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}

.outlook-button:hover {
  border-color: rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.08);
}

.outlook-button[aria-pressed='true'] {
  border-color: var(--color-model-on-shell);
  background: rgba(134, 217, 197, 0.16);
  color: var(--color-model-on-shell);
}

.outlook-button:focus-visible {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 2px;
}

.outlook-note {
  grid-area: note;
  color: var(--color-on-shell-muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}

/* Six forecast months as columns; the busiest is solid teal, this month is outlined. */
.outlook-months {
  grid-area: months;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.outlook-month {
  display: grid;
  grid-template-rows: auto 84px auto;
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

/* Narrower bands: each fact takes two lines, the name and figure above, what it means and its button
   below, so the six months still fit beside them and nothing leaves a gap. */
@container outlook (max-width: 899px) {
  .outlook {
    grid-template-columns: minmax(0, 1fr) 216px;
    column-gap: 32px;
    row-gap: 14px;
  }

  .outlook-facts {
    grid-template-columns: minmax(0, 1fr);
  }

  .outlook-line {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'label figure'
      'detail detail';
    column-gap: 12px;
    row-gap: 2px;
    padding: 10px 0;
  }

  .outlook-line.has-action {
    grid-template-areas:
      'label figure'
      'detail action';
  }

  .outlook-line:first-child {
    padding-top: 2px;
  }

  .outlook-label {
    grid-area: label;
    color: var(--color-on-shell-muted);
    font-size: var(--text-sm);
    font-weight: 500;
  }

  .outlook-figure {
    grid-area: figure;
    justify-self: end;
  }

  .outlook-detail {
    grid-area: detail;
    font-size: var(--text-sm);
  }

  .outlook-action {
    grid-area: action;
    align-self: center;
  }
}

/* Phones: the six months go under the facts. */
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

  .outlook-month {
    grid-template-rows: auto 48px auto;
  }
}
</style>
