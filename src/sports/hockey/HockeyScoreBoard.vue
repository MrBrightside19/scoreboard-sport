<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { GoalEvent, ScoreboardState, TeamPenalty } from '@/sports/scoreboardState'
import { isGoalPending } from '@/sports/scoreboardState'
import { getSportModule } from '@/sports/registry'
import { penaltyTypeLabel } from '@/data/penaltyCatalog'
import { findPlayerById, findPlayerByNumber, playerLabel } from '@/utils/roster'
import type {
  OverlayCompactAlign,
  OverlayScoreboardStyle,
} from '@/config/scoreboardStyles'
import {
  DEFAULT_OVERLAY_COMPACT_ALIGN,
  DEFAULT_OVERLAY_SCOREBOARD_STYLE,
} from '@/config/scoreboardStyles'
import {
  accumulatedFoulsInPeriod,
  activeExclusions,
  isInDoublePenalty,
  timeoutsUsedInPeriod,
} from '@/sports/futsal/actions'
import {
  formatPowerPlay,
  hockeyTimeoutsUsedInPeriod,
} from '@/sports/hockey/actions'
import { FUTSAL_ACCUMULATED_FOUL_LIMIT } from '@/sports/futsal/types'
import { cardCount, footballStoppageLabel } from '@/sports/football/actions'
import { isInBonus, teamFoulsInPeriod } from '@/sports/basketball/actions'
import { basketballPointsLabel } from '@/sports/basketball/types'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    state: ScoreboardState
    displayTime?: string
    displayIntermissionTime?: string
    displayPenaltiesLocal?: TeamPenalty[]
    displayPenaltiesVisit?: TeamPenalty[]
    overlay?: boolean
    /** Variante visual del overlay OBS (extensible). */
    overlayStyle?: OverlayScoreboardStyle
    /** Alineación del overlay compacto (izquierda / centro / derecha). */
    overlayCompactAlign?: OverlayCompactAlign
    /** Aviso de gol/falta de ejemplo (playground). */
    overlayPreview?: 'goal' | 'foul' | null
    /** Marcador grande para TV / cancha. Live usa el diseño responsivo. */
    tv?: boolean
    /** Variante clara del marcador TV clásico. */
    tvLight?: boolean
    /** Mostrar periodo / DESCANSO bajo el reloj (fútbol campo: no). */
    tvShowPeriod?: boolean
    /** Mostrar badges de penalizaciones (solo hockey suele usarlas). */
    tvShowPenalties?: boolean
    compact?: boolean
    /** Nombre del torneo (reemplaza “Hockey en línea” en el live). */
    eventTitle?: string | null
    /** Fecha del partido o torneo, junto al nombre. */
    eventDate?: string | null
  }>(),
  {
    overlayStyle: DEFAULT_OVERLAY_SCOREBOARD_STYLE,
    overlayCompactAlign: DEFAULT_OVERLAY_COMPACT_ALIGN,
    overlayPreview: null,
    tvShowPeriod: undefined,
    tvShowPenalties: undefined,
  },
)

const GOAL_BANNER_MS = 12_000
const PENALTY_BANNER_MS = 12_000
const CARD_BANNER_MS = 12_000
const activeGoalId = ref<string | null>(null)
const activePenaltyKey = ref<string | null>(null)
const activeCardId = ref<string | null>(null)
let goalHideTimer: number | null = null
let penaltyHideTimer: number | null = null
let cardHideTimer: number | null = null

const clock = computed(() => {
  if (props.state.intermissionActive) {
    return props.displayIntermissionTime ?? props.state.intermissionTime
  }
  return props.displayTime ?? props.state.timeGame
})

const sport = computed(() => getSportModule(props.state.sport))

const centerLabel = computed(() => {
  if (props.state.intermissionActive) return 'DESCANSO'
  return sport.value.periodLabel(props.state.gamePeriod)
})

const liveStatus = computed(() => {
  if (props.state.intermissionActive) {
    return props.state.isPaused ? 'DESCANSO · PAUSA' : 'DESCANSO'
  }
  return props.state.isPaused ? 'PAUSA' : 'EN JUEGO'
})

const localPenalties = computed(
  () => props.displayPenaltiesLocal ?? props.state.penaltiesLocal,
)
const visitPenalties = computed(
  () => props.displayPenaltiesVisit ?? props.state.penaltiesVisit,
)

const periodLabel = computed(() => sport.value.periodLabel(props.state.gamePeriod))

const localGoals = computed(() =>
  props.state.goals.filter((goal) => goal.team === 'local'),
)
const visitGoals = computed(() =>
  props.state.goals.filter((goal) => goal.team === 'visit'),
)

const localBasketScores = computed(() =>
  (props.state.basketballScores ?? []).filter((item) => item.team === 'local'),
)
const visitBasketScores = computed(() =>
  (props.state.basketballScores ?? []).filter((item) => item.team === 'visit'),
)

const showGoalList = computed(() => sport.value.scoringUnit === 'goal')
const showBasketScores = computed(() => sport.value.scoringUnit === 'point')
const showFootballCards = computed(() => sport.value.id === 'football')
const showFutsalMeta = computed(() => sport.value.id === 'futsal')
const showHockeyMeta = computed(() => sport.value.id === 'hockey')
const showBasketFouls = computed(() => sport.value.id === 'basketball')
const scoringTitle = computed(() =>
  sport.value.scoringUnit === 'point' ? 'Anotaciones' : 'Goles',
)

/** TV: info por deporte; fútbol campo solo nombres + goles + reloj. */
const tvPeriodVisible = computed(() =>
  props.tvShowPeriod ?? sport.value.id !== 'football',
)
const tvPenaltiesVisible = computed(() =>
  props.tvShowPenalties ?? sport.value.id === 'hockey',
)
const tvFutsalMetaVisible = computed(() => sport.value.id === 'futsal')
const tvBasketFoulsVisible = computed(() => sport.value.id === 'basketball')
const addedTimeLabel = computed(() => footballStoppageLabel(props.state))

const tvTeamColors = computed(() => ({
  '--local-color': props.state.localColor || '#00d4ff',
  '--visit-color': props.state.visitColor || '#ff6b35',
}))

const localFutsalExclusions = computed(() =>
  showFutsalMeta.value ? activeExclusions(props.state, 'local') : [],
)
const visitFutsalExclusions = computed(() =>
  showFutsalMeta.value ? activeExclusions(props.state, 'visit') : [],
)

function shotTotals(team: 'local' | 'visit'): { misses: number; saves: number } {
  const shots = props.state.shots ?? []
  return {
    misses: shots.filter((shot) => shot.team === team && shot.result === 'miss').length,
    saves: shots.filter((shot) => shot.team === team && shot.result === 'save').length,
  }
}

const localShotTotals = computed(() => shotTotals('local'))
const visitShotTotals = computed(() => shotTotals('visit'))

