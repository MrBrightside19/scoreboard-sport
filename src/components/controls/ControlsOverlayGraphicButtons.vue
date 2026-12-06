<script setup lang="ts">
defineProps<{
  showLineup: boolean
  showStats: boolean
  lineupOn: boolean
  statsOn: boolean
  dock?: boolean
}>()

defineEmits<{
  toggleLineup: []
  toggleStats: []
}>()
</script>

<template>
  <div
    v-if="showLineup || showStats"
    class="controls__overlay-btns"
    :class="{ 'controls__overlay-btns--dock': dock }"
  >
    <a-button
      v-if="showLineup"
      :class="{ 'controls__clock-toggle': !dock }"
      :size="dock ? 'small' : 'large'"
      :type="lineupOn ? 'primary' : 'default'"
      :title="lineupOn ? 'Ocultar nómina' : 'Nómina'"
      :aria-label="lineupOn ? 'Ocultar nómina' : 'Nómina'"
      @click.stop="$emit('toggleLineup')"
    >
      <span class="controls__overlay-btns__label">
        <svg
          v-if="lineupOn"
          class="controls__overlay-btns__eye"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </svg>
        Nómina
      </span>
    </a-button>
    <a-button
      v-if="showStats"
      :class="{ 'controls__clock-toggle': !dock }"
      :size="dock ? 'small' : 'large'"
      :type="statsOn ? 'primary' : 'default'"
      :title="statsOn ? 'Ocultar estadísticas' : 'Estadísticas'"
      :aria-label="statsOn ? 'Ocultar estadísticas' : 'Estadísticas'"
      @click.stop="$emit('toggleStats')"
    >
      <span class="controls__overlay-btns__label">
        <svg
          v-if="statsOn"
          class="controls__overlay-btns__eye"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </svg>
        Estadísticas
      </span>
    </a-button>
  </div>
</template>

<style scoped>
.controls__overlay-btns {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: 0.45rem;
  flex: 0 0 auto;
  min-width: 0;
  width: auto;
}

.controls__overlay-btns :deep(.ant-btn) {
  min-width: 0;
  height: auto;
  white-space: nowrap;
  line-height: 1.15;
}

.controls__overlay-btns__label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
}

.controls__overlay-btns__eye {
  display: block;
  flex: none;
  width: 1.05em;
  height: 1.05em;
}

.controls__overlay-btns--dock {
  flex-direction: column;
  margin-top: 0.45rem;
  width: 100%;
  flex: none;
}

.controls__overlay-btns--dock :deep(.ant-btn) {
  width: 100%;
  padding: 0.18rem 0.25rem;
  font-size: 0.68rem;
}
</style>
