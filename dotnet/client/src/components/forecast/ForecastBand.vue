<template>
  <section
    class="forecast-band"
    :class="{ folded: folded || pending }"
    :aria-labelledby="titleId"
    :aria-busy="pending ? 'true' : undefined"
  >
    <div class="band-head">
      <span class="band-mark" aria-hidden="true"><UiIcon name="forecast" :stroke-width="2" /></span>
      <div class="band-titles">
        <div class="band-title-row">
          <h2 :id="titleId" class="band-title">{{ title }}</h2>
          <button type="button" class="band-help" :aria-label="helpLabel" :title="helpLabel" @click="openHelp(helpTopic)">
            <UiIcon name="help" />
          </button>
        </div>
        <p v-if="subtitle" class="band-subtitle">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.action" class="band-action">
        <slot name="action" />
      </div>
    </div>

    <!-- While the forecast loads, a placeholder the size of what is coming holds its place, so the
         list below does not jump when it arrives. -->
    <div v-if="pending" class="band-placeholder" aria-hidden="true">
      <slot name="pending">
        <div class="band-pending">
          <span class="band-pending-line"></span>
          <span class="band-pending-line is-short"></span>
          <span v-if="compact && summary" class="band-pending-toggle"></span>
        </div>
      </slot>
    </div>

    <!-- Wide screens show the band whole. A phone folds it to one line, so the list below comes
         first; a band can show a short version of its content in place of that line. -->
    <div v-else-if="summary && compact" class="band-fold">
      <template v-if="folded">
        <slot name="summary">
          <p class="band-summary"><HighlightedText :text="summary" /></p>
        </slot>
      </template>
      <button
        type="button"
        class="band-toggle"
        :aria-expanded="!folded"
        :aria-controls="bodyId"
        @click="toggle"
      >
        {{ folded ? 'Show details' : 'Hide details' }}
        <UiIcon name="chevron-down" class="band-toggle-icon" />
      </button>
    </div>

    <div v-if="!pending" v-show="!folded" :id="bodyId" class="band-body">
      <slot />
    </div>

    <!-- The lower half of the band, on a white surface. It stays in the page while it is hidden, so
         what is inside can load and report back to the band above it. -->
    <div v-if="$slots.sheet" v-show="!pending && !folded && sheetOpen" class="band-sheet">
      <slot name="sheet" />
    </div>
  </section>
</template>

<script lang="ts">
let nextId = 0;
</script>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useMediaQuery } from '../../composables/useMediaQuery';
import HighlightedText from '../HighlightedText.vue';
import UiIcon from '../UiIcon.vue';
import { openHelp } from '../../composables/useHelp';

/**
 * `pending` is set while the forecast is still on its way: the band keeps its place without figures.
 * `summary` is the line a phone folds the band to.
 * `sheetOpen` lets the band's own content open and close the white lower half.
 */
const props = withDefaults(
  defineProps<{
    title: string;
    subtitle?: string;
    summary?: string;
    helpTopic?: string;
    pending?: boolean;
    sheetOpen?: boolean;
  }>(),
  { subtitle: '', summary: '', helpTopic: 'read-forecast', pending: false, sheetOpen: true },
);

const id = ++nextId;
const titleId = `forecast-band-${id}`;
const bodyId = `forecast-band-body-${id}`;

const compact = useMediaQuery('(max-width: 640px)');
const expanded = ref(false);
const folded = computed(() => !!props.summary && compact.value && !expanded.value);
const helpLabel = computed(() => {
  if (props.helpTopic === 'forecast-decisions') return 'How to use these suggestions';
  if (props.helpTopic === 'package-demand') return 'How the demand outlook works';
  return 'How the forecast works';
});

function toggle() {
  expanded.value = !expanded.value;
}
</script>

<style scoped>
/* The model's voice outside Home: the same navy band and teal figures as the forecast summary,
   so anything Holt-Winters produced is recognisable on every page. */
.forecast-band {
  display: grid;
  gap: 14px;
  padding: 18px 24px 20px;
  border-radius: var(--radius-lg);
  background: var(--color-shell);
  color: var(--color-on-shell);
}

.band-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.band-mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--tint-model-on-shell);
  color: var(--color-model-on-shell);
  font-size: 20px;
}

.band-titles {
  display: grid;
  gap: 1px;
  flex: 1 1 auto;
  min-width: 0;
}