const TEAM_NAME_MAX = 18
const TEAM_CODE_SKIP = new Set(['DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'THE', 'OF'])

function truncateTeamName(name: string): string {
  const cleaned = name.trim()
  if (cleaned.length <= TEAM_NAME_MAX) return cleaned
  return `${cleaned.slice(0, TEAM_NAME_MAX)}…`
}

/** Código de 3 letras para el overlay compacto (p. ej. Star Lions → SLI). */
function teamTrigram(name: string): string {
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

const overlayCompact = computed(() => props.overlayStyle === 'compact')

function overlayTeamLabel(name: string): string {
  return overlayCompact.value ? teamTrigram(name) : truncateTeamName(name)
}

function formatGoalPeriod(period: number): string {
  return sport.value.periodLabel(period)
}

function formatGoalEntry(goal: GoalEvent, team: 'local' | 'visit'): string {
  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const period = formatGoalPeriod(goal.period)
  if (isGoalPending(goal)) {
    return `— · ${goal.gameMinute} · ${period}`
  }
  const scorer = findPlayerById(roster, goal.scorerPlayerId)
  const number = scorer?.number.trim() || '?'
  const name = scorer?.name.trim()
  const who = name ? `#${number} ${name}` : `#${number}`
  return `${who} · ${goal.gameMinute} · ${period}`
}

function formatBasketScoreEntry(
  item: { scorerPlayerId: string; points: 1 | 2 | 3; gameMinute: string; period: number },
  team: 'local' | 'visit',
): string {
  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const scorer = findPlayerById(roster, item.scorerPlayerId)
  const who = scorer
    ? playerLabel(scorer)
    : item.scorerPlayerId
      ? `#${item.scorerPlayerId}`
      : '—'
  return `${who} · ${basketballPointsLabel(item.points)} · ${item.gameMinute} · ${formatGoalPeriod(item.period)}`
}

function sportMetaLine(team: 'local' | 'visit'): string {
  if (showFutsalMeta.value) {
    const fa = accumulatedFoulsInPeriod(props.state, team)
    const parts = [`FA ${fa}/${FUTSAL_ACCUMULATED_FOUL_LIMIT}`]
    if (isInDoublePenalty(props.state, team)) parts.push('DP')
    if (timeoutsUsedInPeriod(props.state, team)) parts.push('TM')
    const excl = activeExclusions(props.state, team).length
    if (excl) parts.push(`2′×${excl}`)
    return parts.join(' · ')
  }
  if (showHockeyMeta.value) {
    const pp = formatPowerPlay(props.state, team)
    const tm = hockeyTimeoutsUsedInPeriod(props.state, team)
    if (pp === '0/0' && !tm) return ''
    const parts = [`PP ${pp}`]
    if (tm) parts.push('TM')
    return parts.join(' · ')
  }
  if (showBasketFouls.value) {
    const fouls = teamFoulsInPeriod(props.state, team)
    return isInBonus(props.state, team) ? `Faltas ${fouls} · BONUS` : `Faltas ${fouls}`
  }
  return ''
}

const localFootballCards = computed(() =>
  footballCardsForLive('local'),
)
const visitFootballCards = computed(() =>
  footballCardsForLive('visit'),
)

const localOverlayCardCounts = computed(() => ({
  yellow: cardCount(props.state, 'local', 'yellow'),
  red: cardCount(props.state, 'local', 'red'),
}))
const visitOverlayCardCounts = computed(() => ({
  yellow: cardCount(props.state, 'visit', 'yellow'),
  red: cardCount(props.state, 'visit', 'red'),
}))

/** En Live: la 2.ª amarilla no se lista; se muestra solo la roja automática. */
function footballCardsForLive(team: 'local' | 'visit') {
  const cards = (props.state.footballCards ?? []).filter((card) => card.team === team)
  return cards.filter((card, index) => {
    if (card.kind !== 'yellow') return true
    const next = cards[index + 1]
    return !(
      next &&
      next.kind === 'red' &&
      next.fromSecondYellow &&
      next.playerId === card.playerId
    )
  })
}

function footballCardPlayerLabel(
  card: {
    playerId: string
    player: string
  },
  team: 'local' | 'visit',
): string {
  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const player = findPlayerById(roster, card.playerId)
  return player ? playerLabel(player) : card.player.trim() || '—'
}

const confirmedGoalIds = computed(() =>
  props.state.goals
    .filter((goal) => !isGoalPending(goal) && goal.scorerPlayerId)
    .map((goal) => goal.id)
    .join(','),
)

const penaltyIdsSignature = computed(() => {
  const local = localPenalties.value.map((penalty) => `local:${penalty.id}`).join(',')
  const visit = visitPenalties.value.map((penalty) => `visit:${penalty.id}`).join(',')
  return `${local}|${visit}`
})

const footballCardIdsSignature = computed(() =>
  (props.state.footballCards ?? []).map((card) => card.id).join(','),
)

watch(
  confirmedGoalIds,
  (_next, prev) => {
    if (!props.overlay) return
    if (prev === undefined) return

    const prevIds = new Set(prev.split(',').filter(Boolean))
    const confirmed = props.state.goals.filter(
      (goal) => !isGoalPending(goal) && goal.scorerPlayerId,
    )
    const newest =
      [...confirmed].reverse().find((goal) => !prevIds.has(goal.id)) ?? null
    if (!newest) return

    activeGoalId.value = newest.id
    activeCardId.value = null
    if (goalHideTimer) window.clearTimeout(goalHideTimer)
    goalHideTimer = window.setTimeout(() => {
      activeGoalId.value = null
      goalHideTimer = null
    }, GOAL_BANNER_MS)
  },
)

watch(
  penaltyIdsSignature,
  (_next, prev) => {
    if (!props.overlay) return
    if (prev === undefined) return

    const prevIds = new Set(
      prev
        .split('|')
        .flatMap((side) => side.split(','))
        .filter(Boolean),
    )
    const current = [
      ...localPenalties.value.map((penalty) => ({ team: 'local' as const, penalty })),
      ...visitPenalties.value.map((penalty) => ({ team: 'visit' as const, penalty })),
    ]
    const newest = [...current]
      .reverse()
      .find(({ team, penalty }) => !prevIds.has(`${team}:${penalty.id}`))
    if (!newest) return

    activePenaltyKey.value = `${newest.team}:${newest.penalty.id}`
    activeCardId.value = null
    if (penaltyHideTimer) window.clearTimeout(penaltyHideTimer)
    penaltyHideTimer = window.setTimeout(() => {
      activePenaltyKey.value = null
      penaltyHideTimer = null
    }, PENALTY_BANNER_MS)
  },
)

watch(
  footballCardIdsSignature,
  (_next, prev) => {
    if (!props.overlay || !showFootballCards.value) return
    if (prev === undefined) return

    const prevIds = new Set(prev.split(',').filter(Boolean))
    const cards = props.state.footballCards ?? []
    const added = cards.filter((card) => !prevIds.has(card.id))
    if (!added.length) return

    const newest =
      [...added].reverse().find((card) => card.kind === 'red') ??
      added[added.length - 1] ??
      null
    if (!newest) return

    activeCardId.value = newest.id
    activeGoalId.value = null
    activePenaltyKey.value = null
    if (cardHideTimer) window.clearTimeout(cardHideTimer)
    cardHideTimer = window.setTimeout(() => {
      activeCardId.value = null
      cardHideTimer = null
    }, CARD_BANNER_MS)
  },
)

onUnmounted(() => {
  if (goalHideTimer) window.clearTimeout(goalHideTimer)
  if (penaltyHideTimer) window.clearTimeout(penaltyHideTimer)
  if (cardHideTimer) window.clearTimeout(cardHideTimer)
})

const goalBanner = computed(() => {
  if (!activeGoalId.value) return null
  const goal = props.state.goals.find((item) => item.id === activeGoalId.value)
  if (!goal || isGoalPending(goal) || !goal.scorerPlayerId) return null

  const roster = goal.team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const teamName = goal.team === 'local' ? props.state.localTeam : props.state.visitTeam
  const scorer = findPlayerById(roster, goal.scorerPlayerId)
  const assist = goal.assistPlayerId
    ? findPlayerById(roster, goal.assistPlayerId)
    : undefined

  return {
    team: goal.team,
    teamName: truncateTeamName(teamName),
    scorer: scorer ? playerLabel(scorer) : 'Gol',
    assist: assist ? playerLabel(assist) : null,
    minute: goal.gameMinute,
  }
})

const penaltyBanner = computed(() => {
  if (!activePenaltyKey.value) return null
  const [team, penaltyId] = activePenaltyKey.value.split(':') as [
    'local' | 'visit',
    string,
  ]
  const list = team === 'local' ? localPenalties.value : visitPenalties.value
  const penalty = list.find((item) => item.id === penaltyId)
  if (!penalty) return null

  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const teamName = team === 'local' ? props.state.localTeam : props.state.visitTeam
  const player =
    findPlayerById(roster, penalty.playerId) ??
    findPlayerByNumber(roster, penalty.player)

  return {
    team,
    teamName: truncateTeamName(teamName),
    player: player
      ? playerLabel(player)
      : penalty.player.trim()
        ? `#${penalty.player}`
        : 'Falta',
    type: penaltyTypeLabel(penalty.penaltyTypeId),
    duration: penalty.time,
    infraction: penalty.infraction.trim() || null,
  }
})

function previewRosterPlayer(team: 'local' | 'visit'): string {
  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const player = roster[0]
  return player ? playerLabel(player) : 'Jugador'
}

const previewGoalBanner = computed(() => {
  if (props.overlayPreview !== 'goal') return null
  return {
    team: 'local' as const,
    teamName: truncateTeamName(props.state.localTeam),
    scorer: previewRosterPlayer('local'),
    assist: null as string | null,
    minute: clock.value,
  }
})

const previewPenaltyBanner = computed(() => {
  if (props.overlayPreview !== 'foul') return null
  return {
    team: 'visit' as const,
    teamName: truncateTeamName(props.state.visitTeam),
    player: previewRosterPlayer('visit'),
    type: 'Menor',
    duration: '1:30',
    infraction: null as string | null,
  }
})

const shownGoalBanner = computed(() => goalBanner.value ?? previewGoalBanner.value)
const shownPenaltyBanner = computed(() => penaltyBanner.value ?? previewPenaltyBanner.value)

const cardBanner = computed(() => {
  if (!activeCardId.value) return null
  const card = (props.state.footballCards ?? []).find(
    (item) => item.id === activeCardId.value,
  )
  if (!card) return null

  const roster = card.team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const teamName = card.team === 'local' ? props.state.localTeam : props.state.visitTeam
  const player = findPlayerById(roster, card.playerId)
  const number = player?.number.trim()
  const name = player?.name.trim() || card.player.trim()
  const who = number
    ? name
      ? `#${number} ${name}`
      : `#${number}`
    : name || 'Jugador'

  return {
    team: card.team,
    kind: card.kind,
    fromSecondYellow: Boolean(card.fromSecondYellow),
    teamName: truncateTeamName(teamName),
    player: who,
    minute: card.gameMinute,
  }
})

function formatPenaltyShort(penalty: TeamPenalty, team: 'local' | 'visit'): string {
  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const player = findPlayerByNumber(roster, penalty.player)
  const number = penalty.player.trim() || player?.number || '?'
  return `#${number} ${penalty.time}`
}

function formatPenaltyLive(penalty: TeamPenalty, team: 'local' | 'visit'): string {
  const roster = team === 'local' ? props.state.rosterLocal : props.state.rosterVisit
  const player =
    findPlayerById(roster, penalty.playerId) ?? findPlayerByNumber(roster, penalty.player)
  const number = penalty.player.trim() || player?.number.trim() || '?'
  const name = player?.name.trim()
  const who = name ? `#${number} ${name}` : `#${number}`
  return `${who} · ${penalty.time}`
}
</script>

<template>
  <!-- NHL-style broadcast bug (OBS overlay) -->
  <div
    v-if="overlay && (overlayStyle === 'bug' || overlayStyle === 'compact')"
    class="nhl-bug"
    :class="{
      'nhl-bug--compact': overlayCompact,
      [`nhl-bug--align-${overlayCompactAlign}`]: overlayCompact,
    }"
    v-bind="$attrs"
    :style="{
      '--local': state.localColor || '#3da5ff',
      '--visit': state.visitColor || '#ff5a36',
    }"
  >
    <div class="nhl-bug__row">
      <div class="nhl-bug__side nhl-bug__side--local" />

      <div class="nhl-bug__stack">
      <div class="nhl-bug__bar">
        <div class="nhl-bug__team nhl-bug__team--local">
          <span class="nhl-bug__accent nhl-bug__accent--local" />
          <div class="nhl-bug__logo">
            <img
              v-if="state.localLogo"
              :src="state.localLogo"
              :alt="state.localTeam"
              class="nhl-bug__logo-img"
            />
          </div>
          <span
            class="nhl-bug__name"
            :class="{ 'nhl-bug__name--code': overlayCompact }"
            :title="state.localTeam"
          >{{ overlayTeamLabel(state.localTeam) }}</span>
          <span
            class="nhl-bug__score"
            :class="{ 'nhl-bug__score--penalty': !overlayCompact && localPenalties.length > 0 }"
          >
            {{ state.goalLocal }}
          </span>
        </div>

        <div class="nhl-bug__center">
          <span
            v-if="addedTimeLabel"
            class="nhl-bug__added"
            :aria-label="`Descuento ${addedTimeLabel}`"
          >
            {{ addedTimeLabel }}
          </span>
          <span class="nhl-bug__period">{{ state.intermissionActive ? 'DES' : periodLabel }}</span>
          <span class="nhl-bug__clock" :class="{ 'nhl-bug__clock--paused': state.isPaused }">
            {{ clock }}
          </span>
          <span v-if="state.matchCategory && !overlayCompact" class="nhl-bug__category">
            {{ state.matchCategory }}
          </span>
        </div>

        <div class="nhl-bug__team nhl-bug__team--visit">
          <span
            class="nhl-bug__score"
            :class="{ 'nhl-bug__score--penalty': !overlayCompact && visitPenalties.length > 0 }"
          >
            {{ state.goalVisit }}
          </span>
          <span
            class="nhl-bug__name nhl-bug__name--visit"
            :class="{ 'nhl-bug__name--code': overlayCompact }"
            :title="state.visitTeam"
          >{{ overlayTeamLabel(state.visitTeam) }}</span>
          <div class="nhl-bug__logo">
            <img
              v-if="state.visitLogo"
              :src="state.visitLogo"
              :alt="state.visitTeam"
              class="nhl-bug__logo-img"
            />
          </div>
          <span class="nhl-bug__accent nhl-bug__accent--visit" />
        </div>
      </div>

      <div
        v-if="localPenalties.length || visitPenalties.length"
        class="nhl-bug__penalty-row"
      >
        <div class="nhl-bug__timers nhl-bug__timers--local">
          <span
            v-for="(penalty, index) in localPenalties"
            :key="`local-${index}`"
            class="nhl-bug__timer"
          >
            {{ formatPenaltyShort(penalty, 'local') }}
          </span>
        </div>
        <div class="nhl-bug__timers nhl-bug__timers--visit">
          <span
            v-for="(penalty, index) in visitPenalties"
            :key="`visit-${index}`"
            class="nhl-bug__timer"
          >
            {{ formatPenaltyShort(penalty, 'visit') }}
          </span>
        </div>
      </div>

      <div
        v-if="showFootballCards"
        class="nhl-bug__cards-row"
      >
        <div class="nhl-bug__cards nhl-bug__cards--local">
          <span
            v-if="localOverlayCardCounts.yellow > 0"
            class="nhl-bug__card-chip"
            :aria-label="`${localOverlayCardCounts.yellow} amarillas`"
          >
            <span class="nhl-bug__card-icon nhl-bug__card-icon--yellow" aria-hidden="true" />
            <span class="nhl-bug__card-count">{{ localOverlayCardCounts.yellow }}</span>
          </span>
          <span
            v-if="localOverlayCardCounts.red > 0"
            class="nhl-bug__card-chip"
            :aria-label="`${localOverlayCardCounts.red} rojas`"
          >
            <span class="nhl-bug__card-icon nhl-bug__card-icon--red" aria-hidden="true" />
            <span class="nhl-bug__card-count">{{ localOverlayCardCounts.red }}</span>
          </span>
        </div>
        <div class="nhl-bug__cards nhl-bug__cards--visit">
          <span
            v-if="visitOverlayCardCounts.yellow > 0"
            class="nhl-bug__card-chip"
            :aria-label="`${visitOverlayCardCounts.yellow} amarillas`"
          >
            <span class="nhl-bug__card-icon nhl-bug__card-icon--yellow" aria-hidden="true" />
            <span class="nhl-bug__card-count">{{ visitOverlayCardCounts.yellow }}</span>
          </span>
          <span
            v-if="visitOverlayCardCounts.red > 0"
            class="nhl-bug__card-chip"
            :aria-label="`${visitOverlayCardCounts.red} rojas`"
          >
            <span class="nhl-bug__card-icon nhl-bug__card-icon--red" aria-hidden="true" />
            <span class="nhl-bug__card-count">{{ visitOverlayCardCounts.red }}</span>
          </span>
        </div>
      </div>

      <div class="nhl-bug__banners">
    <Transition name="nhl-goal">
      <div
        v-if="shownGoalBanner"
        class="nhl-bug__goal"
        :class="`nhl-bug__goal--${shownGoalBanner.team}`"
      >
        <span class="nhl-bug__goal-tag">GOL</span>
        <span class="nhl-bug__goal-team">{{ shownGoalBanner.teamName }}</span>
        <span class="nhl-bug__goal-scorer">{{ shownGoalBanner.scorer }}</span>
        <span v-if="shownGoalBanner.assist" class="nhl-bug__goal-assist">
          A {{ shownGoalBanner.assist }}
        </span>
        <span class="nhl-bug__goal-minute">{{ shownGoalBanner.minute }}</span>
      </div>
    </Transition>

    <Transition name="nhl-goal">
      <div
        v-if="shownPenaltyBanner"
        class="nhl-bug__goal nhl-bug__goal--penalty"
        :class="`nhl-bug__goal--${shownPenaltyBanner.team}`"
      >
        <span class="nhl-bug__goal-tag nhl-bug__goal-tag--penalty">FALTA</span>
        <span class="nhl-bug__goal-team">{{ shownPenaltyBanner.teamName }}</span>
        <span class="nhl-bug__goal-scorer">{{ shownPenaltyBanner.player }}</span>
        <span class="nhl-bug__goal-assist">{{ shownPenaltyBanner.type }}</span>
        <span v-if="shownPenaltyBanner.infraction" class="nhl-bug__goal-assist">
          · {{ shownPenaltyBanner.infraction }}
        </span>
      </div>
    </Transition>

    <Transition name="nhl-goal">
      <div
        v-if="cardBanner"
        class="nhl-bug__goal nhl-bug__goal--card"
        :class="`nhl-bug__goal--${cardBanner.team}`"
      >
        <span
          v-if="cardBanner.fromSecondYellow"
          class="nhl-bug__card-icons"
          aria-label="Doble amarilla"
        >
          <span class="nhl-bug__card-icon nhl-bug__card-icon--yellow" />
          <span class="nhl-bug__card-icon nhl-bug__card-icon--yellow" />
        </span>
        <span
          v-else
          class="nhl-bug__card-icon"
          :class="
            cardBanner.kind === 'red'
              ? 'nhl-bug__card-icon--red'
              : 'nhl-bug__card-icon--yellow'
          "
          aria-hidden="true"
        />
        <span class="nhl-bug__goal-team">{{ cardBanner.teamName }}</span>
        <span class="nhl-bug__goal-scorer">{{ cardBanner.player }}</span>
        <span class="nhl-bug__goal-minute">{{ cardBanner.minute }}</span>
      </div>
    </Transition>
      </div>
      </div>

      <div class="nhl-bug__side nhl-bug__side--visit" />
    </div>
  </div>

  <!-- TV / cancha (pantalla grande) -->
  <div
    v-else-if="tv"
    class="scoreboard scoreboard--tv"
    :class="{
      'scoreboard--compact': compact,
      'scoreboard--tv-light': tvLight,
    }"
    v-bind="$attrs"
    :style="tvTeamColors"
  >
    <div class="scoreboard__glow" />

    <div class="scoreboard__main">
      <div class="scoreboard__column">
        <section class="scoreboard__team scoreboard__team--local">
          <h2 class="scoreboard__team-name">{{ state.localTeam }}</h2>
          <div
            class="scoreboard__score"
            :class="{
              'scoreboard__score--penalty':
                tvPenaltiesVisible && localPenalties.length > 0,
            }"
          >
            {{ state.goalLocal }}
          </div>
          <p
            v-if="tvFutsalMetaVisible || tvBasketFoulsVisible"
            class="scoreboard__tv-meta"
          >
            {{ sportMetaLine('local') }}
          </p>
        </section>
        <div
          v-if="tvPenaltiesVisible && localPenalties.length"
          class="scoreboard__penalties"
        >
          <div
            v-for="(penalty, index) in localPenalties"
            :key="`local-${index}`"
            class="scoreboard__penalty-badge"
          >
            {{ formatPenaltyShort(penalty, 'local') }}
          </div>
        </div>
        <div
          v-else-if="tvFutsalMetaVisible && localFutsalExclusions.length"
          class="scoreboard__penalties"
        >
          <div
            v-for="item in localFutsalExclusions"
            :key="item.id"
            class="scoreboard__penalty-badge"
          >
            {{ item.player || '#' }} · {{ item.time }}
          </div>
        </div>
      </div>

      <section class="scoreboard__center">
        <div
          class="scoreboard__clock"
          :class="{
            'scoreboard__clock--paused': state.isPaused,
            'scoreboard__clock--intermission': state.intermissionActive,
          }"
        >
          {{ clock }}
        </div>
        <div
          v-if="addedTimeLabel"
          class="scoreboard__added"
          :aria-label="`Descuento ${addedTimeLabel}`"
        >
          {{ addedTimeLabel }}
        </div>
        <div
          v-if="tvPeriodVisible"
          class="scoreboard__period"
          :class="{ 'scoreboard__period--intermission': state.intermissionActive }"
        >
          {{ centerLabel }}
        </div>
      </section>

      <div class="scoreboard__column">
        <section class="scoreboard__team scoreboard__team--visit">
          <h2 class="scoreboard__team-name">{{ state.visitTeam }}</h2>
          <div
            class="scoreboard__score"
            :class="{
              'scoreboard__score--penalty':
                tvPenaltiesVisible && visitPenalties.length > 0,
            }"
          >
            {{ state.goalVisit }}
          </div>
          <p
            v-if="tvFutsalMetaVisible || tvBasketFoulsVisible"
            class="scoreboard__tv-meta"
          >
            {{ sportMetaLine('visit') }}
          </p>
        </section>
        <div
          v-if="tvPenaltiesVisible && visitPenalties.length"
          class="scoreboard__penalties"
        >
          <div
            v-for="(penalty, index) in visitPenalties"
            :key="`visit-${index}`"
            class="scoreboard__penalty-badge"
          >
            {{ formatPenaltyShort(penalty, 'visit') }}
          </div>
        </div>
        <div
          v-else-if="tvFutsalMetaVisible && visitFutsalExclusions.length"
          class="scoreboard__penalties"
        >
          <div
            v-for="item in visitFutsalExclusions"
            :key="item.id"
            class="scoreboard__penalty-badge"
          >
            {{ item.player || '#' }} · {{ item.time }}
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Live / espectadores (responsivo) -->
  <div
    v-else
    class="scoreboard scoreboard--live"
    :class="{ 'scoreboard--compact': compact }"
    v-bind="$attrs"
  >
    <div class="scoreboard__glow" />

    <header class="scoreboard__header">
      <span
        class="scoreboard__sport"
        :class="{ 'scoreboard__sport--event': eventTitle }"
      >
        <template v-if="eventTitle">
          {{ eventTitle }}<template v-if="eventDate"> · {{ eventDate }}</template>
        </template>
        <template v-else>{{ sport.label }}</template>
      </span>
      <span class="scoreboard__period-pill">{{ centerLabel }}</span>
      <span v-if="state.matchCategory" class="scoreboard__category-pill">
        {{ state.matchCategory }}
      </span>
    </header>

    <div class="scoreboard__main scoreboard__main--live">
      <section class="scoreboard__team scoreboard__team--local scoreboard__team--live">
        <div class="scoreboard__team-top">
          <div class="scoreboard__team-identity">
            <div class="scoreboard__team-logo">
              <img
                v-if="state.localLogo"
                :src="state.localLogo"
                :alt="state.localTeam"
                class="scoreboard__team-logo-img"
              />
            </div>
            <div class="scoreboard__team-meta">
              <span class="scoreboard__team-label">Local</span>
              <h2 class="scoreboard__team-name">{{ state.localTeam }}</h2>
            </div>
          </div>
          <div
            class="scoreboard__score"
            :class="{ 'scoreboard__score--penalty': localPenalties.length > 0 }"
          >
            {{ state.goalLocal }}
          </div>
        </div>

        <div class="scoreboard__team-details">
          <div v-if="showGoalList" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">{{ scoringTitle }}</span>
            <div v-if="localGoals.length" class="scoreboard__goals">
              <div
                v-for="goal in localGoals"
                :key="goal.id"
                class="scoreboard__goal-entry"
                :class="{ 'scoreboard__goal-entry--pending': isGoalPending(goal) }"
              >
                {{ formatGoalEntry(goal, 'local') }}
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin goles</span>
          </div>

          <div v-if="showBasketScores" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">{{ scoringTitle }}</span>
            <div v-if="localBasketScores.length" class="scoreboard__goals">
              <div
                v-for="item in localBasketScores"
                :key="item.id"
                class="scoreboard__goal-entry"
              >
                {{ formatBasketScoreEntry(item, 'local') }}
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin anotaciones</span>
          </div>

          <div v-if="showFootballCards" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">Tarjetas</span>
            <div v-if="localFootballCards.length" class="scoreboard__goals">
              <div
                v-for="card in localFootballCards"
                :key="card.id"
                class="scoreboard__goal-entry scoreboard__goal-entry--with-card"
              >
                <span
                  v-if="card.fromSecondYellow"
                  class="scoreboard__card-icons"
                  aria-label="Doble amarilla"
                >
                  <span class="scoreboard__card-icon scoreboard__card-icon--yellow" />
                  <span class="scoreboard__card-icon scoreboard__card-icon--yellow" />
                </span>
                <span
                  v-else
                  class="scoreboard__card-icon"
                  :class="
                    card.kind === 'red'
                      ? 'scoreboard__card-icon--red'
                      : 'scoreboard__card-icon--yellow'
                  "
                  aria-hidden="true"
                />
                <span class="scoreboard__card-text">
                  {{ footballCardPlayerLabel(card, 'local') }}
                  · {{ card.gameMinute }}
                  · {{ formatGoalPeriod(card.period) }}
                </span>
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin tarjetas</span>
          </div>

          <div
            v-if="sportMetaLine('local')"
            class="scoreboard__detail-block"
          >
            <span class="scoreboard__detail-title">
              {{
                showFutsalMeta
                  ? 'Faltas / TM'
                  : showHockeyMeta
                    ? 'PP / TM'
                    : 'Faltas'
              }}
            </span>
            <p class="scoreboard__shot-line">{{ sportMetaLine('local') }}</p>
          </div>

          <div v-if="sport.features.shots" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">Tiros</span>
            <p class="scoreboard__shot-line">
              Tiros {{ localShotTotals.misses }} · Atajadas {{ localShotTotals.saves }}
            </p>
          </div>

          <div v-if="sport.features.penalties" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">Penalidades</span>
            <div v-if="localPenalties.length" class="scoreboard__penalties scoreboard__penalties--live">
              <div
                v-for="(penalty, index) in localPenalties"
                :key="`local-${index}`"
                class="scoreboard__penalty-badge scoreboard__penalty-badge--live"
              >
                {{ formatPenaltyLive(penalty, 'local') }}
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin faltas</span>
          </div>
        </div>
      </section>

      <section class="scoreboard__center scoreboard__center--live">
        <div class="scoreboard__clock" :class="{ 'scoreboard__clock--paused': state.isPaused }">
          {{ clock }}
        </div>
        <div
          v-if="addedTimeLabel"
          class="scoreboard__added scoreboard__added--live"
          :aria-label="`Descuento ${addedTimeLabel}`"
        >
          {{ addedTimeLabel }}
        </div>
        <div class="scoreboard__status">
          {{ liveStatus }}
        </div>
      </section>

      <section class="scoreboard__team scoreboard__team--visit scoreboard__team--live">
        <div class="scoreboard__team-top scoreboard__team-top--visit">
          <div
            class="scoreboard__score"
            :class="{ 'scoreboard__score--penalty': visitPenalties.length > 0 }"
          >
            {{ state.goalVisit }}
          </div>
          <div class="scoreboard__team-identity scoreboard__team-identity--visit">
            <div class="scoreboard__team-meta scoreboard__team-meta--visit">
              <span class="scoreboard__team-label">Visita</span>
              <h2 class="scoreboard__team-name">{{ state.visitTeam }}</h2>
            </div>
            <div class="scoreboard__team-logo">
              <img
                v-if="state.visitLogo"
                :src="state.visitLogo"
                :alt="state.visitTeam"
                class="scoreboard__team-logo-img"
              />
            </div>
          </div>
        </div>

        <div class="scoreboard__team-details">
          <div v-if="showGoalList" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">{{ scoringTitle }}</span>
            <div v-if="visitGoals.length" class="scoreboard__goals">
              <div
                v-for="goal in visitGoals"
                :key="goal.id"
                class="scoreboard__goal-entry"
                :class="{ 'scoreboard__goal-entry--pending': isGoalPending(goal) }"
              >
                {{ formatGoalEntry(goal, 'visit') }}
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin goles</span>
          </div>

          <div v-if="showBasketScores" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">{{ scoringTitle }}</span>
            <div v-if="visitBasketScores.length" class="scoreboard__goals">
              <div
                v-for="item in visitBasketScores"
                :key="item.id"
                class="scoreboard__goal-entry"
              >
                {{ formatBasketScoreEntry(item, 'visit') }}
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin anotaciones</span>
          </div>

          <div v-if="showFootballCards" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">Tarjetas</span>
            <div v-if="visitFootballCards.length" class="scoreboard__goals">
              <div
                v-for="card in visitFootballCards"
                :key="card.id"
                class="scoreboard__goal-entry scoreboard__goal-entry--with-card"
              >
                <span
                  v-if="card.fromSecondYellow"
                  class="scoreboard__card-icons"
                  aria-label="Doble amarilla"
                >
                  <span class="scoreboard__card-icon scoreboard__card-icon--yellow" />
                  <span class="scoreboard__card-icon scoreboard__card-icon--yellow" />
                </span>
                <span
                  v-else
                  class="scoreboard__card-icon"
                  :class="
                    card.kind === 'red'
                      ? 'scoreboard__card-icon--red'
                      : 'scoreboard__card-icon--yellow'
                  "
                  aria-hidden="true"
                />
                <span class="scoreboard__card-text">
                  {{ footballCardPlayerLabel(card, 'visit') }}
                  · {{ card.gameMinute }}
                  · {{ formatGoalPeriod(card.period) }}
                </span>
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin tarjetas</span>
          </div>

          <div
            v-if="sportMetaLine('visit')"
            class="scoreboard__detail-block"
          >
            <span class="scoreboard__detail-title">
              {{
                showFutsalMeta
                  ? 'Faltas / TM'
                  : showHockeyMeta
                    ? 'PP / TM'
                    : 'Faltas'
              }}
            </span>
            <p class="scoreboard__shot-line">{{ sportMetaLine('visit') }}</p>
          </div>

          <div v-if="sport.features.shots" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">Tiros</span>
            <p class="scoreboard__shot-line">
              Tiros {{ visitShotTotals.misses }} · Atajadas {{ visitShotTotals.saves }}
            </p>
          </div>

          <div v-if="sport.features.penalties" class="scoreboard__detail-block">
            <span class="scoreboard__detail-title">Penalidades</span>
            <div v-if="visitPenalties.length" class="scoreboard__penalties scoreboard__penalties--live">
              <div
                v-for="(penalty, index) in visitPenalties"
                :key="`visit-${index}`"
                class="scoreboard__penalty-badge scoreboard__penalty-badge--live"
              >
                {{ formatPenaltyLive(penalty, 'visit') }}
              </div>
            </div>
            <span v-else class="scoreboard__detail-empty">Sin faltas</span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* ——— NHL broadcast score bug (transparent for OBS) ——— */
