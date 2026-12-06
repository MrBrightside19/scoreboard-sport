<script setup lang="ts">
import { InfoCircleOutlined } from '@ant-design/icons-vue'

defineProps<{
  label: string
  hint: string
}>()
</script>

<template>
  <span class="controls__shot-label">
    {{ label }}
    <a-tooltip :title="hint" placement="top" :trigger="['hover', 'click']">
      <button
        type="button"
        class="controls__stat-hint"
        :aria-label="hint"
        @click.stop
      >
        <InfoCircleOutlined />
      </button>
    </a-tooltip>
  </span>
</template>

<style scoped>
.controls__shot-label {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.65;
  min-width: 4.5rem;
}

.controls__stat-hint {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: help;
  opacity: 0.8;
  font-size: 0.92em;
  line-height: 1;
}

.controls__stat-hint:hover,
.controls__stat-hint:focus-visible {
  opacity: 1;
}
</style>
