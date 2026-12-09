<template>
  <Drawer :open="open" title="Set slot levels" :dirty="dirty" @close="emit('close')">
    <p v-if="formError" class="drawer-form-error" role="alert">{{ formError }}</p>

    <form id="slot-alerts-form" novalidate @submit.prevent="save">
      <div v-for="level in LEVELS" :key="level.key" class="level-row">
        <label :for="`slot-level-${level.key}`" class="level-label">
          <span class="record-badge" :class="'status-' + level.key">{{ level.name }}</span>
          <span class="level-hint">{{ count(form[level.key]) }} {{ form[level.key] === 1 ? 'slot' : 'slots' }} left or fewer</span>
        </label>
        <div class="stepper">
          <button
            type="button"
            :aria-label="`Lower the ${level.name} level`"
            :disabled="form[level.key] <= level.least"
            @click="setLevel(level.key, form[level.key] - 1)"
          >
            <UiIcon name="minus" />
          </button>
          <input
            :id="`slot-level-${level.key}`"
            type="text"
            inputmode="numeric"
            maxlength="3"
            autocomplete="off"
            :value="form[level.key]"
            @focus="($event.target as HTMLInputElement).select()"
            @change="typeLevel(level.key, $event)"
          />
          <button
            type="button"
            :aria-label="`Raise the ${level.name} level`"
            :disabled="form[level.key] >= level.most"
            @click="setLevel(level.key, form[level.key] + 1)"
          >
            <UiIcon name="plus" />
          </button>
        </div>
      </div>
    </form>

    <section class="level-result" aria-label="Packages with these levels">
      <p class="level-summary" aria-live="polite">
        With these levels, {{ count(affected.length) }} of {{ count(packages.length) }}
        {{ packages.length === 1 ? 'package needs' : 'packages need' }} attention.
      </p>
      <ul v-if="affected.length > 0">
        <li v-for="p in affected" :key="p.id">
          <span class="level-package">
            <span>{{ p.name }}</span>
            <small>{{ p.slots === 0 ? 'Full' : `${count(p.slots)} left` }}</small>
          </span>
          <span class="level-status">
            <span class="record-badge" :class="'status-' + p.status.toLowerCase()">{{ p.status }}</span>
            <small v-if="p.status !== p.was">was {{ p.was }}</small>
          </span>
        </li>
      </ul>
    </section>

    <template #footer="{ requestClose }">
      <button class="secondary-button" type="button" :disabled="saving" @click="requestClose">Cancel</button>
      <button class="primary-button" type="submit" form="slot-alerts-form" :disabled="saving || !dirty">
        {{ saving ? 'Saving…' : 'Save levels' }}
      </button>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { api, ApiError, type PackageRow, type SlotAlerts } from '../api';
import { count } from '../format';
import Drawer from './Drawer.vue';
import UiIcon from './UiIcon.vue';

/** Sets how many open slots make a package Low or Critical, showing the packages it affects. */
const props = defineProps<{ open: boolean; alerts: SlotAlerts; packages: PackageRow[] }>();
const emit = defineEmits<{ close: []; saved: [SlotAlerts] }>();

type Level = keyof SlotAlerts;
const LEVELS: { key: Level; name: string; least: number; most: number }[] = [
  { key: 'critical', name: 'Critical', least: 0, most: 998 },
  { key: 'low', name: 'Low', least: 1, most: 999 },
];

const form = reactive<SlotAlerts>({ ...props.alerts });
const saving = ref(false);
const formError = ref('');

const dirty = computed(() => props.open && (form.low !== props.alerts.low || form.critical !== props.alerts.critical));

/** Low always stays above Critical: moving one past the other takes the other along. */
function setLevel(key: Level, value: number) {
  const { least, most } = LEVELS.find((level) => level.key === key)!;
  form[key] = Math.min(most, Math.max(least, value));
  if (form.low > form.critical) return;
  if (key === 'critical') form.low = form.critical + 1;
  else form.critical = form.low - 1;
}

function typeLevel(key: Level, event: Event) {
  const input = event.target as HTMLInputElement;
  if (/^\d+$/.test(input.value.trim())) setLevel(key, Number(input.value));
  input.value = String(form[key]);
}

const affected = computed(() =>
  props.packages
    .filter((p) => p.availableSlots <= form.low)
    .map((p) => ({
      id: p.id,
      name: p.packageName,
      slots: p.availableSlots,
      status: p.availableSlots <= form.critical ? 'Critical' : 'Low',
      was: p.status,
    }))
    .sort((a, b) => a.slots - b.slots),
);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    Object.assign(form, props.alerts);
    formError.value = '';
  },
);

async function save() {
  if (saving.value || !dirty.value) return;
  formError.value = '';
  saving.value = true;
  try {
    emit('saved', await api.saveSlotAlerts({ ...form }));
  } catch (e) {
    formError.value = e instanceof ApiError
      ? Object.values(e.fields)[0] ?? e.message
      : 'Could not reach the server, so nothing was saved. Check the connection and save again.';
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.level-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--color-border-subtle);
}

.level-label {
  display: grid;
  gap: 2px;
}

.level-label .record-badge {
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: 600;
}

.level-hint,
.level-result small {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: lining-nums tabular-nums;
}

.stepper {
  display: flex;
  flex: none;
  overflow: hidden;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
}

.stepper:focus-within {
  border-color: var(--color-primary);
}

.stepper button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  background: var(--color-surface);
  color: var(--color-primary);
  font-size: 18px;
  cursor: pointer;
  touch-action: manipulation;
}

.stepper button:hover {
  background: var(--color-surface-hover);
}

.stepper button:disabled {
  color: var(--color-text-faint);
  cursor: default;
}

.stepper button:focus-visible {
  outline-offset: -3px;
}

.stepper input {
  width: 52px;
  height: 44px;
  min-height: 0;
  padding: 0;
  border: solid var(--color-border);
  border-width: 0 1px;
  border-radius: 0;
  box-shadow: none;
  font-size: var(--text-md);
  font-weight: 650;
  font-variant-numeric: lining-nums tabular-nums;
  text-align: center;
}

.level-result {
  margin-top: var(--space-5);
}

.level-summary {
  color: var(--color-text-secondary);
  font-size: var(--text-base);
}

.level-result ul {
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.level-result li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-4);
  padding: 10px 0;
  border-top: 1px solid var(--color-border-subtle);
}

.level-package,
.level-status {
  display: grid;
  gap: 1px;
}

.level-package {
  min-width: 0;
  color: var(--color-text-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.level-package small {
  font-weight: 400;
}

.level-status {
  flex: none;
  width: 84px;
}
</style>
