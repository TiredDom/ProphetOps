<template>
  <aside v-if="demoSeason" class="demo-banner" aria-label="Demo view is on">
    <UiIcon name="alert" class="demo-banner-icon" />
    <p class="demo-banner-text">
      <strong>Demo view: {{ demoSeason === 'good' ? 'good months' : 'slow months' }}.</strong>
      The last 3 months are made up on every page. Nothing is saved.
    </p>
    <DemoSwitch />
  </aside>
</template>

<script setup lang="ts">
import { demoSeason } from '../demoView';
import DemoSwitch from './DemoSwitch.vue';
import UiIcon from './UiIcon.vue';
</script>

<style scoped>
.demo-banner {
  position: sticky;
  top: 0;
  z-index: var(--z-sticky);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 0 -40px;
  padding: 8px 40px;
  border-bottom: 1px solid var(--tone-warning-border);
  background: var(--tone-warning-surface);
  color: var(--tone-warning-ink);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.demo-banner-icon {
  flex: none;
  font-size: 18px;
}

.demo-banner-text {
  flex: 1 1 260px;
  min-width: 0;
}

/* On small screens it scrolls away with the page instead of covering the records. */
@media (max-width: 1024px) {
  .demo-banner {
    position: static;
    margin: 0 calc(-1 * var(--demo-gutter, 20px));
    padding: 10px var(--demo-gutter, 20px);
  }
}
</style>