.nhl-bug {
  --bug-bg: rgba(12, 16, 24, 0.92);
  --bug-border: rgba(255, 255, 255, 0.12);
  --local: #3da5ff;
  --visit: #ff5a36;
  --text: #ffffff;
  --muted: rgba(255, 255, 255, 0.55);

  /* Tamaño de referencia: laptop a pantalla completa */
  --bug-height: 64px;
  --bug-width: min(648px, 79vw);
  --bug-max-width: 738px;
  --bug-logo: 48px;
  --bug-gap: 0.65rem;
  --bug-pad-x: 0.75rem;
  --bug-center-min: 7.5rem;
  --bug-center-pad: 1.1rem;
  --bug-name: 1.44rem;
  --bug-score: 2.3rem;
  --bug-clock: 1.66rem;
  --bug-period: 0.66rem;
  --bug-category: 0.56rem;
  --bug-timer: 0.96rem;
  --bug-goal-width: min(448px, 55vw);
  --bug-goal-max: 511px;
  --bug-goal-tag: 0.66rem;
  --bug-goal-team: 1.07rem;
  --bug-goal-scorer: 1.23rem;
  --bug-goal-assist: 0.77rem;
  --bug-goal-minute: 1.02rem;
  --bug-padding: 0.85rem 1rem 0;
  --bug-card-icon-w: 0.55rem;
  --bug-card-icon-h: 0.78rem;
  --bug-card-count: 0.92rem;

  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--bug-padding);
  pointer-events: none;
  background: transparent;
  font-family: 'Inter', system-ui, sans-serif;
}

