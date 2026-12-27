<template>
  <section class="overview-tool" aria-label="Forecast overview">
    <!-- The model's summary: what made it, and what it says -->
    <div class="overview-brief">
      <div class="overview-title-group">
        <span class="overview-mark" aria-hidden="true"><UiIcon name="forecast" :stroke-width="2" /></span>
        <div class="overview-title-text">
          <h2 class="overview-title">{{ title }}{{ data.dataSource.usingSample ? ' · Sample data' : '' }}</h2>
          <span v-if="period" class="overview-period">{{ period }}</span>
        </div>
      </div>
      <div v-if="$slots.attention" class="overview-attention">
        <slot name="attention" />
      </div>
      <div v-if="$slots.lead" class="overview-lead">
        <slot name="lead" :step="activeEntry?.forecastStepNumber" />
      </div>
    </div>

    <div v-if="$slots.notice" class="overview-notice">
      <slot name="notice" />
    </div>

    <!-- Top Section: White Chart -->
    <div ref="chartBox" class="overview-chart-section forecast-chart">
      <!-- Legend, chart help and history range -->
      <div class="overview-header-row">
        <div class="overview-legend-row" aria-label="Chart legend">
          <div class="legend-item">
            <svg class="legend-swatch-line" width="24" height="14" aria-hidden="true">
              <line x1="0" y1="7" x2="24" y2="7" stroke="var(--color-primary)" stroke-width="2.5" />
              <circle cx="12" cy="7" r="2.5" fill="var(--color-primary)" />
            </svg>
            <span>{{ isNarrow ? 'Recorded' : `Recorded ${noun}` }}</span>
          </div>
          <div class="legend-item">
            <svg class="legend-swatch-line" width="24" height="14" aria-hidden="true">
              <line x1="0" y1="7" x2="24" y2="7" stroke="var(--color-model)" stroke-width="2.5" stroke-dasharray="5 4" />
              <circle cx="12" cy="7" r="2.5" fill="var(--color-surface)" stroke="var(--color-model)" stroke-width="1.5" />
            </svg>
            <span>{{ isNarrow ? 'Forecast' : `Forecast ${noun}` }}</span>
          </div>
          <div class="legend-item">
            <span class="legend-swatch-band" aria-hidden="true"></span>
            <span>{{ chartWidth < 280 ? 'Range' : 'Likely range' }}</span>
          </div>
        </div>
        <div class="overview-header-actions">
          <button type="button" class="compact-action-link view-full-link read-help-link" @click="openHelp('read-forecast')">
            <UiIcon name="help" /> <span :class="{ 'sr-only': chartWidth < 270 }">{{ chartWidth < 360 ? 'Chart help' : 'How to read this' }}</span>
          </button>
          <div class="history-toggle-group" role="group" aria-label="Recorded history display range">
            <button
              v-for="months in historyOptions"
              :key="months"
              type="button"
              class="history-toggle-btn"
              :class="{ active: historyMonths === months }"
              :aria-label="`Past ${months} months`"
              :aria-pressed="historyMonths === months"
              @click="setHistoryMonths(months)"
            >
              Past {{ months }} {{ chartWidth < 360 ? 'mo.' : 'months' }}
            </button>
          </div>
        </div>
      </div>


      <!-- Responsive SVG Plot -->
      <div v-if="chartModel" class="overview-plot-wrapper">
        <svg
          :viewBox="`0 0 ${chartModel.width} ${chartModel.height}`"
          class="overview-svg"
          role="group"
          :aria-label="`Recorded ${noun} and ${data.steps.length}-month forecast chart`"
        >
          <!-- Labels above plot -->
          <text :x="chartModel.plotLeft" :y="chartModel.plotTop - 12" font-size="13" fill="var(--color-text-muted)">
            {{ axisTitle }}
          </text>
          <text v-if="chartModel.width >= 320" :x="chartModel.plotRight" :y="chartModel.plotTop - 12" font-size="13" fill="var(--color-model-ink)" text-anchor="end">
            {{ data.steps.length }}-month forecast
          </text>

          <!-- Forecast region subtle tint background -->
          <rect
            :x="chartModel.dividerX"
            :y="chartModel.plotTop"
            :width="chartModel.plotRight - chartModel.dividerX"
            :height="chartModel.plotHeight"
            fill="var(--color-model-wash)"
          />

          <!-- Shaded highlight region (when a recommendation is selected) -->
          <rect
            v-if="chartModel.highlightRegion"
            :x="chartModel.highlightRegion.x"
            :y="chartModel.plotTop"
            :width="chartModel.highlightRegion.width"
            :height="chartModel.plotHeight"
            :fill="chartModel.highlightRegion.color"
            fill-opacity="0.1"
            pointer-events="none"
          />

          <!-- Horizontal grid lines -->
          <g class="overview-grid-h" aria-hidden="true">
            <line
              v-for="t in chartModel.yTicks"
              :key="`y-grid-${t.value}`"
              :x1="chartModel.plotLeft"
              :x2="chartModel.plotRight"
              :y1="t.y"
              :y2="t.y"
              stroke="var(--color-border)"
              stroke-width="1"
            />
          </g>

          <!-- Y-axis numeric labels -->
          <g class="overview-axis-y" aria-hidden="true">
            <text
              v-for="t in chartModel.yTicks"
              :key="`y-lbl-${t.value}`"
              :x="chartModel.plotLeft - 10"
              :y="t.y + 4"
              font-size="12"
              fill="var(--color-text-secondary)"
              text-anchor="end"
            >
              {{ t.label }}
            </text>
          </g>

          <g class="forecast-reveal">
            <path :d="chartModel.bandPath" fill="var(--color-model-band)" fill-opacity="0.78" />
            <path :d="chartModel.historyPath" fill="none" stroke="var(--color-primary)" stroke-width="2.5" stroke-linejoin="round" />
            <path :d="chartModel.forecastPath" fill="none" stroke="var(--color-model)" stroke-width="2.75" stroke-dasharray="6 4" stroke-linejoin="round" />
          </g>

          <!-- Entry circle markers -->
          <g class="overview-markers" aria-hidden="true">
            <circle
              v-if="emphasizedPoint"
              :cx="emphasizedPoint.x"
              :cy="emphasizedPoint.y"
              r="11"
              fill="var(--color-model)"
              opacity="0.18"
            />
            <circle
              v-for="e in chartModel.entries"
              :key="`pt-${e.index}`"
              :cx="e.x"
              :cy="e.y"
              :r="monthIndex === e.index ? 5.5 : 3.5"
              :fill="e.isForecast ? (e === emphasizedPoint ? 'var(--color-model)' : 'var(--color-surface)') : 'var(--color-primary)'"
              :stroke="e.isForecast ? 'var(--color-model)' : 'var(--color-surface)'"
              :stroke-width="e.isForecast ? 2 : 1"
              :class="{ 'forecast-point': e.isForecast }"
            />
          </g>

          <!-- Highlight circle on selected recommendation month(s) -->
          <template v-if="chartModel.highlightRegion">
            <circle
              v-for="(pt, pIdx) in chartModel.highlightRegion.points"
              :key="`hl-pt-${pIdx}`"
              :cx="pt.x"
              :cy="pt.y"
              r="6"
              fill="var(--color-surface)"
              :stroke="chartModel.highlightRegion.color"
              stroke-width="2.5"
              pointer-events="none"
            />
          </template>

          <!-- Active Month Hover/Focus Guide Line -->
          <line
            v-if="activeEntry"
            :x1="activeEntry.x"
            :y1="chartModel.plotTop"
            :x2="activeEntry.x"
            :y2="chartModel.plotBottom"
            stroke="var(--color-model)"
            stroke-width="1.5"
            stroke-dasharray="4 3"
            pointer-events="none"
          />

          <!-- Month Label Ticks along bottom -->
          <g class="overview-axis-x" aria-hidden="true">
            <text
              v-for="lbl in chartModel.xTicks"
              :key="`x-lbl-${lbl.index}`"
              :x="lbl.x"
              :y="chartModel.plotBottom + 18"
              text-anchor="middle"
              font-size="12"
              fill="var(--color-text-primary)"
              font-weight="600"
            >
              {{ lbl.shortMonth }}
            </text>
            <!-- The year appears under the first label and wherever it changes, not under every month. -->
            <text
              v-for="(lbl, tickIdx) in chartModel.xTicks"
              :key="`x-yr-${lbl.index}`"
              :x="lbl.x"
              :y="chartModel.plotBottom + 32"
              text-anchor="middle"
              font-size="12"
              fill="var(--color-text-muted)"
            >
              {{ tickIdx === 0 || lbl.year !== chartModel.xTicks[tickIdx - 1].year ? (lbl.year ?? '') : '' }}
            </text>
          </g>

          <!-- Divider between history and forecast -->
          <line
            :x1="chartModel.dividerX"
            :y1="chartModel.plotTop"
            :x2="chartModel.dividerX"
            :y2="chartModel.plotBottom"
            stroke="var(--color-model)"
            stroke-width="1.5"
            stroke-dasharray="4 4"
          />

          <!-- A quiet guide connects the peak in the header to the same point on the plot. -->
          <g v-if="peakMarker" class="peak-marker" aria-hidden="true" pointer-events="none">
            <line
              :x1="peakMarker.point.x" :x2="peakMarker.point.x"
              :y1="peakMarker.y + 22" :y2="peakMarker.point.y - 9"
              stroke="var(--color-model)" stroke-dasharray="2 2"
            />
            <rect :x="peakMarker.x" :y="peakMarker.y" width="50" height="22" rx="5" fill="var(--color-model-ink)" />
            <text :x="peakMarker.x + 25" :y="peakMarker.y + 15" text-anchor="middle"
              fill="var(--color-on-shell)" font-weight="600" font-size="12">Peak</text>
          </g>

          <!-- Interactive Hit-Zones for hover/tap/keyboard navigation -->
          <g
            class="overview-hit-targets"
            role="group"
            aria-label="Monthly details"
            @pointerleave="onPointerLeave"
            @focusout="onTargetsFocusOut"
          >
            <g
              v-for="(e, idx) in chartModel.entries"
              :key="`hit-g-${e.index}`"
              role="button"
              :tabindex="selectedMonth === idx || (selectedMonth === -1 && idx === 0) ? 0 : -1"
              :aria-label="monthAriaLabel(e)"
              class="month-target"
              @pointerenter="onPointerEnter($event, idx)"
              @focus="setActiveMonth(idx)"
              @click="setActiveMonth(idx)"
              @keydown="handleMonthKeydown($event, idx)"
            >
              <rect
                :x="hitBounds(idx).left"
                :y="chartModel.plotTop"
                :width="hitBounds(idx).width"
                :height="chartModel.plotHeight"
                fill="transparent"
                class="month-hit-rect"
              />
            </g>
          </g>

          <!-- Narrow plots keep the figures below the controls so the line stays visible. -->
          <g
            v-if="activeEntry && !isNarrow"
            class="chart-tooltip-group"
            aria-hidden="true"
            pointer-events="none"
            :transform="`translate(${tooltipX} ${tooltipY})`"
          >
            <rect
              :width="tooltipWidth"
              :height="tooltipHeight"
              rx="5"
              fill="var(--color-surface)"
              stroke="var(--color-border-strong)"
              stroke-width="1.5"
            />
            <text x="14" y="27" font-size="15" font-weight="600" fill="var(--color-text-primary)">
              {{ activeEntry.fullDate }}
            </text>

            <!-- Forecast Month Tooltip Content -->
            <template v-if="activeEntry.isForecast">
              <text x="14" y="55" font-size="13" fill="var(--color-text-muted)">Forecast {{ noun }}</text>
              <text :x="tooltipWidth - 14" y="55" font-size="14" font-weight="600" fill="var(--color-text-primary)" text-anchor="end">
                {{ tip(activeEntry.value) }}
              </text>
              <text v-if="activeChange" x="14" y="77" font-size="13" font-weight="600" fill="var(--color-model-ink)">
                {{ activeChange }}
              </text>
              <g :transform="activeChange ? 'translate(0 22)' : undefined">
                <text x="14" y="81" font-size="13" fill="var(--color-text-muted)">80% range</text>
                <text x="14" y="102" font-size="13" fill="var(--color-text-primary)">
                  {{ activeRange }}
                </text>
              </g>
            </template>

            <!-- Recorded Month Tooltip Content -->
            <template v-else>
              <text x="14" y="55" font-size="13" fill="var(--color-text-muted)">Recorded {{ noun }}</text>
              <text :x="tooltipWidth - 14" y="55" font-size="14" font-weight="600" fill="var(--color-text-primary)" text-anchor="end">
                {{ tip(activeEntry.value) }}
              </text>

              <!-- If matched recorded expenses available -->
              <template v-if="activeEntryExpenses">
                <text x="14" y="81" font-size="13" fill="var(--color-text-muted)">Recorded expenses</text>
                <text :x="tooltipWidth - 14" y="81" font-size="14" font-weight="600" fill="var(--color-text-primary)" text-anchor="end">
                  {{ peso(activeEntryExpenses.total) }}
                </text>
                <line x1="14" :x2="tooltipWidth - 14" y1="96" y2="96" stroke="var(--color-border)" stroke-width="1" />
                <template v-for="(cat, cIdx) in activeEntryExpenses.categories" :key="`cat-${cIdx}`">
                  <text x="14" :y="117 + cIdx * 23" font-size="12.5" fill="var(--color-text-muted)">{{ cat.name }}</text>
                  <text :x="tooltipWidth - 14" :y="117 + cIdx * 23" font-size="12.5" fill="var(--color-text-primary)" text-anchor="end">
                    {{ peso(cat.amount) }}
                  </text>
                </template>
              </template>
            </template>
          </g>
        </svg>
      </div>

      <div
        v-if="chartModel"
        class="month-inspector"
        :class="{ 'is-compact': compactMonths }"
        role="group"
        aria-label="Inspect monthly figures"
        @focusout="onTargetsFocusOut"
        @keydown.left.prevent="moveMonth(-1)"
        @keydown.right.prevent="moveMonth(1)"
        @keydown.esc.prevent="clearActiveMonth"
      >
        <div class="month-controls">
          <button v-if="!compactMonths" type="button" class="month-arrow" aria-label="Previous month" :aria-disabled="monthIndex === 0" @click="moveMonth(-1)">
            <UiIcon name="chevron-right" class="previous" />
          </button>
          <div class="forecast-choices">
            <button
              v-for="entry in forecastEntries"
              :key="entry.fullDate"
              type="button"
              class="forecast-choice"
              :aria-label="`Inspect ${monthAriaLabel(entry)}`"
              :aria-pressed="entry.index === monthIndex"
              @click="setActiveMonth(entry.index)"
              @keydown.left.stop.prevent="moveMonth(-1, entry.index)"
              @keydown.right.stop.prevent="moveMonth(1, entry.index)"
            >
              <span>{{ entry.shortMonth }}<span v-if="entry.year" class="choice-year">&nbsp;{{ entry.year }}</span></span>
              <strong>{{ short(entry.value) }}</strong>
            </button>
          </div>
          <button v-if="!compactMonths" type="button" class="month-arrow" aria-label="Next month" :aria-disabled="monthIndex === chartModel.entries.length - 1" @click="moveMonth(1)">
            <UiIcon name="chevron-right" />
          </button>
        </div>
        <div v-if="isNarrow && readoutEntry" class="month-details">
          <ForecastMonthReadout
            :class="{ 'chart-tooltip-group': !!activeEntry, 'with-arrows': compactMonths }"
            :entry="readoutEntry"
            :selected-month="selectedMonth"
            :sample="data.dataSource.usingSample"
            :noun="noun"
            :amount="tip(readoutEntry.value)"
            :change="activeChange"
            :range="activeRange"
            :expenses="activeEntryExpenses"
          />
          <template v-if="compactMonths">
            <button type="button" class="month-arrow" aria-label="Previous month" :aria-disabled="monthIndex === 0" @click="moveMonth(-1)">
              <UiIcon name="chevron-right" class="previous" />
            </button>
            <button type="button" class="month-arrow" aria-label="Next month" :aria-disabled="monthIndex === chartModel.entries.length - 1" @click="moveMonth(1)">
              <UiIcon name="chevron-right" />
            </button>
          </template>
        </div>
        <span v-if="!isNarrow" class="sr-only" role="status" aria-atomic="true">{{ activeEntry ? monthAriaLabel(activeEntry) : '' }}</span>
      </div>
    </div>

    <slot name="accuracy" />
    <div v-if="$slots.comparison && !recommendations.length" class="overview-comparison">
      <slot name="comparison" />
    </div>

    <!-- Bottom Section: the decisions the forecast points to, each with its evidence -->
    <div
      v-if="showRecommendations && recommendations.length"
      class="overview-recommendations-section"
      :aria-labelledby="`${idPrefix}-decisions-title`"
    >
      <div class="rec-section-head">
        <h3 :id="`${idPrefix}-decisions-title`" class="rec-section-title">
          Decisions to review
          <span class="rec-section-count">{{ recommendations.length }}</span>
        </h3>
        <slot name="comparison">
          <p class="rec-section-note">Select a decision to highlight its months.</p>
        </slot>
      </div>
      <div
        v-for="rec in recommendations"
        :key="rec.id"
        class="rec-row"
        :class="{
          selected: selectedRecId === rec.id,
          [`rec-kind-${rec.kind}`]: true
        }"
        @click="toggleRec(rec.id)"
      >
        <!-- Left: Action Heading and Finding with Indicator Triangle -->
        <div class="rec-main-col">
          <h4 class="rec-action-heading">
            <button
              type="button"
              class="rec-toggle"
              :aria-pressed="selectedRecId === rec.id"
              :aria-describedby="`${idPrefix}-finding-${rec.id}`"
              @click.stop="toggleRec(rec.id)"
            >{{ rec.action }}</button>
          </h4>
          <div class="rec-finding-line">
            <svg class="rec-triangle-svg" width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
              <!-- Increase: Green Up Triangle -->
              <polygon v-if="rec.kind === 'increase'" points="0,14 8,0 16,14" fill="var(--color-model-ink)" />
              <!-- Decrease: Red Down Triangle -->
              <polygon v-else-if="rec.kind === 'decrease'" points="0,0 16,0 8,14" fill="var(--color-danger)" />
              <!-- Uncertainty: Amber Warning Triangle with Exclamation Mark -->
              <g v-else>
                <polygon points="0,14 8,0 16,14" fill="var(--color-warning-ink)" />
                <line x1="8" y1="4" x2="8" y2="8" stroke="var(--color-surface)" stroke-width="1.8" stroke-linecap="round" />
                <circle cx="8" cy="11" r="0.9" fill="var(--color-surface)" />
              </g>
            </svg>
            <span :id="`${idPrefix}-finding-${rec.id}`" class="rec-finding-text" :class="`finding-kind-${rec.kind}`"><HighlightedText :text="rec.finding" /></span>
          </div>
          <RouterLink
            v-if="nextStep(rec)"
            class="rec-next"
            :to="nextStep(rec)!.to"
            @click.stop
          >
            {{ nextStep(rec)!.label }}
            <UiIcon name="arrow-right" />
          </RouterLink>
        </div>

        <!-- Right / Stacking: Evidence Mini-Visual -->
        <div class="rec-evidence-col">
          <!-- Comparison Mini-Visual (Two Bars) -->
          <div v-if="rec.evidence.type === 'comparison'" class="mini-comparison-visual">
            <div class="mini-bar-row">
              <span class="mini-bar-label">{{ rec.evidence.prior.label }}</span>
              <div class="mini-bar-track">
                <div
                  class="mini-bar-fill prior"
                  :style="{ width: comparisonBarWidth(rec.evidence.prior.value, rec.evidence) }"
                ></div>
              </div>
              <span class="mini-bar-value">{{ short(rec.evidence.prior.value) }}</span>
            </div>
            <div class="mini-bar-row">
              <span class="mini-bar-label">{{ rec.evidence.current.label }}</span>
              <div class="mini-bar-track">
                <div
                  class="mini-bar-fill"
                  :class="`fill-${rec.kind}`"
                  :style="{ width: comparisonBarWidth(rec.evidence.current.value, rec.evidence) }"
                ></div>
              </div>
              <span class="mini-bar-value current-val">{{ short(rec.evidence.current.value) }}</span>
            </div>
          </div>

          <!-- Range Mini-Visual (Bracket / Line track with dot) -->
          <div v-else-if="rec.evidence.type === 'range'" class="mini-range-visual">
            <div class="range-track-wrapper">
              <div class="range-cap left"></div>
              <div class="range-line"></div>
              <div class="range-cap right"></div>
              <div class="range-dot" :style="{ left: rangeDotPosition(rec.evidence) }"></div>
            </div>
            <div class="range-labels-row">
              <span class="range-lbl-lower">{{ short(rec.evidence.lower) }}</span>
              <span class="range-lbl-current" :style="{ left: rangeDotPosition(rec.evidence) }">forecast</span>
              <span class="range-lbl-upper">{{ short(rec.evidence.upper) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import { api, type ForecastData, type ForecastMeasure } from '../api';
import { useContentWidth } from '../composables/useContentWidth';
import {
  buildOverviewChartModel,
  buildForecastDecisions,
  type ComparisonEvidence,
  type DecisionRecommendation,
  type OverviewChartEntry,
  type RangeEvidence,
} from '../forecastChart';
import { formatAxis, formatFull, formatShort, measureNoun } from '../forecastUnits';
import { peso } from '../format';
import { monthKeyOfLabel, peakStep } from '../forecastFacts';
import ForecastMonthReadout from './forecast/ForecastMonthReadout.vue';
import HighlightedText from './HighlightedText.vue';
import UiIcon from './UiIcon.vue';
import { openHelp } from '../composables/useHelp';

export interface ForecastOverviewCardProps {
  data: ForecastData;
  showRecommendations?: boolean;
  title?: string;
  period?: string;
  idPrefix?: string;
  /** Where to act on a decision: a page that holds its evidence. */
  decisionLink?: (rec: DecisionRecommendation) => { to: RouteLocationRaw; label: string } | null;
  /** What the forecast counts; revenue unless bookings or passengers are shown. */
  measure?: ForecastMeasure;
}

const props = withDefaults(defineProps<ForecastOverviewCardProps>(), {
  showRecommendations: true,
  title: 'Overview',
  period: '',
  idPrefix: 'foc',
  decisionLink: undefined,
  measure: 'revenue',
});

const noun = computed(() => measureNoun(props.measure));
const axisTitle = computed(() => {
  if (props.measure === 'bookings') return 'Bookings per month';
  if (props.measure === 'passengers') return 'Passengers per month';
  return 'Revenue per month';
});

/** Tooltip figures: full pesos, or a bare count since the label already names the unit. */
function tip(value: number): string {
  return props.measure === 'revenue' ? formatFull(value, props.measure) : formatShort(value, props.measure);
}

function short(value: number): string {
  return formatShort(value, props.measure);
}

const chartBox = ref<HTMLElement | null>(null);
const { width: chartWidth, attach: attachChart } = useContentWidth(chartBox, 760);

// Display-only recorded history months toggle (defaults to 6 on mobile, 12 on desktop)
const historyOptions = [6, 12] as const;
const historyMonths = ref<6 | 12>(typeof window !== 'undefined' && window.innerWidth < 760 ? 6 : 12);
const isNarrow = computed(() => (chartWidth.value || 800) < 760);
const compactMonths = computed(() => chartWidth.value < 600);

// Recommendation interactive selection
const selectedRecId = ref<string | null>(null);

// Interactive month hover / focus / tap
// Hover can preview other points without losing the month chosen by tap or keyboard.
const selectedMonth = ref(-1);
const hoveredMonth = ref(-1);
const activeMonthIndex = computed(() => hoveredMonth.value >= 0 ? hoveredMonth.value : selectedMonth.value);

// Optional safe expense data matched to calendar months
interface MonthExpenses {
  total: number;
  categories: { name: string; amount: number }[];
}
const expenseMap = ref<Record<string, MonthExpenses>>({});

function setHistoryMonths(count: 6 | 12) {
  historyMonths.value = count;
  clearActiveMonth();
}

function nextStep(rec: DecisionRecommendation) {
  return props.decisionLink ? props.decisionLink(rec) : null;
}

function toggleRec(recId: string) {
  clearActiveMonth();
  selectedRecId.value = selectedRecId.value === recId ? null : recId;
}

const recommendations = computed(() => {
  const d = props.data;
  if (!d?.ok || !d.steps?.length) return [];
  return buildForecastDecisions({ steps: d.steps, history: d.history, measure: props.measure });
});

const selectedRec = computed(() => {
  if (!selectedRecId.value) return null;
  return recommendations.value.find((r) => r.id === selectedRecId.value) ?? null;
});

const chartModel = computed(() => {
  const d = props.data;
  if (!d?.ok || !d.history?.length || !d.steps?.length) return null;
  return buildOverviewChartModel({
    width: chartWidth.value,
    history: d.history,
    steps: d.steps,
    dataSource: d.dataSource,
    historyMonths: historyMonths.value,
    selectedRecStepNumbers: selectedRec.value?.stepNumbers,
    formatTick: (value: number) => formatAxis(value, props.measure),
    recKind: selectedRec.value?.kind,
  });
});

const activeEntry = computed(() => {
  if (activeMonthIndex.value < 0 || !chartModel.value) return null;
  return chartModel.value.entries[activeMonthIndex.value] ?? null;
});

const forecastEntries = computed(() => chartModel.value?.entries.filter((entry) => entry.isForecast) ?? []);
const peakEntry = computed(() => {
  const peak = peakStep(props.data);
  return peak ? forecastEntries.value.find((entry) => entry.forecastStepNumber === peak.step) : undefined;
});
const initialEntry = computed(() => peakEntry.value ?? forecastEntries.value[0]);
const monthIndex = computed(() => activeEntry.value?.index ?? initialEntry.value?.index ?? 0);
const emphasizedPoint = computed(() => activeEntry.value ? (activeEntry.value.isForecast ? activeEntry.value : null) : initialEntry.value);

// Hide the peak caption while inspecting a point or a recommendation. Never invent a peak for a flat series.
const peakMarker = computed(() => {
  const model = chartModel.value;
  const point = peakEntry.value;
  if (!model || !point || activeEntry.value || model.highlightRegion || point.y < model.plotTop + 37) return null;
  const x = Math.max(model.plotLeft, Math.min(point.x - 25, model.plotRight - 50));
  return { point, x, y: point.y - 37 };
});

// Tab can focus a month without selecting it. Arrow keys start from that button,
// while the Previous and Next controls step from the displayed month.
function moveMonth(delta: number, focusedIndex?: number) {
  const index = (focusedIndex ?? monthIndex.value) + delta;
  const entry = chartModel.value?.entries[index];
  if (!entry) return;
  if (focusedIndex !== undefined && entry.forecastIndex == null) {
    void focusMonth(index);
    return;
  }
  setActiveMonth(index);
  if (focusedIndex !== undefined && entry.forecastIndex != null) {
    chartBox.value?.querySelectorAll<HTMLButtonElement>('.forecast-choice')[entry.forecastIndex]?.focus();
  }
}

function onPointerEnter(event: PointerEvent, index: number) {
  if (event.pointerType === 'mouse') hoveredMonth.value = index;
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse') hoveredMonth.value = -1;
}

function expensesFor(entry: OverviewChartEntry) {
  if (entry.isForecast || props.data.dataSource.usingSample || props.measure !== 'revenue') return null;
  const key = monthKeyOfLabel(entry.fullDate);
  return key ? expenseMap.value[key] ?? null : null;
}

const activeEntryExpenses = computed(() => activeEntry.value ? expensesFor(activeEntry.value) : null);

function setActiveMonth(index: number) {
  hoveredMonth.value = -1;
  selectedMonth.value = index;
}

function clearActiveMonth() {
  setActiveMonth(-1);
}

function onTargetsFocusOut(event: FocusEvent) {
  const next = event.relatedTarget;
  if (next instanceof Element && chartBox.value?.contains(next) && next.closest('.month-target, .month-inspector')) return;
  clearActiveMonth();
}

async function focusMonth(index: number) {
  setActiveMonth(index);
  await nextTick();
  chartBox.value?.querySelectorAll<SVGElement>('.month-target')[index]?.focus();
}

function handleMonthKeydown(event: KeyboardEvent, currentIndex: number) {
  if (!chartModel.value) return;
  const total = chartModel.value.entries.length;
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    void focusMonth(Math.max(0, currentIndex - 1));
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    void focusMonth(Math.min(total - 1, currentIndex + 1));
  } else if (event.key === 'Home') {
    event.preventDefault();
    void focusMonth(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    void focusMonth(total - 1);
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    setActiveMonth(currentIndex);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    clearActiveMonth();
  }
}

// Compare two consecutive projections only. A recorded month has a different basis.
function changeFromPrevious(entry: OverviewChartEntry) {
  const prior = chartModel.value?.entries[entry.index - 1];
  if (!entry.isForecast || !prior?.isForecast || prior.value <= 0 || !Number.isFinite(prior.value)) return '';
  if (prior.forecastStepNumber == null || entry.forecastStepNumber !== prior.forecastStepNumber + 1) return '';
  const change = 100 * (entry.value - prior.value) / prior.value;
  if (!Number.isFinite(change)) return '';
  const label = `${prior.shortMonth} ${prior.year ?? ''}`.trim();
  if (Math.abs(change) < 0.05) return `Level with ${label}`;
  return `${Math.abs(change).toFixed(1)}% ${change > 0 ? 'above' : 'below'} ${label}`;
}

function forecastRange(entry: OverviewChartEntry) {
  const { lower, upper } = entry;
  if (lower == null || upper == null || !Number.isFinite(lower) || !Number.isFinite(upper)) return null;
  return [tip(Math.min(lower, upper)), tip(Math.max(lower, upper))];
}

// Keep the highlighted month's exact amounts in place before a tap and after Escape.
const readoutEntry = computed(() => activeEntry.value ?? initialEntry.value);
const activeChange = computed(() => readoutEntry.value ? changeFromPrevious(readoutEntry.value) : '');
const activeRange = computed(() => {
  const range = readoutEntry.value && forecastRange(readoutEntry.value);
  return range?.join(' – ') ?? 'Unavailable';
});

function monthAriaLabel(entry: OverviewChartEntry) {
  const label = `${entry.fullDate}, ${entry.isForecast ? 'forecast' : 'recorded'} ${noun.value} ${tip(entry.value)}`;
  const expenses = expensesFor(entry);
  if (expenses) {
    const categories = expenses.categories.map((cat) => `${cat.name} ${peso(cat.amount)}`);
    return [label, `recorded expenses ${peso(expenses.total)}`, ...categories].join(', ');
  }
  if (!entry.isForecast) return label;
  const range = forecastRange(entry);
  return [label, changeFromPrevious(entry), range ? `80% range ${range.join(' to ')}` : 'Range unavailable']
    .filter(Boolean).join(', ');
}

function hitBounds(idx: number) {
  if (!chartModel.value) return { left: 0, width: 40 };
  const entries = chartModel.value.entries;
  const stepX = (chartModel.value.plotRight - chartModel.value.plotLeft - 12) / Math.max(entries.length - 1, 1);
  const half = stepX / 2;
  const entry = entries[idx];
  const left = Math.max(chartModel.value.plotLeft, entry.x - half);
  const right = Math.min(chartModel.value.plotRight, entry.x + half);
  return { left, width: right - left };
}

const tooltipWidth = 250;

const tooltipHeight = computed(() => {
  if (!activeEntry.value) return 80;
  if (activeEntry.value.isForecast) return activeChange.value ? 140 : 118;
  if (activeEntryExpenses.value) {
    const cats = activeEntryExpenses.value.categories.length;
    return 108 + cats * 23;
  }
  return 72;
});

const tooltipX = computed(() => {
  if (!activeEntry.value || !chartModel.value) return 0;
  const x = activeEntry.value.x;
  const w = tooltipWidth;
  const margin = 8;
  const leftLimit = margin;
  const rightLimit = chartModel.value.width - margin;

  // Place the exact figures beside the point when possible, leaving the line visible.
  // Keep the forecast unobstructed on laptops, especially the trend on either side of the selected point.
  const anchor = activeEntry.value.isForecast ? chartModel.value.dividerX : x;
  if (anchor - w - 20 >= chartModel.value.plotLeft) return anchor - w - 20;
  if (x + w + 20 <= rightLimit) return x + 20;
  let ideal = x - w / 2;
  if (ideal + w > rightLimit) {
    ideal = rightLimit - w;
  }
  if (ideal < leftLimit) {
    ideal = leftLimit;
  }
  return ideal;
});

const tooltipY = computed(() => {
  if (!activeEntry.value || !chartModel.value) return 0;
  const h = tooltipHeight.value;
  const targetY = activeEntry.value.y;
  const above = targetY - h - 14;
  if (above >= chartModel.value.plotTop + 4) {
    return above;
  }
  const below = targetY + 16;
  if (below + h <= chartModel.value.plotBottom - 4) {
    return below;
  }
  return chartModel.value.plotTop + 8;
});

function comparisonBarWidth(val: number, ev: ComparisonEvidence) {
  const max = Math.max(ev.prior.value, ev.current.value, 1);
  const pct = Math.max(4, Math.round((val / max) * 100));
  return `${pct}%`;
}

function rangeDotPosition(ev: RangeEvidence) {
  const span = Math.max(ev.upper - ev.lower, 1);
  const pos = Math.max(0, Math.min(100, Math.round(((ev.value - ev.lower) / span) * 100)));
  return `${pos}%`;
}

async function loadSafeExpenses() {
  if (!props.data?.ok || !props.data.dataSource?.usingLiveRecords) {
    expenseMap.value = {};
    return;
  }
  try {
    const rows = await api.expenses();
    const active = rows.filter((r) => !r.voided);
    const byMonth: Record<string, { total: number; categories: Record<string, number> }> = {};
    for (const r of active) {
      if (!r.date) continue;
      const ym = r.date.slice(0, 7);
      if (!byMonth[ym]) byMonth[ym] = { total: 0, categories: {} };
      const amt = Number(r.amount) || 0;
      byMonth[ym].total += amt;
      const cat = r.category || 'Other';
      byMonth[ym].categories[cat] = (byMonth[ym].categories[cat] || 0) + amt;
    }
    const map: Record<string, MonthExpenses> = {};
    for (const [ym, d] of Object.entries(byMonth)) {
      const topCats = Object.entries(d.categories)
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 3);
      map[ym] = { total: d.total, categories: topCats };
    }
    expenseMap.value = map;
  } catch {
    expenseMap.value = {};
  }
}

onMounted(async () => {
  await nextTick();
  attachChart();
  if (props.data?.ok && props.data.dataSource?.usingLiveRecords && props.measure === 'revenue') {
    loadSafeExpenses();
  }
});
</script>

<style scoped>
.overview-tool {
  container: overview / inline-size;
  background: var(--color-surface);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-md);
}

