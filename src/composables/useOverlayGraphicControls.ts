import { computed, watch } from 'vue'
import { useScoreboardDisplayPrefs } from '@/composables/useScoreboardDisplayPrefs'
import {
  canToggleLineup,
  canToggleStats,
  isVirginKickoff,
  lineupToggleTarget,
  statsToggleTarget,
} from '@/overlay/graphics/phase'
import { useScoreboardStore } from '@/stores/scoreboard'
import type { OverlayGraphicPhase } from '@/types/scoreboard'
import type { ScoreboardState } from '@/sports/scoreboardState'

/** Transiciones de overlayGraphic en la mesa (OBS las lee del estado del partido). */
export function useOverlayGraphicControls() {
  const store = useScoreboardStore()
  const { overlayStyle, overlayCompactAlign, overlayGraphicsEnabled } =
    useScoreboardDisplayPrefs(() => store.state.sport)

  const overlayGraphic = computed(
    () => store.state.overlayGraphic ?? ('live' as OverlayGraphicPhase),
  )

  const showLineupToggle = computed(() =>
    canToggleLineup(store.state, overlayGraphicsEnabled.value),
  )
  const showStatsToggle = computed(() =>
    canToggleStats(store.state, overlayGraphicsEnabled.value),
  )
  const statsOn = computed(
    () =>
      overlayGraphic.value === 'break' || overlayGraphic.value === 'final',
  )

  let prevIntermission: boolean | undefined

  function patchIfNeeded(partial: Partial<ScoreboardState>): void {
    const entries = Object.entries(partial) as Array<
      [keyof ScoreboardState, ScoreboardState[keyof ScoreboardState]]
    >
    const next: Partial<ScoreboardState> = {}
    for (const [key, value] of entries) {
      if (store.state[key] !== value) {
        ;(next as Record<string, unknown>)[key] = value
      }
    }
    if (Object.keys(next).length) store.patch(next)
  }

  function setGraphic(next: OverlayGraphicPhase): void {
    patchIfNeeded({ overlayGraphic: next })
  }

  function toggleLineup(): void {
    if (!showLineupToggle.value) return
    setGraphic(lineupToggleTarget(store.state))
  }

  function toggleStats(): void {
    if (!showStatsToggle.value) return
    setGraphic(statsToggleTarget(store.state))
  }

  function applyFinalGraphic(): void {
    if (!overlayGraphicsEnabled.value) return
    patchIfNeeded({
      overlayGraphic: 'final',
      intermissionActive: false,
    })
  }

  watch(
    () => ({
      enabled: overlayGraphicsEnabled.value,
      style: overlayStyle.value,
      align: overlayCompactAlign.value,
      intermission: store.state.intermissionActive,
      graphic: store.state.overlayGraphic,
      storedStyle: store.state.overlayScoreboardStyle,
      storedAlign: store.state.overlayCompactAlign,
      time: store.state.timeGame,
      period: store.state.gamePeriod,
      paused: store.state.isPaused,
      local: store.state.goalLocal,
      visit: store.state.goalVisit,
    }),
    () => {
      const next: Partial<ScoreboardState> = {
        overlayScoreboardStyle: overlayStyle.value,
        overlayCompactAlign: overlayCompactAlign.value,
      }
      const intermission = store.state.intermissionActive

      if (!overlayGraphicsEnabled.value) {
        next.overlayGraphic = 'live'
      } else if (intermission && prevIntermission !== true) {
        next.overlayGraphic = 'break'
      } else if (
        !intermission &&
        prevIntermission === true &&
        store.state.overlayGraphic === 'break'
      ) {
        next.overlayGraphic = 'live'
      } else if (store.state.overlayGraphic === 'final') {
        // Estadísticas al cierre: no volver al marcador solo.
      } else if (store.state.overlayGraphic === 'break' && !intermission) {
        next.overlayGraphic = 'live'
      } else if (
        store.state.overlayGraphic === 'lineup' &&
        !isVirginKickoff(store.state)
      ) {
        next.overlayGraphic = 'live'
      }

      prevIntermission = intermission
      patchIfNeeded(next)
    },
    { immediate: true },
  )

  return {
    overlayGraphic,
    overlayGraphicsEnabled,
    showLineupToggle,
    showStatsToggle,
    statsOn,
    toggleLineup,
    toggleStats,
    applyFinalGraphic,
  }
}