.band-title-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.band-title {
  min-width: 0;
  color: var(--color-on-shell);
  font-size: var(--text-md);
  font-weight: 600;
  letter-spacing: -0.01em;
}

/* Help sits beside the title, where a question about the band comes up. */
.band-help {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--color-shell-muted);
  font-size: 17px;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.band-help:hover {
  background: rgba(255, 255, 255, 0.1);
  color: var(--color-on-shell);
}

.band-help:focus-visible {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 1px;
}

.band-subtitle {
  color: var(--color-shell-muted);
  font-size: var(--text-sm);
}

.band-action {
  flex: none;
}

.band-fold {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.band-summary {
  flex: 1 1 180px;
  min-width: 0;
  color: var(--color-on-shell-soft);
  font-size: var(--text-base);
  line-height: 1.45;
  font-variant-numeric: lining-nums tabular-nums;
}

.band-summary :deep(.hl) {
  color: var(--color-on-shell);
}

/* Opened on a phone, the toggle keeps its place on the right. */
.band-fold > .band-toggle {
  margin-left: auto;
}

/* Two lines, and on a phone the Show details button under them: the size of the folded band, so
   it keeps its height when the figures arrive. */
.band-pending {
  display: grid;
  gap: 8px;
}

.band-pending-line {
  display: block;
  width: min(320px, 85%);
  height: 12px;
  margin-top: 4px;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.12);
}

.band-pending-line.is-short {
  width: min(200px, 55%);
  margin-top: 0;
}

.band-pending-toggle {
  justify-self: end;
  width: 128px;
  height: 36px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: var(--radius-pill);
}

.band-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-on-shell);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

.band-toggle:hover {
  border-color: rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.08);
}

.band-toggle:focus-visible {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 2px;
}

.band-toggle-icon {
  font-size: 15px;
  transition: transform var(--transition-normal);
}

.band-toggle[aria-expanded='true'] .band-toggle-icon {
  transform: rotate(180deg);
}

.band-body {
  display: grid;
  gap: 12px;
  min-width: 0;
}

/* The white lower half of a band: full width, flush with the bottom edge. */
.band-sheet {
  display: grid;
  gap: 16px;
  min-width: 0;
  margin: 0 -24px -20px;
  padding: 20px 24px;
  border: 1px solid var(--color-border);
  border-top: 0;
  border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text-primary);
}

/* Shared pieces for what goes inside a band */
.band-body :deep(.band-figure) {
  color: var(--color-on-shell);
  font-weight: 650;
  font-variant-numeric: lining-nums tabular-nums;
}

.band-body :deep(.band-model) {
  color: var(--color-model-on-shell);
  font-weight: 650;
  font-variant-numeric: lining-nums tabular-nums;
}

.band-body :deep(.band-muted) {
  color: var(--color-on-shell-muted);
}

.band-body :deep(.band-warning) {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--color-on-shell-warning);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.band-body :deep(.band-warning .ui-icon) {
  margin-top: 2px;
  font-size: 16px;
}

/* The way to Home's forecast: a button in the model's teal, so it reads as a place to go. */
.band-action :deep(.band-link) {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 12px 0 14px;
  border: 1px solid rgba(134, 217, 197, 0.42);
  border-radius: var(--radius-pill);
  background: rgba(134, 217, 197, 0.1);
  color: var(--color-model-on-shell);
  font-size: var(--text-sm);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}

.band-action :deep(.band-link .ui-icon) {
  font-size: 15px;
  transition: transform var(--transition-normal);
}

.band-action :deep(.band-link:hover) {
  border-color: rgba(134, 217, 197, 0.7);
  background: rgba(134, 217, 197, 0.18);
}

.band-action :deep(.band-link:hover .ui-icon) {
  transform: translateX(2px);
}

.band-action :deep(.band-link:focus-visible) {
  outline: 2px solid var(--color-model-on-shell);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .forecast-band {
    gap: 12px;
    padding: 16px;
  }

  .forecast-band.folded {
    gap: 10px;
  }

  .band-sheet {
    margin: 0 -16px -16px;
    padding: 16px;
  }

  /* Home is one tap away in the tab bar, so phones drop the link and the subtitle. */
  .band-subtitle,
  .band-action {
    display: none;
  }
}
</style>
