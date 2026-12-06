import { onMounted, onUnmounted, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import {
  getOverlayCompactAlign,
  getOverlayScoreboardStyle,
  getTvScoreboardStyle,
  isOverlayGraphicsEnabled,
} from '@/utils/userPreferences'
import type {
  OverlayCompactAlign,
  OverlayScoreboardStyle,
  TvScoreboardStyle,
} from '@/config/scoreboardStyles'

/** Preferencias de estilo TV/overlay, filtradas por deporte. */
export function useScoreboardDisplayPrefs(
  sport?: MaybeRefOrGetter<string | null | undefined>,
) {
  const tvStyle = ref<TvScoreboardStyle>(getTvScoreboardStyle(toValue(sport)))
  const overlayStyle = ref<OverlayScoreboardStyle>(getOverlayScoreboardStyle())
  const overlayCompactAlign = ref<OverlayCompactAlign>(getOverlayCompactAlign())
  const overlayGraphicsEnabled = ref(isOverlayGraphicsEnabled())

  function sync(): void {
    tvStyle.value = getTvScoreboardStyle(toValue(sport))
    overlayStyle.value = getOverlayScoreboardStyle()
    overlayCompactAlign.value = getOverlayCompactAlign()
    overlayGraphicsEnabled.value = isOverlayGraphicsEnabled()
  }

  watch(() => toValue(sport), sync)

  onMounted(() => {
    sync()
    window.addEventListener('scoreboard:prefs-change', sync)
    window.addEventListener('storage', sync)
  })

  onUnmounted(() => {
    window.removeEventListener('scoreboard:prefs-change', sync)
    window.removeEventListener('storage', sync)
  })

  return {
    tvStyle,
    overlayStyle,
    overlayCompactAlign,
    overlayGraphicsEnabled,
    sync,
  }
}
