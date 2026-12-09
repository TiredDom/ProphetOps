<template>
  <!-- A list's own actions close its row of tools: the list's options, then the button that adds to
       it. They sit with the list they act on rather than above the page. -->
  <span class="list-actions">
    <ActionMenu v-if="items?.length" compact label="List options" :items="items" />
    <button v-if="addLabel" class="primary-button" type="button" aria-keyshortcuts="N" @click="emit('add')">
      <UiIcon name="plus" />
      {{ addLabel }}
    </button>
  </span>
</template>

<script setup lang="ts">
import ActionMenu, { type ActionMenuItem } from './ActionMenu.vue';
import UiIcon from './UiIcon.vue';

defineProps<{ items?: ActionMenuItem[]; addLabel?: string }>();
const emit = defineEmits<{ add: [] }>();
</script>
