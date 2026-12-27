<template>
  <div ref="tools" class="ledger-tools">
    <template v-for="name in order" :key="name">
      <slot :name="name" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useContentWidth } from '../composables/useContentWidth';
import { useMediaQuery } from '../composables/useMediaQuery';

const props = defineProps<{ stacked: boolean }>();
const slots = defineSlots<{ search(): unknown; actions(): unknown; period?(): unknown; package?(): unknown }>();
const tools = ref<HTMLElement | null>(null);
const phone = useMediaQuery('(max-width: 640px)');
const { width, attach } = useContentWidth(tools, 1000);
onMounted(() => {
  if (slots.package) attach();
});

// The desktop package picker wraps at the ledger's container breakpoint, including
// when the sidebar opens. Move keyed controls so keyboard and reading order match.
const wrappedPackage = computed(() => width.value <= 869);
const order = computed(() => {
  if (phone.value) return ['actions', 'search', 'period', 'package'] as const;
  if (props.stacked) return ['search', 'actions', 'period', 'package'] as const;
  if (wrappedPackage.value) return ['search', 'period', 'actions', 'package'] as const;
  return ['search', 'period', 'package', 'actions'] as const;
});

// Moving a focused DOM node can blur it. The phone sort picker disappears on desktop.
watch(order, async () => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !tools.value?.contains(active)) return;
  await nextTick();
  if (document.activeElement !== document.body) return;
  const target = active.isConnected ? active : tools.value?.querySelector<HTMLInputElement>('.search-field input');
  target?.focus({ preventScroll: true });
});
</script>