.nhl-bug__row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  max-width: 1100px;
}

.nhl-bug__side {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;

  &--local {
    justify-content: flex-end;
  }

  &--visit {
    justify-content: flex-start;
  }
}

.nhl-bug__penalty-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0 var(--bug-pad-x);
  position: relative;
  z-index: 1;
}

.nhl-bug__timers {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
  flex: 1 1 0;

  &--visit {
    align-items: flex-end;
  }
}

.nhl-bug__timer {
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-timer);
  letter-spacing: 0.05em;
  color: #fff;
  background: rgba(255, 55, 70, 0.9);
  margin-top: -1px;
  padding: 0.18rem 0.45rem 0.16rem;
  border-radius: 0 0 3px 3px;
  line-height: 1.2;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
}

.nhl-bug__stack:has(.nhl-bug__penalty-row) .nhl-bug__banners {
  top: calc(var(--bug-height) + 1.65rem);
}

.nhl-bug__stack {
  position: relative;
  flex: 0 0 auto;
  width: var(--bug-width);
  max-width: var(--bug-max-width);
}

.nhl-bug__bar {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: stretch;
  width: 100%;
  height: var(--bug-height);
  background: var(--bug-bg);
  border: 1px solid var(--bug-border);
  border-radius: 4px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
  overflow: hidden;
  position: relative;
  z-index: 2;
}

