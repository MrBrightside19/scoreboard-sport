import { getSportModule } from '@/sports/registry'
import { isPeriodPlayFinished, kickoffClock } from '@/sports/clockRules'
import type { ScoreboardState } from '@/sports/scoreboardState'
import type { OverlayGraphicPhase } from '@/types/scoreboard'

/** Periodo 1, 0–0 y reloj en el patada inicial. */
export function isVirginKickoff(state: ScoreboardState): boolean {
  if (state.intermissionActive) return false
  if (state.gamePeriod !== 1) return false
  if (state.goalLocal !== 0 || state.goalVisit !== 0) return false
  return state.timeGame === kickoffClock(state.sport)
}

export function isOvertimePeriod(state: ScoreboardState): boolean {
  return state.gamePeriod > getSportModule(state.sport).clock.periods
}

/** Pausa en alargue o con el último periodo reglamentario ya cumplido. */
export function isStatsPreviewWindow(state: ScoreboardState): boolean {
  if (state.intermissionActive || !state.isPaused) return false
  if (isOvertimePeriod(state)) return true
  const regulation = getSportModule(state.sport).clock.periods
  return state.gamePeriod === regulation && isPeriodPlayFinished(state)
}

export function canToggleLineup(
  state: ScoreboardState,
  cardsEnabled: boolean,
): boolean {
  if (!cardsEnabled || state.intermissionActive) return false
  return isVirginKickoff(state)
}

export function canToggleStats(
  state: ScoreboardState,
  cardsEnabled: boolean,
): boolean {
  if (!cardsEnabled) return false
  if (state.intermissionActive) return true
  return isStatsPreviewWindow(state)
}

export function lineupToggleTarget(
  state: ScoreboardState,
): OverlayGraphicPhase {
  return state.overlayGraphic === 'lineup' ? 'live' : 'lineup'
}

export function statsToggleTarget(state: ScoreboardState): OverlayGraphicPhase {
  if (state.intermissionActive) {
    return state.overlayGraphic === 'break' ? 'live' : 'break'
  }
  return state.overlayGraphic === 'final' ? 'live' : 'final'
}
