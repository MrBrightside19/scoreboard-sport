import { overlayCrest } from '@/overlay/graphics/crest'
import type {
  OverlayBreakModel,
  OverlayCardRow,
  OverlayEventRow,
  OverlayLineupModel,
  OverlayLineupPlayer,
  OverlayStatRow,
  OverlayTeamSide,
} from '@/overlay/graphics/types'
import { cardCount } from '@/sports/football/actions'
import { formatPowerPlay } from '@/sports/hockey/actions'
import { getSportModule } from '@/sports/registry'
import {
  isGoalPending,
  type GoalEvent,
  type RosterPlayer,
  type ScoreboardState,
} from '@/sports/scoreboardState'
import { BASKETBALL_FOUL_LABELS } from '@/sports/basketball/types'
import { penaltyTypeLabel } from '@/data/penaltyCatalog'
import { formatSecondsToTime, parseTimeToSeconds } from '@/utils/clock'
import { findPlayerById, findPlayerByNumber } from '@/utils/roster'

const TEAM_CODE_SKIP = new Set(['DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'THE', 'OF'])

export function overlayTeamCode(name: string): string {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => word && !TEAM_CODE_SKIP.has(word))
  if (!words.length) return 'EQP'
  if (words.length === 1) {
    const word = words[0]
    return word.slice(0, 3).padEnd(3, word[0] ?? 'X')
  }
  if (words.length === 2) return `${words[0][0]}${words[1].slice(0, 2)}`.slice(0, 3)
  return words
    .slice(0, 3)
    .map((word) => word[0])
    .join('')
}

function teamSide(
  state: ScoreboardState,
  side: 'local' | 'visit',
): OverlayTeamSide {
  const name = side === 'local' ? state.localTeam : state.visitTeam
  const color =
    (side === 'local' ? state.localColor : state.visitColor) || '#3da5ff'
  const logo = side === 'local' ? state.localLogo : state.visitLogo
  return {
    name,
    shortName: overlayTeamCode(name),
    logo: logo || overlayCrest(name, color),
    color,
    score: side === 'local' ? state.goalLocal : state.goalVisit,
  }
}

function toLineupPlayer(player: RosterPlayer): OverlayLineupPlayer {
  return {
    number: player.number,
    name: player.name,
    role: player.role,
  }
}

function resolvePlayer(
  roster: RosterPlayer[],
  playerId: string,
  fallbackName: string,
  fallbackNumber = '',
): { number: string; player: string } {
  const byId = playerId ? findPlayerById(roster, playerId) : undefined
  const byNumber = fallbackNumber
    ? findPlayerByNumber(roster, fallbackNumber)
    : undefined
  const found = byId ?? byNumber
  return {
    number: found?.number ?? fallbackNumber,
    player: found?.name.trim() || fallbackName.trim() || found?.number || '',
  }
}

function goalRows(
  state: ScoreboardState,
  team: 'local' | 'visit',
): OverlayEventRow[] {
  const roster = team === 'local' ? state.rosterLocal : state.rosterVisit
  return (state.goals ?? [])
    .filter((goal: GoalEvent) => goal.team === team && !isGoalPending(goal))
    .map((goal) => ({
      ...resolvePlayer(roster, goal.scorerPlayerId, ''),
      minute: goal.gameMinute,
    }))
}

function countByTeam<T extends { team: 'local' | 'visit' }>(
  items: T[] | undefined,
  team: 'local' | 'visit',
): number {
  return (items ?? []).filter((item) => item.team === team).length
}

function hockeyStats(state: ScoreboardState): OverlayStatRow[] {
  const saves = (team: 'local' | 'visit') =>
    (state.shots ?? []).filter((shot) => shot.team === team && shot.result === 'save')
      .length
  const shots = (team: 'local' | 'visit') =>
    (state.shots ?? []).filter((shot) => shot.team === team && shot.result === 'miss')
      .length
  const pim = (team: 'local' | 'visit') => {
    const penalties = team === 'local' ? state.penaltiesLocal : state.penaltiesVisit
    const seconds = (penalties ?? []).reduce(
      (sum, penalty) => sum + parseTimeToSeconds(penalty.time),
      0,
    )
    return formatSecondsToTime(seconds)
  }
  return [
    { key: 'saves', label: 'Atajadas', local: String(saves('local')), visit: String(saves('visit')) },
    { key: 'shots', label: 'Tiros al arco', local: String(shots('local')), visit: String(shots('visit')) },
    {
      key: 'fouls',
      label: 'Faltas',
      local: String(state.penaltiesLocal?.length ?? 0),
      visit: String(state.penaltiesVisit?.length ?? 0),
    },
    {
      key: 'pp',
      label: 'Power play',
      local: formatPowerPlay(state, 'local'),
      visit: formatPowerPlay(state, 'visit'),
    },
    { key: 'pim', label: 'Min. penalidad', local: pim('local'), visit: pim('visit') },
  ]
}

function hockeyFouls(
  state: ScoreboardState,
  team: 'local' | 'visit',
): OverlayEventRow[] {
  const roster = team === 'local' ? state.rosterLocal : state.rosterVisit
  const penalties = team === 'local' ? state.penaltiesLocal : state.penaltiesVisit
  return (penalties ?? []).map((penalty) => ({
    ...resolvePlayer(roster, penalty.playerId, penalty.player, penalty.player),
    minute: penalty.time,
    extra: penaltyTypeLabel(penalty.penaltyTypeId),
  }))
}

function footballStats(state: ScoreboardState): OverlayStatRow[] {
  return [
    {
      key: 'yellow',
      label: 'Amarillas',
      local: String(cardCount(state, 'local', 'yellow')),
      visit: String(cardCount(state, 'visit', 'yellow')),
    },
    {
      key: 'red',
      label: 'Rojas',
      local: String(cardCount(state, 'local', 'red')),
      visit: String(cardCount(state, 'visit', 'red')),
    },
  ]
}

function footballCards(
  state: ScoreboardState,
  team: 'local' | 'visit',
): OverlayCardRow[] {
  const roster = team === 'local' ? state.rosterLocal : state.rosterVisit
  return (state.footballCards ?? [])
    .filter((card) => card.team === team)
    .map((card) => ({
      ...resolvePlayer(roster, card.playerId, card.player),
      minute: card.gameMinute,
      kind: card.kind,
    }))
}

function futsalStats(state: ScoreboardState): OverlayStatRow[] {
  return [
    {
      key: 'fouls',
      label: 'Faltas acum.',
      local: String(countByTeam(state.futsalAccumulatedFouls, 'local')),
      visit: String(countByTeam(state.futsalAccumulatedFouls, 'visit')),
    },
    {
      key: 'to',
      label: 'Tiempos muertos',
      local: String(countByTeam(state.futsalTimeouts, 'local')),
      visit: String(countByTeam(state.futsalTimeouts, 'visit')),
    },
  ]
}

function futsalCards(
  state: ScoreboardState,
  team: 'local' | 'visit',
): OverlayCardRow[] {
  const roster = team === 'local' ? state.rosterLocal : state.rosterVisit
  return (state.futsalCards ?? [])
    .filter((card) => card.team === team)
    .map((card) => ({
      ...resolvePlayer(roster, card.playerId, card.player),
      minute: card.gameMinute,
      kind: card.kind,
    }))
}

function basketballStats(state: ScoreboardState): OverlayStatRow[] {
  return [
    {
      key: 'fouls',
      label: 'Faltas de equipo',
      local: String(countByTeam(state.basketballFouls, 'local')),
      visit: String(countByTeam(state.basketballFouls, 'visit')),
    },
    {
      key: 'rebounds',
      label: 'Rebotes',
      local: String(countByTeam(state.rebounds, 'local')),
      visit: String(countByTeam(state.rebounds, 'visit')),
    },
  ]
}

function basketballScores(
  state: ScoreboardState,
  team: 'local' | 'visit',
): OverlayEventRow[] {
  const roster = team === 'local' ? state.rosterLocal : state.rosterVisit
  return (state.basketballScores ?? [])
    .filter((score) => score.team === team)
    .map((score) => ({
      ...resolvePlayer(roster, score.scorerPlayerId, ''),
      minute: score.gameMinute,
      extra: `+${score.points}`,
    }))
}

function basketballFouls(
  state: ScoreboardState,
  team: 'local' | 'visit',
): OverlayEventRow[] {
  const roster = team === 'local' ? state.rosterLocal : state.rosterVisit
  return (state.basketballFouls ?? [])
    .filter((foul) => foul.team === team)
    .map((foul) => ({
      ...resolvePlayer(roster, foul.playerId, foul.player),
      minute: foul.gameMinute,
      extra: BASKETBALL_FOUL_LABELS[foul.kind],
    }))
}

export function buildOverlayLineup(state: ScoreboardState): OverlayLineupModel {
  return {
    sport: state.sport,
    category: state.matchCategory,
    local: teamSide(state, 'local'),
    visit: teamSide(state, 'visit'),
    localRoster: (state.rosterLocal ?? []).map(toLineupPlayer),
    visitRoster: (state.rosterVisit ?? []).map(toLineupPlayer),
  }
}

export function buildOverlayBreakCard(
  state: ScoreboardState,
  options: { kind: 'break' | 'final'; clock?: string },
): OverlayBreakModel {
  const sport = getSportModule(state.sport)
  const heading =
    options.kind === 'final'
      ? 'Final del partido'
      : `Descanso · ${sport.periodLabel(state.gamePeriod)}`

  const model: OverlayBreakModel = {
    sport: state.sport,
    heading,
    clock: options.kind === 'break' ? options.clock ?? state.intermissionTime : undefined,
    local: teamSide(state, 'local'),
    visit: teamSide(state, 'visit'),
    stats: [],
    scorers: { local: [], visit: [] },
  }

  if (state.sport === 'hockey') {
    model.stats = hockeyStats(state)
    model.scorers = { local: goalRows(state, 'local'), visit: goalRows(state, 'visit') }
    model.fouls = { local: hockeyFouls(state, 'local'), visit: hockeyFouls(state, 'visit') }
    return model
  }

  if (state.sport === 'football') {
    model.stats = footballStats(state)
    model.scorers = { local: goalRows(state, 'local'), visit: goalRows(state, 'visit') }
    model.cards = {
      local: footballCards(state, 'local'),
      visit: footballCards(state, 'visit'),
    }
    return model
  }

  if (state.sport === 'futsal') {
    model.stats = futsalStats(state)
    model.scorers = { local: goalRows(state, 'local'), visit: goalRows(state, 'visit') }
    model.cards = {
      local: futsalCards(state, 'local'),
      visit: futsalCards(state, 'visit'),
    }
    return model
  }

  model.stats = basketballStats(state)
  model.scorers = {
    local: basketballScores(state, 'local'),
    visit: basketballScores(state, 'visit'),
  }
  model.fouls = {
    local: basketballFouls(state, 'local'),
    visit: basketballFouls(state, 'visit'),
  }
  return model
}