.nhl-bug__team {
  display: flex;
  align-items: center;
  gap: var(--bug-gap);
  min-width: 0;
  padding: 0 var(--bug-pad-x);
}

.nhl-bug__team--local {
  justify-content: flex-start;
}

.nhl-bug__team--visit {
  justify-content: flex-end;
}

.nhl-bug__accent {
  width: 4px;
  align-self: stretch;
  flex-shrink: 0;
  border-radius: 1px;

  &--local {
    background: var(--local);
    margin-left: calc(var(--bug-pad-x) * -1);
  }

  &--visit {
    background: var(--visit);
    margin-right: calc(var(--bug-pad-x) * -1);
  }
}

.nhl-bug__logo {
  width: var(--bug-logo);
  height: var(--bug-logo);
  flex-shrink: 0;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.nhl-bug__logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.nhl-bug__name {
  flex: 1;
  min-width: 0;
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-name);
  letter-spacing: 0.06em;
  line-height: 1;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  &--visit {
    text-align: right;
  }
}

.nhl-bug__cards-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 0 var(--bug-pad-x);
  position: relative;
  z-index: 1;
}

.nhl-bug__cards {
  display: flex;
  align-items: flex-start;
  gap: 0.28rem;
  min-width: 0;

  &--visit {
    justify-content: flex-end;
  }
}

