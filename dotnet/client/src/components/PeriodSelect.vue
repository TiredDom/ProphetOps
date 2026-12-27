<template>
  <!-- The dates sit in one field, from → to, so the period and its dates read as two controls, not four.
       By default they are always on show (on phones, for a range of one's own): picking a period fills
       them in, and changing a date makes it a custom range. With `customDatesOnly` they show only once
       "Custom range" is picked; a named period shows the days it covers as a line of text instead. -->
  <div class="period-select is-custom" :class="{ 'is-custom-range': period === 'custom', 'has-caption': !showDates && caption }">
    <div class="period-main">
      <button
        type="button"
        class="period-step period-step-back"
        :disabled="!previous"
        :aria-label="previousLabel"
        :title="previousLabel"
        @click="previous && apply(previous)"
      >
        <UiIcon name="chevron-right" />
      </button>
      <label class="period-picker">
        <span class="visually-hidden">Period</span>
        <UiIcon name="calendar" class="period-icon" />
        <select ref="picker" :value="period" @change="choose(($event.target as HTMLSelectElement).value)">
          <option v-for="option in options" :key="option.key" :value="option.key">{{ option.label }}</option>
        </select>
      </label>
      <button
        type="button"
        class="period-step"
        :disabled="!next"
        :aria-label="nextLabel"
        :title="nextLabel"
        @click="next && apply(next)"
      >
        <UiIcon name="chevron-right" />
      </button>
    </div>

    <span v-if="!showDates && caption" class="period-caption" :title="caption">{{ caption }}</span>
    <!-- Only days with records can be picked, and the end no earlier than the start. A date typed
         outside that is not used: the list keeps the last good range and a note says what is wrong. -->
    <div v-if="showDates" class="period-range-wrap" @focusout="onLeave">
      <div class="period-range" :class="{ 'has-error': message?.kind === 'error' }">
        <label class="period-date">
          <span class="visually-hidden">From</span>
          <input
            ref="fromInput"
            type="date"
            required
            :value="draft.from"
            :min="lowest || undefined"
            :max="highest || undefined"
            :aria-invalid="message?.field === 'from' ? 'true' : undefined"
            :aria-describedby="message ? messageId : undefined"
            @keydown="typedAt.from = Date.now()"
            @change="onFromChange(($event.target as HTMLInputElement).value)"
          />
        </label>
        <UiIcon name="arrow-right" class="period-range-arrow" />
        <label class="period-date">
          <span class="visually-hidden">To</span>
          <input
            ref="toInput"
            type="date"
            required
            :value="draft.to"
            :min="(isIsoDate(draft.from) && draft.from >= lowest ? draft.from : lowest) || undefined"
            :max="highest || undefined"
            :aria-invalid="message?.field === 'to' ? 'true' : undefined"
            :aria-describedby="message ? messageId : undefined"
            @keydown="typedAt.to = Date.now()"
            @change="onToChange(($event.target as HTMLInputElement).value)"
          />
        </label>
      </div>
      <p
        v-if="message"
        :id="messageId"
        class="period-message"
        :class="`is-${message.kind}`"
        :role="message.kind === 'error' ? 'alert' : 'status'"
      >
        <UiIcon :name="message.kind === 'error' ? 'alert' : 'calendar'" />{{ message.text }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId, watch } from 'vue';
import {
  describeRange,
  formatDate,
  isIsoDate,
  isPeriodKey,
  matchingPeriod,
  monthOf,
  periodOptions,
  resolvePeriod,
  shiftRange,
  spellRange,
  stepName,
  type DateRange,
  type PeriodKey,
  wholeMonths,
} from '../periods';
import UiIcon from './UiIcon.vue';

/**
 * `earliest` and `latest` are the first and last dates the page has records for. With them the
 * dates cannot be set where there is nothing to show, and "Any time" shows the span it covers.
 * `customDatesOnly` keeps the date boxes out of sight until a range of one's own is wanted.
 */
const props = withDefaults(
  defineProps<{
    period: PeriodKey;
    from: string;
    to: string;
    today: string;
    earliest?: string;
    latest?: string;
    customDatesOnly?: boolean;
  }>(),
  { earliest: '', latest: '', customDatesOnly: false },
);
const emit = defineEmits<{
  'update:period': [PeriodKey];
  'update:from': [string];
  'update:to': [string];
  'validity-change': [boolean];
}>();

const lowest = computed(() => (isIsoDate(props.earliest) ? props.earliest : ''));

// Dates can be picked only where there is something to show: up to the newest record, which with
// no records is today. Records can lie ahead of today (a trip booked for next month), so the newest
// record is the limit, not today.
const highest = computed(() => {
  if (isIsoDate(props.latest)) return props.latest;
  return isIsoDate(props.today) ? props.today : '';
});

/** The dates the boxes show: the custom range, the named period's own dates, or for "Any time" the records' span. */
const shown = computed<DateRange>(() => {
  if (props.period === 'custom') return resolvePeriod('custom', props.today, props.from, props.to) ?? { from: props.from, to: props.to };
  if (props.period === 'all') return { from: lowest.value, to: isIsoDate(props.latest) ? props.latest : '' };
  return resolvePeriod(props.period, props.today) ?? { from: '', to: '' };
});

/**
 * A range that matches a named period is shown under its name; any other becomes a custom range.
 * Dates being picked in the boxes stay a custom range, so the boxes do not vanish mid-pick.
 */
function apply(range: DateRange, keepCustom = false) {
  const named = !keepCustom && range.from && range.to ? matchingPeriod(range, props.today) : null;
  if (named) {
    emit('update:period', named);
    return;
  }
  emit('update:from', range.from);
  emit('update:to', range.to);
  emit('update:period', 'custom');
}

// ----- Which dates are on show -----

const picker = ref<HTMLSelectElement | null>(null);
const fromInput = ref<HTMLInputElement | null>(null);
const toInput = ref<HTMLInputElement | null>(null);

/** Set once "Custom range" is picked, so its boxes stay while the dates in them change. */
const editing = ref(false);

watch(
  () => props.period,
  (period) => {
    if (period !== 'custom') editing.value = false;
  },
);

/**
 * A custom range of whole months, as the arrows step to, has a name ("October 2026"), so it needs no
 * boxes until someone asks to change its dates. Any other custom range shows them, since only its
 * dates can say what it is.
 */
const namedCustom = computed(
  () => props.customDatesOnly && props.period === 'custom' && !editing.value && wholeMonths(shown.value) > 0,
);

const showDates = computed(() => !props.customDatesOnly || (props.period === 'custom' && !namedCustom.value));

/**
 * The days a named period covers, said once beside it: "Dec 1–31, 2026". "Any time" runs up to now,
 * so it says only how far back the records go: a span ending on the latest record's day read as a
 * cut-off that leaves out what came after.
 */
const caption = computed(() => {
  if (showDates.value) return '';
  if (props.period === 'all') return isIsoDate(shown.value.from) ? `Since ${formatDate(shown.value.from)}` : '';
  return spellRange(shown.value);
});

/** The picker's choices. A named custom range is listed under its name, with "Custom range" after it to change its dates. */
const options = computed(() => {
  const named = namedCustom.value || (!props.customDatesOnly && props.period === 'custom' && wholeMonths(shown.value) === 1);
  const list = periodOptions.map((option) => ({
    key: option.key as string,
    label: option.key === 'custom' && named ? describeRange(shown.value) : option.label,
  }));
  if (namedCustom.value) list.push({ key: 'edit', label: 'Custom range' });
  return list;
});

/** Opens a date box's calendar where the browser allows it; otherwise the box just takes the focus. */
function openCalendar(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus();
  try {
    input.showPicker?.();
  } catch {
    // Some browsers open a calendar only straight after a click; the focused box is enough there.
  }
}

/**
 * Where a custom range starts: the dates on show, kept inside the days with records. A period wholly
 * outside them, such as a month with nothing in it yet, starts from the newest month with records.
 */
function startingRange(): DateRange {
  const base = shown.value.from && shown.value.to ? shown.value : resolvePeriod('month', props.today);
  let from = base?.from ?? '';
  let to = base?.to ?? '';
  if (lowest.value && from && from < lowest.value) from = lowest.value;
  if (highest.value && to && to > highest.value) to = highest.value;
  if (from && to && from > to) {
    const last = monthOf(highest.value);
    from = last && !(lowest.value && last.from < lowest.value) ? last.from : lowest.value;
    to = highest.value;
  }
  return { from, to };
}

function choose(value: string) {
  if (value === 'edit') {
    // Same dates, now in boxes. The picker keeps showing the custom range it is on.
    editing.value = true;
    void nextTick(() => {
      if (picker.value) picker.value.value = props.period;
      openCalendar(fromInput.value);
    });
    return;
  }
  if (!isPeriodKey(value)) return;
  if (value === 'custom') {
    // A custom range starts from the dates already on show rather than two empty boxes, and its
    // start date's calendar opens at once.
    const start = startingRange();
    editing.value = true;
    emit('update:from', start.from);
    emit('update:to', start.to);
    if (props.customDatesOnly) void nextTick(() => openCalendar(fromInput.value));
  } else {
    editing.value = false;
  }
  emit('update:period', value);
}

// ----- Typing or picking the dates -----

/**
 * The dates in the boxes. They follow the range on show, but can differ from it for a moment: a
 * start picked after the end empties the end until a new one is picked, and a date that is not
 * allowed stays in its box, with a note, without changing the list.
 */
const draft = reactive<DateRange>({ from: '', to: '' });

/** Notes wait until a date is picked or the boxes are left, so typing a year digit by digit is not scolded. */
const notesOn = ref(false);

/**
 * The boxes changed by hand since the range on show last changed. Only those are held to the days
 * with records: a period such as "This month" can end after the newest record, and changing its
 * start alone should not be refused over an end nobody picked.
 */
const touched = reactive({ from: false, to: false });

watch(
  () => `${shown.value.from}|${shown.value.to}`,
  () => {
    draft.from = shown.value.from;
    draft.to = shown.value.to;
    touched.from = false;
    touched.to = false;
    notesOn.value = false;
  },
  { immediate: true },
);

/** When a key was last pressed in each box: a change straight after one is typing, not a pick from the calendar. */
const typedAt = { from: 0, to: 0 };
const TYPING_MS = 1200;

const messageId = `period-message-${useId()}`;

function outside(value: string): boolean {
  return (lowest.value !== '' && value < lowest.value) || (highest.value !== '' && value > highest.value);
}

const spanWords = computed(() =>
  lowest.value && highest.value ? `${formatDate(lowest.value)} to ${formatDate(highest.value)}` : '',
);

/** What is wrong with the dates in the boxes, if anything, and in which box. */
const problem = computed<{ field: 'from' | 'to'; kind: 'error' | 'hint'; text: string } | null>(() => {
  const span = spanWords.value;
  if (!isIsoDate(draft.from)) return { field: 'from', kind: 'hint', text: 'Pick a start date.' };
  if (touched.from && outside(draft.from)) {
    return { field: 'from', kind: 'error', text: span ? `Pick a start date from ${span}, the days with records.` : 'Pick another start date.' };
  }
  if (!isIsoDate(draft.to)) return { field: 'to', kind: 'hint', text: 'Now pick the end date.' };
  if (touched.to && outside(draft.to)) {
    return { field: 'to', kind: 'error', text: span ? `Pick an end date from ${span}, the days with records.` : 'Pick another end date.' };
  }
  if (draft.to < draft.from) return { field: 'to', kind: 'error', text: 'The end date is before the start date.' };
  return null;
});

const message = computed(() => (notesOn.value ? problem.value : null));

// A draft can be incomplete even though the list still has its last valid dates.
watch(() => !showDates.value || !problem.value, (valid) => emit('validity-change', valid), { immediate: true });

function commit() {
  if (!problem.value) apply({ from: draft.from, to: draft.to }, props.customDatesOnly);
}

// A start picked from the calendar opens the end date's calendar straight after. A start after the
// end empties the end, so the next pick sets it; the list waits until the range is whole again.
function onFromChange(value: string) {
  const picked = Date.now() - typedAt.from > TYPING_MS;
  draft.from = value;
  touched.from = true;
  if (picked) {
    notesOn.value = true;
    if (isIsoDate(value) && !outside(value) && (!isIsoDate(draft.to) || draft.to < value)) draft.to = '';
    void nextTick(() => openCalendar(toInput.value));
  }
  commit();
}

function onToChange(value: string) {
  draft.to = value;
  touched.to = true;
  if (Date.now() - typedAt.to > TYPING_MS) notesOn.value = true;
  commit();
}

/** Leaving the boxes shows what is still wrong, once focus has gone to something else entirely. */
function onLeave(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (next && (event.currentTarget as HTMLElement).contains(next)) return;
  if (problem.value) notesOn.value = true;
}

/** The same length of time before or after the one on show, unless it lies wholly outside the records. */
function stepped(direction: -1 | 1): DateRange | null {
  if (props.period === 'all') return null;
  const range = shiftRange(shown.value, direction);
  if (!range) return null;
  if (direction < 0 && lowest.value && range.to < lowest.value) return null;
  if (direction > 0 && highest.value && range.from > highest.value) return null;
  return range;
}

const previous = computed(() => stepped(-1));
const next = computed(() => stepped(1));

function stepLabel(word: 'Previous' | 'Next', range: DateRange | null): string {
  if (props.period === 'all') return `${word}: pick a period first`;
  if (!range) return shown.value.from && shown.value.to ? `${word}: no records there` : `${word}: set both dates first`;
  return `${word} ${stepName(shown.value)}`;
}

const previousLabel = computed(() => stepLabel('Previous', previous.value));
const nextLabel = computed(() => stepLabel('Next', next.value));
</script>

<style scoped>
.period-select {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

/* Back, the period, forward: one joined control, so the arrows read as stepping that period. */
.period-main {
  display: flex;
  align-items: stretch;
  min-width: 0;
}

.period-step {
  display: grid;
  place-items: center;
  width: 36px;
  min-height: 38px;
  padding: 0;
  border: 1px solid var(--color-control-border);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font-size: 16px;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.period-step:first-child {
  border-radius: var(--radius-md) 0 0 var(--radius-md);
}

.period-step:last-child {
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
}

.period-step-back :deep(svg) {
  transform: scaleX(-1);
}

.period-step:hover:not(:disabled) {
  background: var(--color-surface-hover);
  color: var(--color-text-primary);
}

.period-step:disabled {
  color: var(--color-text-faint);
  cursor: not-allowed;
}

.period-step:focus-visible,
.period-picker select:focus-visible {
  position: relative;
  z-index: 1;
}

.period-picker {
  position: relative;
  display: flex;
  min-width: 0;
  margin: 0 -1px;
}

.period-icon {
  position: absolute;
  top: 50%;
  left: 11px;
  z-index: 2;
  color: var(--color-text-muted);
  font-size: 16px;
  transform: translateY(-50%);
  pointer-events: none;
}

.period-picker select {
  width: 100%;
  padding-left: 34px;
  border-radius: 0;
  cursor: pointer;
}

/* From → to, one field with the two dates inside it, and room under it for a note. */
.period-range-wrap {
  position: relative;
  display: flex;
  min-width: 0;
}

.period-range {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  min-width: 0;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.period-range:hover {
  border-color: var(--color-text-secondary);
}

.period-range:focus-within {
  border-color: var(--color-primary);
  box-shadow: var(--focus-ring);
}

.period-range.has-error,
.period-range.has-error:hover {
  border-color: var(--color-danger);
}

.period-range.has-error:focus-within {
  box-shadow: 0 0 0 3px rgba(192, 38, 31, 0.18);
}

/* What is wrong with the dates, or what to pick next. It floats under the field, over what is
   below, so the page does not move while the dates are being set. */
.period-message {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 6;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  width: max-content;
  max-width: min(320px, 92vw);
  margin: 0;
  padding: 7px 11px 7px 9px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  box-shadow: var(--shadow-lg);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.4;
}

.period-message :deep(svg) {
  flex: none;
  margin-top: 2px;
  font-size: 14px;
}

.period-message.is-hint :deep(svg) {
  color: var(--color-primary);
}

.period-message.is-error {
  border-color: var(--tone-danger-border);
  color: var(--tone-danger-ink);
}

.period-date {
  display: flex;
  min-width: 0;
}

.period-date input {
  width: 122px;
  min-height: 36px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
}

.period-date input:focus {
  box-shadow: none;
}

.period-range-arrow {
  flex: none;
  color: var(--color-text-faint);
  font-size: 14px;
}

/* The days a named period covers, as quiet text where the boxes would be. */
.period-caption {
  min-width: 0;
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: lining-nums tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Tablets: the period and its dates share a row and split it between them. */
@media (max-width: 860px) {
  .period-main,
  .period-range-wrap {
    flex: 1 1 auto;
  }

  .period-picker {
    flex: 1 1 auto;
  }

  .period-date {
    flex: 1 1 0;
  }

  .period-date input {
    width: 100%;
    min-height: 42px;
  }

  /* Beside a line of text the period keeps its own width; the text takes the rest of the row. */
  .has-caption .period-main {
    flex: 0 1 280px;
  }

  .has-caption .period-caption {
    flex: 1 1 0;
  }
}

/* Phones: the period on its own row; the dates show only for a range of one's own, since a
   named period already says which dates it covers. */
@media (max-width: 640px) {
  .period-main,
  .period-range-wrap {
    flex-basis: 100%;
  }

  .period-select:not(.is-custom-range) .period-range-wrap,
  .period-caption {
    display: none;
  }

  .period-message {
    left: 0;
    right: auto;
  }

  .has-caption .period-main {
    flex-basis: 100%;
  }

  .period-date input {
    min-width: 0;
    padding-inline: 8px;
  }
}

/* The narrowest phones: one date under the other, so neither is cut short. */
@media (max-width: 350px) {
  .period-range {
    flex-direction: column;
    align-items: stretch;
  }

  .period-range-arrow {
    display: none;
  }

  .period-date + .period-date {
    border-top: 1px solid var(--color-border);
  }
}
</style>
