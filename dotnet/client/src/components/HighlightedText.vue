<template>
  <template v-for="(part, i) in parts" :key="i"
    ><strong v-if="part.strong" class="hl">{{ part.text }}</strong
    ><template v-else>{{ part.text }}</template></template
  >
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { highlightParts } from '../highlight';

// Bold figures in an advice sentence. The colour comes from the parent (.hl inherits it), so each
// insight keeps its own tone.
const props = defineProps<{ text: string }>();
const parts = computed(() => highlightParts(props.text));
</script>

<style scoped>
.hl {
  font-weight: 700;
  font-variant-numeric: lining-nums tabular-nums;
  overflow-wrap: anywhere;
}
</style>
