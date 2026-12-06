<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useRemoteScoreboard } from '@/composables/useRemoteScoreboard'
import OverlayBreakCard from '@/overlay/graphics/OverlayBreakCard.vue'
import OverlayLineupCard from '@/overlay/graphics/OverlayLineupCard.vue'
import {
  buildOverlayBreakCard,
  buildOverlayLineup,
} from '@/overlay/graphics/builders'
import { createDefaultScoreboardState } from '@/sports/scoreboardState'
import { getSportUi } from '@/sports/ui'
import type { OverlayGraphicPhase } from '@/types/scoreboard'

const route = useRoute()
const matchId = computed(() => route.params.matchId as string)
const {
  remoteState,
  displayTime,
  displayIntermissionTime,
  displayPenaltiesLocal,
  displayPenaltiesVisit,
} = useRemoteScoreboard(() => matchId.value)

const displayState = computed(
  () => remoteState.value ?? createDefaultScoreboardState(),
)
const sportUi = computed(() => getSportUi(displayState.value.sport))

const overlayGraphic = computed<OverlayGraphicPhase>(() => {
  if (!remoteState.value) return 'live'
  return displayState.value.overlayGraphic ?? 'live'
})

const lineupModel = computed(() => buildOverlayLineup(displayState.value))
const breakModel = computed(() =>
  buildOverlayBreakCard(displayState.value, {
    kind: 'break',
    clock: displayIntermissionTime.value,
  }),
)
const finalModel = computed(() =>
  buildOverlayBreakCard(displayState.value, { kind: 'final' }),
)
</script>

<template>
  <div class="overlay-root" :data-graphic="overlayGraphic">
    <OverlayLineupCard
      v-if="overlayGraphic === 'lineup'"
      :model="lineupModel"
    />
    <OverlayBreakCard
      v-else-if="overlayGraphic === 'break'"
      :model="breakModel"
    />
    <OverlayBreakCard
      v-else-if="overlayGraphic === 'final'"
      :model="finalModel"
    />
    <component
      v-else
      :is="sportUi.Overlay"
      :state="displayState"
      :display-time="displayTime"
      :display-intermission-time="displayIntermissionTime"
      :display-penalties-local="displayPenaltiesLocal"
      :display-penalties-visit="displayPenaltiesVisit"
      :overlay-style="displayState.overlayScoreboardStyle"
      :overlay-compact-align="displayState.overlayCompactAlign"
    />
  </div>
</template>

<style scoped>
.overlay-root {
  position: relative;
  width: 100vw;
  height: 100vh;
  min-height: 100vh;
  overflow: hidden;
  background: transparent;
}

.overlay-root :deep(.og) {
  width: 100%;
  height: 100%;
}
</style>
