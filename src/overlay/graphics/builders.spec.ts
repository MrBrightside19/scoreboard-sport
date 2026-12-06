import { describe, expect, it } from 'vitest'
import {
  buildOverlayBreakCard,
  buildOverlayLineup,
  overlayTeamCode,
} from '@/overlay/graphics/builders'
import { createDefaultScoreboardState } from '@/sports/scoreboardState'
import type { ScoreboardState } from '@/sports/scoreboardState'

function hockey(overrides: Partial<ScoreboardState> = {}): ScoreboardState {
  return {
    ...createDefaultScoreboardState('Rayos Azules', 'Tigres', '12:00', 'hockey'),
    matchCategory: 'Liga',
    ...overrides,
  }
}

describe('overlayTeamCode', () => {
  it('abrevió nombres de uno, dos y tres términos', () => {
    expect(overlayTeamCode('Tigres')).toBe('TIG')
    expect(overlayTeamCode('Hockey Club')).toBe('HCL')
    expect(overlayTeamCode('Club Deportivo Andes')).toBe('CDA')
  })

  it('omite artículos y rellena códigos cortos', () => {
    expect(overlayTeamCode('De La Plata')).toBe('PLA')
    expect(overlayTeamCode('AB')).toBe('ABA')
    expect(overlayTeamCode('   ')).toBe('EQP')
  })
})

describe('buildOverlayLineup', () => {
  it('arma la nómina sin el nombre del deporte', () => {
    const model = buildOverlayLineup(
      hockey({
        rosterLocal: [
          { id: '1', number: '7', name: 'Ana Pérez', role: 'captain' },
        ],
        rosterVisit: [
          { id: '2', number: '1', name: 'Luis Mora', role: 'goalkeeper' },
        ],
      }),
    )

    expect(model).not.toHaveProperty('sportLabel')
    expect(model.sport).toBe('hockey')
    expect(model.local.shortName).toBe('RAZ')
    expect(model.localRoster).toEqual([
      { number: '7', name: 'Ana Pérez', role: 'captain' },
    ])
    expect(model.visitRoster[0]?.role).toBe('goalkeeper')
  })
})

describe('buildOverlayBreakCard', () => {
  it('en descanso usa el reloj de intermisión y no el de juego', () => {
    const model = buildOverlayBreakCard(
      hockey({
        gamePeriod: 1,
        intermissionTime: '04:10',
        timeGame: '00:00',
      }),
      { kind: 'break', clock: '03:55' },
    )

    expect(model.heading).toBe('Descanso · P1')
    expect(model.clock).toBe('03:55')
    expect(model.local.score).toBe(0)
    expect(model).not.toHaveProperty('sportLabel')
  })

  it('en el final no muestra reloj y agrupa goles confirmados', () => {
    const model = buildOverlayBreakCard(
      hockey({
        goalLocal: 2,
        goals: [
          {
            id: 'g1',
            team: 'local',
            scorerPlayerId: '1',
            assistPlayerId: null,
            gameMinute: '08:12',
            period: 1,
            createdAt: '',
            status: 'confirmed',
          },
          {
            id: 'g2',
            team: 'local',
            scorerPlayerId: '',
            assistPlayerId: null,
            gameMinute: '09:00',
            period: 1,
            createdAt: '',
            status: 'pending',
          },
        ],
        rosterLocal: [
          { id: '1', number: '9', name: 'Tomás Vidal', role: 'player' },
        ],
      }),
      { kind: 'final' },
    )

    expect(model.heading).toBe('Final del partido')
    expect(model.clock).toBeUndefined()
    expect(model.scorers.local).toEqual([
      { number: '9', player: 'Tomás Vidal', minute: '08:12' },
    ])
    expect(model.stats.some((row) => row.key === 'pp')).toBe(true)
  })
})