.nhl-bug__card-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin-top: -1px;
  padding: 0.22rem 0.34rem 0.18rem 0.26rem;
  background: var(--bug-bg);
  border: 1px solid var(--bug-border);
  border-top: none;
  border-radius: 0 0 4px 4px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  line-height: 1;
}

.nhl-bug__banners {
  position: absolute;
  top: calc(var(--bug-height) + 0.28rem);
  left: 0;
  right: 0;
  z-index: 4;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.nhl-bug__score {
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-score);
  line-height: 1;
  color: var(--text);
  min-width: 1.4rem;
  text-align: center;
  flex-shrink: 0;

  &--penalty {
    color: #ff4d5e;
  }
}

.nhl-bug__center {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.05rem;
  padding: 0 var(--bug-center-pad);
  background: rgba(0, 0, 0, 0.35);
  border-left: 1px solid var(--bug-border);
  border-right: 1px solid var(--bug-border);
  min-width: var(--bug-center-min);
}

.nhl-bug__period {
  font-size: var(--bug-period);
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--muted);
}

.nhl-bug__clock {
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-clock);
  letter-spacing: 0.06em;
  line-height: 1;
  color: var(--text);
  font-variant-numeric: tabular-nums;

  &--paused {
    opacity: 0.7;
  }
}