.overview-brief {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px 20px;
  padding: 16px 24px 20px;
  background: var(--color-shell);
  color: var(--color-on-shell);
}

.overview-title-group { grid-column: 1 / -1; }

.overview-attention {
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
  max-width: 60cqi;
}

.overview-title-group:has(~ .overview-attention) {
  grid-column: 1;
}

.overview-lead {
  grid-column: 1 / -1;
  padding-top: 15px;
  border-top: 1px solid var(--tint-model-on-shell);
}

.overview-period {
  font-size: var(--text-sm);
  color: var(--color-on-shell-muted);
}

.overview-comparison {
  padding: 4px 24px 12px;
}

@container overview (width < 740px) {
  .overview-brief {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-bottom: 10px;
  }

  .overview-attention {
    grid-column: 1;
    grid-row: auto;
    max-width: none;
  }
}

/* On the narrowest phones the two labels wrap. Keep the figures above that taller row. */
@container overview (width < 340px) {
  .overview-attention { grid-row: 3; }
}

.overview-brief .overview-mark {
  background: var(--tint-model-on-shell);
  color: var(--color-model-on-shell);
}

.overview-brief .overview-title {
  color: var(--color-on-shell);
}

.overview-notice {
  padding: 0;
}

.overview-chart-section {
  padding: 12px 24px;
  background: var(--color-surface);
}

.overview-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.overview-title-group {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

/* The forecast's mark: the same teal as the forecast line, wherever model output appears. */
.overview-mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-lg);
  background: var(--color-model-soft);
  color: var(--color-model);
  font-size: 24px;
}

.overview-title-text {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.overview-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: -0.01em;
  line-height: 1.2;
}

.overview-lead {
  min-width: 0;
}

.overview-header-actions {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.view-full-link {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--color-model);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  text-decoration: none;
}

.view-full-link:hover {
  text-decoration: underline;
  color: var(--color-model-ink);
}

.read-help-link {
  padding: 0;
  border: 0;
  background: none;
  font-family: inherit;
  cursor: pointer;
}

.read-help-link .ui-icon {
  font-size: 15px;
}

/* History Segmented Toggle Controls */
.history-toggle-group {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
}

.history-toggle-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.history-toggle-btn:hover {
  border-color: var(--color-text-faint);
  background: var(--color-surface-hover);
  color: var(--color-text-primary);
}

.history-toggle-btn.active {
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-primary-active);
  font-weight: 600;
}

.history-toggle-btn:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

/* Legend Row */
.overview-legend-row {
  display: flex;
  align-items: center;
  gap: 8px 16px;
  flex-wrap: wrap;
  font-size: 13.5px;
  color: var(--color-text-primary);
  letter-spacing: 0;
}