.nhl-bug__added {
  position: absolute;
  top: 0.18rem;
  right: 0.22rem;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.05rem;
  padding: 0.08em 0.28em 0.02em;
  border-radius: 0.16em;
  background: #f0c14d;
  color: #1a1408;
  font-family: 'Bebas Neue', sans-serif;
  font-size: calc(var(--bug-period) * 1.15);
  letter-spacing: 0.04em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.nhl-bug__category {
  max-width: 7rem;
  margin-top: -0.05rem;
  font-size: var(--bug-category);
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1;
  text-transform: uppercase;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nhl-bug__goal {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: var(--bug-goal-width);
  max-width: var(--bug-goal-max);
  padding: 0.4rem 0.65rem;
  background: rgba(12, 16, 24, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 4px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

.nhl-bug__goal--local {
  border-left: 3px solid var(--local);
}

.nhl-bug__goal--visit {
  border-left: 3px solid var(--visit);
}

.nhl-bug__goal-tag {
  flex-shrink: 0;
  font-size: var(--bug-goal-tag);
  font-weight: 800;
  letter-spacing: 0.16em;
  color: #0a0e17;
  background: #ffe566;
  padding: 0.2rem 0.4rem;
  border-radius: 2px;

  &--penalty {
    color: #fff;
    background: #ff3b4e;
  }
}

.nhl-bug__card-icons {
  display: inline-flex;
  align-items: center;
  gap: 0.16rem;
  flex-shrink: 0;
}

.nhl-bug__card-icon {
  flex-shrink: 0;
  width: 0.72rem;
  height: 1.05rem;
  border-radius: 0.14rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.22);

  &--yellow {
    background: linear-gradient(160deg, #ffe566 0%, #f0c419 100%);
  }

  &--red {
    background: linear-gradient(160deg, #ff5a5f 0%, #c1121f 100%);
  }
}

.nhl-bug__cards .nhl-bug__card-icon {
  width: var(--bug-card-icon-w);
  height: var(--bug-card-icon-h);
  border-radius: 0.08rem;
}

.nhl-bug__card-count {
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-card-count);
  letter-spacing: 0.04em;
  line-height: 1;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.nhl-bug__goal-team {
  flex-shrink: 0;
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-goal-team);
  letter-spacing: 0.04em;
  color: var(--muted);
}

.nhl-bug__goal-scorer {
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-goal-scorer);
  letter-spacing: 0.04em;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nhl-bug__goal-assist {
  font-size: var(--bug-goal-assist);
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nhl-bug__goal-minute {
  margin-left: auto;
  flex-shrink: 0;
  font-family: 'Bebas Neue', sans-serif;
  font-size: var(--bug-goal-minute);
  letter-spacing: 0.04em;
  color: var(--muted);
}

.nhl-goal-enter-active,
.nhl-goal-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.nhl-goal-enter-from,
.nhl-goal-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

/* ——— Shared scoreboard shell ——— */
.scoreboard {
  --local-color: #00d4ff;
  --visit-color: #ff6b35;
  --bg: #0a0e17;
  --panel: rgba(255, 255, 255, 0.04);
  --text: #f0f4ff;
  --muted: rgba(240, 244, 255, 0.55);

  position: relative;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: clamp(1rem, 4vw, 3rem);
  background:
    radial-gradient(ellipse 80% 50% at 50% 0%, rgba(0, 212, 255, 0.08), transparent),
    radial-gradient(ellipse 60% 40% at 100% 100%, rgba(255, 107, 53, 0.06), transparent),
    var(--bg);
  color: var(--text);
  overflow: hidden;
  font-family: 'Inter', system-ui, sans-serif;
}

.scoreboard--compact {
  min-height: auto;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.scoreboard__glow {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    transparent 0%,
    rgba(0, 212, 255, 0.03) 50%,
    transparent 100%
  );
  pointer-events: none;
}

.scoreboard__main {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: clamp(1rem, 3vw, 2.5rem);
  align-items: center;
  position: relative;
  z-index: 1;
  width: 100%;
}

.scoreboard__team {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: clamp(1rem, 3vw, 2rem);
  border-radius: 20px;
  background: var(--panel);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

.scoreboard__team--local {
  border-color: color-mix(in srgb, var(--local-color) 35%, transparent);
  box-shadow: inset 0 0 40px color-mix(in srgb, var(--local-color) 12%, transparent);
}

.scoreboard__team--visit {
  border-color: color-mix(in srgb, var(--visit-color) 35%, transparent);
  box-shadow: inset 0 0 40px color-mix(in srgb, var(--visit-color) 12%, transparent);
}

.scoreboard__team-name {
  margin: 0;
  font-family: 'Bebas Neue', sans-serif;
  font-weight: 400;
  letter-spacing: 0.04em;
  text-align: center;
  line-height: 1.1;
  max-width: 100%;
  word-break: break-word;
}

.scoreboard__team--local .scoreboard__team-name {
  color: var(--local-color);
}

.scoreboard__team--visit .scoreboard__team-name {
  color: var(--visit-color);
}

.scoreboard__score {
  font-family: 'Bebas Neue', sans-serif;
  font-weight: 400;
  line-height: 1;
  text-shadow: 0 0 40px rgba(255, 255, 255, 0.15);
  transition: color 0.2s, transform 0.2s;
}

.scoreboard__score--penalty {
  color: #ff4757;
  animation: pulse 1.5s ease-in-out infinite;
}

.scoreboard__center {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}

.scoreboard__clock {
  font-family: 'Bebas Neue', sans-serif;
  line-height: 1;
  letter-spacing: 0.06em;
  color: #fff;
  text-shadow: 0 0 60px rgba(0, 212, 255, 0.4);
}

.scoreboard__clock--paused {
  opacity: 0.65;
  text-shadow: none;
}

.scoreboard__added {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.15em;
  padding: 0.08em 0.32em 0.04em;
  border-radius: 0.18em;
  background: #f0c14d;
  color: #1a1408;
  font-family: 'Bebas Neue', sans-serif;
  letter-spacing: 0.06em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 0 28px rgba(240, 193, 77, 0.28);
}

.scoreboard__added--live {
  font-size: clamp(1.35rem, 3.6vw, 2.15rem);
}

/* ——— Live responsivo (espectadores) ——— */
.scoreboard--live {
  padding: clamp(1rem, 3vw, 2rem);
  justify-content: flex-start;
  min-height: calc(100vh - 57px);
}

.scoreboard__header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 1rem;
  margin-bottom: clamp(1rem, 3vw, 1.75rem);
  position: relative;
  z-index: 1;
}

.scoreboard__sport {
  justify-self: start;
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--muted);
  max-width: min(70%, 28rem);
  line-height: 1.3;
}

.scoreboard__sport--event {
  letter-spacing: 0.04em;
  text-transform: none;
  font-size: clamp(0.85rem, 2.4vw, 1.05rem);
}

.scoreboard__period-pill {
  justify-self: center;
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(1.2rem, 3vw, 1.8rem);
  letter-spacing: 0.08em;
  padding: 0.35rem 1rem;
  border-radius: 999px;
  background: var(--panel);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.scoreboard__category-pill {
  display: inline-flex;
  align-items: center;
  justify-self: end;
  min-height: 1.55rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(232, 237, 245, 0.72);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.scoreboard__main--live {
  align-items: stretch;
  gap: clamp(0.75rem, 2vw, 1.5rem);
}

.scoreboard__team--live {
  align-items: stretch;
  gap: 1rem;
  padding: clamp(0.85rem, 2vw, 1.35rem);
}

.scoreboard__team-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-width: 0;

  &--visit {
    flex-direction: row;
  }
}

.scoreboard__team-identity {
  display: flex;
  align-items: center;
  gap: clamp(0.55rem, 1.5vw, 0.9rem);
  min-width: 0;
  flex: 1;

  &--visit {
    justify-content: flex-end;
  }
}

.scoreboard__team-logo {
  width: clamp(2.75rem, 6vw, 4.25rem);
  height: clamp(2.75rem, 6vw, 4.25rem);
  flex-shrink: 0;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.scoreboard__team-logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.scoreboard__team-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  min-width: 0;
  flex: 1;

  &--visit {
    align-items: flex-end;
    text-align: right;
  }
}

.scoreboard__team-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--muted);
}

.scoreboard--live .scoreboard__team-name {
  font-size: clamp(1.6rem, 4vw, 2.8rem);
  line-height: 1;
}

.scoreboard--live .scoreboard__team--local .scoreboard__team-name,
.scoreboard--live .scoreboard__team--local .scoreboard__team-label {
  text-align: left;
}

.scoreboard--live .scoreboard__team--visit .scoreboard__team-name,
.scoreboard--live .scoreboard__team--visit .scoreboard__team-label {
  text-align: right;
}

.scoreboard--live .scoreboard__score {
  font-size: clamp(3.5rem, 10vw, 6.5rem);
  flex-shrink: 0;
  line-height: 0.9;
}

.scoreboard--live .scoreboard__clock {
  font-size: clamp(2.8rem, 8vw, 5.5rem);
}

.scoreboard__center--live {
  justify-content: center;
  min-width: min(180px, 28vw);
  padding: 0 0.5rem;
}

.scoreboard__status {
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.25em;
  color: var(--muted);
}

.scoreboard__team-details {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
  width: 100%;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 0.85rem;
}

.scoreboard__detail-block {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
}

.scoreboard__detail-title {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted);
}

.scoreboard__detail-empty {
  font-size: 0.78rem;
  opacity: 0.4;
}

.scoreboard__shot-line {
  margin: 0;
  font-size: 0.86rem;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.scoreboard__goals {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.3rem;
  width: 100%;
}

.scoreboard__goal-entry {
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(0.95rem, 2.2vw, 1.2rem);
  letter-spacing: 0.05em;
  color: rgba(240, 244, 255, 0.9);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
  padding: 0.3rem 0.55rem;
  border-radius: 8px;
  line-height: 1.2;

  &--pending {
    opacity: 0.55;
  }

  &--with-card {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
}

.scoreboard__card-icons {
  display: inline-flex;
  align-items: center;
  gap: 0.18rem;
  flex-shrink: 0;
}

.scoreboard__card-icon {
  flex-shrink: 0;
  width: 0.62rem;
  height: 0.92rem;
  border-radius: 0.14rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.18);

  &--yellow {
    background: linear-gradient(160deg, #ffe566 0%, #f0c419 100%);
  }

  &--red {
    background: linear-gradient(160deg, #ff5a5f 0%, #c1121f 100%);
  }
}

.scoreboard__card-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scoreboard__penalties--live {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  align-items: stretch;
  width: 100%;
}

.scoreboard__penalty-badge--live {
  font-size: clamp(0.95rem, 2.2vw, 1.2rem);
  color: #fff;
  background: rgba(255, 71, 87, 0.85);
  padding: 0.3rem 0.55rem;
  border-radius: 8px;
  min-width: 0;
  text-align: left;
}

/* ——— TV / cancha (pantalla grande) ——— */
.scoreboard--tv {
  padding: clamp(0.5rem, 1.5vw, 1.25rem);
}

.scoreboard--tv .scoreboard__main {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  grid-template-rows: auto auto;
  gap: clamp(0.75rem, 2vw, 2rem);
  align-items: stretch;
}

.scoreboard--tv .scoreboard__column {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: 1 / span 2;
  gap: 1rem;
  min-width: 0;
  align-items: stretch;
  height: auto;
}

.scoreboard--tv .scoreboard__team {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.75rem;
  width: 100%;
  min-height: min(58vh, 620px);
  padding: clamp(1rem, 2.5vw, 2rem);
  border-radius: 24px;
  box-sizing: border-box;
}

.scoreboard--tv .scoreboard__team-name {
  font-size: clamp(3.5rem, 9vw, 7.5rem);
  line-height: 0.95;
  /* Reserva siempre 2 líneas para alinear nombres cortos y largos */
  min-height: calc(2 * 0.95em);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.scoreboard--tv .scoreboard__score {
  font-size: clamp(11rem, 28vw, 22rem);
  line-height: 0.85;
  margin-top: 0.35rem;
  text-shadow: 0 0 50px rgba(255, 255, 255, 0.18);
}

.scoreboard--tv .scoreboard__center {
  grid-row: 1 / span 2;
  gap: 0.5rem;
  align-self: center;
  padding: 0 0.5rem;
}

.scoreboard--tv .scoreboard__period {
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(2.2rem, 5vw, 4rem);
  letter-spacing: 0.12em;
  color: var(--muted);
  text-transform: uppercase;
}

.scoreboard--tv .scoreboard__period--intermission {
  color: #f0c14d;
  letter-spacing: 0.18em;
}

.scoreboard--tv .scoreboard__clock--intermission {
  text-shadow: 0 0 70px rgba(240, 193, 77, 0.4);
  color: #ffe9a8;
}

.scoreboard--tv .scoreboard__clock {
  font-size: clamp(9rem, 26vw, 18rem);
  line-height: 0.9;
  letter-spacing: 0.05em;
  text-shadow: 0 0 70px rgba(0, 212, 255, 0.45);
}

.scoreboard--tv .scoreboard__added {
  margin-top: 0.15rem;
  font-size: clamp(2.4rem, 6vw, 4.4rem);
  box-shadow: 0 0 40px rgba(240, 193, 77, 0.35);
}

.scoreboard--tv .scoreboard__penalties {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
}

.scoreboard--tv .scoreboard__penalty-badge {
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(2.8rem, 7vw, 5rem);
  font-weight: 400;
  letter-spacing: 0.06em;
  color: #fff;
  background: rgba(255, 71, 87, 0.92);
  padding: 0.65rem 1.5rem;
  border-radius: 14px;
  text-align: center;
  line-height: 1.1;
  min-width: 9.5rem;
}

.scoreboard--tv .scoreboard__tv-meta {
  margin: 0;
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(1.6rem, 3.5vw, 2.6rem);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  text-align: center;
  line-height: 1.15;
}

/* ——— TV clásico tema claro ——— */
.scoreboard--tv-light {
  --bg: #e9eef5;
  --panel: rgba(255, 255, 255, 0.92);
  --text: #121820;
  --muted: rgba(18, 24, 32, 0.55);

  background:
    radial-gradient(ellipse 80% 50% at 50% 0%, rgba(0, 122, 168, 0.1), transparent),
    radial-gradient(ellipse 60% 40% at 100% 100%, rgba(212, 83, 31, 0.08), transparent),
    var(--bg);
  color: var(--text);
}

.scoreboard--tv-light .scoreboard__glow {
  background: linear-gradient(
    180deg,
    transparent 0%,
    rgba(0, 122, 168, 0.04) 50%,
    transparent 100%
  );
}

.scoreboard--tv-light .scoreboard__team {
  background: var(--panel);
  border: 1px solid rgba(18, 24, 32, 0.08);
  box-shadow:
    0 10px 28px rgba(18, 24, 32, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  backdrop-filter: none;
}

.scoreboard--tv-light .scoreboard__team--local {
  border-color: color-mix(in srgb, var(--local-color) 40%, transparent);
  box-shadow:
    0 10px 28px rgba(18, 24, 32, 0.08),
    inset 0 0 36px color-mix(in srgb, var(--local-color) 12%, transparent);
}

.scoreboard--tv-light .scoreboard__team--visit {
  border-color: color-mix(in srgb, var(--visit-color) 40%, transparent);
  box-shadow:
    0 10px 28px rgba(18, 24, 32, 0.08),
    inset 0 0 36px color-mix(in srgb, var(--visit-color) 12%, transparent);
}

.scoreboard--tv-light .scoreboard__score {
  text-shadow: none;
  color: var(--text);
}

.scoreboard--tv-light .scoreboard__score--penalty {
  color: #d9263a;
}

/* Más específico que .scoreboard--tv .scoreboard__clock(--paused|--intermission) */
.scoreboard--tv.scoreboard--tv-light .scoreboard__clock,
.scoreboard--tv.scoreboard--tv-light .scoreboard__clock--paused,
.scoreboard--tv.scoreboard--tv-light .scoreboard__clock--intermission {
  color: #0b0f16;
  text-shadow: none;
}

.scoreboard--tv-light .scoreboard__period {
  color: var(--muted);
}

.scoreboard--tv-light .scoreboard__period--intermission {
  color: #a67c1a;
}

.scoreboard--tv.scoreboard--tv-light .scoreboard__added {
  background: #e3a51f;
  color: #1a1408;
  box-shadow: 0 8px 22px rgba(18, 24, 32, 0.12);
}

.scoreboard--tv-light .scoreboard__tv-meta {
  color: var(--muted);
}

@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.02); }
}

@media (max-width: 1024px) {
  .nhl-bug {
    --bug-height: 56px;
    --bug-width: min(580px, 84vw);
    --bug-logo: 42px;
    --bug-gap: 0.55rem;
    --bug-pad-x: 0.6rem;
    --bug-center-min: 6.5rem;
    --bug-center-pad: 0.9rem;
    --bug-name: 1.27rem;
    --bug-score: 2.02rem;
    --bug-clock: 1.46rem;
    --bug-period: 0.58rem;
    --bug-category: 0.5rem;
    --bug-timer: 0.85rem;
    --bug-goal-width: min(400px, 70vw);
    --bug-goal-tag: 0.58rem;
    --bug-goal-team: 0.94rem;
    --bug-goal-scorer: 1.08rem;
    --bug-goal-assist: 0.68rem;
    --bug-goal-minute: 0.9rem;
    --bug-padding: 0.7rem 0.75rem 0;
    --bug-card-icon-w: 0.42rem;
    --bug-card-icon-h: 0.6rem;
    --bug-card-count: 0.74rem;
  }
}

@media (max-width: 768px) {
  .scoreboard__main {
    grid-template-columns: 1fr;
    grid-template-rows: auto auto auto;
  }

  .scoreboard__center {
    order: -1;
  }

  .scoreboard__team-top--visit {
    flex-direction: row-reverse;
  }

  .scoreboard__team-identity--visit {
    justify-content: flex-start;
    flex-direction: row-reverse;
  }

  .scoreboard__team-meta--visit {
    align-items: flex-start;
    text-align: left;
  }

  .scoreboard--live .scoreboard__team--visit .scoreboard__team-name,
  .scoreboard--live .scoreboard__team--visit .scoreboard__team-label {
    text-align: left;
  }

  .scoreboard__team-details {
    grid-template-columns: 1fr;
  }

  .nhl-bug {
    --bug-height: 50px;
    --bug-width: min(520px, 90vw);
    --bug-logo: 36px;
    --bug-gap: 0.4rem;
    --bug-pad-x: 0.5rem;
    --bug-center-min: 5.5rem;
    --bug-center-pad: 0.7rem;
    --bug-name: 1.12rem;
    --bug-score: 1.79rem;
    --bug-clock: 1.29rem;
    --bug-period: 0.51rem;
    --bug-category: 0.45rem;
    --bug-timer: 0.75rem;
    --bug-goal-width: min(360px, 88vw);
    --bug-goal-tag: 0.52rem;
    --bug-goal-team: 0.85rem;
    --bug-goal-scorer: 0.98rem;
    --bug-goal-assist: 0.62rem;
    --bug-goal-minute: 0.82rem;
    --bug-padding: 0.55rem 0.5rem 0;
    --bug-card-icon-w: 0.38rem;
    --bug-card-icon-h: 0.54rem;
    --bug-card-count: 0.68rem;
  }

  .nhl-bug__goal {
    gap: 0.35rem;
    padding: 0.3rem 0.5rem;
  }
}

@media (max-width: 768px) and (orientation: landscape) {
  .scoreboard__main {
    grid-template-columns: 1fr auto 1fr;
    grid-template-rows: none;
  }

  .scoreboard__center {
    order: 0;
  }

  .scoreboard__team-top--visit {
    flex-direction: row;
  }

  .scoreboard__team-identity--visit {
    justify-content: flex-end;
    flex-direction: row;
  }

  .scoreboard__team-meta--visit {
    align-items: flex-end;
    text-align: right;
  }

  .scoreboard--live .scoreboard__team--visit .scoreboard__team-name,
  .scoreboard--live .scoreboard__team--visit .scoreboard__team-label {
    text-align: right;
  }

  .scoreboard__team-details {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 480px) {
  .nhl-bug {
    --bug-height: 44px;
    --bug-width: min(100%, 96vw);
    --bug-logo: 30px;
    --bug-gap: 0.3rem;
    --bug-pad-x: 0.4rem;
    --bug-center-min: 4.6rem;
    --bug-center-pad: 0.45rem;
    --bug-name: 0.95rem;
    --bug-score: 1.55rem;
    --bug-clock: 1.1rem;
    --bug-period: 0.44rem;
    --bug-category: 0.4rem;
    --bug-timer: 0.65rem;
    --bug-goal-width: min(100%, 94vw);
    --bug-goal-tag: 0.46rem;
    --bug-goal-team: 0.75rem;
    --bug-goal-scorer: 0.88rem;
    --bug-goal-assist: 0.56rem;
    --bug-goal-minute: 0.72rem;
    --bug-padding: 0.4rem 0.35rem 0;
    --bug-card-icon-w: 0.34rem;
    --bug-card-icon-h: 0.48rem;
    --bug-card-count: 0.6rem;
  }

  .nhl-bug__row {
    gap: 0.25rem;
  }

  .nhl-bug__side {
    display: none;
  }

  .nhl-bug__goal-assist {
    display: none;
  }
}

.nhl-bug--compact {
  --bug-gap: 0.48rem;
  --bug-pad-x: 0.5rem;
  --bug-center-min: 6.1rem;
  --bug-center-pad: 0.7rem;
}

.nhl-bug--compact .nhl-bug__side {
  display: none;
}

.nhl-bug--compact .nhl-bug__stack {
  width: max-content;
  max-width: min(520px, 92vw);
}

.nhl-bug--compact .nhl-bug__bar {
  width: max-content;
  grid-template-columns: auto auto auto;
}

.nhl-bug--compact .nhl-bug__name--code {
  flex: 0 0 auto;
  width: 2.7em;
  letter-spacing: 0.12em;
  text-align: center;
  overflow: visible;
}

.nhl-bug--compact .nhl-bug__name--visit {
  text-align: center;
}

.nhl-bug--compact .nhl-bug__banners {
  left: 50%;
  right: auto;
  width: var(--bug-goal-width);
  max-width: var(--bug-goal-max);
  transform: translateX(-50%);
}

.nhl-bug--align-left .nhl-bug__row {
  justify-content: flex-start;
}

.nhl-bug--align-right .nhl-bug__row {
  justify-content: flex-end;
}

.nhl-bug--align-left {
  padding-left: 1rem;
}

.nhl-bug--align-right {
  padding-right: 1rem;
}

.nhl-bug--compact .nhl-bug__goal {
  width: 100%;
}
</style>