.overview-header-row + .overview-plot-wrapper {
  margin-top: 8px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.legend-swatch-band {
  display: inline-block;
  width: 22px;
  height: 14px;
  background: var(--color-model-soft);
  border: 1px solid var(--color-model-border);
  border-radius: 2px;
}

/* Plot Wrapper & SVG */
.overview-plot-wrapper {
  position: relative;
  width: 100%;
}

.overview-svg {
  display: block;
  width: 100%;
  height: auto;
  user-select: none;
  letter-spacing: 0;
}

.month-target {
  cursor: crosshair;
  outline: none;
}

.month-target:focus-visible .month-hit-rect {
  fill: var(--tint-primary);
  stroke: var(--color-primary);
  stroke-width: 2;
}

.month-controls {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  gap: 8px;
  align-items: center;
  border-top: 1px solid var(--color-border-subtle);
  padding-top: 8px;
}

.month-inspector button {
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.month-inspector .month-arrow {
  width: 44px;
  height: 44px;
  border: 1px solid var(--color-border-strong);
  font-size: 20px;
  background: var(--color-surface);
  color: var(--color-primary);
}

.month-arrow:not([aria-disabled="true"]):hover {
  border-color: var(--color-control-border);
  background: var(--color-surface-hover);
}

.forecast-choices {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 4px;
}

.month-controls .forecast-choice {
  gap: 2px;
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}

.forecast-choice strong {
  font-size: var(--text-base);
  font-weight: 650;
  color: var(--color-text-primary);
}

.forecast-choice[aria-pressed="false"]:hover {
  background: var(--color-surface-hover);
  color: var(--color-primary);
}

.month-controls .forecast-choice[aria-pressed="true"] {
  background: var(--color-model-soft);
  outline: 1px solid var(--color-model);
  outline-offset: -1px;
  color: var(--color-model-ink);
  font-weight: 650;
}

.forecast-choice[aria-pressed="true"] strong {
  color: var(--color-model-ink);
}

/* Narrow charts give all six months the full row. Step through the complete
   timeline beside the date, including recorded months outside the strip. */
.is-compact .month-controls {
  display: block;
}

.is-compact .forecast-choices {
  gap: 0;
  background: var(--color-surface-hover);
  border-radius: var(--radius-md);
}

.is-compact .forecast-choice {
  padding: 2px 0;
}

.is-compact .forecast-choice[aria-pressed="false"]:hover {
  background: var(--color-primary-soft);
}

@container overview (width < 512px) {
  .is-compact .forecast-choice { font-size: var(--text-sm); }
  .is-compact .forecast-choice strong,
  .is-compact .choice-year { display: none; }
}

.is-compact .month-details {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  margin-top: var(--space-2);
}

.is-compact .month-readout {
  grid-area: 1 / 1 / 2 / -1;
  min-width: 0;
}

.month-details .month-arrow {
  grid-row: 1;
  grid-column: 1;
  align-self: start;
}

.month-details .month-arrow:last-child {
  grid-column: -2;
}

/* Borrow just enough chart padding to keep six 44px targets on small phones. */
@container overview (width < 292px) {
  .is-compact .month-controls {
    margin-inline: max(-14px, (100cqi - 292px) / 2);
  }
}

@container overview (width < 264px) {
  .forecast-choices { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

.month-inspector button:focus-visible,
.month-controls .forecast-choice[aria-pressed="true"]:focus-visible {
  outline: 2px solid var(--color-ring);
  outline-offset: -2px;
}

.month-inspector .month-arrow[aria-disabled="true"] {
  background: var(--color-surface-hover);
  border-color: var(--color-border-subtle);
  color: var(--color-text-faint);
  cursor: default;
}

.month-inspector .previous {
  transform: rotate(180deg);
}

/* The forecast region opens from the divider outward, then its points settle in. Without
   motion (or before the animation runs) everything is simply shown. */
.forecast-reveal {
  animation: forecast-reveal 400ms var(--ease-out) both;
}

.forecast-point {
  animation: forecast-point 180ms var(--ease-out) 250ms both;
}

@keyframes forecast-reveal {
  from {
    clip-path: inset(0 100% 0 0);
  }

  to {
    clip-path: inset(0 0 0 0);
  }
}

@keyframes forecast-point {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .forecast-reveal,
  .forecast-point {
    animation: none;
  }
}

/* ============================================================
   Recommendations area, on the model's soft teal
   ============================================================ */
/* One set of columns for every row: what to do and why, the evidence, and the button. */
.overview-recommendations-section {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 220px max-content;
  column-gap: 20px;
  background: var(--color-model-soft);
  border-top: 1px solid var(--color-model-border);
}

.rec-section-head {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 20px;
  padding: 10px 24px;
  border-bottom: 1px solid var(--color-model-border);
}

.rec-section-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--color-model-ink);
  font-size: var(--text-md);
  font-weight: 650;
}

.rec-section-count {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--color-model);
  color: var(--color-on-shell);
  font-size: var(--text-xs);
  font-weight: 650;
  font-variant-numeric: lining-nums tabular-nums;
}

.rec-section-note {
  color: var(--color-model-ink);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.rec-toggle {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.rec-toggle:focus-visible {
  outline: 2px solid var(--color-model);
  outline-offset: 3px;
  border-radius: var(--radius-sm);
}

/* The way to the records behind a decision: a button, white on the green row with a green outline,
   so it reads as something to press rather than one more line of text. */
.rec-next {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 7px;
  min-height: 34px;
  padding: 0 12px 0 13px;
  border: 1px solid var(--color-model-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-model-ink);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}

.rec-next:hover {
  border-color: var(--color-model);
  background: var(--color-model-soft);
}

.rec-next:focus-visible {
  outline: 2px solid var(--color-model);
  outline-offset: 2px;
}

.rec-next .ui-icon {
  flex: none;
  font-size: 15px;
  transition: transform var(--transition-fast);
}

.rec-next:hover .ui-icon {
  transform: translateX(2px);
}

.rec-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  row-gap: 3px;
  padding: 12px 24px;
  cursor: pointer;
  transition: background 0.15s ease, box-shadow 0.15s ease;
  border-bottom: 1px solid var(--color-model-border);
  letter-spacing: 0;
}

.rec-row:last-child {
  border-bottom: none;
}

.rec-row:hover {
  background: var(--color-model-hover);
}

/* Selection outlines the whole row rather than marking one edge. */
.rec-row.selected {
  background: var(--color-model-hover);
  box-shadow: inset 0 0 0 2px var(--color-model);
}

/* Its heading, reason and button take their own places in the row. */
.rec-main-col {
  display: contents;
}

.rec-action-heading {
  grid-column: 1;
  grid-row: 1;
  align-self: end;
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.35;
  overflow-wrap: anywhere;
  letter-spacing: 0;
}

.rec-finding-line {
  grid-column: 1;
  grid-row: 2;
  align-self: start;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: var(--text-base);
  line-height: 1.5;
  letter-spacing: 0;
}

.rec-finding-text {
  min-width: 0;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.rec-triangle-svg {
  flex: none;
  margin-top: 0.32em;
  width: 14px;
  height: 12px;
}

.rec-next {
  grid-column: 3;
  grid-row: 1 / span 2;
  justify-self: end;
  align-self: center;
  white-space: nowrap;
}

/* The sentence is plain text; its figures (bold) carry the tone of the decision. */
.finding-kind-increase :deep(.hl) {
  color: var(--color-model-ink);
}

.finding-kind-uncertainty :deep(.hl) {
  color: var(--color-warning-ink);
}

.finding-kind-decrease :deep(.hl) {
  color: var(--color-danger-ink);
}

/* Evidence Mini-Visual Column */
.rec-evidence-col {
  grid-column: 2;
  grid-row: 1 / span 2;
  min-width: 0;
}

/* Comparison Bars */
.mini-comparison-visual {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
}

.mini-bar-row {
  display: grid;
  grid-template-columns: 34px 1fr 58px;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
}

.mini-bar-label {
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.mini-bar-track {
  width: 100%;
  height: 10px;
  background: transparent;
  display: flex;
  align-items: center;
}

.mini-bar-fill {
  height: 10px;
  border-radius: 2px;
}

.mini-bar-fill.prior {
  background: var(--color-border-strong);
}

.mini-bar-fill.fill-increase {
  background: var(--color-model-ink);
}

.mini-bar-fill.fill-decrease {
  background: var(--color-danger);
}

.mini-bar-value {
  text-align: right;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}

.mini-bar-value.current-val {
  font-weight: 600;
  color: var(--color-text-primary);
}

/* Range Track */
.mini-range-visual {
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: 4px;
}

.range-track-wrapper {
  position: relative;
  height: 18px;
  display: flex;
  align-items: center;
}

.range-line {
  width: 100%;
  height: 3px;
  background: var(--color-warning-ink);
}

.range-cap {
  position: absolute;
  top: 3px;
  bottom: 3px;
  width: 2px;
  background: var(--color-warning-ink);
}

.range-cap.left {
  left: 0;
}

.range-cap.right {
  right: 0;
}

.range-dot {
  position: absolute;
  top: 50%;
  width: 9px;
  height: 9px;
  background: var(--color-warning-ink);
  border-radius: 50%;
  transform: translate(-50%, -50%);
}

.range-labels-row {
  position: relative;
  display: flex;
  justify-content: space-between;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.range-lbl-current {
  position: absolute;
  transform: translateX(-50%);
  font-weight: 600;
  color: var(--color-text-primary);
}

/* Narrower cards put the button under the reason, the evidence beside both. */
@container overview (max-width: 959px) {
  .overview-recommendations-section {
    grid-template-columns: minmax(0, 1fr) 208px;
  }

  .rec-row {
    row-gap: 4px;
  }

  .rec-evidence-col {
    grid-column: 2;
    grid-row: 1 / span 3;
  }

  .rec-next {
    grid-column: 1;
    grid-row: 3;
    justify-self: start;
    margin-top: 6px;
  }
}

/* Phones stack them: what to do, why, the evidence, then the button. */
@container overview (max-width: 559px) {
  .overview-recommendations-section {
    grid-template-columns: minmax(0, 1fr);
  }

  .rec-row {
    padding: 14px;
  }

  .rec-evidence-col {
    grid-column: 1;
    grid-row: 3;
    margin-top: 6px;
  }

  .rec-next {
    grid-row: 4;
    max-width: 100%;
    margin-top: 8px;
    white-space: normal;
  }
}

/* ============================================================
   Mobile Stacking (< 760px)
   ============================================================ */
@media (max-width: 760px) {
  .overview-chart-section {
    padding: 12px 14px;
  }

  .overview-brief {
    gap: 10px;
    padding: 14px 14px 8px;
  }

  .overview-lead { padding-top: 10px; }
  .overview-title-text { gap: 4px; }
  .overview-period { font-size: var(--text-xs); }
  .overview-comparison { padding-inline: 14px; }

  .overview-notice {
    padding: 0;
  }

  .overview-header-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  .overview-header-actions {
    width: 100%;
    gap: 6px;
    justify-content: space-between;
  }

  .history-toggle-group {
    display: flex;
    flex: 1;
  }

  .history-toggle-btn {
    flex: 1;
    min-height: 44px;
    padding: 0 6px;
    font-size: var(--text-xs);
    white-space: nowrap;
  }

  .overview-legend-row {
    gap: 4px 10px;
    font-size: 12.5px;
  }

  .legend-item {
    gap: 4px;
  }

  .legend-swatch-line, .legend-swatch-band {
    width: 16px;
  }

  .rec-next, .read-help-link {
    min-height: 44px;
  }

  .read-help-link { justify-content: center; min-width: 44px; }
  .read-help-link .ui-icon { font-size: 18px; }

  .rec-section-head {
    padding: 14px 14px 10px;
  }

  .overview-mark {
    width: 32px;
    height: 32px;
    font-size: 22px;
  }
}
</style>
